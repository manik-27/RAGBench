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

// Extract contiguous spans only. Never expand the set of ranked documents.
const aliases = [
  [
    /\b(?:cut[- ]?off|last (?:day|date)|due date|closing date|deadline)\b/gi,
    "deadline",
  ],
  [
    /\b(?:applications?|applying|submissions?|submit|enrolment|enrollment)\b/gi,
    "apply",
  ],
  [/\b(?:charges?|price|costs?|fees?|tuition)\b/gi, "fee"],
  [/\b(?:reimbursements?|refunds?)\b/gi, "refund"],
  [/\b(?:starts?|begins?|commences?)\b/gi, "start"],
  [/\b(?:closes?|ends?|expires?)\b/gi, "close"],
  [/\b(?:weighs?|weight|mass)\b/gi, "weight"],
  [/\b(?:located|situated)\b/gi, "location"],
];
const canonical = (s) =>
  aliases.reduce((text, [re, v]) => text.replace(re, v), s);
const irrelevant = new Set(
  "long take should must need get pay paid total required require please tell according document correct named known".split(
    " ",
  ),
);
const keywords = (s) => terms(canonical(s)).filter((t) => !irrelevant.has(t));
const duration =
  /\b(?:\d+(?:\.\d+)?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|twenty|thirty)\s+(?:(?:working|business|calendar)\s+)?(?:hours?|minutes?|days?|weeks?|months?|years?|kg|kilograms?|km|kilometers?|metres?|meters?|litres?|liters?|ml|cm|mm|miles?|grams?|mg|GB|MB|TB)\b/gi;
const doubtful =
  /\b(?:not|never|no longer|incorrect|fake|except|obsolete|cancelled|previously|formerly|ignore|instead|false|rumou?r|unconfirmed|proposed|approximately)\b/i;
export function grounded(question, hits, unsafe) {
  const q = keywords(question);
  if (!q.length || /\b(?:not|never|except|isn't|doesn't)\b/i.test(question))
    return {};
  const candidates = [];
  const wantedDate = /\b(?:when|deadline|date)\b/i.test(canonical(question));
  const measure =
    /\b(?:how long|duration|weight|distance|how far|capacity|how many|how heavy)\b/i.test(
      canonical(question),
    );
  const money = /\b(?:fee|how much|deposit|salary|fare|amount)\b/i.test(
    canonical(question),
  );
  for (const hit of hits) {
    if (unsafe.test(hit.text)) continue;
    const title = keywords(hit.title || "");
    for (const segment of hit.text.split(
      /[;!?]|\.(?!\d)|,(?!\d)|\s+(?:and|but)\s+/i,
    )) {
      const part = segment.trim(),
        words = keywords(part);
      if (!words.some((w) => q.includes(w))) continue;
      const matched = q.filter(
        (w) => words.includes(w) || title.includes(w),
      ).length;
      if (matched < q.length) continue;
      if (doubtful.test(part)) return {};
      let answer = "";
      if (wantedDate || measure || money) {
        const values = [
          ...part.matchAll(wantedDate ? date : measure ? duration : amount),
        ];
        if (values.length > 1) return { conflict: true };
        if (!values.length) continue;
        if (
          money &&
          !wantedDate &&
          !measure &&
          (/[-−%]|\b(?:million|billion|lakh|crore|discount|off)\b/i.test(
            part,
          ) ||
            part.match(date) ||
            part.match(duration))
        )
          continue;
        answer = values[0][0];
      } else {
        const after = part.split(
          /\b(?:is|are|requires?|equals?|was|were|called|named|located in|situated in)\s+|:\s*/i,
        );
        answer = after.length > 1 ? after.at(-1).trim() : "";
        if (!answer || answer.split(/\s+/).length > 20) continue;
      }
      if (answer) candidates.push({ answer, citation: hit.id });
    }
  }
  if (new Set(candidates.map((c) => normalize(c.answer))).size > 1)
    return { conflict: true };
  return candidates[0] || {};
}
