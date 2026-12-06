import { test } from "node:test";
import assert from "node:assert/strict";
import { liveSports } from "../src/live.js";
import { layout } from "../src/pages.js";

const kv = (data) => ({ get: async (k) => data[k] ?? null });
const NOW = Date.UTC(2026, 11, 6, 2, 0);

test("flags only sports with something live", async () => {
  const env = {
    SCHEDULE: kv({
      "nfl:games": { games: [{ state: "live" }, { state: "final" }] },
      "cfb:games": { games: [{ state: "upcoming", startsAt: new Date(NOW + 600000).toISOString() }] },
      "ufc:events": { events: [{ status: "upcoming", startsAt: new Date(NOW - 3600000).toISOString() }] },
      "nba:games": { day: "2026-12-05", games: [{ state: "final" }, { state: "live" }] },
      "nhl:games": { day: "2026-12-05", games: [{ state: "upcoming", startsAt: new Date(NOW + 600000).toISOString() }] },
    }),
  };
  const live = await liveSports(env, NOW);
  assert.equal(live.nfl, true);
  assert.equal(live.cfb, false, "about to kick off is not live");
  assert.equal(live.ufc, true, "card started an hour ago");
  assert.equal(live.nba, true);
  assert.equal(live.nhl, false);
  assert.equal(typeof live.boxing, "boolean");
});

test("no storage means nothing live", async () => {
  const live = await liveSports({}, NOW);
  assert.deepEqual({ ...live, boxing: false }, { nfl: false, cfb: false, nba: false, nhl: false, cbb: false, ufc: false, boxing: false });
});

test("header tabs go NFL, College FB, NBA, College BB, NHL, UFC, Boxing", () => {
  const html = layout({ title: "t", description: "d", canonical: "https://fullslate.live/", body: "", active: "nfl" });
  const order = [...html.matchAll(/<a [^>]*data-sport="(\w+)"/g)].map((m) => m[1]);
  assert.deepEqual(order, ["nfl", "cfb", "nba", "cbb", "nhl", "ufc", "boxing"]);
  assert.match(html, /class="active" aria-current="page" href="\/nfl"/);
});

test("static page headers use the same tab order", async () => {
  const { readFileSync } = await import("node:fs");
  for (const f of ["index", "nfl", "college-football", "nba", "college-basketball", "nhl", "boxing"]) {
    const html = readFileSync(new URL(`../public/${f}.html`, import.meta.url), "utf8");
    const order = [...html.matchAll(/<a [^>]*data-sport="(\w+)"/g)].map((m) => m[1]);
    assert.deepEqual(order, ["nfl", "cfb", "nba", "cbb", "nhl", "ufc", "boxing"], f);
  }
});
