import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { runFootball, readLeague, kvKey, nextKey, nbaDay, isDue, weekAfter, nextWeekQuery } from "../src/football.js";
import { expandSeason, overlayLive, nbaStandings, nbaTeamGames, countsInStandings, currentDay, dayPage, seasonPage, nbaTeamPage, nbaResponse, nbaPaths } from "../src/nba.js";
import { NBA_TEAM_INFO } from "../src/nba-teams.js";
import { watchHtml, streamsFor } from "../public/watch-links.js";
import { pageSections } from "../public/football-sort.js";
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

const TEAMS = {
  BOS: { abbr: "BOS", name: "Celtics", full: "Boston Celtics", slug: "boston-celtics" },
  DET: { abbr: "DET", name: "Pistons", full: "Detroit Pistons", slug: "detroit-pistons" },
  NY: { abbr: "NY", name: "Knicks", full: "New York Knicks", slug: "new-york-knicks" },
  LAL: { abbr: "LAL", name: "Lakers", full: "Los Angeles Lakers", slug: "los-angeles-lakers" },
  GS: { abbr: "GS", name: "Warriors", full: "Golden State Warriors", slug: "golden-state-warriors" },
};
const fin = (id, date, away, as, home, hs, extra = {}) => ({
  id, startsAt: `${date}T00:30:00Z`, state: "final", detail: "Final",
  home: { abbr: home, score: String(hs), ...(hs > as ? { winner: true } : {}) },
  away: { abbr: away, score: String(as), ...(as > hs ? { winner: true } : {}) }, ...extra,
});
const up = (id, date, away, home, extra = {}) => ({ id, startsAt: `${date}T00:30:00Z`, state: "upcoming", home: { abbr: home, score: "" }, away: { abbr: away, score: "" }, ...extra });

function sample() {
  return {
    league: "nba", season: "2026-27", source: "espn", teams: TEAMS,
    days: [
      { date: "2026-10-20", games: [fin("1", "2026-10-21", "BOS", 100, "NY", 110), fin("2", "2026-10-21", "GS", 120, "LAL", 118)] },
      { date: "2026-10-22", games: [fin("3", "2026-10-23", "NY", 99, "DET", 101), fin("4", "2026-10-23", "LAL", 90, "GS", 95, { detail: "Final/OT" })] },
      { date: "2026-12-05", games: [up("5", "2026-12-06", "BOS", "DET", { tv: "Prime Video", note: "NBA Cup - Quarterfinals" }), up("6", "2026-12-06", "LAL", "GS", { tv: "KJZZ-TV, Jazz+" })] },
      { date: "2026-12-16", games: [up("7", "2026-12-17", "NY", "LAL", { note: "NBA Cup - Championship" })] },
      { date: "2027-04-15", games: [up("8", "2027-04-16", "GS", "LAL", { seasonType: 5 })] },
    ],
  };
}

test("NBA days roll over at 9 AM Eastern, so last night's scores stay up", () => {
  assert.equal(nbaDay(Date.UTC(2026, 11, 6, 6, 0)), "2026-12-05"); // 1 AM ET
  assert.equal(nbaDay(Date.UTC(2026, 11, 6, 13, 30)), "2026-12-05"); // 8:30 AM ET
  assert.equal(nbaDay(Date.UTC(2026, 11, 6, 14, 30)), "2026-12-06"); // 9:30 AM ET
  assert.deepEqual(weekAfter({ day: "2026-12-31" }), { day: "2027-01-01" });
  assert.equal(nextWeekQuery({ day: "2026-12-05" }), "dates=20261206");
});

test("the NBA refreshes on its own minutes, never in the same run as football", () => {
  const hot = { games: [{ state: "live", startsAt: new Date().toISOString() }] };
  const t0 = Date.UTC(2026, 11, 6, 1, 0);
  let n = 0;
  for (let m = 0; m < 600; m++) {
    const t = t0 + m * MIN;
    const due = ["nfl", "cfb", "nba", "nhl", "cbb"].filter((l) => isDue(l, hot, t));
    assert.ok(due.length <= 1, `minute ${m}: ${due}`);
    if (isDue("nba", hot, t)) n++;
  }
  assert.equal(n, 120); // every 5 minutes
});

test("an NBA night of live games costs about 120 KV writes", async () => {
  const kv = fakeKV();
  const start = Date.UTC(2026, 11, 6, 0, 0); // 7 PM ET
  let t = start - 2 * 3600e3;
  const urls = [];
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes("basketball")) urls.push(u);
    if (!u.includes("basketball") || !u.includes("dates=20261205")) return Response.json({ events: [] });
    const st = t < start ? "pre" : t < start + 6 * 3600e3 ? "in" : "post";
    return Response.json({ events: [{ id: "9", date: new Date(start).toISOString(), competitions: [{ status: { type: { state: st, shortDetail: st === "in" ? String(t) : st } }, competitors: [
      { homeAway: "home", score: "50", team: { shortDisplayName: "Pistons", displayName: "Detroit Pistons", abbreviation: "DET" } },
      { homeAway: "away", score: "48", team: { shortDisplayName: "Celtics", displayName: "Boston Celtics", abbreviation: "BOS" } }] }] }] });
  };
  for (let m = 0; m < 24 * 60; m++, t += MIN) await runFootball({ SCHEDULE: kv }, t);
  assert.ok(kv.writes < 160, `writes: ${kv.writes}`);
  assert.ok(urls.every((u) => /dates=\d{8}/.test(u)), "asks for a specific Eastern date");
  assert.ok(urls.some((u) => u.includes("dates=20261206")), "fetches tomorrow too");
});

test("the NBA live API serves today's games plus tomorrow's", async () => {
  const kv = fakeKV();
  const now = Date.UTC(2026, 11, 5, 20, 0); // 3 PM ET Dec 5
  globalThis.fetch = async (url) => {
    const tomorrow = String(url).includes("dates=20261206");
    return Response.json({ events: [{ id: tomorrow ? "t1" : "d1", date: tomorrow ? "2026-12-07T00:00:00Z" : "2026-12-06T00:30:00Z", competitions: [{ status: { type: { state: "pre" } }, competitors: [
      { homeAway: "home", team: { shortDisplayName: "Pistons", displayName: "Detroit Pistons", abbreviation: "DET" } },
      { homeAway: "away", team: { shortDisplayName: "Celtics", displayName: "Boston Celtics", abbreviation: "BOS" } }] }] }] });
  };
  const r = await readLeague({ SCHEDULE: kv }, "nba", now);
  assert.equal(r.day, "2026-12-05");
  assert.deepEqual(r.games.map((g) => g.id), ["d1"]);
  assert.equal(r.next.day, "2026-12-06");
  assert.deepEqual(r.next.games.map((g) => g.id), ["t1"]);
  assert.ok(kv.m.has(nextKey("nba")));
  // Tomorrow shows even while today's games are still ahead.
  const s = pageSections(r.games, r.next.games, () => false, { alwaysNext: true });
  assert.deepEqual(s.upcoming.map((g) => g.id), ["d1"]);
  assert.deepEqual(s.next.map((g) => g.id), ["t1"]);
});

test("standings: conference order, games behind, streaks; Cup final and play-in don't count", () => {
  const data = expandSeason(sample());
  data.days[3].games[0] = { ...data.days[3].games[0], state: "final", home: { ...data.days[3].games[0].home, score: "120", winner: true }, away: { ...data.days[3].games[0].away, score: "100" } };
  assert.equal(countsInStandings(data.days[3].games[0]), false);
  assert.equal(countsInStandings(data.days[4].games[0]), false);
  assert.equal(countsInStandings(data.days[2].games[0]), true); // Cup quarterfinals count
  assert.equal(countsInStandings({ ...data.days[2].games[0], note: "NBA Cup Championship" }), false);
  const [east, west] = nbaStandings(data);
  assert.equal(east.conference, "East");
  assert.deepEqual(east.teams.map((r) => `${r.abbr} ${r.w}-${r.l} ${r.gb}`), ["DET 1-0 0", "NY 1-1 0.5", "BOS 0-1 1"]);
  assert.deepEqual(west.teams.map((r) => `${r.abbr} ${r.w}-${r.l} ${r.streak}`), ["GS 2-0 W2", "LAL 0-2 L2"]);
  assert.equal(west.teams[0].aw, 1);
  assert.equal(west.teams[0].hw, 1);
});

test("every NBA team is in a conference and division", () => {
  assert.equal(Object.keys(NBA_TEAM_INFO).length, 30);
});

test("live scores are laid over the season file", () => {
  const data = overlayLive(expandSeason(sample()), [{ id: "5", state: "live", detail: "Q3 4:12", startsAt: "2026-12-06T00:30:00Z", tv: "Prime Video", home: { score: "70" }, away: { score: "66" } }]);
  const g = data.days[2].games[0];
  assert.equal(g.state, "live");
  assert.equal(g.home.score, "70");
  assert.equal(g.home.full, "Detroit Pistons");
});

test("NBA pages render: day, season, team", () => {
  const data = expandSeason(sample());
  const day = currentDay(data, "2026-12-01");
  assert.equal(day.date, "2026-12-05");
  const html = dayPage(data, day, {}, "2026-12-05");
  assert.match(html, /<h1>NBA Games: Saturday, December 5, 2026<\/h1>/);
  assert.match(html, /NBA Cup - Quarterfinals/);
  assert.match(html, /href="\/nba\/team\/boston-celtics"/);
  assert.match(html, /NBA League Pass/); // local-TV-only game gets League Pass
  assert.match(html, /aria-current="page">Today</);
  const season = seasonPage(data, "2026-12-05");
  assert.match(season, /Eastern Conference/);
  assert.match(season, /href="\/nba\/2026-27\/2026-10-20"/);
  assert.match(season, /Play-In/);
  assert.match(season, /Today's Games/);
  const games = nbaTeamGames(data, "golden-state-warriors");
  const team = nbaTeamPage(data, "golden-state-warriors", games);
  assert.match(team, /2-0/);
  assert.match(team, /1st in the West/);
  assert.match(team, /data-fav="nba:golden-state-warriors"/);
  assert.match(team, /\/cal\/nba\/team\/golden-state-warriors\.ics/);
  assert.match(team, /OT/);
  assert.ok(nbaPaths(data).includes("/nba/2026-27/2027-04-15"));
});

test("NBA watch links: League Pass for local TV, regional NBC channels aren't Peacock", () => {
  assert.deepEqual(streamsFor("NBC Sports Boston"), []);
  assert.deepEqual(streamsFor("NBCS-BA"), []);
  assert.deepEqual(streamsFor("NBC, Peacock"), ["peacock"]);
  assert.deepEqual(streamsFor("NBA TV"), ["leaguepass"]);
  assert.match(watchHtml("", {}, { fallback: "leaguepass" }), /NBA League Pass/);
  assert.doesNotMatch(watchHtml("Prime Video", {}, { fallback: "leaguepass" }), /League Pass/);
  assert.match(watchHtml("FanDuel SN DET", { leaguepass: "https://aff.example/lp" }, { fallback: "leaguepass" }), /href="https:\/\/aff\.example\/lp"[^>]*rel="sponsored/);
  assert.equal(watchHtml(""), "");
});

test("NBA routes: season, day, team, redirects and 404s", async () => {
  const file = JSON.stringify(sample());
  const env = { SCHEDULE: fakeKV(), ASSETS: { fetch: async (r) => (new URL(r.url).pathname === "/data/nba/nba-2026-27.json" ? new Response(file) : new Response("nope", { status: 404 })) } };
  const get = (p) => worker.fetch(new Request(`https://fullslate.live${p}`), env, { waitUntil() {} });
  assert.equal((await get("/nba/2026-27")).status, 200);
  assert.equal((await get("/nba/2026-27/2026-12-05")).status, 200);
  assert.equal((await get("/nba/team/boston-celtics")).status, 200);
  assert.equal((await get("/nba/team/Boston-Celtics")).status, 301);
  assert.equal((await get("/nba/2026")).status, 301);
  const gap = await get("/nba/2026-27/2026-11-01");
  assert.equal(gap.status, 302);
  assert.match(gap.headers.get("location"), /2026-12-05$/);
  assert.equal((await get("/nba/team/nobody")).status, 404);
  assert.equal((await get("/nba/2025-26")).status, 404);
  const cal = await get("/cal/nba/team/boston-celtics.ics");
  assert.equal(cal.status, 200);
  assert.match(await cal.text(), /SUMMARY:Boston Celtics at Detroit Pistons \(Prime Video\)/);
  assert.equal((await get("/cal/nba/7.ics")).status, 200);
  assert.equal((await nbaResponse(new Request("https://fullslate.live/nfl/2026"), env)), null);
});

test("the committed season file, when present, looks like a full NBA season", () => {
  const p = new URL("../public/data/nba/nba-2026-27.json", import.meta.url);
  if (!fs.existsSync(p)) return;
  const data = expandSeason(JSON.parse(fs.readFileSync(p, "utf8")));
  const games = data.days.flatMap((d) => d.games);
  assert.ok(games.length >= 1000, `games: ${games.length}`);
  assert.equal(Object.keys(data.teams).length, 30);
  const reg = games.filter((g) => !g.seasonType && NBA_TEAM_INFO[g.home.abbr] && NBA_TEAM_INFO[g.away.abbr]);
  for (const abbr of Object.keys(NBA_TEAM_INFO)) {
    const n = reg.filter((g) => g.home.abbr === abbr || g.away.abbr === abbr).length;
    assert.ok(n >= 80 && n <= 84, `${abbr}: ${n} games`);
  }
  for (const [conf] of Object.entries({ East: 1, West: 1 })) assert.ok(nbaStandings(data).find((c) => c.conference === conf).teams.length === 15);
});

test("season pages list today and upcoming game days first, past days lower", async () => {
  const { gameDaySections } = await import("../src/game-days.js");
  const days = ["2026-11-30", "2026-12-04", "2026-12-05", "2026-12-07"].map((date) => ({ date }));
  const chip = (d) => `[${d.date}]`;
  const { upcoming, past } = gameDaySections(days, "2026-12-05", chip);
  assert.match(upcoming, /\[2026-12-05\]\[2026-12-07\]/);
  assert.doesNotMatch(upcoming, /2026-12-04|2026-11-30/);
  assert.match(past, /\[2026-12-04\].*November 2026.*\[2026-11-30\]/s); // newest first
  const done = gameDaySections(days, "2027-07-01", chip);
  assert.match(done.upcoming, /No more games/);
  const html = seasonPage(expandSeason(sample()), "2026-12-05");
  const up = html.indexOf('id="schedule"'), teams = html.indexOf('id="teams"'), back = html.indexOf('id="past"');
  assert.ok(up > 0 && up < teams && teams < back);
  assert.ok(html.indexOf('href="/nba/2026-27/2026-10-20"') > back); // opening night is in Past
});
