import { readFileSync, writeFileSync } from "node:fs";
import { regression, optimize, safety } from "../static/experiments.mjs";
const read = (name) => JSON.parse(readFileSync("static/" + name + ".json"));
const data = read("suite"),
  vectors = read("vectors");
const { base, next, gate } = await regression(data, vectors);
const { runs, held } = await optimize(data, next.cfg, vectors);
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
writeFileSync("static/measured.json", JSON.stringify(report, null, 2));
console.log(
  base.metrics,
  next.metrics,
  gate.decision,
  gate.regressions.length,
  held.cfg,
  held.metrics,
);
