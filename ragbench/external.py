"""Opt-in CLI only. No network destination is accepted through the web app."""

import argparse
import http.client
import ipaddress
import json
import os
import re
import socket
import ssl
import time
from pathlib import Path
from statistics import fmean
from typing import Literal, Protocol
from urllib.parse import urlsplit

from pydantic import BaseModel, ConfigDict, Field, ValidationError


class Response(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    version: Literal["1"]
    case_id: str
    answer: str = Field(max_length=16000)
    sources: list[str] = Field(max_length=50)


class Adapter(Protocol):
    def ask(
        self, question: str, case_id: str, k: int
    ) -> tuple[Response | None, str | None, int]: ...


class PinnedConnection(http.client.HTTPSConnection):
    def __init__(self, host, address, timeout):
        super().__init__(host, 443, timeout=timeout, context=ssl.create_default_context())
        self.address = address

    def connect(self):
        # Connect to the validated address. Keep the original TLS name and certificate checks.
        with socket.create_connection((self.address, 443), timeout=self.timeout) as sock:
            self.sock = self._context.wrap_socket(sock, server_hostname=self.host)


def destination(url):
    parsed = urlsplit(url)
    if (
        parsed.scheme != "https"
        or not parsed.hostname
        or parsed.username is not None
        or parsed.port not in (None, 443)
        or parsed.query
        or parsed.fragment
        or "%" in parsed.hostname
        or not url.isascii()
        or any(ord(c) <= 32 or ord(c) == 127 for c in url)
    ):
        raise ValueError("Invalid destination")
    addresses = [
        ipaddress.ip_address(r[4][0])
        for r in socket.getaddrinfo(parsed.hostname, 443, type=socket.SOCK_STREAM)
    ]
    if not addresses or any(
        not a.is_global or a.is_multicast or a.is_reserved or a.is_link_local or a.is_loopback
        for a in addresses
    ):
        raise ValueError("Nonpublic destination")
    return parsed.hostname, str(addresses[0]), parsed.path or "/"


class JsonEndpoint:
    def __init__(self, connect, path, key=None, retries=1):
        self.connect, self.path, self.key, self.retries = connect, path, key, retries

    @classmethod
    def configured(cls):
        host, address, path = destination(os.environ["RAGBENCH_TARGET_URL"])
        timeout = float(os.getenv("RAGBENCH_TARGET_TIMEOUT", "8"))
        retries = int(os.getenv("RAGBENCH_TARGET_RETRIES", "1"))
        if not 0.1 <= timeout <= 30 or not 0 <= retries <= 2:
            raise ValueError
        return cls(
            lambda: PinnedConnection(host, address, timeout),
            path,
            os.getenv("RAGBENCH_TARGET_KEY"),
            retries,
        )

    def ask(self, question, case_id, k):
        body = json.dumps(
            {"version": "1", "case_id": case_id, "question": question, "top_k": k}
        ).encode()
        headers = {"Content-Type": "application/json", "Accept": "application/json"}
        if self.key:
            headers["Authorization"] = "Bearer " + self.key
        for attempt in range(1, self.retries + 2):
            conn = self.connect()
            try:
                conn.request("POST", self.path, body, headers)
                response = conn.getresponse()
                if response.status == 200:
                    raw = response.read(131073)
                    if len(raw) > 131072:
                        return None, "oversize", attempt
                    result = Response.model_validate_json(raw)
                    if result.case_id != case_id:
                        return None, "case_mismatch", attempt
                    return result, None, attempt
                error = f"http_{response.status}"
                if response.status not in (429, 502, 503, 504):
                    break
            except TimeoutError:
                error = "timeout"
            except ssl.SSLError:
                return None, "tls", attempt
            except (OSError, http.client.HTTPException):
                error = "connection"
            except (ValidationError, ValueError):
                return None, "schema", attempt
            finally:
                conn.close()
            if attempt <= self.retries:
                time.sleep(0.15 * attempt)
        return None, error, attempt


def normalize(s):
    return " " + " ".join(re.findall(r"[^\W_]+", s.lower())) + " "


def evaluate_external(adapter: Adapter, cases, k=3):
    rows = []
    for i, c in enumerate(cases):
        start = time.perf_counter()
        reply, error, attempts = adapter.ask(c["question"], str(i), k)
        row = {
            "index": i,
            "attempts": attempts,
            "error": error,
            "elapsed_ms": round(1000 * (time.perf_counter() - start), 2),
        }
        if reply:
            refs = c["refs"]
            ids = reply.sources[:k]
            rank = ids.index(c["source"]) + 1 if c["source"] in ids else 0
            answer = reply.answer.strip()
            match = any(normalize(ref) in normalize(answer) for ref in refs) if refs else not answer
            row.update(
                rank=rank if refs else None,
                answer_match=match,
                passed=bool(match and (rank or not refs)),
            )
        rows.append(row)
    valid = [r for r in rows if not r["error"]]
    ranks = [r["rank"] for r in valid if r["rank"] is not None]
    return {
        "k": k,
        "count": len(rows),
        "errors": len(rows) - len(valid),
        "pass_rate": fmean(int(r.get("passed", False)) for r in rows),
        "answer_match": fmean(r["answer_match"] for r in valid) if valid else None,
        "recall": fmean(bool(r) for r in ranks) if ranks else None,
        "mrr": fmean(1 / r if r else 0 for r in ranks) if ranks else None,
        "cases": rows,
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--consent-send-questions", action="store_true", required=True)
    parser.add_argument("--dataset", choices=["suite", "geo"], default="geo")
    parser.add_argument("--limit", type=int, default=5, choices=range(1, 236), metavar="1..235")
    args = parser.parse_args()
    cases = json.loads(Path(f"static/{args.dataset}.json").read_text())["cases"]
    try:
        adapter = JsonEndpoint.configured()
        report = evaluate_external(
            adapter, [c for c in cases if c["split"] == "test"][: args.limit]
        )
    except (KeyError, ValueError, OSError, UnicodeError):
        parser.error("Invalid target configuration or unavailable public host")
    print(json.dumps(report, indent=2))
    return int(bool(report["errors"]))


if __name__ == "__main__":
    raise SystemExit(main())
