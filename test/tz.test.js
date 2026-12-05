import { test } from "node:test";
import assert from "node:assert/strict";
import { ZONES, dayKeyIn, tzAbbr, tzOffset, zoneLabel, getTz } from "../public/tz.js";

test("every listed time zone is valid", () => {
  for (const [, list] of ZONES) for (const [id] of list) assert.doesNotThrow(() => new Intl.DateTimeFormat("en-US", { timeZone: id }));
});

test("labels, offsets and day keys", () => {
  const d = new Date("2026-12-07T01:00:00Z"); // Sunday 8 PM Eastern
  assert.equal(tzAbbr("America/Chicago", d), "CST");
  assert.equal(tzOffset("Asia/Kolkata", d), "UTC+5:30");
  assert.equal(zoneLabel("Asia/Dubai"), "Dubai / Abu Dhabi");
  assert.equal(dayKeyIn(d, "America/New_York"), "2026-12-06");
  assert.equal(dayKeyIn(d, "Asia/Tokyo"), "2026-12-07");
});

test("falls back to the detected zone without storage", () => {
  assert.ok(getTz());
});
