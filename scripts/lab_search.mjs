import { readFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { index, query, defaults } from "../static/engine.mjs";
const read = (n) => JSON.parse(readFileSync("static/" + n + ".json"));
const name = process.argv[2],
  data = read(name),
  vectors = read(name === "suite" ? "vectors" : "geo-vectors");
const cfg = { ...defaults, k: 6, model: "MiniLM" },
  idx = index(data.docs, cfg),
  emb = idx.chunks.map((c) => vectors[c.id]);
console.log("ready");
for await (const line of createInterface({ input: process.stdin })) {
  const r = data.cases[Number(line)];
  console.log(
    JSON.stringify(
      query(idx, r.question, cfg, { vectors: emb, question: vectors[r.id] }),
    ),
  );
}
