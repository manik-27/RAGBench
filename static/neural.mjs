// Fetch only pinned public assets. Inference inputs never enter a URL or request.
const root =
  "https://huggingface.co/onnx-community/tinyroberta-squad2-ONNX/resolve/7c9f69b7e6228375169a4553bcfa6639152e3a69/";
let pending;
async function load() {
  const { env, AutoTokenizer, AutoModelForQuestionAnswering } =
    await import("./ml/transformers.min.js");
  env.allowRemoteModels = false;
  env.allowLocalModels = true;
  env.localModelPath = new URL("./ml/", import.meta.url).pathname;
  env.backends.onnx.wasm.wasmPaths = new URL("./ml/", import.meta.url).href;
  env.backends.onnx.wasm.numThreads = 1;
  const prior = env.customCache,
    use = env.useCustomCache;
  env.useCustomCache = true;
  env.customCache = {
    async match(key) {
      const path = String(key).split("/reader/").at(-1);
      if (
        ![
          "config.json",
          "tokenizer.json",
          "tokenizer_config.json",
          "onnx/model_quantized.onnx",
        ].includes(path)
      )
        return undefined;
      const response = await fetch(root + path, {
        credentials: "omit",
        referrerPolicy: "no-referrer",
        signal: AbortSignal.timeout(120000),
      });
      if (!response.ok) throw Error("Model unavailable");
      return response;
    },
    async put() {},
  };
  try {
    const tokenizer = await AutoTokenizer.from_pretrained("reader");
    const model = await AutoModelForQuestionAnswering.from_pretrained(
      "reader",
      { dtype: "q8", device: "wasm" },
    );
    return { model, tokenizer };
  } finally {
    env.customCache = prior;
    env.useCustomCache = use;
  }
}
export async function readSpans(q, result) {
  if (result.blocked || result.conflict)
    return { ...result, answer: "", citation: null };
  pending ??= load().catch(() => {
    pending = null;
    throw Error(
      "Reader download failed. Try again or select the built-in reader.",
    );
  });
  const { model, tokenizer } = await pending;
  const options = [];
  for (const hit of result.evidence.slice(0, 3)) {
    const input = tokenizer(q, { text_pair: hit.text });
    const ids = Array.from(input.input_ids.data, Number);
    const first = ids.indexOf(2) + 2;
    if (ids.length > 512 || first < 3) continue;
    const { start_logits: start, end_logits: end } = await model(input);
    let margin = 0,
      span = "";
    for (let i = first; i < ids.length - 1; i++)
      for (let j = i; j < Math.min(i + 30, ids.length - 1); j++) {
        const score = start.data[i] + end.data[j] - start.data[0] - end.data[0];
        if (score <= margin) continue;
        const text = tokenizer.decode(ids.slice(i, j + 1)).trim();
        if (text && hit.text.includes(text)) {
          margin = score;
          span = text;
        }
      }
    if (span) options.push({ answer: span, citation: hit.id, margin });
  }
  options.sort((a, b) => b.margin - a.margin);
  const best = options[0];
  const ambiguous = options.some(
    (o) =>
      best.margin - o.margin < 1 &&
      best.answer.toLowerCase() !== o.answer.toLowerCase(),
  );
  const chosen = ambiguous || !best ? { answer: "", citation: null } : best;
  return {
    ...result,
    ...chosen,
    conflict: ambiguous,
    tokens: Math.ceil(
      (q.length +
        result.evidence.slice(0, 3).reduce((n, h) => n + h.text.length, 0) +
        chosen.answer.length) /
        4,
    ),
  };
}
