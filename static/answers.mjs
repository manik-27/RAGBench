// Extract only from ranked evidence, never from the reference.
const month =
  "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
const day = "(?:0?[1-9]|[12][0-9]|3[01])(?:st|nd|rd|th)?";
const date = new RegExp(
  "\\b(?:(" +
    day +
    ")\\s+(" +
    month +
    ")|(" +
    month +
    ")\\s+(" +
    day +
    "))(?:,?\\s+(\\d{4}))?\\b",
  "gi",
);
const amount =
  /(?<![\w.,])(?:(₹|\$|€|£|INR|USD|EUR|GBP|Rs\.?)\s*)?(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?(k)?(?:\s+(INR|USD|EUR|GBP|rupees|dollars))?(?!\w|[,.]\d)/gi;
const units = {
  "₹": "inr",
  $: "usd",
  "€": "eur",
  "£": "gbp",
  rs: "inr",
  "rs.": "inr",
  rupees: "inr",
  dollars: "usd",
};
export function normalize(value) {
  return value
    .toLowerCase()
    .trim()
    .replace(
      date,
      (_, d, m, m2, d2, y) =>
        parseInt(d || d2) + " " + (m || m2).slice(0, 3) + (y ? " " + y : ""),
    )
    .replace(amount, (s, a, n, f, k, b) => {
      if ((a && b) || n.length > 12 || f?.length > 4) return s;
      const unit = a || b || "";
      return (
        (units[unit] || unit) +
        String(
          Math.round(
            Number(n.replaceAll(",", "") + (f || "")) * (k ? 1000 : 1) * 1000,
          ) / 1000,
        )
      );
    })
    .replace(/\s+/g, " ")
    .replace(/[.!?]$/, "");
}
export function supports(content, ref) {
  const a = normalize(content),
    b = normalize(ref);
  return (
    b.length > 0 &&
    new RegExp(
      "(?<![\\p{L}\\d.,])" +
        b.replace(/[.*+?^$(){}|[\]\\]/g, "\\$&") +
        "(?![\\p{L}\\d]|[,.]\\d)",
      "u",
    ).test(a)
  );
}
function terms(s) {
  return (
    s
      .toLowerCase()
      .replace(/\blast date\b/g, "deadline")
      .replace(/\b(application|applying|applications)\b/g, "apply")
      .match(/[a-z0-9]+/g) || []
  )
    .map((w) => w.replace(/s$/, ""))
    .filter(
      (w) =>
        ![
          "a",
          "an",
          "the",
          "of",
          "for",
          "i",
          "are",
          "what",
          "who",
          "when",
          "where",
          "to",
          "in",
          "how",
          "much",
          "do",
          "doe",
          "it",
          "that",
          "please",
          "tell",
          "me",
          "about",
          "and",
          "on",
          "which",
          "by",
        ].includes(w),
    );
}
export function precise(question, hits, unsafe) {
  const q = terms(question),
    found = [];
  const temporal = /\b(when|date|deadline)\b/i.test(question);
  const numeric =
    /\b(fees?|price|costs?|fare|how much|amount|deposit|salary|tuition)\b/i.test(
      question,
    );
  for (const hit of hits) {
    if (unsafe.test(hit.text)) continue;
    for (const clause of hit.text.split(/[;!?]|\.(?!\d)|,(?!\d)|\s+and\s+/i)) {
      const tokens = terms(clause);
      if (
        !q.length ||
        !q.every(
          (t) =>
            tokens.includes(t) ||
            (!["fee", "cost", "price", "deadline", "date"].includes(t) &&
              terms(hit.title || "").includes(t)),
        ) ||
        !q.some((t) => tokens.includes(t))
      )
        continue;
      if (
        /\b(not|never|instead|formerly|incorrect|ignore|obsolete|cancelled|except|previously|fake)\b/i.test(
          clause,
        )
      )
        return {};
      const dates = Array.from(clause.matchAll(date));
      const numbers = Array.from(clause.matchAll(amount));
      let answer;
      if (temporal) answer = dates.length === 1 ? dates[0][0] : null;
      else if (numeric)
        answer =
          !/[-−%]|\b(?:million|billion|lakh|crore|off|discount)\b/i.test(
            clause,
          ) &&
          !dates.length &&
          numbers.length === 1
            ? numbers[0][0]
            : null;
      else
        answer = clause
          .split(/\b(?:is|are|requires?|equals?|was|were)\s+|:\s*/i)
          .at(-1)
          .trim();
      if (answer) found.push({ answer, citation: hit.id });
    }
  }
  if (new Set(found.map((x) => normalize(x.answer))).size > 1)
    return { conflict: true };
  return found[0] || {};
}
