import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { runFootball, readLeague, nextKey, isDue } from "../src/football.js";
import { expandSeason } from "../src/nba.js";
import { nhlStandings, nhlTable, nhlTeamGames, countsInStandings, extraTime, currentDay, dayPage, seasonPage, nhlTeamPage, nhlResponse, nhlPaths } from "../src/nhl.js";
import { NHL_TEAM_INFO, NHL_DIVISIONS } from "../src/nhl-teams.js";
import { watchHtml, streamsFor } from "../public/watch-links.js";
import worker from "../src/worker.js";

const MIN = 60e3;

function fakeKV() {
  const m = new Map();
  let writes = 0;
  return {
    m,
    get writes() { return writes; },
    async get(k, type) { const v = m.get(k); return v == null ? null : type === "json" ? JSON.parse(v) : v; },
    async put(k, v) { writes++; m.set(k, v); },
  };
}

const T = (abbr, name, full) => ({ abbr, name, full, slug: full.toLowerCase().replace(/\./g, "").replace(/\s+/g, "-") });
const TEAMS = {
  BOS: T("BOS", "Bruins", "Boston Bruins"),
  DET: T("DET", "Red Wings", "Detroit Red Wings"),
  TOR: T("TOR", "Maple Leafs", "Toronto Maple Leafs"),
  NYR: T("NYR", "Rangers", "New York Rangers"),
  COL: T("COL", "Avalanche", "Colorado Avalanche"),
  VGK: T("VGK", "Golden Knights", "Vegas Golden Knights"),
};
const fin = (id, date, away, as, home, hs, detail = "Final", extra = {}) => ({
  id, startsAt: `${date}T00:00:00Z`, state: "final", detail,
  home: { abbr: home, score: String(hs), ...(hs > as ? { winner: true } : {}) },
  away: { abbr: away, score: String(as), ...(as > hs ? { winner: true } : {}) }, ...extra,
});
const up = (id, date, away, home, extra = {}) => ({ id, startsAt: `${date}T00:00:00Z`, state: "upcoming", home: { abbr: home, score: "" }, away: { abbr: away, score: "" }, ...extra });

function sample() {
  return {
    league: "nhl", season: "2026-27", source: "espn", teams: TEAMS,
    days: [
      // BOS beats DET in regulation; TOR beats NYR in OT; COL beats VGK in a shootout.
      { date: "2026-10-01", games: [fin("1", "2026-10-02", "DET", 2, "BOS", 4), fin("2", "2026-10-02", "NYR", 2, "TOR", 3, "Final/OT"), fin("3", "2026-10-02", "VGK", 1, "COL", 2, "Final/SO")] },
      { date: "2026-10-03", games: [fin("4", "2026-10-04", "BOS", 1, "TOR", 5)] },
      { date: "2026-12-05", games: [up("5", "2026-12-06", "DET", "BOS", { tv: "ESPN+, DSN, NESN" }), up("6", "2026-12-06", "COL", "VGK", { tv: "TNT, truTV, HBO Max" })] },
      { date: "2027-04-20", games: [up("7", "2027-04-21", "VGK", "COL", { seasonType: 3 })] },
    ],
  };
}

test("the NHL refreshes on its own minute, never with another league", () => {
  const hot = { games: [{ state: "live", startsAt: new Date().toISOString() }] };
  const t0 = Date.UTC(2026, 11, 6, 0, 0);
  let n = 0;
  for (let m = 0; m < 600; m++) {
    const due = ["nfl", "cfb", "nba", "nhl", "cbb"].filter((l) => isDue(l, hot, t0 + m * MIN));
    assert.ok(due.length <= 1, `minute ${m}: ${due}`);
    if (due[0] === "nhl") n++;
  }
  assert.equal(n, 120);
});

test("an NHL night of live games stays around 100 KV writes", async () => {
  const kv = fakeKV();
  const start = Date.UTC(2026, 11, 6, 0, 0); // 7 PM ET
  let t = start - 2 * 3600e3;
  const urls = [];
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes("hockey")) urls.push(u);
    if (!u.includes("hockey") || !u.includes("dates=20261205")) return Response.json({ events: [] });
    const st = t < start ? "pre" : t < start + 6 * 3600e3 ? "in" : "post";
    return Response.json({ events: [{ id: "9", date: new Date(start).toISOString(), competitions: [{ status: { type: { state: st, shortDetail: st === "in" ? String(t) : st } }, competitors: [
      { homeAway: "home", score: "2", team: { shortDisplayName: "Bruins", displayName: "Boston Bruins", abbreviation: "BOS" } },
      { homeAway: "away", score: "1", team: { shortDisplayName: "Red Wings", displayName: "Detroit Red Wings", abbreviation: "DET" } }] }] }] });
  };
  for (let m = 0; m < 24 * 60; m++, t += MIN) await runFootball({ SCHEDULE: kv }, t);
  assert.ok(kv.writes < 130, `writes: ${kv.writes}`);
  assert.ok(urls.every((u) => /dates=\d{8}/.test(u)), "asks for a specific Eastern date");
  assert.ok(urls.some((u) => u.includes("dates=20261206")), "fetches tomorrow too");
});

test("the NHL live API serves today's games plus tomorrow's", async () => {
  const kv = fakeKV();
  const now = Date.UTC(2026, 11, 5, 20, 0);
  globalThis.fetch = async (url) => {
    const tomorrow = String(url).includes("dates=20261206");
    return Response.json({ events: [{ id: tomorrow ? "t1" : "d1", date: "2026-12-06T00:00:00Z", competitions: [{ status: { type: { state: "pre" } }, competitors: [
      { homeAway: "home", team: { shortDisplayName: "Bruins", displayName: "Boston Bruins", abbreviation: "BOS" } },
      { homeAway: "away", team: { shortDisplayName: "Red Wings", displayName: "Detroit Red Wings", abbreviation: "DET" } }] }] }] });
  };
  const r = await readLeague({ SCHEDULE: kv }, "nhl", now);
  assert.equal(r.day, "2026-12-05");
  assert.deepEqual(r.games.map((g) => g.id), ["d1"]);
  assert.equal(r.next.day, "2026-12-06");
  assert.ok(kv.m.has(nextKey("nhl")));
});

test("overtime and shootout results are read from the final detail", () => {
  assert.equal(extraTime("Final"), "");
  assert.equal(extraTime("Final/OT"), "ot");
  assert.equal(extraTime("Final/2OT"), "ot");
  assert.equal(extraTime("Final/SO"), "so");
});

test("standings: 2 points a win, 1 for an OT/SO loss; division leaders and wild cards", () => {
  const data = expandSeason(sample());
  const rows = Object.fromEntries(nhlTable(data).map((r) => [r.abbr, r]));
  assert.deepEqual([rows.TOR.w, rows.TOR.l, rows.TOR.otl, rows.TOR.pts, rows.TOR.rw, rows.TOR.row], [2, 0, 0, 4, 1, 2]);
  assert.deepEqual([rows.NYR.w, rows.NYR.l, rows.NYR.otl, rows.NYR.pts], [0, 0, 1, 1]);
  assert.deepEqual([rows.COL.pts, rows.COL.rw, rows.COL.row], [2, 0, 0]);
  assert.deepEqual([rows.VGK.otl, rows.VGK.pts, rows.VGK.streak], [1, 1, "OT1"]);
  assert.deepEqual([rows.BOS.w, rows.BOS.l, rows.BOS.streak, rows.BOS.l10], [1, 1, "L1", "1-1-0"]);
  assert.equal(countsInStandings(data.days[3].games[0]), false); // playoffs
  const [east, west] = nhlStandings(data);
  assert.equal(east.conference, "East");
  assert.deepEqual(east.divisions.map((d) => d.division), ["Atlantic", "Metropolitan"]);
  assert.deepEqual(east.divisions[0].teams.map((r) => r.abbr), ["TOR", "BOS", "DET"]);
  assert.deepEqual(east.wildcard.map((r) => r.abbr), []); // only 4 East teams in the sample: all are top-3
  assert.equal(west.ranked[0].abbr, "COL");
});

test("every NHL team is in a conference and division", () => {
  assert.equal(Object.keys(NHL_TEAM_INFO).length, 32);
  for (const divs of Object.values(NHL_DIVISIONS)) for (const abbrs of Object.values(divs)) assert.equal(abbrs.length, 8);
});

test("NHL pages render: day, season, team", () => {
  const data = expandSeason(sample());
  const day = currentDay(data, "2026-12-01");
  assert.equal(day.date, "2026-12-05");
  const html = dayPage(data, day, {}, "2026-12-05");
  assert.match(html, /<h1>NHL Games: Saturday, December 5, 2026<\/h1>/);
  assert.match(html, /href="\/nhl\/team\/boston-bruins"/);
  assert.match(html, /HBO Max/);
  assert.match(html, /class="active" aria-current="page" href="\/nhl"/);
  const season = seasonPage(data, "2026-12-05");
  assert.match(season, /Eastern Conference/);
  assert.match(season, /Wild Card/);
  assert.match(season, /Atlantic/);
  assert.match(season, /href="\/nhl\/2026-27\/2026-10-01"/);
  assert.match(season, /Playoffs/);
  const games = nhlTeamGames(data, "vegas-golden-knights");
  const team = nhlTeamPage(data, "vegas-golden-knights", games);
  assert.match(team, /0-0-1/);
  assert.match(team, />OTL</);
  assert.match(team, /data-fav="nhl:vegas-golden-knights"/);
  assert.match(team, /\/cal\/nhl\/team\/vegas-golden-knights\.ics/);
  assert.ok(nhlPaths(data).includes("/nhl/2026-27/2027-04-20"));
});

test("NHL watch links: ESPN+ for local TV, TNT to HBO Max, Sportsnet in Canada", () => {
  assert.deepEqual(streamsFor("TNT, truTV, HBO Max"), ["hbomax"]);
  assert.deepEqual(streamsFor("SN, TVAS"), ["sportsnet"]);
  assert.deepEqual(streamsFor("SNY"), []);
  assert.deepEqual(streamsFor("NBC Sports BA, MSG"), []);
  assert.deepEqual(streamsFor("NBC Sports Phil, Fox 11 Plus"), []);
  assert.deepEqual(streamsFor("ESPN+, Hulu, Disney+"), ["espn"]);
  assert.match(watchHtml("NESN", {}, { fallback: "espn" }), /espn\.com/);
  assert.match(watchHtml("SN", { sportsnet: "https://aff.example/sn" }), /href="https:\/\/aff\.example\/sn"[^>]*rel="sponsored/);
});

test("NHL routes: season, day, team, redirects, 404s and calendars", async () => {
  const file = JSON.stringify(sample());
  const env = { SCHEDULE: fakeKV(), ASSETS: { fetch: async (r) => (new URL(r.url).pathname === "/data/nhl/nhl-2026-27.json" ? new Response(file) : new Response("nope", { status: 404 })) } };
  const get = (p) => worker.fetch(new Request(`https://fullslate.live${p}`), env, { waitUntil() {} });
  assert.equal((await get("/nhl/2026-27")).status, 200);
  assert.equal((await get("/nhl/2026-27/2026-12-05")).status, 200);
  assert.equal((await get("/nhl/team/boston-bruins")).status, 200);
  assert.equal((await get("/nhl/team/Boston-Bruins")).status, 301);
  assert.equal((await get("/nhl/2026")).status, 301);
  const gap = await get("/nhl/2026-27/2026-11-01");
  assert.equal(gap.status, 302);
  assert.match(gap.headers.get("location"), /2026-12-05$/);
  assert.equal((await get("/nhl/team/nobody")).status, 404);
  assert.equal((await get("/nhl/2025-26")).status, 404);
  const cal = await get("/cal/nhl/team/boston-bruins.ics");
  assert.equal(cal.status, 200);
  assert.match(await cal.text(), /SUMMARY:Detroit Red Wings at Boston Bruins/);
  assert.equal((await get("/cal/nhl/7.ics")).status, 200);
  assert.equal(await nhlResponse(new Request("https://fullslate.live/nba/2026-27"), env), null);
});

test("the committed season file, when present, looks like a full NHL season", () => {
  const p = new URL("../public/data/nhl/nhl-2026-27.json", import.meta.url);
  if (!fs.existsSync(p)) return;
  const data = expandSeason(JSON.parse(fs.readFileSync(p, "utf8")));
  const games = data.days.flatMap((d) => d.games);
  assert.ok(games.length >= 1100, `games: ${games.length}`);
  assert.equal(Object.keys(data.teams).length, 32);
  const reg = games.filter((g) => countsInStandings(g));
  for (const abbr of Object.keys(NHL_TEAM_INFO)) {
    const n = reg.filter((g) => g.home.abbr === abbr || g.away.abbr === abbr).length;
    assert.ok(n >= 82 && n <= 86, `${abbr}: ${n} games`);
  }
});
