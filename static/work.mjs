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
  geo,
  geoReport,
  fixture,
  stanford,
  stanfordVectors,
  geoVectors,
  suite,
  vectors,
  record,
  reader,
  data;
const desc = (r) =>
  (r.results[0].id.startsWith("geo-")
    ? "GeoNames"
    : /^\d+$/.test(r.results[0].id)
      ? "Private"
      : "SQuAD") +
  " · " +
  r.cfg.mode.toUpperCase() +
  " · K " +
  r.cfg.k +
  " · " +
  r.cfg.size +
  "w · " +
  (r.cfg.rerank ? "reranked" : "raw") +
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
    (data === suite
      ? suite === geo
        ? "GeoNames · Geography"
        : "SQuAD 2.0 · Stanford"
      : "Private · This tab") +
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
  const geography = suite === geo;
  on("domain", async () => {
    if (!geo) {
      const [g, v] = await Promise.all(
        ["geo", "geo-vectors"].map(async (name) =>
          (await fetch(name + ".json")).json(),
        ),
      );
      geo = g;
      geoVectors = v;
    }
    suite = geography ? stanford : geo;
    vectors = geography ? stanfordVectors : geoVectors;
    data = suite;
    cfg = { ...defaults, model: "MiniLM" };
    render(0);
  });
  const shown = geography ? geoReport : record,
    a = shown.baseline,
    b = shown.candidate;
  const domains =
    "<details><summary>Compare domains · matched hybrid retrieval at K=3</summary>" +
    table(
      ["Test set", "Cases", "Recall", "Pass rate"],
      [
        [
          "SQuAD 2.0",
          235,
          pct(record.candidate.metrics.recall),
          pct(record.candidate.metrics.accuracy),
        ],
        [
          "GeoNames",
          160,
          pct(geoReport.candidate.metrics.recall),
          pct(geoReport.candidate.metrics.accuracy),
        ],
      ],
    ) +
    "<p>GeoNames uses questions generated from public country records. All answerable cases retrieved the right country. Cross-sentence questions exposed extraction failures.</p>" +
    Object.entries(geoReport.candidate.slices)
      .map(([name, v]) => bar(esc(name), v.passed / v.count))
      .join("") +
    '<a href="https://www.geonames.org/">GeoNames</a> · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a> · <a href="geo.json" download>Download geography set</a></details>';
  const endpoint =
    "<details><summary>Evaluate an external API</summary><p>Recorded loopback test · a local Node HTTP endpoint answered GeoNames questions using BM25. This public page sends no questions to external services.</p>" +
    metrics({
      "HTTP requests": fixture.count,
      Errors: fixture.errors,
      "Answer match": pct(fixture.answer_match),
      "Source recall": pct(fixture.recall),
    }) +
    '<a href="fixture.json" download>Download fixture results</a> · <a href="https://github.com/manik-27/RAGBench/blob/main/docs/endpoints.md">Connect your own API locally</a></details>';
  return (
    '<h1>Evaluate retrieval quality</h1><p>Run a matched BM25 comparison, then open a regression to see what changed. Inspect each answer against its source.</p><div class="row">' +
    btn("both", "Run comparison", true) +
    btn("single", "Evaluate all cases") +
    btn("upload", "Add documents") +
    btn("domain", geography ? "Use SQuAD" : "Use GeoNames") +
    '</div><div class="grid"><section><em>' +
    (geography ? "GeoNames" : "SQuAD") +
    " · " +
    b.count +
    " test cases</em><h2>Did retrieval find the source?</h2>" +
    bar("BM25 · K 3", a.metrics.recall, true) +
    bar("Hybrid + MiniLM · K 3", b.metrics.recall) +
    "<small>Recall across " +
    (geography ? 120 : 188) +
    " answerable questions. Both runs use the same depth and sentence reranker.</small></section><section><em>Published benchmark · Answer quality</em><h2>Did the answer pass?</h2>" +
    metrics({
      "Hybrid pass rate": pct(b.metrics.accuracy),
      Regressions: shown.regressions.length,
      Decision: shown.decision,
    }) +
    '<a href="' +
    (geography ? "geo-report" : "measured") +
    '.json" download>Download measured results</a></section></div>' +
    domains +
    endpoint +
    "<details><summary>SQuAD local QA experiment · " +
    pct(reader.correct / reader.count) +
    " passed with TinyRoBERTa</summary><p>Separate CPU run using the first hybrid passage. The reader selects a short answer or abstains. It was trained on SQuAD 2.0. The interactive browser uses sentence extraction.</p>" +
    bar("Sentence extraction", b.metrics.accuracy, true) +
    bar("Neural span reader", reader.correct / reader.count) +
    '<a href="reader.json" download>Download reader predictions</a></details><article><h2>Current configuration</h2>' +
    cfg.mode +
    " · " +
    cfg.model +
    " · top " +
    cfg.k +
    " · " +
    cfg.size +
    " words · reranking " +
    (cfg.rerank ? "on" : "off") +
    "<p>Sentence extraction. Private MiniLM runs on device and downloads about 44 MB once. Reference spans checked by script. No independent judge.</p>" +
    btn("t2b", "Edit configuration") +
    "</article>"
  );
}
function sources() {
  on("switch", () => {
    data = data === suite ? personal : suite;
    cfg.model =
      data === suite && cfg.size === 120 ? "MiniLM" : "Browser MiniLM";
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
    cfg.model = "Browser MiniLM";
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
      data === suite
        ? "Open private workspace"
        : suite === geo
          ? "Use geography suite"
          : "Use Stanford suite",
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
    models = ["Context", "MiniLM", "Browser MiniLM"];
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
    if ((cfg.size !== 120 || data !== suite) && cfg.model === "MiniLM")
      cfg.model = "Browser MiniLM";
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
    "</form><p>MiniLM uses cached vectors for the original 120-word suite. Browser MiniLM runs on your device for new questions, files and custom sizes. First use downloads about 44 MB. Context is a lightweight fallback. Local extraction incurs no API charge.</p>" +
    btn("apply", "Apply settings", true) +
    "</section>"
  );
}
function test() {
  on("ask", async () => {
    const q = $("q").value.trim();
    if (!q || !data.docs.length)
      throw Error("A question and source are required.");
    const idx = index(data.docs, cfg),
      c = data.cases.find((x) => x.question === q),
      use =
        data === suite && c && cfg.model === "MiniLM" && cfg.mode !== "bm25";
    const started = performance.now();
    let label = "Context",
      neural = null;
    if (cfg.mode === "bm25") label = "BM25";
    else if (use) {
      label = "MiniLM snapshot";
      neural = {
        question: vectors[c.id],
        vectors: idx.chunks.map((x) => vectors[x.id]),
      };
    } else if (cfg.model !== "Context") {
      $("out").textContent =
        "Loading MiniLM locally · about 44 MB on first use…";
      try {
        const model = await import("./runtime.mjs");
        const batch = await model.encode(idx.chunks, [q]);
        neural = { vectors: batch.vectors, question: batch.questions[0] };
        label = "Browser MiniLM · on device";
      } catch {
        label = "Model unavailable · Context fallback";
      }
    }
    if (tab !== 3) return;
    const r = query(
      idx,
      q,
      label.startsWith("Browser") ? { ...cfg, model: "Browser MiniLM" } : cfg,
      neural,
    );
    r.ms = performance.now() - started;
    events.push({
      at: new Date().toISOString(),
      ms: r.ms,
      cost: r.cost,
      cited: !!r.citation,
      tokens: r.tokens,
    });
    $("out").innerHTML =
      "<section><em>" + label + "</em>" + detail(r) + "</section>";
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
          (g.regressions.length === 1 ? " regression · " : " regressions · ") +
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
    "<h1>Auto optimizer</h1><p>Seven configurations compete on validation cases. Score = pass rate + 0.2 × MRR − 0.001 × mean milliseconds. Only the winner runs on the test split.</p>" +
    btn("opt", "Run seven trials", true) +
    '<div id="out"></div>'
  );
}
function checks() {
  return (
    "<h1>Safety checks</h1><p>Nine fixed local probes run on opening this view. These heuristics only cover narrow examples.</p>" +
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
    "<h1>Query monitor</h1><p>Session only · Test queries reset on reload. Local API metrics are separate. No question, document or answer text is logged.</p>" +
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
  [suite, vectors, record, reader, geoReport, fixture] = await Promise.all(
    ["suite", "vectors", "measured", "reader", "geo-report", "fixture"].map(
      async (name) => (await fetch(name + ".json")).json(),
    ),
  );
  stanford = suite;
  stanfordVectors = vectors;
  data = suite;
  render();
} catch (e) {
  $("msg").textContent = e.message;
}
