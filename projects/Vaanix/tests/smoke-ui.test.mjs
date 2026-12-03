import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const html = readFileSync(resolve(root, "index.html"), "utf8");
const appJs = readFileSync(resolve(root, "src/app.js"), "utf8");

test("index.html provides every DOM element ID wired in src/app.js", () => {
  const ids = [...appJs.matchAll(/\$\("([a-zA-Z0-9_-]+)"\)/g)].map(match => match[1]);
  assert.ok(ids.length >= 25);
  for (const id of ids) {
    assert.match(html, new RegExp(`id=["']${id}["']`), `Missing #${id} in index.html`);
  }
});

test("app.js records voice locally before transcription and uses script-matched read-back", () => {
  assert.match(appJs, /navigator\.mediaDevices\.getUserMedia/);
  assert.match(appJs, /recorder\.start\(250\)/);
  assert.match(appJs, /transcribeOnDevice/);
  assert.doesNotMatch(appJs, /\["weightKg"|\["heightCm"|\["childName"/);
  assert.match(appJs, /Tap the microphone again to stop and transcribe/);
  assert.doesNotMatch(appJs, /createSpeechRecognition/);
  assert.match(appJs, /मैंने सुना:/);
  assert.match(appJs, /I heard:/);
  assert.match(appJs, /Speech captured, fields need review/);
  assert.match(appJs, /if\(!transcript\.trim\(\)\)/);
  assert.doesNotMatch(appJs, /Maine suna:/);
  assert.match(appJs, /hasSpeechEnergy/);
});
