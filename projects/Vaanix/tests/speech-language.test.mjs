import test from "node:test";
import assert from "node:assert/strict";
import { detectTranscriptLanguage, preferredSpeechLanguage } from "../src/speech.js";

test("uses the browser locale as a fast first-language default", () => {
  assert.equal(preferredSpeechLanguage("ta-IN"), "ta-IN");
  assert.equal(preferredSpeechLanguage("bn-BD"), "bn-IN");
  assert.equal(preferredSpeechLanguage("fr-FR"), "en-IN");
});

test("recognizes supported scripts from a browser speech transcript", () => {
  assert.equal(detectTranscriptLanguage("केंद्र खुला था"), "hi-IN");
  assert.equal(detectTranscriptLanguage("আজ কেন্দ্র খোলা ছিল"), "bn-IN");
  assert.equal(detectTranscriptLanguage("மையம் திறந்தது"), "ta-IN");
  assert.equal(detectTranscriptLanguage("కేంద్రం తెరిచి ఉంది"), "te-IN");
  assert.equal(detectTranscriptLanguage("Aaj kendra khula tha"), "hi-IN");
  assert.equal(detectTranscriptLanguage("The centre was open"), "en-IN");
  assert.equal(detectTranscriptLanguage("123"), null);
});
