import test from "node:test";
import assert from "node:assert/strict";
import { toEnglishFieldSummary } from "../src/translation.js";

test("renders parsed fields as a local English summary", () => {
  assert.equal(toEnglishFieldSummary({
    centreOpen: true, attendance: 24, mealServed: true, thrCount: 3,
    activity: "Pre-school education",
    growthEntries: [{ name: "Meena", weightKg: 11.2, heightCm: null }],
  }), "Centre was open · 24 children attended · Hot meal was served · 3 women received THR · Activity: Pre-school education · Meena weight 11.2 kg");
});

test("handles false values, partial records, and empty input", () => {
  assert.equal(toEnglishFieldSummary({ centreOpen: false, mealServed: false, growthEntries: [] }), "Centre was closed · Hot meal was not served");
  assert.equal(toEnglishFieldSummary(null), "");
});

test("does not interpolate absent growth measurements", () => {
  assert.equal(toEnglishFieldSummary({ growthEntries: [{ name: "Meena", weightKg: null, heightCm: 102 }] }), "Meena height 102 cm");
});
