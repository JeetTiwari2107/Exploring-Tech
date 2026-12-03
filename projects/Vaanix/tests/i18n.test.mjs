import test from "node:test";
import assert from "node:assert/strict";
import { setLanguage, t } from "../src/i18n.js";

test("localizes primary screen labels in all five launch languages", () => {
  const labels = [
    { dataset: { i18n: "subtitle" }, textContent: "" },
    { dataset: { i18n: "confirm" }, textContent: "" },
    { dataset: { i18n: "intro" }, textContent: "" },
  ];
  const placeholder = { dataset: { i18nPlaceholder: "type" }, placeholder: "" };
  globalThis.document = {
    documentElement: { lang: "" },
    querySelectorAll: selector => selector === "[data-i18n]" ? labels : [placeholder],
  };
  const translations = new Map();
  for (const language of ["hi-IN", "en-IN", "bn-IN", "ta-IN", "te-IN"]) {
    setLanguage(language);
    translations.set(language, labels.map(node => node.textContent));
    assert.equal(document.documentElement.lang, language.slice(0, 2));
    assert.ok(placeholder.placeholder.length > 0);
  }
  assert.equal(new Set(translations.values()).size, 5);
  assert.match(translations.get("en-IN")[2], /ASIA VISION.*INDIA DEMO/);
  assert.match(translations.get("hi-IN")[2], /भारत डेमो/);
  assert.match(t("centreOpen"), /కేంద్రం/);
  delete globalThis.document;
});

test("unknown locales fall back to English", () => {
  const nodes = [{ dataset: { i18n: "confirm" }, textContent: "" }];
  globalThis.document = { documentElement: { lang: "" }, querySelectorAll: () => nodes };
  setLanguage("xx-XX");
  assert.equal(nodes[0].textContent, "Confirm and save");
  delete globalThis.document;
});
