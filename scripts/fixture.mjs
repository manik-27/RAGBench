// No labels or reference answers are passed to the retriever.
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { index, query, defaults } from "../static/engine.mjs";
const { docs } = JSON.parse(readFileSync("static/geo.json"));
const cfg = { ...defaults, mode: "bm25" };
const idx = index(docs, cfg);
const server = createServer(async (req, res) => {
  if (req.method !== "POST" || req.url !== "/v1/answer") {
    res.writeHead(404).end();
    return;
  }
  try {
    let body = "";
    for await (const part of req) {
      body += part;
      if (body.length > 8192) throw Error();
    }
    const { version, case_id, question, top_k } = JSON.parse(body);
    if (
      version !== "1" ||
      typeof question !== "string" ||
      typeof case_id !== "string" ||
      !Number.isInteger(top_k) ||
      top_k < 1 ||
      top_k > 12
    )
      throw Error();
    const result = query(idx, question, { ...cfg, k: top_k });
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        version,
        case_id,
        answer: result.answer,
        sources: result.evidence.map((e) => e.source),
      }),
    );
  } catch {
    res.writeHead(400).end();
  }
});
server.listen(0, "127.0.0.1", () => console.log(server.address().port));
