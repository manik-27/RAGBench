import { archive, historyKey, snapshotPair } from "./archive.mjs?v=30d4467";
import {
  label,
  storageKey,
  restore,
  download,
  batch,
  rows,
  parseCSV,
  send,
} from "./workspace.mjs?v=30d4467";
import { lab } from "./lab.mjs";
import {
  summarize,
  breakdown,
  outcome,
  changedIndex,
  stages,
} from "./insights.mjs";
import { index, query, defaults, compare, monitor } from "./engine.mjs?v=30d4467";
import {
  experiment,
  regression,
  optimize,
  safety,
  digest,
} from "./experiments.mjs?v=30d4467";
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
let paused = null,
  lastPair = null;
function goHome() {
  if (tab === 10) {
    window.scrollTo(0, 0);
    return;
  }
  const nav = document.querySelector("nav");
  if ($("consent")) $("consent").checked = false;
  const dirty = [...$("page").querySelectorAll("textarea,input")].some((el) =>
    el.type === "checkbox"
      ? el.checked !== el.defaultChecked
      : el.value !== el.defaultValue,
  );
  paused = {
    dirty,
    tab,
    editing,
    guiding,
    actions: { ...actions },
    page: [...$("page").childNodes],
    nav: [...nav.childNodes],
    scroll: scrollY,
  };
  render(10);
  const title = document.querySelector("h1");
  title.tabIndex = -1;
  title.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}
function unpause() {
  const state = paused;
  paused = null;
  tab = state.tab;
  editing = state.editing;
  guiding = state.guiding;
  for (const k of Object.keys(actions)) delete actions[k];
  Object.assign(actions, state.actions);
  document.querySelector("nav").replaceChildren(...state.nav);
  $("page").replaceChildren(...state.page);
  $("t" + tab).focus({ preventScroll: true });
  window.scrollTo(0, state.scroll);
}
$("brand").onclick = goHome;
const archiveUI = () => archive({ $, on, btn, esc }, lastPair);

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
  if (b.id === "t10") {
    goHome();
    return;
  }
  if (
    paused &&
    (b.id === "backToTask" ||
      { own: 1, api: 11, t9: 9, t0: 0 }[b.id] === paused.tab)
  ) {
    unpause();
    return;
  }
  if (
    paused?.dirty &&
    !confirm(
      "Leave the paused form and discard its unsaved edits? Choose Cancel to keep it, then Resume.",
    )
  )
    return;
  const action = actions[b.id];
  const busy = [
    "tour",
    "t0",
    "proof",
    "both",
    "single",
    "opt",
    "domain",
    "ask",
    "add",
    "runPrivate",
    "transmit",
    "bulk",
    "restore",
    "clear",
  ].includes(b.id);
  if (busy) {
    document.querySelector("nav").inert = true;
    $("brand").disabled = true;
    $("page").inert = true;
    $("msg").textContent =
      (b.id === "transmit"
        ? "Sending approved question · "
        : "Working locally · ") +
      b.textContent +
      "…";
    await new Promise((resolve) => setTimeout(resolve, 30));
  }
  b.setAttribute("aria-busy", "true");
  if (!busy) $("msg").textContent = "";
  try {
    if (["tour", "t0", "proof"].includes(b.id)) await loadResearch();
    await action();
    if (
      $("msg").textContent.startsWith("Working locally") ||
      $("msg").textContent.startsWith("Sending approved")
    )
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
    $("msg").textContent =
      err instanceof SyntaxError
        ? "Invalid JSON file. Check its format."
        : err.message;
  } finally {
    b.removeAttribute("aria-busy");
    if (busy) {
      document.querySelector("nav").inert = false;
      $("brand").disabled = false;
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
  "Benchmarks",
  "Sources",
  "Configure",
  "Test",
  "Compare",
  "Optimize",
  "Safety",
  "Monitor",
  "Release check",
  "Agent Lab",
  "Home",
  "API",
  "Results",
  "History",
];
let tab = 10,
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
  (r.cfg.reader ? " · " + r.cfg.reader : "") +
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
  if (n !== 10) paused = null;
  if (n !== 1) editing = -1;
  if (n !== 4 || tab === 4) guiding = false;
  if (n === 1) activate(true);
  if (n === 0) activate(false);
  tab = n;
  Object.keys(actions).forEach((k) => delete actions[k]);
  $("msg").textContent = "";
  const ids =
    n === 10
      ? [10, 0, 9]
      : [10, 1, 11, 0, 2, 3, 4, 5, 6, 7, 8, 9, 13, ...(n === 12 ? [12] : [])];
  document.querySelector("nav").innerHTML = ids
    .map(
      (i) =>
        '<button id="t' +
        i +
        '" ' +
        (tab === i ? 'aria-current="page"' : "") +
        ">" +
        tabs[i] +
        "</button>",
    )
    .join("");
  tabs.forEach((_, i) => on("t" + i, () => render(i)));
  $("t" + n).scrollIntoView({ block: "nearest", inline: "nearest" });
  $("page").innerHTML =
    ([10, 11, 1, 12, 9, 13].includes(n)
      ? ""
      : "<em>" +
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
        "</em>") +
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
      welcome,
      endpoint,
      results,
      () => "<h1>Saved evaluations</h1>" + archiveUI(),
    ][tab]() +
    ([2, 3, 4, 5, 6, 7, 8].includes(n) && data === personal ? nextSteps() : "");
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
    activate(false);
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
    const result = await experiment(data, cfg, "all", vectors);
    save(result);
    pair = [history.length - 1, history.length - 1];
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
    "<details><summary><span>Evaluate an external API</span> · Recorded local fixture</summary><p>Recorded loopback test · a local Node HTTP endpoint answered GeoNames questions using BM25. This recorded report makes no requests. Use the API tab for a direct, consented browser test.</p>" +
    metrics({
      "HTTP requests": fixture.count,
      Errors: fixture.errors,
      "Answer match": pct(fixture.answer_match),
      "Source recall": pct(fixture.recall),
    }) +
    '<a href="fixture.json" download>Download fixture results</a> · <a href="https://github.com/manik-27/RAGBench/blob/main/docs/endpoints.md">Connect your own API locally</a></details>';
  return (
    '<h1>Benchmarks and research</h1><p>Published results use fixed settings. Run your own comparison below or open Agent Lab for the separate reader study. <a href="https://github.com/manik-27/RAGBench/blob/main/docs/architecture.md">Architecture and limitations</a></p>' +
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
    "<details><summary>New passage study · 105 held-out questions</summary><p>All four readers used the same three ranked chunks. The expected source appeared for 70 of 70 answerable cases. Failures include wrong answers, missing citations and answering when no answer exists.</p>" +
    table(
      ["Reader", "Exact", "Token F1", "Failures"],
      [
        ["Previous rules", "34/105", "0.352", 71],
        ["Current rules", "34/105", "0.341", 71],
        ["Local CPU", "69/105", "0.705", 36],
        ["Browser Q8", "73/105", "0.739", 32],
      ],
    ) +
    '<p>One passage per article with topic overlap. TinyRoBERTa was trained on SQuAD. For your own files, enable the optional on-device reader in Configure.</p><a href="held-report.json">Inspect measured predictions</a></details>' +
    '<details><summary>Short-answer challenge · 12 authored cases</summary><p>Exact short-answer scoring including abstention. The sentence reader passed 2 of 12, the short reader 11 of 12. These targeted examples are separate from the frozen suites.</p><a href="short-report.json">Inspect answers and failures</a></details>' +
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
let editing = -1,
  remember = false,
  privateCfg = { ...defaults, model: "Browser MiniLM", reader: "grounded" },
  publicCfg = cfg;
function activate(privateMode) {
  if (privateMode && data !== personal) {
    publicCfg = cfg;
    cfg = privateCfg;
    data = personal;
  }
  if (!privateMode && data === personal) {
    privateCfg = cfg;
    cfg = publicCfg;
    data = suite;
  }
}
function welcome() {
  intro();
  on("backToTask", unpause);
  on("pastLink", () => render(13));
  on("own", () => render(1));
  on("api", () => render(11));
  on("proof", () => render(0));
  return (
    '<div class="welcome"><em>For developers and QA teams</em><h1>Does your AI answer from the right source?</h1><p>RAGBench checks answers against your documents. See what the system found, where it went wrong and whether a change helped.</p><div class="grid">' +
    [
      [
        "own",
        "Test your documents",
        "Add a file and a question. Check the answer privately in this browser.",
      ],
      [
        "api",
        "Test existing RAG API",
        "Send one approved question to your own compatible endpoint.",
      ],
      [
        "tour",
        "Try guided sample",
        "Run a two-minute comparison, inspect a changed answer and export evidence.",
      ],
    ]
      .map(
        ([id, title, body], i) =>
          "<section><em>0" +
          (i + 1) +
          "</em><h2>" +
          title +
          "</h2><p>" +
          body +
          '</p><button id="' +
          id +
          '" class="' +
          (i ? "" : "primary") +
          '">' +
          ["Add document", "Connect API", "Start guide"][i] +
          "</button></section>",
      )
      .join("") +
    "</div>" +
    (paused ? btn("backToTask", "Resume " + tabs[paused.tab], true) : "") +
    btn("proof", "Explore benchmarks and research") +
    btn("pastLink", "Run history") +
    "</div>"
  );
}
function endpoint() {
  const available = personal.cases.length
    ? personal.cases
    : [
        {
          question: "What is the capital of Romania?",
          source: "geo-798549",
          refs: ["Bucharest"],
        },
      ];

  function preview() {
    const c = available[+$("apiCase").value];
    $("apiQuestion").value = c.question;
    $("apiExpected").value = c.refs[0] || "";
    $("apiSource").value = c.source;
    $("apiNone").checked = !c.refs.length;
    $("consent").checked = false;
  }
  setTimeout(() => {
    if ($("apiCase")) {
      $("apiCase").onchange = preview;
      preview();
      $("apiForm").oninput = (e) => {
        if (e.target.id !== "consent") {
          $("consent").checked = false;
          $("response").textContent = "";
        }
      };
    }
  }, 0);
  on("transmit", async () => {
    const question = $("apiQuestion").value.trim(),
      expected = $("apiExpected").value.trim(),
      source = $("apiSource").value.trim();
    if (question.length > 1000)
      throw Error("Question limit is 1,000 characters.");
    if (
      !question ||
      (!$("apiNone").checked && (!expected || !source)) ||
      ($("apiNone").checked && expected)
    )
      throw Error(
        "Provide the question, reference and source ID. For no answer, remove the reference and check No answer.",
      );
    $("response").textContent = "";
    const consent = $("consent").checked;
    $("consent").checked = false;
    try {
      const r = await send(
        $("url").value,
        { question, refs: expected ? [expected] : [], source },
        consent,
      );
      $("response").textContent =
        (r.pass ? "Pass" : "Mismatch") +
        " · Expected " +
        (expected || "no answer") +
        " · Received " +
        (r.answer || "no answer") +
        " · Sources " +
        r.sources.slice(0, 3).join(", ");
    } catch (e) {
      throw Error(
        e.name === "TimeoutError"
          ? "Request timed out after 12 seconds."
          : e instanceof TypeError
            ? "Could not reach that URL. Check HTTPS and CORS or use the local runner."
            : e.message,
      );
    }
  });
  return (
    '<h1>Test an existing RAG API</h1><p>Use an endpoint you control with its own indexed documents. Only the question, protocol version, case ID and result limit leave this tab. No files, expected answers or credentials are sent.</p><section id="apiForm"><h2>Direct browser request</h2><p>Public HTTPS with CORS required. Never enter a key or a private URL.</p><label>Answer route<input id="url" type="url" autocomplete="off" placeholder="https://example.org/v1/answer"></label>' +
    select(
      "apiCase",
      "Start with a question",
      available.map((c) => c.question),
      0,
    ) +
    '<label>Question to send<input id="apiQuestion"></label><label>Expected short answer<input id="apiExpected"></label><label>Expected source ID in your API<input id="apiSource"></label><label><input type="checkbox" id="apiNone"> No answer</label><label><input type="checkbox" id="consent"> I authorize sending this question once to the endpoint above.</label>' +
    btn("transmit", "Send and evaluate", true) +
    '<p role="status" id="response"></p></section><p>Pass requires an equivalent short answer and the source in the first three results, or an empty answer when explicitly requested.</p><a href="https://github.com/manik-27/RAGBench/blob/main/docs/endpoints.md">Request format and local runner for authenticated APIs</a>'
  );
}
function snapshot() {
  return { version: 1, docs: personal.docs, questions: rows(personal) };
}
function persist() {
  if (remember) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(snapshot()));
    } catch {
      remember = false;
      throw Error(
        "Storage full. Changes are in this tab only. Export the workspace.",
      );
    }
  }
}
function refresh(message, target) {
  render(1);
  $("msg").textContent = message;
  requestAnimationFrame(() => {
    if ($(target)) focusAt($(target));
  });
}
function sources() {
  on("add", async () => {
    const f = $("file").files[0];
    if (personal.docs.length >= 30) throw Error("Limit 30 documents.");
    let content = $("body").value,
      title = $("title").value.trim() || f?.name || "Notes";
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
    editing = -1;
    persist();
    refresh("Indexed " + title, "question");
  });
  const docs = personal.docs,
    cases = personal.cases,
    current = cases[editing];
  on("case", () => {
    if (editing < 0 && cases.length >= 200) throw Error("Limit 200 cases.");
    const i = editing < 0 ? cases.length : editing;
    cases[i] = label(
      {
        source: docs[+$("src").value]?.id,
        type: $("none").checked ? "none" : "answer",
        question: $("question").value,
        expected: $("ref").value,
      },
      docs,
      i,
    );
    editing = -1;
    persist();
    refresh(
      "Question saved. Run evaluation or add another question.",
      "runPrivate",
    );
  });
  on("runPrivate", async () => {
    if (editing >= 0 || $("question").value.trim() || $("ref").value.trim())
      throw Error("Save the current question before running.");
    const base = await experiment(
      personal,
      { ...cfg, mode: "bm25", reader: "sentence", exact: true },
      "all",
    );
    const next = await experiment(personal, cfg, "all");
    lastPair = await snapshotPair(personal.docs, personal.cases, base, next);
    save(base, next);
    render(12);
  });
  on("backup", () =>
    download("workspace.json", JSON.stringify(snapshot(), null, 2)),
  );
  on("template", () =>
    download(
      "template.csv",
      "question,type,expected,source\n" +
        '"Your question",answer,"Exact answer",' +
        docs[0].id +
        '\n"Missing information?",none,,' +
        docs[0].id,
    ),
  );
  on("questions", () =>
    download("questions.json", JSON.stringify(rows(personal), null, 2)),
  );
  on("bulk", async () => {
    const f = $("list").files[0];
    if (!f || f.size > 500000)
      throw Error("Choose a CSV or JSON file under 500 KB.");
    const raw = await f.text();
    const imported = batch(
      /\.csv$/i.test(f.name) ? parseCSV(raw) : JSON.parse(raw),
      docs,
      cases.length,
    );
    cases.push(...imported);
    editing = -1;
    persist();
    refresh(
      imported.length === 1
        ? "1 question added."
        : imported.length + " questions added.",
      "runPrivate",
    );
  });
  on("keep", () => {
    if (remember) {
      localStorage.removeItem(storageKey);
      remember = false;
    } else {
      if (
        !confirm(
          "Save all sources and questions unencrypted in this browser? This replaces the previous saved copy. Avoid shared devices.",
        )
      )
        return;
      remember = true;
      persist();
    }
    render();
  });
  on("clear", async () => {
    if (
      !confirm(
        "Clear this workspace, all run history, queries and any saved browser copy?",
      )
    )
      return;
    localStorage.removeItem(storageKey);
    localStorage.removeItem(historyKey);
    (await import("./runtime.mjs")).clearCache();
    remember = false;
    editing = -1;
    personal = data = { docs: [], cases: [] };
    lastPair = null;
    history = [];
    pair = [];
    events = [];
    render();
  });
  function resume(raw, local) {
    const valid = restore(JSON.parse(raw));
    if (docs.length && !confirm("Replace the current documents and questions?"))
      return;
    personal = data = valid;
    editing = -1;
    remember = local;
    lastPair = null;
    history = [];
    pair = [];
    events = [];
    render();
  }
  on("resume", () => resume(localStorage.getItem(storageKey), true));
  on("restore", async () => {
    const f = $("saved").files[0];
    if (!f || f.size > 15000000)
      throw Error("Choose a workspace JSON under 15 MB.");
    resume(await f.text(), false);
  });
  let stored = false;
  try {
    stored = !!localStorage.getItem(storageKey);
  } catch {}
  cases.forEach((c, i) =>
    on("edit" + i, () => {
      editing = i;
      refresh("Editing question " + (i + 1), "question");
    }),
  );
  setTimeout(() => {
    if ($("none")) {
      const sync = () => {
        $("ref").disabled = $("none").checked;
        if ($("none").checked) $("ref").value = "";
      };
      $("none").onchange = sync;
      sync();
    }
  }, 0);
  return (
    "<h1>Test your documents</h1>" +
    steps(cases.length ? 2 : docs.length ? 1 : 0) +
    (stored && !remember ? btn("resume", "Resume saved workspace") : "") +
    '<section><h2>Add a document</h2><p>Processed on this device. Use readable text, Markdown or a text PDF up to 4 MB.</p><label>File<input type="file" id="file" accept=".pdf,.md,.txt"></label><label>Title<input id="title"></label><label>Or paste text<textarea id="body"></textarea></label>' +
    btn("add", "Index privately", true) +
    "</section>" +
    (docs.length
      ? "<section><h2>" +
        (current ? "Edit" : "Add") +
        " a question</h2>" +
        select(
          "src",
          "Expected source",
          docs.map((d) => d.title + " · " + d.id),
          current
            ? docs.findIndex((d) => d.id === current.source)
            : docs.length - 1,
        ) +
        '<label>Question<input id="question" value="' +
        esc(current?.question || "") +
        '"></label><label>Expected short answer<input id="ref" value="' +
        esc(current?.refs[0] || "") +
        '"></label><label><input type="checkbox" id="none" ' +
        (current && !current.refs.length ? "checked" : "") +
        "> No answer in the documents</label>" +
        btn("case", current ? "Save changes" : "Save question", true) +
        (cases.length ? " " + btn("runPrivate", "Run evaluation", true) : "") +
        "<p>Use a phrase from the source. Equivalent dates and amounts are accepted. The second question and every third after it are used for optimizer validation. First use may download 44 MB. Choose Context in Configure for a lighter run, or enable TinyRoBERTa there for complex questions.</p></section>" +
        cases
          .map(
            (c, i) =>
              "<article><em>" +
              c.split +
              "</em><h3>" +
              esc(c.question) +
              "</h3><p>Expected · " +
              esc(c.refs[0] || "No answer") +
              " · " +
              esc(docs.find((d) => d.id === c.source).title) +
              "</p>" +
              btn("edit" + i, "Edit question " + (i + 1)) +
              "</article>",
          )
          .join("") +
        "<details><summary>Import or export questions</summary><p>CSV headers or JSON array fields: question, type (answer or none), expected, source (ID shown above).</p>" +
        btn("template", "CSV template") +
        btn("questions", "Export questions JSON") +
        '<label>CSV or JSON<input type="file" id="list"></label>' +
        btn("bulk", "Import questions") +
        "</details>" +
        docs
          .map(
            (d) =>
              "<details><summary>" +
              esc(d.title) +
              " · " +
              d.id +
              "</summary>" +
              esc(d.content) +
              "</details>",
          )
          .join("")
      : "") +
    "<details><summary>Save, restore or clear workspace</summary><p>Copies contain full documents and questions in plain text. Avoid shared computers. Run history is saved separately, only on request.</p>" +
    (docs.length
      ? btn("backup", "Export workspace") +
        btn("keep", remember ? "Remove saved copy" : "Save on device")
      : "") +
    '<label>Workspace JSON<input id="saved" type="file"></label>' +
    btn("restore", "Restore workspace") +
    btn("clear", "Clear workspace") +
    "</details>"
  );
}
function steps(position) {
  return (
    '<ol class="steps">' +
    ["Document", "Questions", "Run", "Results"]
      .map(
        (s, i) =>
          "<li " +
          (position === i ? 'aria-current="step"' : "") +
          ">" +
          (i + 1) +
          " · " +
          s +
          "</li>",
      )
      .join("") +
    "</ol>"
  );
}
function nextSteps() {
  const items = [
    [1, "Edit questions", "Change a reference or add another case."],
    [4, "Compare runs", "Inspect BM25 sentence vs configured short answers."],
    [
      5,
      "Optimize",
      "Requires a labeled validation question and a test question.",
    ],
    [
      6,
      "Safety checks",
      "Run nine built-in examples, separate from your files.",
    ],
    [3, "Inspect single question", "Try new wording and read the evidence."],
    [7, "Query monitor", "See individual Test queries from this tab."],
    [8, "Check release", "Set limits on quality loss and query latency."],
  ];
  return (
    '<section><h2>Next steps</h2><div class="grid">' +
    items
      .filter(([n]) => n !== tab)
      .map(([n, t, help]) => {
        on("next" + n, () => render(n));
        return "<div>" + btn("next" + n, t) + "<p>" + help + "</p></div>";
      })
      .join("") +
    "</div></section>"
  );
}
function results() {
  const r = history[pair[1]];
  if (!r) return "";
  const failed = r.results.filter((c) => !c.correct);
  const breakdown = [...new Set(failed.map((c) => c.failure))]
    .map(
      (reason) =>
        esc(reason) + " · " + failed.filter((c) => c.failure === reason).length,
    )
    .join(" / ");
  const advice = {
    "false answer":
      "An answer was given for a no-answer question. Review its label.",
    "source missed":
      "The selected source was outside the retrieved set. Try a larger K.",
    "wrong span": "Check the wording and cited source against your reference.",
    abstained:
      "No clear supporting answer was found. Check for conflicts or missing terms.",
  };
  return (
    "<h1>Evaluation results</h1>" +
    steps(3) +
    "<h2>" +
    r.results.filter((c) => c.correct).length +
    " of " +
    r.results.length +
    " passed</h2><p>Passing requires a matching short answer and the expected source, or correctly declining a no-answer question.</p>" +
    (failed.length ? "<p>" + breakdown + "</p>" : "") +
    r.results
      .map(
        (c) =>
          "<section><em>" +
          esc(c.failure) +
          "</em><h2>" +
          esc(c.question) +
          "</h2><p>Expected · " +
          esc(c.refs[0] || "No answer") +
          " · " +
          esc(personal.docs.find((d) => d.id === c.source)?.title) +
          "</p><h3>Actual answer</h3>" +
          detail(c) +
          "<p>" +
          esc(advice[c.failure] || "") +
          "</p></section>",
      )
      .join("") +
    archiveUI() +
    nextSteps()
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
    if (data === personal)
      cfg.reader = $("neural").checked ? "quantized" : "grounded";
    if ((cfg.size !== 120 || data !== suite) && cfg.model === "MiniLM")
      cfg.model = "Browser MiniLM";
    render(data === personal ? 1 : 0);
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
    (data === personal
      ? '<label><input type="checkbox" id="neural" ' +
        (cfg.reader === "quantized" ? "checked" : "") +
        "> Use TinyRoBERTa on this device. Downloads about 86 MB of pinned model files from Hugging Face on first use. The host sees your network address, never your questions or documents.</label>"
      : "") +
    "</form><p>MiniLM uses cached vectors for the original 120-word suite. Browser MiniLM runs on your device for new questions, files and custom sizes. First use downloads about 44 MB. Context is a lightweight fallback. Local extraction incurs no API charge.</p>" +
    btn("apply", "Apply settings", true) +
    "</section>"
  );
}
function test() {
  let prior = "";
  on("ask", async () => {
    let q = $("q").value.trim();
    const original = q;
    if (data === personal && prior && /^(and |what about |how about )/i.test(q))
      q = q.replace(/^(and |what about |how about )/i, "") + " " + prior;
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
    let r = query(
      idx,
      q,
      label.startsWith("Browser") ? { ...cfg, model: "Browser MiniLM" } : cfg,
      neural,
    );
    if (cfg.reader === "quantized") {
      r = await (await import("./neural.mjs?v=30d4467")).readSpans(q, r);
      label += " · TinyRoBERTa Q8";
    }
    if (data === personal)
      prior = r.citation
        ? r.evidence.find((e) => e.id === r.citation).title
        : "";
    r.ms = performance.now() - started;
    events.push({
      at: new Date().toISOString(),
      ms: r.ms,
      cost: r.cost,
      cited: !!r.citation,
      tokens: r.tokens,
    });
    $("out").innerHTML =
      "<section><em>" +
      label +
      "</em>" +
      (q !== original ? "<p>Resolved question · " + esc(q) + "</p>" : "") +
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
    on("start", () => render(data === personal ? 1 : 0));
    return (
      "<h1>Run history</h1><p>Run an evaluation to inspect results here.</p>" +
      btn("start", "Choose evaluation")
    );
  }
  const [a, b] = pair.map((i) => history[i]);
  on("inspect", () => {
    guiding = false;
    const x = history[+$("a").value],
      y = history[+$("b").value];
    if (x.config === y.config)
      throw Error("Choose different baseline and candidate settings.");
    compare(x, y);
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
  if (a === b || a.config === b.config)
    html += "<p>Select distinct runs to check a release.</p>";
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
          (a === b ? [r] : [old, r])
            .map(
              (x, i) =>
                "<div><h3>" +
                (a === b ? "Result" : i ? "Candidate" : "Baseline") +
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
    const previous = pair;
    save(...runs, held);
    if (previous.length) pair = previous;
    else pair = [history.length - 3, history.length - 2];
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
      render(data === personal ? 1 : 0);
    });
  });
  return (
    "<h1>Auto optimizer</h1><p>Seven configurations compete on validation cases. Score = pass rate + 0.2 × MRR − 0.001 × mean milliseconds. Only the winner runs on the test split.</p>" +
    (data.cases.some((c) => c.split === "validation" && c.refs.length) &&
    data.cases.some((c) => c.split === "test")
      ? btn("opt", "Run seven trials", true)
      : "<section>Add a second question with an expected answer in Sources. It will be used for validation. Keep a separate test question.</section>") +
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
async function loadResearch() {
  if (stanford) return;
  try {
    const reports = await Promise.all(
      ["suite", "vectors", "measured", "reader", "geo-report", "fixture"].map(
        async (n) => {
          const r = await fetch(n + ".json");
          if (!r.ok) throw Error();
          return r.json();
        },
      ),
    );
    [suite, vectors, record, reader, geoReport, fixture] = reports;
    stanford = suite;
    stanfordVectors = vectors;
    if (data !== personal) data = suite;
  } catch {
    if (!$("retry"))
      $("page").insertAdjacentHTML(
        "afterbegin",
        btn("retry", "Retry loading", true),
      );
    on("retry", () => location.reload());
    throw Error(
      "Could not load the benchmark. Check your connection and retry.",
    );
  }
}
data = personal;
cfg = privateCfg;
render();
