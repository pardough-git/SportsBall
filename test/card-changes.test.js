import { test } from "node:test";
import assert from "node:assert/strict";
import { readUfc, mergeCard } from "../src/worker.js";
import { normalizeEvent } from "../src/ufc.js";

function fakeKV() {
  const m = new Map();
  return {
    async get(k, type) { const v = m.get(k); return v == null ? null : type === "json" ? JSON.parse(v) : v; },
    async put(k, v) { m.set(k, v); },
  };
}

const bout = (a, b, extra = {}) => ({ a, b, weightClass: "Middleweight", isTitle: false, isMain: false, section: "", result: "", ...extra });

test("a hand-checked card replaces a stale API card (rebooked main event)", async () => {
  const kv = fakeKV();
  await kv.put("ufc:events", JSON.stringify({ source: "ufcalendar", events: [{
    id: "ufc-fight-night-2026-12-05", title: "UFC Fight Night", startsAt: "2026-12-05T15:00:00Z", venue: "x",
    bouts: [bout("Israel Adesanya", "Shara Magomedov", { isMain: true }), bout("Ian Machado Garry", "Yaroslav Amosov")],
  }] }));
  const { events } = await readUfc({ SCHEDULE: kv });
  const names = events[0].bouts.map((b) => `${b.a} vs ${b.b}`);
  assert.equal(names[0], "Israel Adesanya vs Roman Kopylov");
  assert.ok(!names.some((n) => n.includes("Magomedov")));
});

test("results from the API carry over to the matching hand-checked bout", () => {
  const out = mergeCard(
    [bout("Ion Cuțelaba", "Magomed Tuchalov"), bout("A Person", "B Person")],
    [bout("Magomed Tuchalov", "Ion Cutelaba", { result: "KO/TKO · R1 · 2:10", section: "main" }), bout("Old", "Pairing", { result: "Decision" })],
  );
  assert.equal(out.length, 2);
  assert.equal(out[0].result, "KO/TKO · R1 · 2:10");
  assert.equal(out[0].section, "main");
  assert.equal(out[1].result, "");
});

test("bouts the API marks as cancelled are dropped", () => {
  const e = normalizeEvent({ slug: "x", starts_at: "2027-01-01T00:00:00Z", card: [
    { fighter_a: { name: "A" }, fighter_b: { name: "B" }, status: "cancelled" },
    { fighter_a: { name: "C" }, fighter_b: { name: "D" }, is_cancelled: true },
    { fighter_a: { name: "E" }, fighter_b: { name: "F" } },
  ] });
  assert.deepEqual(e.bouts.map((b) => b.a), ["E"]);
});
