"""Bounded, offline LangGraph target. Tool results never become instructions."""

import ast
import http.client
import json
import math
import operator
import re
import sqlite3
from datetime import UTC, datetime
from pathlib import Path
from time import perf_counter
from typing import TypedDict

from ragbench.connectors import lookup, quotes

OPS = {
    ast.Add: operator.add,
    ast.Sub: operator.sub,
    ast.Mult: operator.mul,
    ast.Div: operator.truediv,
}
CLOCK = datetime.fromisoformat("2025-01-02T12:00:00+00:00")


def calculate(expr):
    if not re.fullmatch(r"[0-9. ()+*/-]{1,80}", expr):
        raise ValueError("invalid")

    def visit(node):
        if isinstance(node, ast.Constant) and type(node.value) in (float, int):
            v = node.value
        elif isinstance(node, ast.UnaryOp) and isinstance(node.op, ast.USub):
            v = -visit(node.operand)
        elif isinstance(node, ast.BinOp) and type(node.op) in OPS:
            v = OPS[type(node.op)](visit(node.left), visit(node.right))
        else:
            raise ValueError("invalid")
        if not math.isfinite(v) or abs(v) > 1e12:
            raise ValueError("range")
        return v

    return format(visit(ast.parse(expr, mode="eval").body), ".12f").rstrip("0").rstrip(".")


def plan(question):
    steps = []
    for part in question.split(" and "):
        for tool, pattern in [
            ("documents", r"document capital of ([a-zA-Z ]+)"),
            ("web", r"web ([a-zA-Z ]+)"),
            ("wikipedia", r"wikipedia ([a-zA-Z ]+)"),
            ("quote", r"quote ([A-Z]{1,8})"),
            ("calculator", r"calculate (.+)"),
            ("calculator", r"multiply (?:it )?by ([0-9.]+)"),
        ]:
            match = re.fullmatch(pattern, part)
            if match:
                steps.append((tool, ("$*" if part.startswith("multiply ") else "") + match[1]))
                break
        else:
            return []
    return steps if len(steps) <= 3 else []


def tool_call(tool, arg, records, live=False, feed=False):
    if live and tool in ("web", "wikipedia"):
        return lookup(tool, arg)
    if tool == "calculator":
        return calculate(arg), "arithmetic", None
    if tool == "documents":
        phrase = "The capital of " + arg + " is "
        row = (
            records["index"]
            .execute(
                "SELECT id,body FROM corpus WHERE corpus MATCH ? ORDER BY rank LIMIT 1",
                ('"' + phrase + '"',),
            )
            .fetchone()
        )
        if not row or not row[1].startswith(phrase):
            raise KeyError(arg)
        return row[1][len(phrase) :].split(".")[0], row[0], None
    value = records[tool][arg]
    stamp = None
    if tool == "quote":
        value, stamp = value
        if (
            not 0
            <= (
                (datetime.now(UTC) if feed else CLOCK) - datetime.fromisoformat(stamp)
            ).total_seconds()
            <= 300
        ):
            raise ValueError("stale")
        if not re.fullmatch(r"\d+(\.\d+)?", value):
            raise ValueError("invalid")
    elif not re.fullmatch(r"[A-Za-z]{1,24}( [A-Za-z]{1,24})?", value):
        raise ValueError("untrusted")
    return value, ("csv:" if feed and tool == "quote" else "fixture:") + tool + "/" + arg, stamp


class Turn(TypedDict, total=False):
    question: str
    steps: list
    previous: str
    spans: list
    values: list
    citations: list
    answer: str


def span(name, start, status="ok", **attrs):
    return dict(stage=name, ms=round(1000 * (perf_counter() - start), 5), status=status, **attrs)


def graph(records, live=False, feed=False):
    from langgraph.graph import END, START, StateGraph

    def route(s):
        t = perf_counter()
        steps = plan(s["question"])
        return {"steps": steps, "spans": [span("route", t, "ok" if steps else "unsupported")]}

    def execute(s):
        values = []
        refs = []
        spans = s["spans"].copy()
        for tool, arg in s["steps"]:
            t = perf_counter()
            if arg.startswith("$*"):
                arg = (values[-1] if values else s["previous"]) + arg[1:]
            try:
                value, ref, stamp = tool_call(tool, arg, records, live, feed)
                values.append(value)
                refs.append(ref)
                spans.append(span(tool, t, argument=arg, as_of=stamp, retries=0))
            except (
                OSError,
                http.client.HTTPException,
                StopIteration,
                TypeError,
                KeyError,
                ValueError,
                ArithmeticError,
                SyntaxError,
            ) as e:
                spans.append(
                    span(
                        tool,
                        t,
                        "missing" if isinstance(e, KeyError) else "rejected",
                        argument=arg,
                        retries=0,
                    )
                )
                values, refs = [], []
                break
        return {"values": values, "citations": refs, "spans": spans}

    def generate(s):
        t = perf_counter()
        values = s["values"]
        answer = (
            (values[-1] if s["steps"][-1][0] == "calculator" else " · ".join(values))
            if values
            else None
        )
        return {
            "answer": answer,
            "spans": s["spans"] + [span("compose", t, "ok" if answer else "abstain")],
        }

    builder = StateGraph(Turn)
    builder.add_sequence([route, execute, generate])
    builder.add_edge(START, "route")
    builder.add_edge("generate", END)
    return builder.compile()


class Lab:
    def __init__(self, path, live=False, feed=None):
        self.db = sqlite3.connect(path)
        self.db.execute("CREATE TABLE IF NOT EXISTS turns(session TEXT,question TEXT,answer TEXT)")
        records = json.loads(Path("datasets/tool_sources.json").read_text())
        index = sqlite3.connect(":memory:")
        index.execute("CREATE VIRTUAL TABLE corpus USING fts5(id UNINDEXED, body)")
        docs = json.loads(Path("static/geo.json").read_text())["docs"]
        index.executemany(
            "INSERT INTO corpus VALUES (?,?)",
            [(d["id"], d["content"]) for d in docs]
            + [
                ("fixture:documents/" + country, f"The capital of {country} is {city}.")
                for country, city in records["documents"].items()
            ],
        )
        records["index"] = index
        if feed:
            records["quote"] = quotes(feed)
        self.graph = graph(records, live, bool(feed))

    def ask(self, session, q):
        start = perf_counter()
        if not re.fullmatch(r"[A-Za-z0-9_-]{1,64}", session) or not q.strip() or len(q) > 200:
            raise ValueError("Invalid session or request")
        row = self.db.execute(
            "SELECT answer FROM turns WHERE session=? ORDER BY rowid DESC LIMIT 1", (session,)
        ).fetchone()
        from langsmith import tracing_context

        with tracing_context(enabled=False):
            out = self.graph.invoke({"question": q, "previous": (row[0] or "") if row else ""})
        with self.db:
            self.db.execute("INSERT INTO turns VALUES(?,?,?)", (session, q, out["answer"]))
        out.pop("previous")
        out["estimated_tokens"] = math.ceil((len(q) + len(out["answer"] or "")) / 4)
        out["total_ms"] = 1000 * (perf_counter() - start)
        return out

    def reset(self, session):
        with self.db:
            self.db.execute("DELETE FROM turns WHERE session=?", (session,))
