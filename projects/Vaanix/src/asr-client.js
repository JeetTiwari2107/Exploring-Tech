let worker;
let sequence = 0;
const pending = new Map();

function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL("./asr-worker.js", import.meta.url), { type: "module" });
  worker.addEventListener("message", ({ data }) => {
    const request = pending.get(data.id);
    if (!request) return;
    if (data.type === "progress") {
      request.onProgress?.(data.progress);
      return;
    }
    pending.delete(data.id);
    if (data.type === "result") request.resolve(data.text);
    else request.reject(new Error(data.message || "On-device speech recognition failed."));
  });
  worker.addEventListener("error", event => {
    for (const request of pending.values()) request.reject(new Error(event.message || "Speech worker stopped."));
    pending.clear();
    worker?.terminate();
    worker = undefined;
  });
  return worker;
}

export function transcribeOnDevice(audio, language, onProgress) {
  return new Promise((resolve, reject) => {
    const id = ++sequence;
    pending.set(id, { resolve, reject, onProgress });
    try {
      getWorker().postMessage({ id, type: "transcribe", audio, language }, [audio.buffer]);
    } catch (error) {
      pending.delete(id);
      reject(error);
    }
  });
}
