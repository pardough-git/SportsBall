import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { runFootball, readLeague, kvKey, nextKey, isDue, MAX_FEED_CHARS } from "../src/football.js";
import { computeStandings } from "../src/cbb-standings.js";
import { expandGame, overlay, teamGames, cbbPaths, cbbResponse, withAllGames, dayPage } from "../src/cbb.js";
import { liveSports } from "../src/live.js";
import { streamsFor } from "../public/watch-links.js";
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

const T = (name, full, conf) => ({ name, full, abbr: name.slice(0, 4).toUpperCase(), slug: full.toLowerCase().replace(/\s+/g, "-"), conf });
const TEAMS = {
  "150": T("Duke", "Duke Blue Devils", "2"),
  "153": T("North Carolina", "North Carolina Tar Heels", "2"),
  "228": T("Clemson", "Clemson Tigers", "2"),
  "2250": T("Gonzaga", "Gonzaga Bulldogs", "21"),
  "26": T("UCLA", "UCLA Bruins", "7"),
};
const CONFS = [
  { id: "2", name: "Atlantic Coast Conference", short: "ACC", slug: "acc", teams: ["150", "153", "228"] },
  { id: "7", name: "Big Ten Conference", short: "Big Ten", slug: "big-ten", teams: ["26"] },
  { id: "21", name: "Pac-12 Conference", short: "Pac-12", slug: "pac-12", teams: ["2250"] },
];
const side = (id, score, extra = {}) => ({ id, score: String(score), ...extra });
const fin = (id, date, away, as, home, hs, extra = {}) => ({
  id, startsAt: `${date}T23:00:00Z`, state: "final", detail: "Final",
  home: side(home, hs, hs > as ? { winner: true } : {}), away: side(away, as, as > hs ? { winner: true } : {}), ...extra,
});
const up = (id, iso, away, home, extra = {}) => ({ id, startsAt: iso, state: "upcoming", home: { id: home, score: "" }, away: { id: away, score: "" }, ...extra });

const DAYS = [
  // Duke beats UNC (conference), Clemson beats a D-II team, Gonzaga beats UCLA on a neutral floor.
  { date: "2026-11-10", games: [
    fin("1", "2026-11-10", "153", 70, "150", 80, { confGame: true, home: side("150", 80, { winner: true, rank: 3 }) }),
    fin("2", "2026-11-10", "x9", 50, "228", 77, { away: { id: "x9", name: "Erskine", full: "Erskine Flying Fleet", score: "50" } }),
    fin("3", "2026-11-10", "2250", 88, "26", 81, { neutral: true, venue: "Honda Center, Anaheim, CA" }),
  ] },
  { date: "2026-11-14", games: [fin("4", "2026-11-14", "150", 60, "228", 65, { confGame: true })] },
  { date: "2026-12-05", games: [
    up("5", "2026-12-05T17:00:00Z", "153", "228", { tv: "ACCN", confGame: true }),
    up("6", "2026-12-06T02:00:00Z", "26", "2250", { tv: "B1G+", home: { id: "2250", score: "", rank: 14 } }),
  ] },
  { date: "2026-12-06", games: [up("7", "2026-12-06T20:00:00Z", "228", "150", { tv: "ESPN", confGame: true })] },
];

function index() {
  const standings = computeStandings(TEAMS, CONFS, DAYS);
  return {
    league: "cbb", season: "2026-27", source: "espn", teams: TEAMS,
    conferences: CONFS.map((c) => ({ ...c, standings: standings[c.id] })),
    polls: [
      { type: "ap", name: "AP Top 25", week: "Week 5", ranks: [{ rank: 3, id: "150", prev: 5, pts: 1400, fpv: 10, rec: "1-1" }, { rank: 14, id: "2250", prev: 0, pts: 700, fpv: 0, rec: "1-0" }], others: [{ id: "26", pts: 40 }] },
      { type: "usa", name: "Coaches Poll", week: "Week 5", ranks: [{ rank: 4, id: "150", prev: 4, pts: 600, fpv: 0, rec: "1-1" }], others: [] },
    ],
    days: DAYS.map((d) => ({ date: d.date, n: d.games.length, top: d.games.filter((g) => g.home.rank || g.away.rank).length })),
  };
}

function files() {
  const idx = index();
  const out = { "season.json": idx };
  for (const d of DAYS) out[`days/${d.date}.json`] = d;
  const byTeam = {};
  for (const d of DAYS) for (const g of d.games) for (const s of [g.home, g.away]) if (TEAMS[s.id]) (byTeam[TEAMS[s.id].slug] ??= []).push({ ...g, date: d.date });
  for (const [slug, games] of Object.entries(byTeam)) out[`teams/${slug}.json`] = { slug, games };
  return out;
}

function env(kv = fakeKV(), extra = {}) {
  const f = files();
  return {
    SCHEDULE: kv,
    ASSETS: { fetch: async (r) => {
      const p = new URL(r.url).pathname.replace("/data/cbb/2026-27/", "");
      return f[p] ? Response.json(f[p]) : new Response("nope", { status: 404 });
    } },
    ...extra,
  };
}

const espnEvent = (id, iso, state, home, away, { hs = "", as = "", rank } = {}) => ({
  id, date: iso, competitions: [{ status: { type: { state, shortDetail: state } }, competitors: [
    { homeAway: "home", score: hs, curatedRank: { current: rank ?? 99 }, team: { id: home[0], shortDisplayName: home[1], displayName: home[2] } },
    { homeAway: "away", score: as, curatedRank: { current: 99 }, team: { id: away[0], shortDisplayName: away[1], displayName: away[2] } }] }],
});
const DUKE = ["150", "Duke", "Duke Blue Devils"], CLEM = ["228", "Clemson", "Clemson Tigers"];

test("standings: conference record first, overall counts games outside Division I", () => {
  const s = computeStandings(TEAMS, CONFS, DAYS);
  const acc = Object.fromEntries(s["2"].map((r) => [r.id, r]));
  assert.deepEqual(s["2"].map((r) => r.id), ["228", "150", "153"]);
  assert.deepEqual([acc["228"].w, acc["228"].l, acc["228"].cw, acc["228"].cl, acc["228"].hw], [2, 0, 1, 0, 2]);
  assert.deepEqual([acc["150"].w, acc["150"].l, acc["150"].cw, acc["150"].cl, acc["150"].streak], [1, 1, 1, 1, "L1"]);
  const zags = s["21"][0];
  assert.deepEqual([zags.w, zags.aw, zags.hw], [1, 0, 0]); // neutral site: neither home nor away
});

test("college basketball has its own minute in the shared cycle", () => {
  const hot = { games: [{ state: "live", startsAt: new Date().toISOString() }] };
  const t0 = Date.UTC(2026, 11, 5, 18, 0);
  let n = 0;
  for (let m = 0; m < 600; m++) {
    const due = ["nfl", "cfb", "nba", "nhl", "cbb"].filter((l) => isDue(l, hot, t0 + m * MIN));
    assert.ok(due.length <= 1, `minute ${m}: ${due}`);
    if (due[0] === "cbb") n++;
  }
  assert.equal(n, 120);
});

test("the live feed is ESPN's Top 25 and featured games unless CBB_ALL_GAMES is on", async () => {
  const urls = [];
  globalThis.fetch = async (url) => {
    urls.push(String(url));
    return Response.json({ events: [espnEvent("9", "2026-12-05T17:00:00Z", "pre", DUKE, CLEM, { rank: 3 })] });
  };
  const kv = fakeKV();
  const r = await readLeague({ SCHEDULE: kv }, "cbb", Date.UTC(2026, 11, 5, 15));
  assert.equal(r.day, "2026-12-05");
  assert.equal(r.games[0].home.rank, 3);
  const live = urls.find((u) => u.includes("dates=20261205"));
  assert.match(live, /mens-college-basketball\/scoreboard\?limit=200&dates=20261205$/);
  urls.length = 0;
  await readLeague({ SCHEDULE: fakeKV(), CBB_ALL_GAMES: "true" }, "cbb", Date.UTC(2026, 11, 5, 15));
  assert.ok(urls.some((u) => u.includes("groups=50")));
});

test("an oversized feed is refused before parsing and the old scores stay", async () => {
  const kv = fakeKV();
  globalThis.fetch = async () => Response.json({ events: [espnEvent("9", "2026-12-05T17:00:00Z", "in", DUKE, CLEM)] });
  await readLeague({ SCHEDULE: kv }, "cbb", Date.UTC(2026, 11, 5, 18));
  let calls = 0;
  globalThis.fetch = async () => { calls++; return new Response("x".repeat(MAX_FEED_CHARS + 10)); };
  // Find cbb's next minute and force the run there.
  let t = Date.UTC(2026, 11, 5, 18, 1);
  while (!isDue("cbb", JSON.parse(kv.m.get(kvKey("cbb"))), t)) t += MIN;
  await runFootball({ SCHEDULE: kv }, t);
  const c = JSON.parse(kv.m.get(kvKey("cbb")));
  assert.equal(c.games.length, 1);
  assert.match(c.lastError, /too big/);
  assert.equal(calls, 1, "doesn't download it again from the second host");
});

test("a busy Saturday of college basketball stays around 150 KV writes", async () => {
  const kv = fakeKV();
  const start = Date.UTC(2026, 11, 5, 17, 0); // noon ET
  let t = start - 2 * 3600e3;
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (!u.includes("mens-college-basketball") || !u.includes("dates=20261205")) return Response.json({ events: [] });
    // Games tip every hour from noon to 10 PM; each live game's score changes every fetch.
    const events = [];
    for (let h = 0; h <= 10; h++) {
      const s = start + h * 3600e3;
      const st = t < s ? "pre" : t < s + 2 * 3600e3 ? "in" : "post";
      events.push(espnEvent(String(h), new Date(s).toISOString(), st, DUKE, CLEM, { hs: st === "in" ? String(t) : "70", as: "60" }));
    }
    return Response.json({ events });
  };
  for (let m = 0; m < 24 * 60; m++, t += MIN) await runFootball({ SCHEDULE: kv }, t);
  assert.ok(kv.writes < 170, `writes: ${kv.writes}`);
});

test("the live API adds the day's other D-I games, marked untracked", async () => {
  const kv = fakeKV();
  const now = Date.UTC(2026, 11, 5, 15);
  kv.m.set(kvKey("cbb"), JSON.stringify({ day: "2026-12-05", source: "espn", updatedAt: "x", games: [
    { id: "6", startsAt: "2026-12-06T02:00:00Z", state: "upcoming", home: { id: "2250", name: "Gonzaga", slug: "gonzaga-bulldogs", rank: 14, score: "" }, away: { id: "26", name: "UCLA", slug: "ucla-bruins", score: "" } },
  ] }));
  kv.m.set(nextKey("cbb"), JSON.stringify({ day: "2026-12-06", games: [] }));
  const e = env(kv);
  const data = await withAllGames(e, "https://fullslate.live", await readLeague(e, "cbb", now), now);
  assert.deepEqual(data.games.map((g) => [g.id, Boolean(g.untracked)]), [["6", false], ["5", true]]);
  assert.equal(data.games[1].home.slug, "clemson-tigers");
  assert.deepEqual(data.next.games.map((g) => g.id), ["7"]);
  const res = await worker.fetch(new Request("https://fullslate.live/api/cbb"), e, { waitUntil() {} });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.ok(body.games.length >= 1);
});

test("live scores overlay the daily files by game id", () => {
  const games = DAYS[2].games.map((g) => expandGame(TEAMS, g));
  const out = overlay(games, [{ id: "5", startsAt: "2026-12-05T17:00:00Z", state: "live", detail: "10:00 - 2nd Half", home: { id: "228", score: "40" }, away: { id: "153", score: "38" } }]);
  assert.equal(out[0].state, "live");
  assert.equal(out[0].home.score, "40");
  assert.equal(out[0].tracked, true);
  assert.equal(out[1].state, "upcoming");
});

test("college basketball pages: season, conference, day, team, redirects, 404s, calendars", async () => {
  const e = env();
  const get = (p) => worker.fetch(new Request(`https://fullslate.live${p}`), e, { waitUntil() {} });
  const season = await get("/college-basketball/2026-27");
  assert.equal(season.status, 200);
  const sh = await season.text();
  assert.match(sh, /AP Top 25 · Week 5/);
  assert.match(sh, /Coaches Poll/);
  assert.match(sh, /href="\/college-basketball\/conference\/acc"/);
  assert.match(sh, /Leads: Clemson/);
  assert.match(sh, /href="\/college-basketball\/2026-27\/2026-12-05"/);
  assert.match(sh, /class="active" aria-current="page" href="\/college-basketball"/);
  const conf = await (await get("/college-basketball/conference/acc")).text();
  assert.match(conf, /ACC Standings 2026-27/);
  assert.match(conf, /Atlantic Coast Conference/);
  assert.match(conf, /<span class="rank">3<\/span><a class="tlink" href="\/college-basketball\/team\/duke-blue-devils">/);
  const day = await (await get("/college-basketball/2026-27/2026-12-05")).text();
  assert.match(day, /Top 25 Games \(1\)/);
  assert.match(day, /All Other Division I Games \(1\)/);
  const fixed = dayPage(index(), "2026-12-05", DAYS[2].games.map((g) => expandGame(TEAMS, g)), {}, "2026-12-05", Date.UTC(2026, 11, 5, 15));
  assert.match(fixed, /B1G\+/);
  // Past tip-off with no live score: say so instead of a stale time.
  const late = dayPage(index(), "2026-12-05", DAYS[2].games.map((g) => expandGame(TEAMS, g)), {}, "2026-12-05", Date.UTC(2026, 11, 5, 18));
  assert.match(late, /Started/);
  assert.match(late, /every other final score is added by the next morning/);
  const nov = await (await get("/college-basketball/2026-27/2026-11-10")).text();
  assert.match(nov, /Erskine/);
  assert.doesNotMatch(nov, /team\/erskine/);
  const team = await get("/college-basketball/team/duke-blue-devils");
  assert.equal(team.status, 200);
  const th = await team.text();
  assert.match(th, /Duke Blue Devils/);
  assert.match(th, /<strong>1-1<\/strong>/);
  assert.match(th, /1-1 ACC, 2nd/);
  assert.match(th, /data-fav="cbb:duke-blue-devils"/);
  assert.match(th, /\/cal\/cbb\/team\/duke-blue-devils\.ics/);
  assert.equal((await get("/college-basketball/team/Duke-Blue-Devils")).status, 301);
  assert.equal((await get("/college-basketball/team/nobody")).status, 404);
  assert.equal((await get("/college-basketball/conference/nope")).status, 404);
  assert.equal((await get("/college-basketball/2026")).status, 301);
  assert.equal((await get("/college-basketball/2025-26")).status, 404);
  assert.equal((await get("/college-basketball/today")).status, 302);
  const gap = await get("/college-basketball/2026-27/2026-11-20");
  assert.equal(gap.status, 302);
  assert.match(gap.headers.get("location"), /2026-12-05$/);
  const cal = await get("/cal/cbb/team/duke-blue-devils.ics");
  assert.equal(cal.status, 200);
  assert.match(await cal.text(), /SUMMARY:Clemson Tigers at Duke Blue Devils \(ESPN\)/);
  assert.equal(await cbbResponse(new Request("https://fullslate.live/nba/2026-27"), e), null);
  const paths = cbbPaths(index());
  assert.ok(paths.includes("/college-basketball/conference/pac-12"));
  assert.ok(paths.includes("/college-basketball/team/ucla-bruins"));
});

test("a team's games know which side the team is on", () => {
  const f = files()["teams/gonzaga-bulldogs.json"];
  const g = teamGames(index(), f);
  assert.equal(g.length, 2);
  assert.equal(g[0].me.name, "Gonzaga");
  assert.equal(g[0].home, false);
  assert.equal(g[1].home, true);
});

test("the live dot covers college basketball", async () => {
  const kv = fakeKV();
  kv.m.set(kvKey("cbb"), JSON.stringify({ games: [{ state: "live" }] }));
  const live = await liveSports({ SCHEDULE: kv });
  assert.equal(live.cbb, true);
});

test("college streams: B1G+ and FloCollege get their own links, not the Big Ten Network's", () => {
  assert.deepEqual(streamsFor("B1G+"), ["b1gplus"]);
  assert.deepEqual(streamsFor("BTN"), ["foxone"]);
  assert.deepEqual(streamsFor("FloHoops"), ["flo"]);
  assert.deepEqual(streamsFor("SECN+, ACCNX"), ["espn"]);
});

test("the committed season files, when present, look like a full D-I season", () => {
  const p = new URL("../public/data/cbb/2026-27/season.json", import.meta.url);
  if (!fs.existsSync(p)) return;
  const idx = JSON.parse(fs.readFileSync(p, "utf8"));
  assert.ok(Object.keys(idx.teams).length >= 330, `teams: ${Object.keys(idx.teams).length}`);
  assert.ok(idx.conferences.length >= 28, `conferences: ${idx.conferences.length}`);
  const total = idx.days.reduce((n, d) => n + d.n, 0);
  assert.ok(total >= 3000, `games: ${total}`);
  const slugs = Object.values(idx.teams).map((t) => t.slug);
  assert.equal(new Set(slugs).size, slugs.length, "team slugs are unique");
  const size = fs.statSync(p).size;
  assert.ok(size < 250_000, `season.json is ${size} bytes`);
});
