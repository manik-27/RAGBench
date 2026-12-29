import { supports, normalize } from "./answers.mjs?v=30d4467";
export const storageKey = "ragbench.private.v1";
export function label(row, docs, i) {
  const { question, expected = "", type, source } = row || {};
  const doc = docs.find((d) => d.id === source);
  if (!doc) throw Error("Choose a valid source ID.");
  if (
    typeof question !== "string" ||
    !question.trim() ||
    question.length > 1000
  )
    throw Error("Enter a question (up to 1,000 characters).");
  if (!["answer", "none"].includes(type) || typeof expected !== "string")
    throw Error("Select answer or none.");
  if (type === "none" && expected.trim())
    throw Error("Remove the expected answer for a no-answer case.");
  if (
    type === "answer" &&
    (!expected.trim() ||
      expected.length > 500 ||
      !supports(doc.content, expected))
  )
    throw Error(
      "Enter an expected answer found in the selected source, or explicitly choose No answer.",
    );
  return {
    id: String(i),
    question: question.trim(),
    source,
    refs: type === "none" ? [] : [expected.trim()],
    split: i % 3 === 1 ? "validation" : "test",
  };
}
export function rows(data) {
  return data.cases.map((c) => ({
    question: c.question,
    type: c.refs.length ? "answer" : "none",
    expected: c.refs[0] || "",
    source: c.source,
  }));
}
export function parseCSV(s) {
  const records = [];
  let row = [],
    v = "",
    quoted = false,
    closed = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quoted) {
      if (ch === '"') {
        if (s[i + 1] === '"') {
          v += '"';
          i++;
        } else {
          quoted = false;
          closed = true;
        }
      } else v += ch;
    } else if (ch === "," || ch === "\n" || ch === "\r") {
      row.push(v);
      v = "";
      closed = false;
      if (ch !== ",") {
        if (row.length > 1 || row[0]) records.push(row);
        row = [];
        if (ch === "\r" && s[i + 1] === "\n") i++;
      }
    } else if (ch === '"' && !v && !closed) quoted = true;
    else if (closed || ch === '"')
      throw Error("Invalid quoting in record " + (records.length + 1));
    else v += ch;
  }
  if (quoted) throw Error("Unclosed quote in record " + (records.length + 1));
  if (v || row.length) records.push([...row, v]);
  const header = records.shift();
  if (header?.join(",") !== "question,type,expected,source")
    throw Error("Use the CSV template headers.");
  return records.map((r, i) => {
    if (r.length !== 4)
      throw Error("Row " + (i + 1) + ": expected four columns.");
    return Object.fromEntries(header.map((k, j) => [k, r[j]]));
  });
}
export function batch(records, docs, start = 0) {
  if (
    !Array.isArray(records) ||
    !records.length ||
    start + records.length > 200
  )
    throw Error("Use 1–200 total cases.");
  const errors = [];
  const cases = records.map((r, i) => {
    try {
      return label(r, docs, start + i);
    } catch (e) {
      errors.push("Row " + (i + 1) + ": " + e.message);
    }
  });
  if (errors.length)
    throw Error(errors.slice(0, 5).join(" · ") + " Nothing imported.");
  return cases;
}
export function restore(x) {
  if (
    x?.version !== 1 ||
    !Array.isArray(x.docs) ||
    !x.docs.length ||
    x.docs.length > 30 ||
    !Array.isArray(x.questions)
  )
    throw Error("Choose a RAGBench workspace export.");
  const docs = x.docs.map(({ id, title, content }) => {
    if (
      typeof id !== "string" ||
      !/^[a-f0-9]{12}$/.test(id) ||
      typeof title !== "string" ||
      !title.trim() ||
      typeof content !== "string" ||
      !content.trim() ||
      content.length > 100000
    )
      throw Error("Invalid document.");
    return { id, title, content };
  });
  if (new Set(docs.map((d) => d.id)).size !== docs.length)
    throw Error("Duplicate document ID.");
  return { docs, cases: x.questions.length ? batch(x.questions, docs) : [] };
}
export function download(filename, body) {
  const a = document.createElement("a");
  a.download = filename;
  a.href = URL.createObjectURL(
    new Blob([body], { type: "application/octet-stream" }),
  );
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export async function send(url, c, consent) {
  if (!consent) throw Error("Review the question and grant permission first.");
  const u = new URL(url);
  const local =
    location.hostname === "127.0.0.1" &&
    u.hostname === "127.0.0.1" &&
    u.protocol === "http:";
  if (
    (!local &&
      (u.protocol !== "https:" ||
        u.port ||
        !/^([a-z0-9-]+\.)+[a-z]{2,}$/.test(u.hostname) ||
        /\.(local|internal|localhost)$/.test(u.hostname))) ||
    u.username ||
    u.password ||
    u.search ||
    u.hash
  )
    throw Error("Use a public HTTPS route without credentials or parameters.");
  const r = await fetch(u, {
    method: "POST",
    credentials: "omit",
    redirect: "error",
    referrerPolicy: "no-referrer",
    cache: "no-store",
    signal: AbortSignal.timeout(12000),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      version: "1",
      question: c.question,
      case_id: "0",
      top_k: 3,
    }),
  });
  if (!r.ok) throw Error("Endpoint returned HTTP " + r.status);
  const reader = r.body.getReader(),
    decoder = new TextDecoder();
  let text = "",
    bytes = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.length;
    if (bytes > 131072) {
      await reader.cancel();
      throw Error("Response exceeds 128 KiB.");
    }
    text += decoder.decode(value, { stream: true });
  }
  let x;
  try {
    x = JSON.parse(text + decoder.decode());
  } catch {
    throw Error("Expected a JSON response.");
  }
  if (
    x?.version !== "1" ||
    x.case_id !== "0" ||
    typeof x.answer !== "string" ||
    x.answer.length > 16000 ||
    Object.keys(x).length !== 4 ||
    !Array.isArray(x.sources) ||
    x.sources.length > 50 ||
    !x.sources.every((s) => typeof s === "string")
  )
    throw Error("Expected version 1, case_id 0, answer and sources.");
  return {
    ...x,
    pass: c.refs.length
      ? normalize(x.answer) === normalize(c.refs[0]) &&
        x.sources.slice(0, 3).includes(c.source)
      : !x.answer.trim(),
  };
}
