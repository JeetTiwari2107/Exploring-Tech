const MODEL_ID = "onnx-community/whisper-base";
const TRANSFORMERS_URL = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/+esm";
let transcriberPromise;

async function loadTranscriber(id) {
  if (!transcriberPromise) {
    transcriberPromise = (async () => {
      const { env, pipeline } = await import(TRANSFORMERS_URL);
      env.useBrowserCache = true;
      const supportsWebGPU = typeof navigator !== "undefined" && "gpu" in navigator;
      const devices = supportsWebGPU ? ["webgpu", "wasm"] : ["wasm"];
      let lastError;
      for (const device of devices) {
        try {
          return await pipeline("automatic-speech-recognition", MODEL_ID, {
            dtype: "q8",
            device,
            progress_callback: progress => self.postMessage({ id, type: "progress", progress }),
          });
        } catch (error) {
          lastError = error;
        }
      }
      throw lastError || new Error("Could not load the speech model.");
    })().catch(error => {
      transcriberPromise = undefined;
      throw error;
    });
  }
  return transcriberPromise;
}

self.addEventListener("message", async ({ data }) => {
  if (data?.type !== "transcribe" || !Number.isInteger(data.id)) return;
  try {
    const transcriber = await loadTranscriber(data.id);
    const options = {
      sampling_rate: 16000,
      task: "transcribe",
      chunk_length_s: 30,
      stride_length_s: 5,
      condition_on_previous_text: false,
      no_repeat_ngram_size: 3,
    };
    if (data.language) options.language = data.language;
    const result = await transcriber(data.audio, options);
    self.postMessage({ id: data.id, type: "result", text: String(result?.text || "").trim() });
  } catch (error) {
    self.postMessage({ id: data.id, type: "error", message: String(error?.message || "Speech recognition failed.").slice(0, 240) });
  }
});
