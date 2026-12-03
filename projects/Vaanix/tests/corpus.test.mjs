import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { parseDailyEntry, parseWeightCorrection } from "../src/parser.js";
import { detectTranscriptLanguage } from "../src/speech.js";

const corpus = JSON.parse(await readFile(new URL("./fixtures/feature-corpus.json", import.meta.url), "utf8"));

test(`parses ${corpus.info.positiveEntryCount} complete synthetic voice examples`, () => {
  for (const sample of corpus.positive) {
    const result = parseDailyEntry(sample.transcript);
    const child = result.fields.growthEntries[0];
    assert.deepEqual({
      centreOpen: result.fields.centreOpen,
      attendance: result.fields.attendance,
      mealServed: result.fields.mealServed,
      thrCount: result.fields.thrCount,
      activity: result.fields.activity,
      childName: child?.name ?? null,
      weightKg: child?.weightKg ?? null,
      heightCm: child?.heightCm ?? null,
    }, sample.expected, `${sample.id}: ${sample.transcript}`);
    assert.deepEqual(result.missing, [], sample.id);
    assert.deepEqual(result.warnings, [], sample.id);
    assert.deepEqual(result.ambiguities, [], sample.id);
  }
});

test(`parses supported English and Hindi count words from the ${corpus.info.numberWordCount}-case corpus`, () => {
  for (const sample of corpus.numberWords) {
    assert.equal(parseDailyEntry(sample.transcript).fields.attendance, sample.attendance, sample.transcript);
  }
});

test(`does not throw on ${corpus.info.fuzzCaseCount} generated Unicode, punctuation, and long-input cases`, () => {
  for (const sample of corpus.fuzz) {
    const result = parseDailyEntry(sample.transcript);
    assert.ok(result && result.fields && Array.isArray(result.missing) && Array.isArray(result.warnings), sample.id);
  }
});

test(`handles ${corpus.info.invalidCaseCount} invalid, partial, and adversarial inputs without throwing`, () => {
  for (const sample of corpus.invalid) {
    const result = parseDailyEntry(sample.transcript);
    assert.ok(result && result.fields && Array.isArray(result.warnings), sample.id);
    if (sample.kind === "missing") assert.equal(result.missing.length > 0, true, sample.id);
    if (sample.warning) assert.ok(result.warnings.some(({ type, field }) => type === sample.warning.type && field === sample.warning.field), sample.id);
    if (sample.id === "number-word-inside-none") assert.equal(result.fields.attendance, null);
  }
});

test(`distinguishes ${corpus.info.mealVariantCount} positive and negative meal phrases`, () => {
  for (const sample of corpus.mealVariants) {
    assert.equal(parseDailyEntry(sample.transcript).fields.mealServed, sample.mealServed, sample.transcript);
  }
});

test(`parses ${corpus.info.correctionCaseCount} correction phrases without extracting numbers from labels`, () => {
  for (const sample of corpus.corrections) {
    assert.equal(parseWeightCorrection(sample.transcript), sample.expected, sample.transcript);
  }
});

test(`detects the expected language for ${corpus.info.languageCaseCount} transcript script samples`, () => {
  for (const sample of corpus.languageTranscripts) {
    assert.equal(detectTranscriptLanguage(sample.transcript), sample.expected, `${sample.language}: ${sample.transcript}`);
  }
});
