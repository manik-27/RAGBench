import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { experiment } from "../static/experiments.mjs";
import { defaults } from "../static/engine.mjs";
mkdirSync("artifacts", { recursive: true });
const read = (n) => JSON.parse(readFileSync("static/" + n + ".json"));
for (const domain of ["suite", "geo"]) {
  const data = read(domain),
    vectors = read(domain === "geo" ? "geo-vectors" : "vectors");
  const rows = {};
  for (const mode of ["bm25", "dense", "hybrid", "pool"]) {
    const run = await experiment(
      data,
      {
        ...defaults,
        model: "MiniLM",
        mode: mode === "pool" ? "hybrid" : mode,
        k: mode === "pool" ? 6 : 3,
      },
      "all",
      vectors,
    );
    rows[mode] = run.results;
  }
  writeFileSync("artifacts/" + domain + ".json", JSON.stringify(rows));
}
