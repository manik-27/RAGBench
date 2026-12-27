import { index, query } from "../static/engine.mjs";
let input = "";
for await (const piece of process.stdin) input += piece;
const { docs, cfg, question, neural } = JSON.parse(input);
console.log(JSON.stringify(query(index(docs, cfg), question, cfg, neural)));
