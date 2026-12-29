// Self-hosted assets only. Never pass document strings to a remote inference API.
let encoder;
const cache = new Map();
async function load() {
  const { env, pipeline } = await import("./ml/transformers.min.js");
  env.allowRemoteModels = false;
  env.allowLocalModels = true;
  env.localModelPath = new URL("./ml/", import.meta.url).pathname;
  env.backends.onnx.wasm.wasmPaths = new URL("./ml/", import.meta.url).href;
  env.backends.onnx.wasm.numThreads = 1;
  return pipeline("feature-extraction", "minilm", {
    dtype: "q8",
    device: "wasm",
  });
}
export async function encode(chunks, questions) {
  const inputs = [...chunks.map((c) => c.text), ...questions];
  const missing = [...new Set(inputs.filter((s) => !cache.has(s)))];
  const result = new Map(cache);
  if (missing.length) {
    encoder ??= load();
    const model = await encoder;
    for (let i = 0; i < missing.length; i += 8) {
      const batch = missing.slice(i, i + 8);
      const output = (
        await model(batch, { pooling: "mean", normalize: true })
      ).tolist();
      batch.forEach((s, j) => {
        result.set(s, output[j]);
        cache.set(s, output[j]);
      });
      while (cache.size > 600) cache.delete(cache.keys().next().value);
    }
  }
  return {
    vectors: chunks.map((c) => result.get(c.text)),
    questions: questions.map((s) => result.get(s)),
  };
}
export function clearCache() {
  cache.clear();
}
