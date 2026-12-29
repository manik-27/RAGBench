import { readFileSync, writeFileSync } from "node:fs";
import { index, query, defaults } from "../static/engine.mjs";
import { normalize } from "../static/answers.mjs";
const rows = JSON.parse(readFileSync("datasets/short.json")).map(
  ([content, question, expected]) => {
    const idx = index([{ id: "doc", title: "Notes", content }], defaults);
    const answers = ["sentence", "short"].map((reader) => {
      const { answer, citation } = query(idx, question, {
        ...defaults,
        reader,
      });
      return {
        answer,
        citation,
        pass: expected
          ? normalize(answer) === normalize(expected) && citation === "doc#0"
          : !answer,
      };
    });
    return { question, expected, baseline: answers[0], candidate: answers[1] };
  },
);
console.log(
  rows.filter((r) => r.baseline.pass).length,
  rows.filter((r) => r.candidate.pass).length,
  rows.filter((r) => !r.candidate.pass).map((r) => r.question),
);
writeFileSync("static/short-report.json", JSON.stringify(rows, null, 2));
