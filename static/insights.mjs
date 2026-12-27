// Paired runs have already passed compare()'s dataset and case-order checks.
export function summarize(run) {
  const cases = run.results;
  const answerable = cases.filter((r) => r.refs.length);
  const times = cases.map((r) => r.searchMs).sort((a, b) => a - b);
  return {
    total: cases.length,
    passed: cases.filter((r) => r.correct).length,
    found: answerable.filter((r) => r.rank > 0).length,
    eligible: answerable.length,
    mean: times.reduce((a, b) => a + b, 0) / times.length,
    p95: times[Math.ceil(times.length * 0.95) - 1],
  };
}
export function outcome(old, r) {
  if (old.correct === r.correct)
    return r.correct ? "Stable passes" : "Still failing";
  return r.correct ? "Recoveries" : "Regressions";
}
export function breakdown(a, b) {
  const groups = {
    Regressions: 0,
    Recoveries: 0,
    "Still failing": 0,
    "Stable passes": 0,
  };
  b.results.forEach((r, i) => groups[outcome(a.results[i], r)]++);
  return groups;
}
export function changedIndex(a, b) {
  const changed = (r) =>
    r.answer && r.evidence.some((e) => e.id === r.citation);
  const eligible = (r, i) =>
    changed(r) && changed(a.results[i]) && r.answer !== a.results[i].answer;
  const regression = b.results.findIndex(
    (r, i) => eligible(r, i) && a.results[i].correct && !r.correct,
  );
  return regression < 0 ? b.results.findIndex(eligible) : regression;
}
export function stages(cfg, docs, count) {
  const overlap = Math.floor(cfg.size / 5);
  const chunks = docs.reduce(
    (sum, d) =>
      sum +
      1 +
      Math.max(
        0,
        Math.ceil(
          (d.content.trim().split(/\s+/).length - cfg.size) /
            (cfg.size - overlap),
        ),
      ),
    0,
  );
  return [
    [
      "Ingest",
      docs.length + " sources",
      docs.length
        ? "Passages in this workspace. Open Sources to read the originals."
        : "Add a PDF or paste text in Sources.",
    ],
    [
      "Chunk",
      chunks + " chunks",
      cfg.size +
        " words maximum · " +
        overlap +
        " words shared between adjacent chunks.",
    ],
    [
      "Embed",
      cfg.mode === "bm25" ? "Skipped" : cfg.model,
      cfg.mode === "bm25"
        ? "Keyword ranking uses no vectors."
        : cfg.model === "MiniLM"
          ? "Precomputed MiniLM vectors for the public benchmark."
          : cfg.model === "Context"
            ? "Local word and passage co-occurrence vectors."
            : "On-device encoding at run time. First use downloads about 44 MB.",
    ],
    [
      "Retrieve",
      cfg.mode.toUpperCase() + " · K " + cfg.k,
      (cfg.mode === "hybrid"
        ? "Reciprocal rank fusion combines keyword and vector rankings. "
        : cfg.mode === "dense"
          ? "Vector similarity ranking. "
          : "Keyword ranking. ") +
        (cfg.rerank
          ? "Sentence coverage adjusts the ranking."
          : "Sentence reranking is off."),
    ],
    [
      "Extract",
      "Sentence",
      "Select a sentence with at least " +
        Math.round(cfg.min * 100) +
        "% weighted term coverage or abstain. Browser MiniLM also allows strong single-sentence matches.",
    ],
    [
      "Evaluate",
      count + " cases",
      "Check the reference and cited source, or require abstention for missing answers. No independent judge.",
    ],
  ];
}
