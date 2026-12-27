import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { experiment, safety } from "../static/experiments.mjs";
const read = (file) => JSON.parse(readFileSync(file));
const policy = read("quality.json");
const cfg = { ...policy.candidate };
if (process.argv.includes("--negative-control")) cfg.min = 1;
for (const name of [
  "maxNewFailures",
  "maxAccuracyDrop",
  "maxRecallDrop",
  "maxMrrDrop",
  "maxMeanMs",
])
  if (!Number.isFinite(policy[name]) || policy[name] < 0)
    throw Error("Invalid threshold " + name);
if (
  !Number.isInteger(cfg.size) ||
  cfg.size < 40 ||
  cfg.size > 400 ||
  !Number.isInteger(cfg.k) ||
  cfg.k < 1 ||
  cfg.k > 12 ||
  !["bm25", "hybrid", "dense"].includes(cfg.mode) ||
  !["MiniLM", "Context"].includes(cfg.model) ||
  !(cfg.min >= 0 && cfg.min <= 1)
)
  throw Error("Invalid candidate");
const report = {
  node: process.version,
  policy,
  cfg,
  domains: {},
  failedProbes: safety()
    .filter((p) => !p.pass)
    .map((p) => p.name),
};
let blocked = report.failedProbes.length > 0;
for (const [name, snapshot, embeddings] of [
  ["suite", "measured", "vectors"],
  ["geo", "geo-report", "geo-vectors"],
]) {
  const reference = read("static/" + snapshot + ".json");
  const run = await experiment(
    read("static/" + name + ".json"),
    cfg,
    "test",
    read("static/" + embeddings + ".json"),
  );
  const golden = reference.candidate;
  if (
    golden.version !== run.version ||
    run.results.length !== reference.cases.length ||
    run.results.some((r, i) => r.id !== reference.cases[i].id)
  )
    throw Error("Baseline mismatch for " + name);
  const regressions = run.results
    .filter((r, i) => !r.correct && reference.cases[i].failure === "pass")
    .map((r) => r.id);
  const failures = [];
  for (const [metric, limit] of [
    ["accuracy", "maxAccuracyDrop"],
    ["recall", "maxRecallDrop"],
    ["mrr", "maxMrrDrop"],
  ]) {
    if (
      !Number.isFinite(run.metrics[metric]) ||
      !Number.isFinite(golden.metrics[metric]) ||
      golden.metrics[metric] - run.metrics[metric] > policy[limit]
    )
      failures.push(metric);
  }
  if (regressions.length > policy.maxNewFailures) failures.push("new failures");
  if (run.metrics.ms > policy.maxMeanMs) failures.push("latency");
  blocked ||= failures.length > 0;
  report.domains[name] = {
    version: run.version,
    config: run.config,
    baseline: golden.metrics,
    candidate: run.metrics,
    regressions,
    failures,
  };
  console.log(
    name,
    run.results.length,
    "cases,",
    regressions.length,
    "new failures",
    failures,
  );
}
report.decision = blocked ? "BLOCK" : "PASS";
mkdirSync("artifacts", { recursive: true });
writeFileSync(
  "artifacts/" +
    (process.argv.includes("--negative-control") ? "control" : "gate") +
    ".json",
  JSON.stringify(report, null, 2),
);
console.log(report.decision);
process.exitCode = blocked ? 1 : 0;
