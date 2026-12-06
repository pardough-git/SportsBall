import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { weekPage, teamPage, teamGames, teamRecord, currentWeek, seasonResponse, weekLabel } from "../src/seasons.js";
import { teamSlug } from "../public/team-slug.js";

const team = (full, name, score = "", winner = false) => ({ full, name, abbr: name.slice(0, 3).toUpperCase(), slug: teamSlug(full), rank: null, score, winner });
const game = (id, iso, state, home, away, extra = {}) => ({ id, startsAt: iso, state, detail: state === "final" ? "Final" : "", tv: "CBS", note: "", home, away, ...extra });
const DATA = {
  league: "nfl", season: 2026, weeks: [
    { seasonType: 2, week: 1, games: [game("1", "2026-09-10T00:20:00Z", "final", team("Kansas City Chiefs", "Chiefs", "27", true), team("Baltimore Ravens", "Ravens", "20"))] },
    { seasonType: 2, week: 2, games: [game("2", "2026-09-14T17:00:00Z", "final", team("Buffalo Bills", "Bills", "24", true), team("Kansas City Chiefs", "Chiefs", "21"))] },
    { seasonType: 2, week: 3, games: [game("3", "2026-09-21T17:00:00Z", "upcoming", team("Kansas City Chiefs", "Chiefs"), team("Denver Broncos", "Broncos"))] },
  ],
};

test("slugs team names", () => {
  assert.equal(teamSlug("Texas A&M Aggies"), "texas-a-and-m-aggies");
  assert.equal(teamSlug("Hawai'i Rainbow Warriors"), "hawaii-rainbow-warriors");
  assert.equal(teamSlug("San José State Spartans"), "san-jose-state-spartans");
});

test("team page shows record, results and remaining schedule", () => {
  const games = teamGames(DATA, "kansas-city-chiefs");
  assert.equal(games.length, 3);
  assert.deepEqual(teamRecord(games), { w: 1, l: 1, t: 0 });
  const html = teamPage("nfl", "kansas-city-chiefs", games);
  assert.match(html, /<h1>Kansas City Chiefs<\/h1>/);
  assert.match(html, /<strong>1-1<\/strong>/);
  assert.match(html, /Remaining Schedule/);
  assert.match(html, /href="\/nfl\/team\/denver-broncos"/);
  assert.match(html, /"@type":"SportsTeam"/);
  assert.match(html, /class="active" aria-current="page" href="\/nfl"/);
});

test("week page and the week the season page opens on", () => {
  assert.equal(currentWeek(DATA).week, 3);
  const html = weekPage("nfl", DATA, DATA.weeks[0]);
  assert.match(html, /NFL 2026: Week 1/);
  assert.match(html, /href="\/nfl\/2026\/week-3"/);
  assert.equal(weekLabel("nfl", 3, 5), "Super Bowl");
  assert.equal(weekLabel("cfb", 3, 1), "Bowls & Playoff");
});

test("routes read the data file and live KV, never ESPN", async () => {
  let calls = 0;
  globalThis.fetch = async () => { calls++; return new Response("no", { status: 500 }); };
  const live = { games: [{ ...DATA.weeks[2].games[0], state: "live", detail: "5:00 - 2nd", home: { ...DATA.weeks[2].games[0].home, score: "7" }, away: { ...DATA.weeks[2].games[0].away, score: "3" } }] };
  const env = {
    ASSETS: { fetch: async (req) => (new URL(req.url).pathname === "/data/football/nfl-2026.json" ? Response.json(structuredClone(DATA)) : new Response("nf", { status: 404 })) },
    SCHEDULE: { get: async (k) => (k === "nfl:games" ? live : null) },
  };
  const get = (p) => seasonResponse(new Request("https://fullslate.live" + p), env, { waitUntil() {} });
  let res = await get("/nfl/team/kansas-city-chiefs");
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, /LIVE/);
  assert.match(html, /7-3 · 5:00 - 2nd/);
  res = await get("/nfl/2026");
  assert.match(await res.text(), /NFL 2026: Week 3/);
  assert.equal((await get("/nfl/2026/week-2")).status, 200);
  assert.equal((await get("/nfl/2026/week-9")).status, 404);
  assert.equal((await get("/nfl/team/nobody")).status, 404);
  assert.equal((await get("/nfl/team/Kansas City Chiefs")).status, 301);
  assert.equal(await get("/nfl"), null);
  assert.equal(calls, 0);
});

// Checks the real data file when it exists (the daily build runs this).
for (const league of ["nfl", "cfb"]) {
  const file = new URL(`../public/data/football/${league}-2026.json`, import.meta.url);
  test(`${league} 2026 data looks complete`, { skip: !fs.existsSync(file) }, () => {
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    const reg = data.weeks.filter((w) => w.seasonType === 2);
    const ids = new Set();
    for (const w of data.weeks) for (const g of w.games) { assert.ok(!ids.has(g.id), `duplicate game ${g.id}`); ids.add(g.id); }
    if (league === "nfl") {
      assert.equal(reg.length, 18);
      const counts = {};
      for (const w of reg) for (const g of w.games) for (const s of [g.home.slug, g.away.slug]) counts[s] = (counts[s] ?? 0) + 1;
      assert.equal(Object.keys(counts).length, 32);
      for (const [s, n] of Object.entries(counts)) assert.equal(n, 17, `${s} has ${n} games`);
    } else {
      assert.ok(reg.length >= 14, `only ${reg.length} weeks`);
      assert.ok(ids.size > 700, `only ${ids.size} games`);
    }
  });
}

test("NFL division standings from final scores", async () => {
  const { nflStandings, NFL_DIVISIONS } = await import("../src/seasons.js");
  assert.equal(Object.values(NFL_DIVISIONS).flat().length, 32);
  const t = (full, name, score, winner) => ({ ...team(full, name, score, winner) });
  const data = { weeks: [
    { seasonType: 2, week: 1, games: [
      game("a", "2026-09-10T00:20:00Z", "final", t("Kansas City Chiefs", "Chiefs", "27", true), t("Denver Broncos", "Broncos", "20")),
      game("b", "2026-09-10T00:20:00Z", "final", t("Las Vegas Raiders", "Raiders", "10"), t("Buffalo Bills", "Bills", "13", true)),
      game("c", "2026-09-17T00:20:00Z", "upcoming", t("Los Angeles Chargers", "Chargers"), t("Kansas City Chiefs", "Chiefs")),
    ] },
    { seasonType: 3, week: 1, games: [game("p", "2027-01-10T00:20:00Z", "final", t("Kansas City Chiefs", "Chiefs", "0"), t("Denver Broncos", "Broncos", "30", true))] },
  ] };
  const west = nflStandings(data).find((d) => d.division === "AFC West").teams;
  assert.deepEqual(west.map((r) => [r.slug, r.w, r.l, r.dw, r.dl]), [
    ["kansas-city-chiefs", 1, 0, 1, 0], ["los-angeles-chargers", 0, 0, 0, 0], ["las-vegas-raiders", 0, 1, 0, 0], ["denver-broncos", 0, 1, 0, 1],
  ]); // playoff game not counted; Raiders ahead on point differential
  const html = weekPage("nfl", { ...data, weeks: data.weeks }, data.weeks[0]);
  assert.match(html, /id="standings"/);
  assert.match(html, /2026 Season<\/a> · <a href="#standings">Division Standings/);
  assert.doesNotMatch(weekPage("cfb", data, data.weeks[0]), /id="standings"/);
});

test("after the last regular-season week, the rest of the season (bowls) comes from the season file", async () => {
  const { upcomingFromSeason } = await import("../src/seasons.js");
  const now = Date.parse("2026-12-06T13:00:00Z");
  const g = (id, at, state = "upcoming") => ({ id, startsAt: at, state, home: { name: "A" }, away: { name: "B" } });
  const data = { weeks: [
    { seasonType: 2, week: 14, games: [g("1", "2026-12-05T20:00Z", "final")] },
    { seasonType: 2, week: 15, games: [g("2", "2026-12-12T20:00Z")] },
    { seasonType: 3, week: 1, games: [g("4", "2027-01-20T00:00Z"), g("3", "2026-12-19T20:00Z")] },
  ] };
  const rest = upcomingFromSeason(data, "cfb", [g("1", "2026-12-05T20:00Z", "final")], now);
  assert.deepEqual(rest.games.map((x) => x.id), ["2", "3", "4"]);
  assert.equal(rest.label, "Bowl Season");
  assert.equal(upcomingFromSeason(data, "cfb", [], Date.parse("2027-03-01T00:00Z")), null);
});
