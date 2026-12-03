import test from "node:test";
import assert from "node:assert/strict";
import { clearRecords, loadRecords, markMockQueueSynced, saveRecord } from "../src/storage.js";

const STORAGE_KEY = "boliye-demo-records-v2";
const fields = {
  centreOpen: true,
  attendance: 4,
  mealServed: false,
  thrCount: 2,
  activity: "No additional activity reported",
  growthEntries: [{ name: "Meena", weightKg: 11.2, heightCm: 100 }],
};

function installStorage(initial = new Map()) {
  const values = initial;
  globalThis.localStorage = {
    getItem: key => values.has(key) ? values.get(key) : null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: key => values.delete(key),
  };
  return values;
}

test("saves and reloads a cloned fictional demo record", () => {
  installStorage();
  try {
    const record = saveRecord(fields, false);
    fields.growthEntries[0].weightKg = 50;
    assert.equal(record.fields.growthEntries[0].weightKg, 11.2);
    assert.equal(record.syncStatus, "saved locally in demo");
    assert.equal(loadRecords()[0].id, record.id);
  } finally {
    clearRecords();
    delete globalThis.localStorage;
  }
});

test("keeps only the newest ten entries and marks offline queue locally", () => {
  installStorage();
  try {
    const saved = [];
    for (let i = 0; i < 12; i++) saved.push(saveRecord(fields, true));
    assert.equal(loadRecords().length, 10);
    assert.equal(loadRecords()[0].id, saved.at(-1).id);
    assert.ok(loadRecords().every(record => record.syncStatus === "waiting in mock queue"));
    const marked = markMockQueueSynced();
    assert.ok(marked.every(record => record.syncStatus === "marked synced in demo (no server)"));
    assert.ok(loadRecords().every(record => record.syncStatus.includes("no server")));
  } finally {
    clearRecords();
    delete globalThis.localStorage;
  }
});

test("rejects unsupported fields and invalid roster values before saving", () => {
  installStorage();
  try {
    assert.throws(() => saveRecord({ ...fields, unexpected: "value" }, false), /Invalid fictional mock fields/);
    assert.throws(() => saveRecord({ ...fields, growthEntries: [{ name: "Real Person", weightKg: 20, heightCm: 100 }] }, false), /Invalid fictional mock fields/);
    assert.deepEqual(loadRecords(), []);
  } finally {
    clearRecords();
    delete globalThis.localStorage;
  }
});

test("clears corrupted local records instead of loading them", () => {
  const values = installStorage(new Map([[STORAGE_KEY, JSON.stringify([{ schemaVersion: 99 }])]]));
  try {
    assert.deepEqual(loadRecords(), []);
    assert.equal(values.has(STORAGE_KEY), false);
  } finally {
    delete globalThis.localStorage;
  }
});

test("reports storage quota failures without claiming a save", () => {
  globalThis.localStorage = {
    getItem: () => null,
    setItem: () => { throw new DOMException("quota", "QuotaExceededError"); },
    removeItem: () => {},
  };
  try {
    assert.throws(() => saveRecord(fields, false), /local storage is unavailable/);
  } finally {
    delete globalThis.localStorage;
  }
});
