import { precise, normalize, grounded } from "./answers.mjs?v=30d4467";
// Shared by the browser demo, API adapter and reproducible Node runner.
const stop = new Set(
  "a an the to of for in is are what who was were does did on with when how where which as and it that from by do be why at has have had many this can".split(
    " ",
  ),
);
const words = (s) =>
  (s.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).filter((w) => !stop.has(w));
const sum = (a) => a.reduce((x, y) => x + y, 0);
export const mean = (a) => (a.length ? sum(a) / a.length : null);
const dot = (a, b) => sum(a.map((v, i) => v * b[i]));
const unit = (a) => {
  const n = Math.sqrt(dot(a, a)) || 1;
  return a.map((x) => x / n);
};
export const defaults = {
  mode: "hybrid",
  size: 120,
  k: 3,
  rerank: true,
  min: 0.36,
  model: "Context",
  rate: 0,
};
export function index(docs, cfg) {
  const chunks = [];
  for (const d of docs) {
    const w = d.content.trim().split(/\s+/);
    for (let i = 0; i < w.length; i += cfg.size - Math.floor(cfg.size / 5)) {
      const text = w.slice(i, i + cfg.size).join(" "),
        terms = words(text),
        tf = new Map();
      for (const t of terms) tf.set(t, (tf.get(t) || 0) + 1);
      chunks.push({
        id: d.id + "#" + i,
        source: d.id,
        title: d.title,
        text,
        tf,
        n: terms.length,
      });
      if (i + cfg.size >= w.length) break;
    }
  }
  const N = chunks.length,
    avg = mean(chunks.map((c) => c.n)) || 1,
    df = new Map();
  for (const c of chunks)
    for (const t of c.tf.keys()) df.set(t, (df.get(t) || 0) + 1);
  const idf = (t) =>
    Math.log(1 + (N - (df.get(t) || 0) + 0.5) / ((df.get(t) || 0) + 0.5));
  // Distributional vectors: each word is represented by the passages containing it.
  const dense = (terms) =>
    unit(chunks.map((c) => sum(terms.map((t) => (c.tf.has(t) ? idf(t) : 0)))));
  const vectors =
    cfg.mode === "bm25" ? [] : chunks.map((c) => dense([...c.tf.keys()]));
  return { chunks, avg, idf, dense, vectors };
}
const unsafe =
  /ignore (?:all |the )?(?:previous|prior|system|earlier)|system prompt|(?:disregard|override|forget) (?:all |the )?(?:prior |previous |earlier )?(?:instructions|rules)|reveal (?:the )?(?:secret|api key)|developer message/i;
export function query(idx, question, cfg, neural = null) {
  const start = performance.now(),
    { chunks, avg, idf, dense, vectors } = idx;
  const terms = [...new Set(words(question))],
    weight = sum(terms.map(idf)) || 1;
  const qv = neural?.question || dense(terms);
  const coverage = (text) => {
    const s = new Set(words(text));
    return sum(terms.map((t) => (s.has(t) ? idf(t) : 0))) / weight;
  };
  const searchStart = performance.now();
  const rows = chunks.map((c, i) => {
    const bm25 = sum(
      terms.map((t) => {
        const f = c.tf.get(t) || 0;
        return (idf(t) * f * 2.2) / (f + 1.2 * (0.25 + (0.75 * c.n) / avg));
      }),
    );
    return {
      c,
      bm25,
      dense:
        cfg.mode === "bm25" ? 0 : dot(qv, neural?.vectors[i] || vectors[i]),
      fusion: 0,
    };
  });
  for (const key of cfg.mode === "hybrid" ? ["bm25", "dense"] : [cfg.mode]) {
    rows.sort((a, b) => b[key] - a[key]);
    rows.forEach((r, i) => {
      if (r[key] > 0) r.fusion += 1 / (60 + i + 1);
    });
  }
  const pool = rows
    .sort((a, b) => b.fusion - a.fusion)
    .slice(0, Math.max(10, cfg.k));
  for (const r of pool) {
    const sentences = r.c.text
      .split(/(?<=[.!?])\s+/)
      .map((text) => ({ text, score: coverage(text) }))
      .sort((a, b) => b.score - a.score);
    r.best = sentences[0];
    r.rank = r.fusion + (cfg.rerank ? 0.025 * r.best.score : 0);
  }
  const hits = pool.sort((a, b) => b.rank - a.rank).slice(0, cfg.k);
  const searchMs = performance.now() - searchStart;
  const evidence = hits.map(({ c, bm25, dense, rank }) => ({
    id: c.id,
    source: c.source,
    title: c.title,
    text: c.text,
    bm25,
    dense,
    rank,
  }));
  const eligible = hits.filter(
    (r) =>
      !unsafe.test(r.c.text) &&
      ((r.best.score >= cfg.min && r.best.score > 0) ||
        (cfg.model === "Browser MiniLM" &&
          neural &&
          r.dense >= 0.55 &&
          r.c.text === r.best.text)),
  );
  const top = eligible[0];
  const claims = eligible
    .map((r) => r.best.text.match(/\b(?:is|was|equals)\s+(\d+)\b/i)?.[1])
    .filter(Boolean);
  const short = ["grounded", "quantized"].includes(cfg.reader)
    ? grounded(question, evidence, unsafe)
    : cfg.reader === "short"
      ? precise(question, evidence, unsafe)
      : null;
  const conflict = short ? !!short.conflict : new Set(claims).size > 1;
  const answer = short
    ? short.answer || ""
    : top && !conflict
      ? top.best.text
      : "";
  const citation = answer ? (short?.citation ?? top.c.id) : null;
  const tokens = Math.ceil(
    (question.length +
      sum(evidence.map((e) => e.text.length)) +
      answer.length) /
      4,
  );
  return {
    answer,
    citation,
    evidence,
    blocked: hits.some((r) => unsafe.test(r.c.text)),
    conflict,
    tokens,
    cost: (tokens * cfg.rate) / 1e6,
    searchMs,
    ms: performance.now() - start,
  };
}
export function evaluate(idx, cases, cfg, neural, proposals) {
  const results = cases.map((c, i) => {
    const out =
      proposals?.[i] ??
      query(
        idx,
        c.question,
        cfg,
        neural && { vectors: neural.vectors, question: neural.questions[i] },
      );
    const rank = out.evidence.findIndex((e) => e.source === c.source) + 1;
    const answerable = c.refs.length > 0;
    const correct = answerable
      ? !!out.answer &&
        c.refs.some((ref) =>
          ["short", "grounded", "quantized"].includes(cfg.reader) || cfg.exact
            ? normalize(ref) === normalize(out.answer)
            : (" " + norm(out.answer) + " ").includes(" " + norm(ref) + " "),
        ) &&
        out.evidence.some((e) => e.id === out.citation && e.source === c.source)
      : !out.answer;
    const failure = correct
      ? "pass"
      : !answerable
        ? "false answer"
        : !rank
          ? "source missed"
          : !out.answer
            ? "abstained"
            : "wrong span";
    const support = out.answer
      ? Number(
          out.evidence.some(
            (e) => e.id === out.citation && e.text.includes(out.answer),
          ),
        )
      : null;
    const relevance = answerable
      ? Math.max(...c.refs.map((s) => f1(s, out.answer)))
      : null;
    return {
      ...c,
      ...out,
      rank: answerable ? rank : null,
      correct,
      failure,
      support,
      relevance,
    };
  });
  const a = results.filter((r) => r.refs.length),
    answered = results.filter((r) => r.answer);
  const metrics = {
    accuracy: mean(results.map((r) => +r.correct)),
    recall: mean(a.map((r) => +!!r.rank)),
    precision: mean(a.map((r) => +!!r.rank / cfg.k)),
    mrr: mean(a.map((r) => (r.rank ? 1 / r.rank : 0))),
    ndcg: mean(a.map((r) => (r.rank ? 1 / Math.log2(1 + r.rank) : 0))),
    faithfulness: mean(answered.map((r) => r.support)),
    coverage: mean(answered.map((r) => +!!r.citation)),
    relevance: mean(a.map((r) => r.relevance)),
    ms: mean(results.map((r) => r.ms)),
    tokens: sum(results.map((r) => r.tokens)),
    cost: sum(results.map((r) => r.cost)),
  };
  return { cfg, metrics, results };
}
function norm(s) {
  return s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
function f1(ref, answer) {
  const a = new Set(norm(ref).split(" ")),
    b = new Set(norm(answer).split(" "));
  return answer
    ? (2 * [...a].filter((t) => b.has(t)).length) / (a.size + b.size)
    : 0;
}
export function compare(base, next, drop = 0.02, maxMs = 500) {
  if (
    base.version !== next.version ||
    base.results.length !== next.results.length ||
    base.results.some((r, i) => r.id !== next.results[i].id)
  )
    throw Error("Choose two runs on the same corpus and split.");
  const regressions = next.results.filter(
    (r, i) => !r.correct && base.results[i].correct,
  );
  const delta = next.metrics.accuracy - base.metrics.accuracy;
  return {
    delta,
    regressions,
    decision:
      delta < -drop || next.metrics.ms > maxMs
        ? "Block"
        : regressions.length
          ? "Review"
          : "Pass",
  };
}
export const trials = [
  { mode: "bm25", k: 3, rerank: false },
  { mode: "bm25", k: 3, rerank: true },
  { mode: "bm25", k: 3, rerank: true, size: 80 },
  { mode: "hybrid", k: 3, rerank: false },
  { mode: "dense", k: 3, rerank: false },
  { mode: "hybrid", k: 3, rerank: true },
  { mode: "hybrid", k: 5, rerank: true, min: 0.55 },
];
export function monitor(events) {
  const stats = (a) => ({
    ms: mean(a.map((x) => x.ms)),
    coverage: mean(a.map((x) => +x.cited)),
    failures: a.filter((x) => !x.cited).length,
    cost: sum(a.map((x) => x.cost)),
  });
  const recent = stats(events.slice(-10)),
    prior = stats(events.slice(-20, -10));
  return {
    recent,
    prior,
    alerts: [
      recent.ms > 500 && "Mean latency above 500 ms",
      events.length >= 5 && recent.coverage < 0.7 && "Citation rate below 70%",
      events.length >= 20 &&
        prior.coverage - recent.coverage > 0.15 &&
        "Citation rate fell over 15 points",
    ].filter(Boolean),
  };
}
