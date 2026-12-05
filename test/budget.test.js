import { test } from "node:test";
import assert from "node:assert/strict";
import { refreshUfc, readUfc } from "../src/worker.js";

function fakeKV() {
  const m = new Map();
  return {
    async get(k, type) { const v = m.get(k); return v == null ? null : type === "json" ? JSON.parse(v) : v; },
    async put(k, v) { m.set(k, v); },
  };
}

test("stops calling the API at the monthly cap", async () => {
  let calls = 0;
  globalThis.fetch = async () => { calls++; return new Response(JSON.stringify({ data: [] }), { status: 200 }); };
  const env = { UFCALENDAR_KEY: "k", SCHEDULE: fakeKV(), UFC_MONTHLY_CAP: 3 };
  for (let i = 0; i < 10; i++) await refreshUfc(env);
  assert.equal(calls, 3);
});

test("visitors read the cache and don't call the API", async () => {
  let calls = 0;
  globalThis.fetch = async () => { calls++; return new Response("nope", { status: 500 }); };
  const env = { UFCALENDAR_KEY: "k", SCHEDULE: fakeKV() };
  for (let i = 0; i < 50; i++) await readUfc(env);
  assert.equal(calls, 1); // one first-visit attempt, then none for 8 hours
});
