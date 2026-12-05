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

test("cron fills fight cards for the next events within budget", async () => {
  const day = 24 * 3600e3;
  const t0 = Date.UTC(2030, 5, 5, 0, 15) // no hand-checked cards on these dates;
  const list = [
    { slug: "ufc-fn-a", title: "UFC Fight Night: A vs B", starts_at: new Date(t0 + 0.5 * day).toISOString(), status: "scheduled" },
    { slug: "ufc-335", title: "UFC 335", starts_at: new Date(t0 + 7 * day).toISOString(), status: "scheduled" },
  ];
  const urls = [];
  globalThis.fetch = async (url) => {
    urls.push(String(url));
    if (String(url).includes("?org=ufc")) return Response.json({ data: list });
    const slug = String(url).split("/").pop();
    return Response.json({ data: { ...list.find((e) => e.slug === slug),
      card: [{ fighter_a: { name: "A" }, fighter_b: { name: "B" }, weight_class: "Middleweight", is_main: true }] } });
  };
  const { runScheduled } = await import("../src/worker.js");
  const env = { UFCALENDAR_KEY: "k", SCHEDULE: fakeKV() };
  await runScheduled(env, t0);               // list
  await runScheduled(env, t0 + 8 * 3600e3);  // card for next event
  await runScheduled(env, t0 + 16 * 3600e3); // next event is <3 days away: refresh it again
  const data = await readUfc(env);
  assert.equal(urls.length, 3);
  assert.ok(urls[1].endsWith("/ufc-fn-a"));
  assert.ok(urls[2].endsWith("/ufc-fn-a"));
  assert.equal(data.events[0].bouts[0].a, "A");
  // A new list fetch keeps the stored card.
  await runScheduled(env, t0 + day);
  assert.equal((await readUfc(env)).events[0].bouts.length, 1);
});

test("full refresh mode fetches every upcoming card", async () => {
  const day = 24 * 3600e3;
  const t0 = Date.UTC(2026, 11, 5, 0, 15);
  const list = [1, 2, 3, 4].map((i) => ({ slug: `ev-${i}`, title: `UFC ${i}`, starts_at: new Date(t0 + i * day).toISOString() }));
  let calls = 0;
  globalThis.fetch = async (url) => {
    calls++;
    if (String(url).includes("?org=ufc")) return Response.json({ data: list });
    const slug = String(url).split("/").pop();
    return Response.json({ data: { ...list.find((e) => e.slug === slug), card: [{ fighter_a: "X", fighter_b: "Y" }] } });
  };
  const { runScheduled } = await import("../src/worker.js");
  const env = { UFCALENDAR_KEY: "k", SCHEDULE: fakeKV(), UFC_FULL_REFRESH: "true", UFC_MONTHLY_CAP: 25000 };
  await runScheduled(env, t0);
  assert.equal(calls, 5);
  assert.ok((await readUfc(env)).events.every((e) => e.bouts.length === 1));
});

test("hand-entered cards fill events the API left empty", async () => {
  const kv = fakeKV();
  await kv.put("ufc:events", JSON.stringify({ source: "ufcalendar", events: [
    { id: "ufc-335-2026-12-13", title: "UFC 335", startsAt: "2026-12-13T01:00:00Z", bouts: [] },
    { id: "other-id", title: "UFC Fight Night", startsAt: "2027-01-17T00:00:00Z", bouts: [] },
  ] }));
  const data = await readUfc({ SCHEDULE: kv });
  assert.equal(data.events[0].bouts[0].a, "Charles Oliveira");
  assert.equal(data.events[1].bouts[0].a, "Yair Rodriguez");
});
