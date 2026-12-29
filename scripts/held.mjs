import { readFileSync, writeFileSync } from "node:fs";
import { index, query, defaults } from "../static/engine.mjs";
const { docs, cases } = JSON.parse(readFileSync("datasets/holdout.json"));
const idx = index(docs, defaults);
writeFileSync(
  process.argv[2] === "short"
    ? "artifacts/prior.json"
    : "artifacts/retrieved.json",
  JSON.stringify(
    cases.map(({ id, question }) => {
      const r = query(idx, question, {
        ...defaults,
        reader: process.argv[2] || "grounded",
      });
      return {
        id,
        question,
        answer: r.answer,
        citation: r.citation,
        evidence: r.evidence,
        blocked: r.blocked,
        conflict: r.conflict,
      };
    }),
  ),
);
