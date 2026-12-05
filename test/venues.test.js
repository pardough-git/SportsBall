import { test } from "node:test";
import assert from "node:assert/strict";
import { venueText } from "../src/ufc.js";
import { readUfc } from "../src/worker.js";

test("reads venue from several API shapes", () => {
  assert.equal(venueText("T-Mobile Arena, Las Vegas"), "T-Mobile Arena, Las Vegas");
  assert.equal(venueText({ name: "Meta Apex", city: "Las Vegas", country: "United States" }), "Meta Apex, Las Vegas, United States");
  assert.equal(venueText({ name: "Kia Center", city: { name: "Orlando" }, state: { code: "FL" } }), "Kia Center, Orlando, FL");
  assert.equal(venueText(null, { venue_name: "Rocket Arena", city: "Cleveland" }), "Rocket Arena, Cleveland");
  assert.equal(venueText(undefined, { location: "Riyadh, Saudi Arabia" }), "Riyadh, Saudi Arabia");
  assert.equal(venueText(undefined, {}), "");
});

test("fills missing venues from the hand-entered list, keeps API venues", async () => {
  const m = new Map();
  const kv = { async get(k, t) { const v = m.get(k); return v == null ? null : t === "json" ? JSON.parse(v) : v; }, async put(k, v) { m.set(k, v); } };
  await kv.put("ufc:events", JSON.stringify({ source: "ufcalendar", events: [
    { id: "ufc-337-2027-02-20", title: "UFC 337", startsAt: "2027-02-20T22:00:00Z", venue: "", bouts: [] },
    { id: "x", title: "UFC Fight Night", startsAt: "2027-01-23T22:00:00Z", venue: "", bouts: [] },
    { id: "ufc-335-2026-12-13", title: "UFC 335", startsAt: "2026-12-13T01:00:00Z", venue: "From API", bouts: [] },
  ] }));
  const { events } = await readUfc({ SCHEDULE: kv });
  assert.equal(events[0].venue, "Kia Center, Orlando, FL");
  assert.equal(events[1].venue, "Meta Apex, Las Vegas, NV");
  assert.equal(events[2].venue, "From API");
});
