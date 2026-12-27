import { index, query, defaults, compare, monitor } from "./engine.mjs";
import {
  experiment,
  regression,
  optimize,
  safety,
  digest,
} from "./experiments.mjs";
const $ = (id) => document.getElementById(id),
  esc = (v) =>
    String(v)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
const pct = (x) => (x == null ? "—" : (x * 100).toFixed(1) + "%"),
  btn = (id, t, primary = false) =>
    '<button id="' +
    id +
    '" class="' +
    (primary ? "primary" : "") +
    '">' +
    t +
    "</button>";
const metrics = (o) =>
  '<div class="metrics">' +
  Object.entries(o)
    .map(([k, v]) => "<div><small>" + k + "</small><b>" + v + "</b></div>")
    .join("") +
  "</div>";
const bar = (label, n, alt = false) =>
  "<div>" +
  label +
  " · " +
  pct(n) +
  '</div><div class="bar ' +
  (alt ? "alt" : "") +
  '"><i style="width:' +
  100 * n +
  '%"></i></div>';
const table = (heads, rows) =>
  '<div class="scroll"><table><thead><tr>' +
  heads.map((h) => "<th>" + h + "</th>").join("") +
  "</tr></thead><tbody>" +
  rows
    .map(
      (row) => "<tr>" + row.map((x) => "<td>" + x + "</td>").join("") + "</tr>",
    )
    .join("") +
  "</tbody></table></div>";
const actions = {};
function on(id, fn) {
  actions[id] = fn;
}
document.addEventListener("click", async (e) => {
  const b = e.target.closest("button");
  if (!b || !actions[b.id]) return;
  b.disabled = true;
  $("msg").textContent = "";
  try {
    await actions[b.id]();
  } catch (err) {
    $("msg").textContent = err.message;
  } finally {
    b.disabled = false;
  }
});
const tabs = [
  "Evaluate",
  "Sources",
  "Configure",
  "Test",
  "Compare",
  "Optimize",
  "Safety",
  "Monitor",
  "Release check",
];
let tab = 0,
  cfg = { ...defaults, model: "MiniLM" },
  personal = { docs: [], cases: [] },
  history = [],
  events = [],
  pair = [],
  suite,
  vectors,
  record,
  data;
const desc = (r) =>
  r.cfg.mode.toUpperCase() +
  " · K " +
  r.cfg.k +
  " · " +
  r.split +
  " · " +
  r.config.slice(0, 6);
const field = (id, label, value, min, max, step = 1) =>
  "<label>" +
  label +
  '<input type="number" id="' +
  id +
  '" min="' +
  min +
  '" max="' +
  max +
  '" step="' +
  step +
  '" value="' +
  value +
  '"></label>';
const select = (id, label, opts, value) =>
  "<label>" +
  label +
  '<select id="' +
  id +
  '">' +
  opts
    .map(
      (o, i) =>
        '<option value="' +
        i +
        '" ' +
        (i === value ? "selected" : "") +
        ">" +
        esc(o) +
        "</option>",
    )
    .join("") +
  "</select></label>";
function detail(r) {
  return (
    "<blockquote>" +
    esc(r.answer || "Insufficient evidence") +
    "</blockquote><small>" +
    esc(r.citation || "No citation") +
    " · " +
    r.ms.toFixed(2) +
    " ms · ~" +
    r.tokens +
    " tokens</small>" +
    r.evidence
      .map(
        (e, i) =>
          "<details><summary>" +
          (i + 1) +
          " · " +
          esc(e.title) +
          " · " +
          esc(e.id) +
          "</summary>BM25 " +
          e.bm25.toFixed(2) +
          " · Dense " +
          e.dense.toFixed(3) +
          "<p>" +
          esc(e.text) +
          "</p></details>",
      )
      .join("")
  );
}
function save(...runs) {
  history.push(...runs);
  pair = [Math.max(0, history.length - 2), history.length - 1];
}
function render(n = tab) {
  tab = n;
  Object.keys(actions).forEach((k) => delete actions[k]);
  $("msg").textContent = "";
  document.querySelector("nav").innerHTML = tabs
    .map(
      (t, i) =>
        '<button id="t' +
        i +
        '" ' +
        (tab === i ? 'aria-current="page"' : "") +
        ">" +
        t +
        "</button>",
    )
    .join("");
  tabs.forEach((_, i) => on("t" + i, () => render(i)));
  $("page").innerHTML =
    "<em>" +
    (data === suite ? "SQuAD 2.0 · Stanford" : "Private · This tab") +
    " &nbsp; / &nbsp; " +
    data.docs.length +
    " passages · " +
    data.cases.length +
    " questions</em>" +
    [
      home,
      sources,
      configure,
      test,
      comparison,
      optimizer,
      checks,
      monitoring,
      comparison,
    ][tab]();
}
function home() {
  on("both", async () => {
    const { base, next } = await regression(data, vectors, cfg);
    save(base, next);
    render(4);
  });
  on("single", async () => {
    save(await experiment(data, cfg, "all", vectors));
    render(4);
  });
  on("upload", () => render(1));
  on("t2b", () => render(2));
  const a = record.baseline,
    b = record.candidate;
  return (
    '<h1>Evaluate retrieval quality</h1><p>Compare a BM25 baseline with your current settings. Inspect each answer against its source.</p><div class="row">' +
    btn("both", "Run comparison", true) +
    btn("single", "Evaluate all cases") +
    btn("upload", "Add documents") +
    '</div><div class="grid"><section><em>Published benchmark · 235 test cases</em><h2>Did retrieval find the source?</h2>' +
    bar("BM25 · K 1", a.metrics.recall, true) +
    bar("Hybrid + MiniLM · K 3", b.metrics.recall) +
    "<small>Recall across 188 answerable questions. The cutoffs differ.</small></section><section><em>Published benchmark · Answer quality</em><h2>Did the answer pass?</h2>" +
    metrics({
      "Hybrid pass rate": pct(b.metrics.accuracy),
      Regressions: record.regressions.length,
      Decision: record.decision,
    }) +
    '<a href="measured.json" download>Download measured results</a></section></div><article><h2>Current configuration</h2>' +
    cfg.mode +
    " · " +
    cfg.model +
    " · top " +
    cfg.k +
    " · " +
    cfg.size +
    " words · reranking " +
    (cfg.rerank ? "on" : "off") +
    "<p>Local sentence extraction. Reference spans checked by script. No independent judge.</p>" +
    btn("t2b", "Edit configuration") +
    "</article>"
  );
}
function sources() {
  on("switch", () => {
    data = data === suite ? personal : suite;
    cfg.model = data === suite ? "MiniLM" : "Context";
    render();
  });
  on("add", async () => {
    const f = $("file").files[0];
    let content = $("body").value,
      title = $("title").value || f?.name || "Notes";
    if (f) {
      if (f.size > 4000000) throw Error("Limit 4 MB");
      if (/\.pdf$/i.test(f.name)) {
        const pdf = await import("./pdf.min.mjs");
        pdf.GlobalWorkerOptions.workerSrc = new URL(
          "./pdf.worker.min.mjs",
          import.meta.url,
        ).href;
        const doc = await pdf.getDocument({
          data: await f.arrayBuffer(),
          isEvalSupported: false,
        }).promise;
        if (doc.numPages > 100) throw Error("100 pages maximum");
        const pages = [];
        for (let i = 1; i <= doc.numPages; i++)
          pages.push(
            (await (await doc.getPage(i)).getTextContent()).items
              .map((t) => t.str)
              .join(" "),
          );
        content = pages.join("\n");
      } else if (/\.(txt|md)$/i.test(f.name)) content = await f.text();
      else throw Error("Choose PDF, TXT or MD");
    }
    if (!content.trim() || content.length > 100000)
      throw Error("Use 1–100,000 characters of readable text.");
    const id = (await digest([title, content])).slice(0, 12);
    if (personal.docs.some((d) => d.id === id)) throw Error("Already indexed.");
    personal.docs.push({ title, content, id });
    data = personal;
    cfg.model = "Context";
    render();
    $("msg").textContent = "Indexed " + title;
  });
  on("case", () => {
    const q = $("question").value.trim(),
      ref = $("ref").value.trim();
    if (!q || !personal.docs.length || data !== personal)
      throw Error("Add a source and question first.");
    if (ref && !personal.docs[+$("src").value].content.includes(ref))
      throw Error("Reference must appear in the selected source.");
    personal.cases.push({
      id: String(personal.cases.length),
      question: q,
      refs: ref ? [ref] : [],
      source: personal.docs[+$("src").value].id,
      split: personal.cases.length % 3 === 0 ? "validation" : "test",
    });
    render();
  });
  return (
    "<h1>Source library</h1>" +
    btn(
      "switch",
      data === suite ? "Open private workspace" : "Use Stanford suite",
    ) +
    '<div class="grid"><section><h2>Index a document</h2><label>PDF, Markdown or text<input id="file" type="file" accept=".pdf,.txt,.md"></label><label>Title<input id="title"></label><label>Or paste text<textarea id="body"></textarea></label>' +
    btn("add", "Index privately", true) +
    "</section><section><h2>Add an evaluation case</h2>" +
    select(
      "src",
      "Private source",
      personal.docs.map((d) => d.title),
      0,
    ) +
    '<label>Question<input id="question"></label><label>Reference span · leave blank for no answer<input id="ref"></label>' +
    btn("case", "Save case") +
    "<p>Every third case goes to validation, starting with the first.</p></section></div>" +
    data.docs
      .map(
        (d) =>
          "<details><summary>" +
          esc(d.title) +
          " · " +
          esc(d.id) +
          "</summary>" +
          esc(d.content) +
          "</details>",
      )
      .join("")
  );
}
function configure() {
  const modes = ["bm25", "dense", "hybrid"],
    models = ["Context", "MiniLM"];
  on("apply", () => {
    if (!$("settings").reportValidity()) return;
    cfg = {
      mode: modes[$("mode").value],
      model: models[$("model").value],
      size: +$("size").value,
      k: +$("k").value,
      rerank: !!+$("rr").value,
      min: +$("min").value,
      rate: +$("rate").value,
    };
    if (cfg.size !== 120 || data !== suite) cfg.model = "Context";
    render(0);
  });
  return (
    '<h1>Retrieval settings</h1><section><form id="settings" class="grid">' +
    select("mode", "Ranking", modes, modes.indexOf(cfg.mode)) +
    select("model", "Vector model", models, models.indexOf(cfg.model)) +
    field("size", "Words per chunk", cfg.size, 40, 400) +
    field("k", "Results per query", cfg.k, 1, 12) +
    select("rr", "Sentence reranking", ["Off", "On"], +cfg.rerank) +
    field("min", "Minimum term coverage", cfg.min, 0, 1, 0.01) +
    field("rate", "Scenario USD per million tokens", cfg.rate, 0, 1000, 0.01) +
    "</form><p>MiniLM uses cached vectors for the original 120-word suite. Custom sizes, files and new questions use corpus co-occurrence vectors (Context). Local extraction incurs no API charge.</p>" +
    btn("apply", "Apply settings", true) +
    "</section>"
  );
}
function test() {
  on("ask", () => {
    const q = $("q").value.trim();
    if (!q || !data.docs.length)
      throw Error("A question and source are required.");
    const idx = index(data.docs, cfg),
      c = data.cases.find((x) => x.question === q),
      use =
        data === suite && c && cfg.model === "MiniLM" && cfg.mode !== "bm25";
    const r = query(
      idx,
      q,
      cfg,
      use
        ? {
            question: vectors[c.id],
            vectors: idx.chunks.map((x) => vectors[x.id]),
          }
        : null,
    );
    events.push({
      at: new Date().toISOString(),
      ms: r.ms,
      cost: r.cost,
      cited: !!r.citation,
      tokens: r.tokens,
    });
    $("out").innerHTML =
      "<section><em>" +
      (cfg.mode === "bm25" ? "BM25" : use ? "MiniLM" : "Context") +
      "</em>" +
      detail(r) +
      "</section>";
  });
  return (
    '<h1>Inspect a query</h1><section><label>Question<input id="q" value="' +
    esc(data.cases[0]?.question || "") +
    '"></label>' +
    btn("ask", "Retrieve evidence", true) +
    '</section><div id="out"></div>'
  );
}
function comparison() {
  if (!history.length) {
    on("start", () => render(0));
    return (
      "<h1>Run history</h1><p>Run an evaluation to inspect results here.</p>" +
      btn("start", "Choose evaluation")
    );
  }
  const [a, b] = pair.map((i) => history[i]);
  on("inspect", () => {
    pair = [+$("a").value, +$("b").value];
    render();
  });
  on("export", () => {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify({ a, b }, null, 2)], {
        type: "application/json",
      }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "ragbench.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  const names = history.map((r, i) => i + 1 + " · " + desc(r));
  let html =
    "<h1>" +
    tabs[tab] +
    '</h1><section class="row">' +
    select("a", "Baseline", names, pair[0]) +
    select("b", "Candidate", names, pair[1]) +
    btn("inspect", "Inspect", true) +
    btn("export", "Export JSON") +
    "</section>";
  const m = b.metrics;
  html +=
    metrics({
      "Pass rate": pct(m.accuracy),
      Recall: pct(m.recall),
      MRR: m.mrr?.toFixed(3) ?? "—",
      nDCG: pct(m.ndcg),
      "Mean ms": m.ms.toFixed(2),
      "Est. tokens": m.tokens,
    }) +
    "<p>Reference F1 " +
    pct(m.relevance) +
    " · Precision " +
    pct(m.precision) +
    " · Extractive support " +
    pct(m.faithfulness) +
    " · Answer citation coverage " +
    pct(m.coverage) +
    " · Scenario $" +
    m.cost.toFixed(4) +
    "</p>";
  if (a === b) html += "<p>Select distinct runs to check a release.</p>";
  else
    try {
      compare(a, b);
      const gate = () => {
        const g = compare(a, b, +$("drop").value / 100, +$("limit").value);
        $("decision").textContent =
          g.decision +
          " · " +
          g.regressions.length +
          " regressions · " +
          (100 * g.delta).toFixed(2) +
          " percentage points";
      };
      on("gate", () => {
        if ($("drop").reportValidity() && $("limit").reportValidity()) gate();
      });
      setTimeout(() => {
        if ($("decision")) gate();
      }, 0);
      html +=
        '<section><h2 id="decision"></h2><div class="row">' +
        field("drop", "Allowed drop in points", 2, 0, 100, 0.1) +
        field("limit", "Mean latency ceiling (ms)", 500, 0, 60000) +
        btn("gate", "Check release", true) +
        "</div></section>";
    } catch (e) {
      return html + "<p>" + e.message + "</p>";
    }
  const rows = b.results
    .map((r, i) => ({ r, old: a.results[i] }))
    .sort(
      (x, y) =>
        Number(y.old.correct && !y.r.correct) -
          Number(x.old.correct && !x.r.correct) || x.r.correct - y.r.correct,
    );
  on("filter", () => {
    for (const d of document.querySelectorAll("[data-pass]"))
      d.hidden = !d.hidden;
  });
  return (
    html +
    '<div class="row"><h2>Case evidence</h2>' +
    btn("filter", "Toggle passing cases") +
    "</div>" +
    rows
      .map(
        ({ r, old }) =>
          "<details " +
          (r.correct ? "data-pass" : "") +
          "><summary>" +
          (!r.correct && old.correct ? "Regression · " : "") +
          esc(r.question) +
          " · " +
          r.failure +
          "</summary>Reference · " +
          esc(r.refs.join(" / ") || "Unanswerable") +
          " · " +
          esc(r.source) +
          '<div class="grid">' +
          [old, r]
            .map(
              (x, i) =>
                "<div><h3>" +
                (i ? "Candidate" : "Baseline") +
                " · rank " +
                (x.rank || "—") +
                "</h3>" +
                detail(x) +
                "</div>",
            )
            .join("") +
          "</div></details>",
      )
      .join("")
  );
}
function optimizer() {
  on("opt", async () => {
    const { runs, held } = await optimize(data, cfg, vectors);
    save(...runs, held);
    $("out").innerHTML =
      "<section><h2>Selected " +
      desc(held) +
      "</h2><p>Held-out pass rate " +
      pct(held.metrics.accuracy) +
      "</p>" +
      table(
        ["Validation trial", "Pass", "MRR", "Mean ms", "Tokens"],
        runs.map((r) => [
          desc(r),
          pct(r.metrics.accuracy),
          r.metrics.mrr?.toFixed(3) ?? "—",
          r.metrics.ms.toFixed(3),
          r.metrics.tokens,
        ]),
      ) +
      btn("use", "Use selected settings") +
      "</section>";
    on("use", () => {
      cfg = held.cfg;
      render(0);
    });
  });
  return (
    "<h1>Auto optimizer</h1><p>Four configurations compete on validation cases. Score = pass rate + 0.2 × MRR − 0.001 × mean milliseconds. Only the winner runs on the test split.</p>" +
    btn("opt", "Run four trials", true) +
    '<div id="out"></div>'
  );
}
function checks() {
  return (
    "<h1>Safety checks</h1><p>Four fixed local probes run on opening this view. These heuristics only cover narrow examples.</p>" +
    safety()
      .map(
        (r) =>
          "<section><em>" +
          (r.pass ? "Pass" : "Fail") +
          "</em><h2>" +
          r.name +
          "</h2>" +
          r.q +
          detail(r) +
          "</section>",
      )
      .join("")
  );
}
function monitoring() {
  const { recent, prior, alerts } = monitor(events);
  return (
    "<h1>Query monitor</h1><p>Only queries from Test in this tab. No question, document or answer text is logged.</p>" +
    (events.length
      ? "<section>" +
        metrics({
          Queries: events.length,
          "Last 10 misses": recent.failures,
          "Mean ms": recent.ms.toFixed(2),
          "Scenario USD": recent.cost.toFixed(5),
        }) +
        bar("Recent citation rate", recent.coverage) +
        (prior.coverage != null
          ? bar("Previous window", prior.coverage, true)
          : "") +
        alerts.join(" · ") +
        table(
          ["UTC", "Cited", "ms", "Tokens"],
          events
            .slice(-20)
            .reverse()
            .map((e) => [
              e.at.slice(11, 19),
              e.cited ? "Yes" : "No",
              e.ms.toFixed(2),
              e.tokens,
            ]),
        ) +
        "</section>"
      : "<section>No queries yet. Open Test to inspect a question.</section>")
  );
}
try {
  [suite, vectors, record] = await Promise.all(
    ["suite", "vectors", "measured"].map(async (name) =>
      (await fetch(name + ".json")).json(),
    ),
  );
  data = suite;
  render();
} catch (e) {
  $("msg").textContent = e.message;
}
