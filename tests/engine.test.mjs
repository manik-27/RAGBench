import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compare, defaults, monitor } from "../static/engine.mjs";
import { regression, safety, optimize } from "../static/experiments.mjs";
const read = (name) => JSON.parse(readFileSync("static/" + name + ".json"));
const data = read("suite"),
  vectors = read("vectors");
test("source spans and partition", () => {
  assert.equal(new Set(data.cases.map((c) => c.id)).size, 350);
  for (const c of data.cases)
    for (const ref of c.refs)
      assert.ok(data.docs.find((d) => d.id === c.source).content.includes(ref));
});
test("regression evidence and gate", async () => {
  const { base, next, gate } = await regression(data, vectors);
  assert.deepEqual(
    gate.regressions.map((r) => r.id),
    read("measured").regressions,
  );
  assert.equal(compare(base, next, 0, 0).decision, "Block");
  assert.throws(() => compare({ ...base, version: "other" }, next));
});
test("holdout stays separate", async () => {
  const { runs, held } = await optimize(
    data,
    { ...defaults, model: "MiniLM" },
    vectors,
  );
  assert.equal(runs.length, 4);
  assert.deepEqual(held.cfg, runs[0].cfg);
  assert.ok(
    runs.every((r) => r.results.every((c) => c.split === "validation")),
  );
  assert.ok(held.results.every((c) => c.split === "test"));
});
test("safety controls", () => assert.ok(safety().every((r) => r.pass)));
test("no synthetic alerts on empty monitor and real drift detected", () => {
  assert.deepEqual(monitor([]).alerts, []);
  assert.equal(
    monitor(
      Array.from({ length: 20 }, (_, i) => ({ ms: 1, cited: i < 10, cost: 0 })),
    ).alerts.length,
    2,
  );
});
