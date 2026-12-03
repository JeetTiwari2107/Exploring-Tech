import test from "node:test";
import assert from "node:assert/strict";
import { hasSpeechEnergy, MAX_RECORDING_SECONDS, microphoneConstraints, microphoneErrorMessage, recorderMimeType, resampleAudio, transcriberLanguage } from "../src/audio-capture.js";
import { speak } from "../src/speech.js";

test("requests the device default mic and asks the browser to reduce noise", () => {
  const { audio } = microphoneConstraints();
  assert.equal(audio.noiseSuppression.ideal, true);
  assert.equal(audio.echoCancellation.ideal, true);
  assert.equal(audio.autoGainControl.ideal, true);
  assert.equal("deviceId" in audio, false);
});

test("allows longer natural voice notes", () => assert.equal(MAX_RECORDING_SECONDS, 120));

test("explains microphone permission and device errors", () => {
  assert.match(microphoneErrorMessage({ name: "NotAllowedError" }), /system microphone privacy settings/);
  assert.match(microphoneErrorMessage({ name: "NotFoundError" }), /No microphone/);
  assert.match(microphoneErrorMessage({ name: "NotReadableError" }), /busy in another app/);
});

test("selects only browser-supported recorder formats", () => {
  class Recorder { static isTypeSupported(type) { return type === "audio/mp4"; } }
  assert.equal(recorderMimeType(Recorder), "audio/mp4");
  assert.equal(recorderMimeType(), "");
});

test("resamples mono audio to the speech model sample rate", () => {
  const result = resampleAudio(new Float32Array([0, 1, 0, -1]), 32000);
  assert.equal(result.length, 2);
  assert.deepEqual([...result], [0, 0]);
});

test("uses one multilingual model with optional explicit locale hints", () => {
  assert.equal(transcriberLanguage("hi-IN"), "hindi");
  assert.equal(transcriberLanguage("bn-IN"), "bengali");
  assert.equal(transcriberLanguage("ta-IN"), "tamil");
  assert.equal(transcriberLanguage("te-IN"), "telugu");
  assert.equal(transcriberLanguage("auto"), null);
});

test("speaks with a matching regional voice and returns false without a voice", () => {
  const calls = [];
  class FakeUtterance { constructor(text) { this.text = text; } }
  const voice = { lang: "hi-IN" };
  globalThis.SpeechSynthesisUtterance = FakeUtterance;
  globalThis.window = { speechSynthesis: { getVoices: () => [voice], cancel: () => calls.push("cancel"), speak: utterance => calls.push(utterance) } };
  try {
    assert.equal(speak("नमस्ते", "hi-IN"), true);
    assert.equal(calls[0], "cancel");
    assert.equal(calls[1].voice, voice);
    assert.equal(calls[1].lang, "hi-IN");
    const enVoice = { lang: "en-IN" };
    globalThis.window.speechSynthesis.getVoices = () => [voice, enVoice];
    assert.equal(speak("I heard: centre was open", "hi-IN"), true);
    assert.equal(calls[3].voice, enVoice);
    assert.equal(calls[3].lang, "en-IN");
    globalThis.window.speechSynthesis.getVoices = () => [];
    assert.equal(speak("hello", "en-IN"), false);
  } finally {
    delete globalThis.window;
    delete globalThis.SpeechSynthesisUtterance;
  }
});

test("rejects silent or near-silent audio before transcription", () => {
  assert.equal(hasSpeechEnergy(new Float32Array(1600)), false);
  assert.equal(hasSpeechEnergy(new Float32Array([0.0005, -0.0005, 0.0004])), false);
  assert.equal(hasSpeechEnergy(new Float32Array([0.05, -0.04, 0.03])), true);
});
