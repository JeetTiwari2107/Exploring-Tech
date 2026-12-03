import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createBackend } from "../src/backend.js";

test("rejects cloud access until a user has signed in", async () => {
  const api = createBackend("https://project.supabase.co", "public-anon-key", async () => { throw new Error("unexpected request"); });
  await assert.rejects(api.listRecords(), /Sign in/);
  await assert.rejects(api.saveRecord({}), /Sign in/);
});

test("keeps tokens in memory and uses authenticated, no-cookie API requests", async () => {
  const calls = [];
  const api = createBackend("https://project.supabase.co", "public-anon-key", async (url, options) => {
    calls.push({ url, options });
    if (url.includes("grant_type=password")) return { ok: true, json: async () => ({ access_token: "test-access-token", user: { id: "user-a", email: "a@example.test" } }) };
    if (url.includes("/rest/v1/")) return { ok: true, json: async () => [{ id: "entry-1" }] };
    throw new Error("Unexpected request URL");
  });
  assert.deepEqual(await api.signIn(" a@example.test ", "password-test"), { id: "user-a", email: "a@example.test" });
  const fields = { centreOpen: true, attendance: 4, mealServed: true, thrCount: 2, activity: "No additional activity reported", growthEntries: [] };
  await assert.rejects(api.saveRecord({ attendance: 4 }), /Complete the demo fields/);
  assert.equal(calls.filter(call => call.url.includes("/rest/v1/")).length, 0);
  const saved = await api.saveRecord(fields);
  assert.equal(saved.id, "entry-1");
  const cloudCall = calls.find(call => call.url.includes("/rest/v1/"));
  assert.equal(cloudCall.options.headers.Authorization, "Bearer test-access-token");
  assert.equal(cloudCall.options.headers.apikey, "public-anon-key");
  assert.equal(cloudCall.options.credentials, "omit");
  assert.equal(cloudCall.options.cache, "no-store");
  assert.deepEqual(JSON.parse(cloudCall.options.body), { centre_open: true, attendance: 4, meal_served: true, thr_count: 2, activity: "No additional activity reported", child_name: null, weight_kg: null, height_cm: null });
  assert.equal(api.user().id, "user-a");
});

test("rejects insecure or credential-bearing backend URLs", async () => {
  const fetcher = async () => { throw new Error("fetch must not run"); };
  for (const url of ["http://example.com", "https://user:pass@example.com", "https://example.com/path", "https://example.com/?q=1"]) {
    const api = createBackend(url, "public-anon-key", fetcher);
    assert.equal(api.enabled, false);
    await assert.rejects(api.signIn("a@example.test", "password-test"), /not configured/);
  }
  assert.equal(createBackend("http://127.0.0.1:54321", "local-anon-key", fetcher).enabled, true);
});

test("surfaces server errors without treating them as successful saves", async () => {
  const api = createBackend("https://project.supabase.co", "public-anon-key", async () => ({
    ok: false, status: 403, json: async () => ({ message: "row-level security denied this row" }),
  }));
  await assert.rejects(api.signIn("a@example.test", "password-test"), error => error.status === 403 && /row-level security/.test(error.message));
  assert.equal(api.user(), null);
});

test("explains Supabase email rate limit errors clearly", async () => {
  const api = createBackend("https://project.supabase.co", "public-anon-key", async () => ({
    ok: false, status: 429, json: async () => ({ msg: "email rate limit exceeded" }),
  }));
  await assert.rejects(api.signUp("a@example.test", "password-test"), error => error.status === 429 && /local demo mode/i.test(error.message));
});

test("migration enables row security and scopes every data operation to auth.uid()", async () => {
  const sql = await readFile(new URL("../supabase/migrations/20261130083850_daily_entries.sql", import.meta.url), "utf8");
  assert.match(sql, /enable row level security/i);
  assert.match(sql, /force row level security/i);
  assert.match(sql, /for select to authenticated\s+using \(\(select auth\.uid\(\)\) = user_id\)/i);
  assert.match(sql, /for insert to authenticated\s+with check \(\(select auth\.uid\(\)\) = user_id\)/i);
  assert.match(sql, /for delete to authenticated\s+using \(\(select auth\.uid\(\)\) = user_id\)/i);
  assert.match(sql, /revoke all on public\.daily_entries from anon, authenticated/i);
  assert.match(sql, /child_name text not null check \(child_name in/i);
  assert.match(sql, /attendance integer not null check \(attendance between 0 and 500\)/i);
  const policyTests = await readFile(new URL("../supabase/tests/daily_entries_rls.test.sql", import.meta.url), "utf8");
  assert.match(policyTests, /a worker reads only their own rows/i);
  assert.match(policyTests, /cannot insert a row for another account/i);
  assert.match(policyTests, /anonymous clients have no table grant/i);
});

test("follow-up migration keeps existing rows and makes growth details optional", async () => {
  const sql = await readFile(new URL("../supabase/migrations/20261130083851_optional_child_growth.sql", import.meta.url), "utf8");
  assert.match(sql, /alter column child_name drop not null/i);
  assert.match(sql, /drop constraint if exists daily_entries_growth_value/i);
});

test("policy rename preserves per-user RLS checks", async () => {
  const sql = await readFile(new URL("../supabase/migrations/20261130083852_vaanix_policy_names.sql", import.meta.url), "utf8");
  assert.match(sql, /create policy "Vaanix users read their own entries"[\s\S]*using \(\(select auth\.uid\(\)\) = user_id\)/i);
  assert.match(sql, /create policy "Vaanix users insert their own entries"[\s\S]*with check \(\(select auth\.uid\(\)\) = user_id\)/i);
  assert.match(sql, /create policy "Vaanix users delete their own entries"[\s\S]*using \(\(select auth\.uid\(\)\) = user_id\)/i);
});
