import { lab } from "./lab.mjs";
import {
  summarize,
  breakdown,
  outcome,
  changedIndex,
  stages,
} from "./insights.mjs";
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
  if (b?.closest(".hint")) {
    b.closest(".hint").classList.remove("closed");
    b.focus();
  }
  if (!b || !actions[b.id] || b.hasAttribute("aria-busy")) return;
  const action = actions[b.id];
  const busy = [
    "tour",
    "both",
    "single",
    "opt",
    "domain",
    "ask",
    "add",
  ].includes(b.id);
  if (busy) {
    document.querySelector("nav").inert = true;
    $("page").inert = true;
    $("msg").textContent = "Working locally · " + b.textContent + "…";
    await new Promise((resolve) => setTimeout(resolve, 30));
  }
  b.setAttribute("aria-busy", "true");
  if (!busy) $("msg").textContent = "";
  try {
    await action();
    if ($("msg").textContent.startsWith("Working locally"))
      $("msg").textContent = "";
    if (
      !busy &&
      !b.isConnected &&
      !document.activeElement.closest("main,nav")
    ) {
      const heading = document.querySelector("h1");
      if (heading) {
        heading.tabIndex = -1;
        heading.focus({ preventScroll: true });
        window.scrollTo(0, 0);
      }
    }
  } catch (err) {
    $("msg").textContent = err.message;
  } finally {
    b.removeAttribute("aria-busy");
    if (busy) {
      document.querySelector("nav").inert = false;
      $("page").inert = false;
      if ($("reveal")) focusAt($("reveal"));
      else if (!b.isConnected) {
        const head = document.querySelector("h1");
        head.tabIndex = -1;
        head.focus({ preventScroll: true });
        window.scrollTo(0, 0);
      } else b.focus({ preventScroll: true });
    }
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
  "Agent Lab",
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
          "<details " +
          (e.id === r.citation ? "data-cited" : "") +
          "><summary>" +
          (e.id === r.citation ? "Cited passage · " : "") +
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
  if (n !== 4 || tab === 4) guiding = false;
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
  $("t" + n).scrollIntoView({ block: "nearest", inline: "nearest" });
  $("page").innerHTML =
    "<em>" +
    ([4, 8].includes(tab) && history.length
      ? "Candidate · " + esc(desc(history[pair[1]]))
      : (data === suite
          ? suite === geo
            ? "GeoNames · Geography"
            : "SQuAD 2.0 · Stanford"
          : "Private · This tab") +
        " &nbsp; / &nbsp; " +
        data.docs.length +
        " passages · " +
        data.cases.length +
        " questions") +
    "</em>" +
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
      () => lab({ $, esc, table, metrics, select, btn, on }),
    ][tab]();
}
let guiding = false,
  dismissed = false;
try {
  dismissed = localStorage.getItem("ragbench.guide.v1") === "done";
} catch {}
function dismiss() {
  guiding = false;
  dismissed = true;
  try {
    localStorage.setItem("ragbench.guide.v1", "done");
  } catch {}
}
function focusAt(el) {
  el.focus({ preventScroll: true });
  el.scrollIntoView({ block: "start" });
}
function intro() {
  on("skip", () => {
    dismiss();
    render();
    ($("both") || $("upload")).focus();
  });
  on("tour", async () => {
    const { base, next } = await regression(stanford, stanfordVectors);
    save(base, next);
    guiding = true;
    render(4);
  });
  return dismissed
    ? btn("tour", "Replay guide")
    : '<aside class="guide"><div><em>Quick guide · 1 of 3 · Under 2 min</em>Compare SQuAD runs, inspect a changed answer and export the evidence.</div>' +
        btn("tour", "Start guide") +
        btn("skip", "Skip") +
        "</aside>";
}
function walkthrough(a, b) {
  if (!guiding) return "";
  const i = changedIndex(a, b);
  on("leave", () => {
    dismiss();
    render();
    $("export").focus();
  });
  on("exitGuide", actions.leave);
  if (i < 0)
    return (
      '<aside class="guide">No changed answers with two citations.' +
      btn("leave", "Close guide") +
      "</aside>"
    );
  on("reveal", () => {
    showCases();
    const entry = $("case" + i);
    entry.open = true;
    entry.querySelectorAll("[data-cited]").forEach((d) => (d.open = true));
    $("guide").remove();
    entry.querySelector(".finish").hidden = false;
    focusAt(entry.querySelector("summary"));
  });
  on("finish", () => {
    actions.export();
    dismiss();
    const done = $("finish").parentElement;
    done.tabIndex = -1;
    done.innerHTML =
      '<span role="status">Guide complete · JSON export requested. Both runs include source passages.</span>';
    done.focus({ preventScroll: true });
  });
  return (
    '<aside class="guide" id="guide"><div><em>Quick guide · 2 of 3</em>BM25 and hybrid retrieval chose different sentences. Follow the citations.</div>' +
    btn("reveal", "Inspect changed answer", true) +
    btn("exitGuide", "Skip") +
    "</aside>"
  );
}
function pipeline(config, docs, count) {
  const steps = stages(config, docs, count);
  steps.forEach(([, , text], i) =>
    on("stage" + i, () => {
      document
        .querySelectorAll(".flow button")
        .forEach((b, j) => b.setAttribute("aria-pressed", i === j));
      $("explain").textContent = text;
      const sample = docs[0];
      $("preview").textContent =
        sample && i < 2
          ? sample.title +
            " · " +
            sample.id +
            (i ? "#0" : "") +
            " — " +
            (i
              ? sample.content
                  .trim()
                  .split(/\s+/)
                  .slice(0, config.size)
                  .join(" ")
              : sample.content.slice(0, 180) +
                (sample.content.length > 180 ? "…" : ""))
          : "";
    }),
  );
  return (
    '<article class="pipeline"><em>Current configuration · Select a stage</em><div class="flow">' +
    steps
      .map(
        ([name, value], i) =>
          '<button id="stage' +
          i +
          '" aria-pressed="' +
          (i === 3) +
          '"><small>0' +
          (i + 1) +
          " · " +
          name +
          "</small>" +
          esc(value) +
          "</button>",
      )
      .join("") +
    '</div><p id="explain" aria-live="polite">' +
    steps[3][2] +
    '</p><blockquote id="preview"></blockquote>' +
    btn("t2b", "Edit configuration") +
    "</article>"
  );
}
function showCases(group = "All") {
  let visible = 0;
  for (const el of document.querySelectorAll("[data-outcome]")) {
    el.hidden =
      group !== "All" &&
      group !== el.dataset.outcome &&
      !(group === "Failures" && el.dataset.pass === undefined);
    if (!el.hidden) visible++;
  }
  $("subset").textContent =
    group + " · " + visible + (visible === 1 ? " case" : " cases");
  $("filter").setAttribute("aria-pressed", group === "Failures");
  document
    .querySelectorAll(".segment")
    .forEach((b) => b.setAttribute("aria-pressed", b.dataset.group === group));
}
function hint(name, text) {
  return (
    '<span class="hint"><button aria-label="Explain ' +
    name +
    '" aria-describedby="tip' +
    name +
    '">?</button><span role="tooltip" id="tip' +
    name +
    '">' +
    text +
    "</span></span>"
  );
}
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && e.target.closest(".hint")) {
    e.target.closest(".hint").classList.add("closed");
  }
});
document.addEventListener("focusin", (e) =>
  e.target.closest(".hint")?.classList.remove("closed"),
);
document.addEventListener("pointerover", (e) =>
  e.target.closest(".hint")?.classList.remove("closed"),
);
function charts(a, b) {
  const stats = [summarize(a), summarize(b)];
  const groups = Object.entries(breakdown(a, b));
  const views = ["Accuracy", "Search latency", "Regressions"];
  function draw(n) {
    if (n === 2)
      return (
        '<p>Pass → fail counts as a regression. Choose a group to inspect its cases.</p><div class="segments">' +
        groups
          .map(
            ([name, num], i) =>
              '<button aria-pressed="false" class="segment" data-group="' +
              name +
              '" id="group' +
              i +
              '">' +
              name +
              " · " +
              num +
              '<span class="bar"><i style="width:' +
              (100 * num) / b.results.length +
              '%"></i></span></button>',
          )
          .join("") +
        "</div>"
      );
    const items =
      n === 0
        ? [
            ["Answer pass", "passed", "total"],
            ["Source recall", "found", "eligible"],
          ]
        : [
            ["Mean", "mean"],
            ["95th percentile", "p95"],
          ];
    const max =
      n === 0
        ? 1
        : Math.max(
            0.001,
            ...stats.map((x) => x.p95),
            ...stats.map((x) => x.mean),
          );
    return (
      "<p>" +
      (n === 0
        ? "Answers include abstentions. Recall counts only questions with a reference answer."
        : "Search only · scoring, ranking and optional reranking. Excludes indexing, query encoding and final extraction. Browser timer precision varies.") +
      '</p><div class="grid">' +
      items
        .map(
          ([title, key, den]) =>
            "<div><h3>" +
            title +
            "</h3>" +
            stats
              .map((s, i) => {
                const value = den ? (s[den] ? s[key] / s[den] : null) : s[key];
                const label = den
                  ? value === null
                    ? "No answerable cases"
                    : s[key] + "/" + s[den] + " · " + pct(value)
                  : value.toFixed(3) + " ms";
                return (
                  '<div class="reading"><span>' +
                  (i ? "Candidate" : "Baseline") +
                  (key === "found" ? " @" + [a, b][i].cfg.k : "") +
                  "</span><b>" +
                  label +
                  '</b></div><div class="bar ' +
                  (i ? "" : "alt") +
                  '"><i style="width:' +
                  (100 * value) / max +
                  '%"></i></div>'
                );
              })
              .join("") +
            "</div>",
        )
        .join("") +
      "</div>"
    );
  }
  groups.forEach(([name], i) =>
    on("group" + i, () => {
      showCases(
        $("group" + i).getAttribute("aria-pressed") === "true" ? "All" : name,
      );
      focusAt($("subset"));
    }),
  );
  views.forEach((_, i) =>
    on("view" + i, () => {
      $("plot").innerHTML = draw(i);
      views.forEach((_, j) =>
        $("view" + j).setAttribute("aria-pressed", i === j),
      );
      showCases();
    }),
  );
  return (
    '<section class="charts"><div class="row"><h2>Run comparison</h2><div class="choices">' +
    views
      .map(
        (t, i) =>
          '<button id="view' +
          i +
          '" aria-pressed="' +
          (i === 0) +
          '">' +
          t +
          "</button>",
      )
      .join("") +
    '</div></div><div id="plot" aria-live="polite">' +
    draw(0) +
    "</div><small>These runs use your selected baseline. CI compares against frozen hybrid results.</small></section>"
  );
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
  on("openLab", () => render(9));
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
  const eligible = shown.cases.filter((c) => c.rank != null);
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
    "<details><summary><span>Evaluate an external API</span> · Recorded local fixture</summary><p>Recorded loopback test · a local Node HTTP endpoint answered GeoNames questions using BM25. This public page sends no questions to external services.</p>" +
    metrics({
      "HTTP requests": fixture.count,
      Errors: fixture.errors,
      "Answer match": pct(fixture.answer_match),
      "Source recall": pct(fixture.recall),
    }) +
    '<a href="fixture.json" download>Download fixture results</a> · <a href="https://github.com/manik-27/RAGBench/blob/main/docs/endpoints.md">Connect your own API locally</a></details>';
  return (
    "<h1>Evaluate retrieval quality</h1>" +
    (dismissed ? "" : intro()) +
    '<p>Run a matched BM25 comparison, then open a regression to see what changed. Inspect each answer against its source.</p><div class="row">' +
    (data.cases.some((c) => c.split === "test")
      ? btn("both", "Run comparison", true)
      : "<p>Add a test case in Sources to compare runs.</p>") +
    (data.cases.length ? btn("single", "Evaluate all cases") : "") +
    btn("upload", "Add documents") +
    btn("domain", geography ? "Use SQuAD" : "Use GeoNames") +
    btn("openLab", "Explore Agent Lab") +
    (dismissed ? intro() : "") +
    '</div><div class="grid"><section><em>' +
    (geography ? "GeoNames" : "SQuAD") +
    " · " +
    b.count +
    " test cases</em><h2>Did retrieval find the source?</h2>" +
    bar("BM25 · K 3", a.metrics.recall, true) +
    bar("Hybrid + MiniLM · K 3", b.metrics.recall) +
    "<small>" +
    eligible.filter((c) => c.rank > 0).length +
    "/" +
    eligible.length +
    " sources found by hybrid retrieval across answerable questions. Both runs use the same depth and sentence reranker.</small></section><section><em>Published benchmark · Answer quality</em><h2>Did the answer pass?</h2>" +
    metrics({
      ["Hybrid · " +
      shown.cases.filter((c) => c.failure === "pass").length +
      "/" +
      b.count]: pct(b.metrics.accuracy),
      Regressions: shown.regressions.length,
      Decision: shown.decision,
    }) +
    '<a href="' +
    (geography ? "geo-report" : "measured") +
    '.json" download>Download measured results</a></section></div>' +
    pipeline(cfg, data.docs, data.cases.length) +
    domains +
    endpoint +
    "<details><summary>SQuAD local QA experiment · " +
    pct(reader.correct / reader.count) +
    " passed with TinyRoBERTa</summary><p>Separate CPU run using the first hybrid passage. The reader selects a short answer or abstains. It was trained on SQuAD 2.0. The interactive browser uses sentence extraction.</p>" +
    bar("Sentence extraction", record.candidate.metrics.accuracy, true) +
    bar("Neural span reader", reader.correct / reader.count) +
    '<a href="reader.json" download>Download reader predictions</a></details>'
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
    guiding = false;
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
    "</h1>" +
    walkthrough(a, b) +
    '<section class="row">' +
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
      ["MRR " +
      hint(
        "MRR",
        "Mean reciprocal rank of the expected source across answerable questions. A miss contributes zero.",
      )]: m.mrr?.toFixed(3) ?? "—",
      ["nDCG " +
      hint(
        "nDCG",
        "Discounted gain for the first matching source. Lower ranks earn less credit.",
      )]: pct(m.ndcg),
      "Query ms": m.ms.toFixed(2),
      "Est. tokens": m.tokens,
    }) +
    "<p>Candidate · Query time includes extraction. Reference F1 " +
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
      html += charts(a, b);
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
    .map((r, i) => ({ r, old: a.results[i], i }))
    .sort(
      (x, y) =>
        Number(y.old.correct && !y.r.correct) -
          Number(x.old.correct && !x.r.correct) || x.r.correct - y.r.correct,
    );
  on("filter", () =>
    showCases(
      $("filter").getAttribute("aria-pressed") === "true" ? "All" : "Failures",
    ),
  );
  on("reset", () => {
    showCases();
    document
      .querySelectorAll("[data-outcome] details, [data-outcome]")
      .forEach((d) => (d.open = false));
  });
  const tourIndex = guiding ? changedIndex(a, b) : -1;
  return (
    html +
    '<div class="row"><h2>Case evidence</h2>' +
    '<span id="subset" tabindex="-1" role="status">All · ' +
    rows.length +
    ' cases</span><button id="filter" aria-pressed="false">Failures only</button>' +
    btn("reset", "Reset cases") +
    "</div>" +
    rows
      .map(
        ({ r, old, i }) =>
          '<details id="case' +
          i +
          '" data-outcome="' +
          outcome(old, r) +
          '" ' +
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
          "</div>" +
          (i === tourIndex
            ? '<aside class="guide finish" hidden><div><em>Quick guide · 3 of 3</em>Check both cited passages against the reference. Save both runs with their evidence.</div>' +
              btn("finish", "Export evidence", true) +
              btn("leave", "Skip") +
              "</aside>"
            : "") +
          "</details>",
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
  $("msg").textContent =
    "Could not load the benchmark. Check your connection and retry.";
  $("page").innerHTML = btn("retry", "Retry loading", true);
  on("retry", () => location.reload());
}
