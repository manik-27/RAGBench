import { readFileSync, writeFileSync } from "node:fs";
import {
  experiment,
  regression,
  optimize,
  safety,
} from "../static/experiments.mjs";
const read = (name) => JSON.parse(readFileSync("static/" + name + ".json"));
const data = read("suite"),
  vectors = read("vectors");
const cfg = {
  mode: "hybrid",
  size: 120,
  k: 3,
  rerank: true,
  min: 0.36,
  model: "MiniLM",
  rate: 0,
};
const { runs, held } = await optimize(data, cfg, vectors);
const { base, next, gate } = await regression(data, vectors, cfg);
const controls = await Promise.all(
  ["bm25", "hybrid"].map((mode) =>
    experiment(data, { ...cfg, mode, rerank: false }, "test", vectors),
  ),
);
const summary = ({
  metrics,
  config,
  version,
  created,
  cfg,
  split,
  results,
}) => ({
  metrics,
  config,
  version,
  created,
  cfg,
  split,
  count: results.length,
});
const report = {
  node: process.version,
  baseline: summary(base),
  controls: controls.map(summary),
  candidate: summary(next),
  decision: gate.decision,
  regressions: gate.regressions.map((r) => r.id),
  validation: runs.map(summary),
  held: summary(held),
  safety: safety(),
  cases: next.results.map(
    ({ id, rank, answer, citation, failure, evidence }, i) => ({
      id,
      rank,
      answer,
      citation,
      failure,
      hits: evidence.map((e) => e.id),
      baseline: base.results[i].failure,
    }),
  ),
};
if (process.argv[2])
  writeFileSync(
    process.argv[2],
    JSON.stringify({
      validation: runs.find(
        (r) => r.cfg.mode === "hybrid" && r.cfg.rerank && r.cfg.k === 3,
      ).results,
      test: next.results,
    }),
  );
writeFileSync("static/measured.json", JSON.stringify(report, null, 2));
console.log(
  base.metrics,
  next.metrics,
  gate.decision,
  gate.regressions.length,
  held.cfg,
  held.metrics,
);
