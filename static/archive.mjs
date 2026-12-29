import { digest } from "./experiments.mjs?v=30d4467";
import { download } from "./workspace.mjs?v=30d4467";

export const historyKey = "ragbench.savedPairs.v1";
const limit = 4_000_000;
const check = (ok) => {
  if (!ok)
    throw Error(
      "Invalid or altered history file. Import an original RAGBench pair.",
    );
};
export async function snapshotPair(docs, cases, a, b) {
  const body = {
    format: "ragbench-pair-1",
    created: b.created,
    documents: await digest(docs),
    questions: await digest(cases),
    baseline: a,
    candidate: b,
  };
  return { body, checksum: await digest(body) };
}
export async function validate(pair) {
  const x = pair?.body;
  check(x?.format === "ragbench-pair-1" && pair.checksum === (await digest(x)));
  check(
    [x.documents, x.questions].every(
      (v) => typeof v === "string" && /^[0-9a-f]{64}$/.test(v),
    ),
  );
  const { baseline: a, candidate: b } = x;
  check(
    a?.version === b?.version &&
      a?.config !== b?.config &&
      typeof x.created === "string" &&
      Number.isFinite(Date.parse(x.created)),
  );
  for (const run of [a, b]) {
    check(
      run.config === (await digest(run.cfg)) &&
        Array.isArray(run.results) &&
        run.results.length > 0 &&
        run.results.length <= 200,
    );
    const cases = run.results.map(({ id, question, source, refs, split }) => ({
      id,
      question,
      source,
      refs,
      split,
    }));
    check(x.questions === (await digest(cases)));
    for (const r of run.results) {
      check(
        typeof r.question === "string" &&
          typeof r.answer === "string" &&
          typeof r.correct === "boolean" &&
          Array.isArray(r.refs) &&
          r.refs.every((v) => typeof v === "string") &&
          Array.isArray(r.evidence) &&
          r.evidence.length <= 12,
      );
      check(
        r.evidence.every(
          (e) => typeof e.id === "string" && typeof e.text === "string",
        ) &&
          (!r.citation || r.evidence.some((e) => e.id === r.citation)),
      );
    }
  }
  return pair;
}
export function stored() {
  const raw = localStorage.getItem(historyKey);
  if (!raw) return [];
  const list = JSON.parse(raw);
  check(Array.isArray(list) && list.length <= 5);
  return list;
}
export function keep(pair) {
  const list = [
    pair,
    ...stored().filter((x) => x.checksum !== pair.checksum),
  ].slice(0, 5);
  const text = JSON.stringify(list);
  if (text.length > limit)
    throw Error(
      "History exceeds the device limit. Export the pair or clear older snapshots.",
    );
  localStorage.setItem(historyKey, text);
}
export function archive({ $, on, btn, esc }, current) {
  function open(pair) {
    const { body: x } = pair;
    const output = $("past");
    output.innerHTML =
      "<h2>Read-only snapshot</h2><p>Historical results · no inference or workspace changes</p><pre></pre>" +
      btn("filePair", "Export pair") +
      btn("fileBase", "Export baseline") +
      btn("fileNext", "Export candidate");
    const { baseline: a, candidate: b } = x;
    output.querySelector("pre").textContent = [
      x.created,
      "Document hash " + x.documents,
      "Question hash " + x.questions,
      ...[a, b].map(
        (r, i) =>
          (i ? "Candidate" : "Baseline") +
          " · " +
          r.results.filter((c) => c.correct).length +
          "/" +
          r.results.length +
          " passed\n" +
          JSON.stringify(r.cfg) +
          "\n" +
          r.config,
      ),
    ].join("\n");
    for (const [i, c] of b.results.entries()) {
      const item = document.createElement("details");
      const title = document.createElement("summary");
      title.textContent = (c.correct ? "Pass" : "Fail") + " · " + c.question;
      item.append(title);
      const lines = document.createElement("pre");
      lines.textContent =
        "Expected · " +
        (c.refs.join(" / ") || "No answer") +
        "\n" +
        [a.results[i], c]
          .map(
            (r, j) =>
              (j ? "Candidate" : "Baseline") +
              " · " +
              (r.answer || "Abstained") +
              "\n" +
              (r.citation || "No citation") +
              " · " +
              (r.evidence.find((e) => e.id === r.citation)?.text || ""),
          )
          .join("\n");
      item.append(lines);
      output.append(item);
    }
    for (const [id, file, value] of [
      ["filePair", "pair", pair],
      ["fileBase", "baseline", a],
      ["fileNext", "candidate", b],
    ])
      on(id, () => download(file + ".json", JSON.stringify(value, null, 2)));
    output.focus();
  }
  function list() {
    const target = $("savedRuns");
    if (!target) return;
    try {
      const pairs = stored();
      target.innerHTML =
        pairs
          .map((p, i) => {
            on("past" + i, async () => open(await validate(p)));
            return btn("past" + i, "Open " + esc(p.body.created));
          })
          .join("") || "<p>No saved pairs on this device.</p>";
    } catch {
      target.textContent = "History unavailable. You can still import a file.";
    }
  }
  setTimeout(list, 0);
  on("clearRuns", () => {
    if (
      !confirm(
        "Permanently remove every saved run pair from this browser? Downloaded files and the active workspace will remain.",
      )
    )
      return;
    localStorage.removeItem(historyKey);
    $("past").replaceChildren();
    $("historyFile").value = "";
    list();
  });
  on("importRuns", async () => {
    const file = $("historyFile").files[0];
    if (!file || file.size > 16_000_000)
      throw Error("Choose a pair JSON under 16 MB.");
    const pair = await validate(JSON.parse(await file.text()));
    if ($("past")) open(pair);
  });
  if (current) {
    on("saveRuns", () => {
      if (
        !confirm(
          "Save questions, answers and retrieved passages unencrypted on this device? Avoid shared computers. Saving a sixth pair removes the oldest.",
        )
      )
        return;
      keep(current);
      list();
      $("msg").textContent = "Run pair saved on this device.";
    });
    on("pairJSON", () => download("pair.json", JSON.stringify(current)));
  }
  return (
    "<section><h2>Run history</h2><p>Save a comparison only when you choose. Up to five pairs and four million characters in this browser. Exports contain private evidence. Open a pair to inspect or export either run.</p>" +
    (current
      ? btn("saveRuns", "Save run pair") + btn("pairJSON", "Export pair JSON")
      : "") +
    '<div id="savedRuns"></div><label>Pair JSON<input id="historyFile" type="file" accept=".json"></label>' +
    btn("importRuns", "Open pair file") +
    btn("clearRuns", "Clear saved history") +
    '<div id="past" tabindex="-1"></div></section>'
  );
}
