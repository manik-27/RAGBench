import { readFileSync, writeFileSync } from "node:fs";
import { regression } from "../static/experiments.mjs";
const read = (name) => JSON.parse(readFileSync("static/" + name + ".json"));
const { base, next, gate } = await regression(read("geo"), read("geo-vectors"));
function compact({ cfg, metrics, config, version, results }) {
  const slices = {};
  for (const { kind, correct } of results) {
    const s = (slices[kind] ??= { count: 0, passed: 0 });
    s.count++;
    s.passed += Number(correct);
  }
  return { cfg, metrics, config, version, slices, count: results.length };
}
const report = {
  baseline: compact(base),
  candidate: compact(next),
  decision: gate.decision,
  regressions: gate.regressions.map((r) => r.id),
  cases: next.results.map((r, i) => ({
    id: r.id,
    rank: r.rank,
    citation: r.citation,
    failure: r.failure,
    baseline: base.results[i].failure,
  })),
};
writeFileSync("static/geo-report.json", JSON.stringify(report, null, 2));
console.log(
  report.baseline.metrics,
  report.candidate.metrics,
  report.candidate.slices,
  report.regressions.length,
);
