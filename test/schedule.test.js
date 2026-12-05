import { test } from "node:test";
import assert from "node:assert/strict";
import { groupEvents, phase } from "../public/schedule.js";
import { sampleUfcEvents } from "../src/sample.js";
import { normalizeEvent, normalizeStatus } from "../src/ufc.js";

const now = Date.UTC(2026, 11, 5, 3, 0);

test("live events come first and next-year events stay in upcoming", () => {
  const g = groupEvents(sampleUfcEvents(now), now);
  assert.equal(g.live.length, 1);
  assert.equal(g.upcoming.length, 2);
  assert.ok(g.upcoming[1].startsAt.startsWith("2027"));
  assert.equal(g.past.length, 1);
});

test("an upcoming event whose start time has passed counts as live", () => {
  const e = { startsAt: new Date(now - 3600e3).toISOString(), status: "upcoming" };
  assert.equal(phase(e, now), "live");
});

test("normalizes UFCalendar fields", () => {
  const e = normalizeEvent({
    slug: "ufc-330-2026-08-15", title: "UFC 330", starts_at: "2026-08-15T21:30:00Z",
    status: "completed", venue: { name: "T-Mobile Arena", city: "Las Vegas" },
    card: [{ weight_class: "Welterweight", is_title: true,
      fighter_a: { name: "A" }, fighter_b: { name: "B" },
      result: { method: "Decision - Unanimous", round: 5, time: "5:00" } }],
  });
  assert.equal(e.status, "completed");
  assert.equal(e.venue, "T-Mobile Arena, Las Vegas");
  assert.equal(e.bouts[0].result, "Decision - Unanimous · R5 · 5:00");
  assert.equal(normalizeStatus("in_progress"), "live");
});
