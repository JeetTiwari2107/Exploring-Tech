import { SUPABASE_PUBLIC_KEY, SUPABASE_URL } from "./config.js";

export function createBackend(url, anonKey, fetcher = (...args) => fetch(...args)) {
  let base = "";
  try {
    const endpoint = new URL(url);
    const local = endpoint.hostname === "localhost" || endpoint.hostname === "127.0.0.1";
    if ((endpoint.protocol === "https:" || (local && endpoint.protocol === "http:")) &&
        endpoint.username === "" && endpoint.password === "" && endpoint.pathname === "/" &&
        !endpoint.search && !endpoint.hash && typeof anonKey === "string" && anonKey.length > 0 &&
        anonKey.length <= 4096 && !/[\r\n\s]/.test(anonKey)) base = endpoint.origin;
  } catch {}
  const enabled = Boolean(base);
  let accessToken = "";
  let currentUser = null;

  async function request(path, { method = "GET", body, token = accessToken, prefer } = {}) {
    if (!enabled) throw new Error("Cloud storage is not configured. Use demo mode or configure Supabase.");
    const response = await fetcher(`${base}${path}`, {
      method,
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${token || anonKey}`,
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...(prefer ? { Prefer: prefer } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      credentials: "omit",
      cache: "no-store",
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      const rawMessage = [payload?.msg, payload?.message, payload?.hint].find(value => typeof value === "string");
      const message = response.status === 429 || /email rate limit/i.test(rawMessage || "")
        ? "Account email limit reached on this demo server. Wait a little while or use local demo mode without signing in."
        : rawMessage;
      const error = new Error(message || "The secure service rejected the request.");
      error.status = response.status;
      throw error;
    }
    return payload;
  }

  async function authenticate(mode, email, password) {
    const path = mode === "signup" ? "/auth/v1/signup" : "/auth/v1/token?grant_type=password";
    const result = await request(path, { method: "POST", body: { email: email.trim(), password }, token: anonKey });
    if (!result?.access_token || !result?.user?.id) {
      throw new Error("Account created. Verify the email, then sign in.");
    }
    accessToken = result.access_token;
    currentUser = { id: result.user.id, email: result.user.email || email.trim() };
    return currentUser;
  }

  function toCloudRow(fields) {
    const activities = new Set(["Pre-school education", "Personal hygiene session", "No additional activity reported"]);
    if (!fields || typeof fields !== "object" || typeof fields.centreOpen !== "boolean" ||
        !Number.isInteger(fields.attendance) || fields.attendance < 0 || fields.attendance > 500 ||
        typeof fields.mealServed !== "boolean" || !Number.isInteger(fields.thrCount) || fields.thrCount < 0 || fields.thrCount > 100 ||
        !activities.has(fields.activity)) throw new TypeError("Complete the demo fields before cloud save.");
    return {
      centre_open: fields.centreOpen, attendance: fields.attendance, meal_served: fields.mealServed,
      thr_count: fields.thrCount, activity: fields.activity, child_name: null,
      weight_kg: null, height_cm: null,
    };
  }

  return {
    enabled,
    user: () => currentUser,
    signIn: (email, password) => authenticate("signin", email, password),
    signUp: (email, password) => authenticate("signup", email, password),
    async signOut() {
      try { if (currentUser) await request("/auth/v1/logout", { method: "POST" }); }
      finally { accessToken = ""; currentUser = null; }
    },
    async listRecords() {
      if (!currentUser) throw new Error("Sign in before opening cloud records.");
      return request("/rest/v1/daily_entries?select=id,created_at&order=created_at.desc&limit=30");
    },
    async saveRecord(fields) {
      if (!currentUser) throw new Error("Sign in before saving to the cloud.");
      const rows = await request("/rest/v1/daily_entries?select=id,created_at", {
        method: "POST", body: toCloudRow(fields), prefer: "return=representation",
      });
      if (!Array.isArray(rows) || rows.length !== 1) throw new Error("The secure service did not confirm the save.");
      return rows[0];
    },
  };
}

const backend = createBackend(SUPABASE_URL, SUPABASE_PUBLIC_KEY);
export const backendEnabled = backend.enabled;
export const backendUser = backend.user;
export const signIn = backend.signIn;
export const signUp = backend.signUp;
export const signOut = backend.signOut;
export const listCloudRecords = backend.listRecords;
export const saveCloudRecord = backend.saveRecord;
