const key = "ragbench.publicReview.v1";
const percentile = (xs, q) =>
  xs
    .slice()
    .sort((a, b) => a - b)
    [Math.ceil(xs.length * q) - 1].toFixed(2);
function timings(table, stages) {
  return table(
    ["Measured stage", "Samples", "P50 ms", "P95 ms"],
    Object.entries(stages).map(([name, x]) => [
      name,
      x.length,
      percentile(x, 0.5),
      percentile(x, 0.95),
    ]),
  );
}
export function lab({ $, esc, table, metrics, select, btn, on }) {
  let runs, agent, context;
  const saved = () => {
    try {
      return JSON.parse(localStorage.getItem(key));
    } catch {
      return null;
    }
  };
  function trace(i) {
    const t = agent[i];
    $("trace").innerHTML =
      "<em>" +
      (t.passed ? "Matched expectation" : "Mismatch") +
      " · " +
      t.total_ms.toFixed(2) +
      " ms end to end</em><h2>" +
      esc(t.answer ?? "Abstained") +
      "</h2><p>Expected " +
      esc(t.reference ?? "abstention") +
      " · " +
      esc(t.citations.join(" · ") || "No citations") +
      "</p>" +
      table(
        ["Stage", "Argument", "Status", "ms", "As of"],
        t.spans.map((s) => [
          esc(s.stage),
          esc(s.argument || "—"),
          esc(s.status),
          s.ms.toFixed(3),
          esc(s.as_of || "—"),
        ]),
      ) +
      "<small>~" +
      t.estimated_tokens +
      " input + output tokens by character count · no LLM usage · no retries. Ordered test replay, including follow-ups. Quote clock fixed at 2025-01-02 12:00 UTC.</small>";
    if ($("remember").checked)
      try {
        localStorage.setItem(key, JSON.stringify({ i }));
      } catch {
        $("msg").textContent = "Local storage unavailable.";
      }
  }
  function show(name) {
    const run = runs[name],
      rows = run.cases,
      c = context[name];
    const changes = rows
      .filter((r) => r.correct !== r.baseline)
      .sort((a, b) => a.correct - b.correct);
    const count = (k) => rows.filter((r) => r[k]).length + "/" + rows.length;
    $("rank").innerHTML =
      metrics({
        "Hybrid extraction": count("baseline"),
        "Cross + reader": count("correct"),
        Recovered: changes.filter((r) => r.correct).length,
        Regressed: changes.filter((r) => !r.correct).length,
      }) +
      table(
        ["Ranking at K = 3", "Source hits", "MRR"],
        Object.entries(run.ranking).map(([k, v]) => [
          {
            bm25: "BM25",
            dense: "MiniLM",
            hybrid: "Hybrid",
            cross: "Hybrid → cross-encoder",
          }[k],
          v[0] + "/" + run.eligible,
          v[1].toFixed(4),
        ]),
      ) +
      "<p>Cross-encoder selects three of six. TinyRoBERTa reads all three. Matching spans receive a source agreement bonus. Validation cutoff " +
      run.threshold +
      " on the raw score, not a probability.</p>" +
      select(
        "difference",
        "Inspect a changed answer",
        changes.map(
          (r) => (r.correct ? "Recovered" : "Regressed") + " · " + r.question,
        ),
        0,
      ) +
      '<blockquote id="proposal"></blockquote>' +
      "<h3>CPU replay · cached vectors, warm index</h3>" +
      timings(table, {
        "Retrieval + local IPC": rows.map((r) => r.retrieve_ms),
        "Cross-encoder": rows.map((r) => r.rerank_ms),
        "Reading + consensus": rows.map((r) => r.reader_ms),
        "Request to proposal": rows.map((r) => r.total_ms),
      }) +
      "<p>RAGAS " +
      esc(context.ragas) +
      " · non-LLM text similarity on hybrid contexts, " +
      c.n +
      " answerable questions. Context precision " +
      c.precision.toFixed(4) +
      " · context recall " +
      c.recall.toFixed(4) +
      '. Faithfulness and answer relevance have no judge scores.</p><a download href="' +
      name +
      '-lab.json">Download case results</a>';
    const inspect = () => {
      const r = changes[+$("difference").value];
      $("proposal").textContent =
        r.question +
        " — " +
        (r.answer || "Abstained") +
        " · Reference: " +
        (r.refs.join(" / ") || "No answer") +
        " · Score " +
        r.margin +
        " · " +
        (r.citations.join(", ") || "No citation");
    };
    $("difference").onchange = inspect;
    inspect();
  }
  async function load() {
    const panel = $("lab");
    try {
      const [a, s, g, c] = await Promise.all(
        ["agent", "suite-lab", "geo-lab", "contexts"].map(async (n) =>
          (await fetch(n + ".json")).json(),
        ),
      );
      if (!panel.isConnected) return;
      agent = a.test;
      runs = { suite: s, geo: g };
      context = c;
      const savedId = saved()?.i;
      const remembered = Number.isInteger(savedId) && !!agent[savedId];
      const stages = { "Complete turn": agent.map((t) => t.total_ms) };
      for (const t of agent)
        for (const span of t.spans) (stages[span.stage] ??= []).push(span.ms);
      panel.innerHTML =
        "<section><em>LangGraph · rule routing · offline fixtures</em><h2>" +
        agent.filter((t) => t.passed).length +
        " of " +
        agent.length +
        " test turns matched</h2>" +
        select(
          "scenario",
          "Inspect a recorded request",
          agent.map((t) => t.question),
          remembered ? savedId : 0,
        ) +
        '<div id="trace"></div><div class="row"><label><input style="width:auto;display:inline" type="checkbox" id="remember" ' +
        (remembered ? "checked" : "") +
        "> Remember only this public case on this device</label>" +
        btn("forget", "Clear selection") +
        "</div><details><summary>Turn and tool timings</summary>" +
        timings(table, stages) +
        "</details></section><section><em>Answer study · measured separately</em><h2>Did reading three passages help?</h2>" +
        select("study", "Held-out questions", ["SQuAD", "GeoNames"], 0) +
        '<div id="rank"></div></section>';
      $("scenario").onchange = () => trace(+$("scenario").value);
      $("remember").onchange = () => {
        if (!$("remember").checked) localStorage.removeItem(key);
        else $("scenario").onchange();
      };
      $("study").onchange = () =>
        show($("study").value === "0" ? "suite" : "geo");
      $("scenario").onchange();
      show("suite");
    } catch {
      panel.textContent = "Could not load reports. Reopen Agent Lab to retry.";
    }
  }
  on("forget", () => {
    $("remember").checked = false;
    $("scenario").value = "0";
    trace(0);
    localStorage.removeItem(key);
  });
  setTimeout(load, 0);
  return '<h1>Agent Lab</h1><p>Review a recorded local run. Pick a tool request to check routing, arguments and evidence. Web, Wikipedia and market data are fixtures. No live calls or trades.</p><a href="https://github.com/manik-27/RAGBench/blob/main/docs/lab.md">Run locally and read the methods</a><div id="lab" aria-live="polite">Loading reports…</div>';
}
