import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluate } from "../scripts/check-health.mjs";

const now = Date.UTC(2026, 11, 5, 13);
const iso = (hoursAgo) => new Date(now - hoursAgo * 3600e3).toISOString();
const good = {
  hasKey: true, hasStorage: true, cachedEvents: 10, cachedAt: iso(12), lastAttempt: iso(5), lastError: null, callsThisMonth: 20,
  football: { nfl: { games: 16, updatedAt: iso(1), lastError: null }, cfb: { games: 40, updatedAt: iso(1), lastError: null } },
};

test("healthy status has no problems", () => {
  assert.deepEqual(evaluate(good, now).problems, []);
});

test("flags missing key, stale UFC list and stale football", () => {
  const s = { ...good, hasKey: false, cachedAt: iso(40), football: { ...good.football, cfb: { games: 0, updatedAt: iso(30), overdue: 3 } } };
  const p = evaluate(s, now).problems.join("\n");
  assert.match(p, /UFCALENDAR_KEY/);
  assert.match(p, /event list last updated 40\.0h ago/);
  assert.match(p, /College football: 3 game\(s\) not updated after kickoff \(games last changed 30\.0h ago\)/);
});

test("flags a recent API error but not an old one", () => {
  assert.match(evaluate({ ...good, lastError: "list: 401" }, now).problems.join(), /401/);
  assert.deepEqual(evaluate({ ...good, lastError: "list: 401", lastAttempt: iso(48), cachedAt: iso(12) }, now).problems, []);
});

test("a quiet stretch with no changed games is not a problem", () => {
  const s = { ...good, football: { ...good.football, nfl: { games: 14, updatedAt: iso(33), overdue: 0 } } };
  assert.deepEqual(evaluate(s, now).problems, []);
});
