export const SPEECH_SAMPLE_RATE = 16000;
export const MAX_RECORDING_SECONDS = 120;

export function microphoneConstraints() {
  return {
    audio: {
      channelCount: { ideal: 1 },
      echoCancellation: { ideal: true },
      noiseSuppression: { ideal: true },
      autoGainControl: { ideal: true },
    },
  };
}

export function microphoneErrorMessage(error) {
  switch (error?.name) {
    case "NotAllowedError":
    case "SecurityError":
      return "Microphone access is blocked by your browser or device. Check this site's permission and your system microphone privacy settings (on Windows, allow desktop apps to use the microphone), then try again.";
    case "NotFoundError":
      return "No microphone is available. Connect a microphone or type your summary.";
    case "NotReadableError":
      return "The microphone is busy in another app. Close that app and try again.";
    case "OverconstrainedError":
      return "This microphone does not support the requested audio settings.";
    default:
      return "The microphone could not start. Check the selected device and try again.";
  }
}

export function recorderMimeType(Recorder = globalThis.MediaRecorder) {
  if (!Recorder?.isTypeSupported) return "";
  return ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"]
    .find(type => Recorder.isTypeSupported(type)) || "";
}

export function transcriberLanguage(locale) {
  return ({
    "hi-IN": "hindi", "en-IN": "english", "bn-IN": "bengali",
    "ta-IN": "tamil", "te-IN": "telugu",
  })[locale] || null;
}

export function hasSpeechEnergy(samples, minRms = 0.002, minPeak = 0.008) {
  if (!(samples instanceof Float32Array) || samples.length === 0) return false;
  let sumSquares = 0;
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    const abs = Math.abs(samples[i]);
    if (abs > peak) peak = abs;
    sumSquares += samples[i] * samples[i];
  }
  const rms = Math.sqrt(sumSquares / samples.length);
  return rms >= minRms || peak >= minPeak;
}

export function resampleAudio(samples, sourceRate, targetRate = SPEECH_SAMPLE_RATE) {
  if (!(samples instanceof Float32Array) || !Number.isFinite(sourceRate) || sourceRate <= 0) {
    throw new TypeError("Audio samples and a valid sample rate are required.");
  }
  if (sourceRate === targetRate) return samples;
  const outputLength = Math.ceil(samples.length * targetRate / sourceRate);
  const output = new Float32Array(outputLength);
  const step = sourceRate / targetRate;
  for (let index = 0; index < outputLength; index++) {
    const sourceIndex = index * step;
    const left = Math.floor(sourceIndex);
    const right = Math.min(left + 1, samples.length - 1);
    const fraction = sourceIndex - left;
    output[index] = (samples[left] || 0) * (1 - fraction) + (samples[right] || 0) * fraction;
  }
  return output;
}

export async function decodeToMono16k(blob, AudioContextType = globalThis.AudioContext || globalThis.webkitAudioContext) {
  if (!AudioContextType) throw new Error("Audio processing is not supported in this browser.");
  const context = new AudioContextType();
  try {
    const buffer = await context.decodeAudioData(await blob.arrayBuffer());
    const channels = Array.from({ length: buffer.numberOfChannels }, (_, channel) => buffer.getChannelData(channel));
    const mono = channels.length === 1 ? channels[0] : Float32Array.from(channels[0], (_, index) =>
      channels.reduce((sum, samples) => sum + (samples[index] || 0), 0) / channels.length);
    return resampleAudio(mono, buffer.sampleRate);
  } finally {
    await context.close().catch(() => {});
  }
}
