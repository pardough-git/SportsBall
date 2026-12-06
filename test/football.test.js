import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeScoreboard, isDue, runFootball, readLeague, kvKey, LIVE_EVERY_MIN, IDLE_EVERY_MIN } from "../src/football.js";
import { groupGames, holidayName } from "../public/football-sort.js";
import { nextWeekQuery, nextKey } from "../src/football.js";
import worker from "../src/worker.js";

const MIN = 60e3;
const T0 = Date.UTC(2026, 11, 5, 17, 0); // a Saturday, noon ET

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

function espnEvent(id, date, st, { home = "Ohio State", away = "Michigan", hs = "0", as = "0", rank = 99, clock = "" } = {}) {
  return {
    id, date,
    competitions: [{
      timeValid: true,
      status: { type: { state: st, shortDetail: st === "in" ? `${clock} - 3rd` : st === "post" ? "Final" : "Sat 12:00 PM" } },
      competitors: [
        { homeAway: "home", score: hs, winner: st === "post" && Number(hs) > Number(as), curatedRank: { current: rank }, records: [{ type: "total", summary: "11-1" }], team: { id: "1", shortDisplayName: home, abbreviation: "H" } },
        { homeAway: "away", score: as, curatedRank: { current: 99 }, records: [{ summary: "8-4" }], team: { id: "2", shortDisplayName: away, abbreviation: "A" } },
      ],
      situation: st === "in" ? { possession: "2", shortDownDistanceText: "2nd & 7", isRedZone: true } : {},
      broadcasts: [{ names: ["FOX"] }, { names: ["FOX"] }],
      venue: { fullName: "Lucas Oil Stadium", address: { city: "Indianapolis", state: "IN" } },
      notes: [{ headline: "Big Ten Championship" }],
    }],
  };
}

test("normalizes ESPN games", () => {
  const sb = normalizeScoreboard({
    week: { number: 15 }, season: { type: 2, year: 2026 },
    events: [espnEvent("2", new Date(T0 + 60 * MIN).toISOString(), "pre", { rank: 1 }), espnEvent("1", new Date(T0).toISOString(), "in", { hs: "14", as: "10", clock: "3:21" })],
  });
  assert.equal(sb.week, 15);
  assert.deepEqual(sb.games.map((g) => g.id), ["1", "2"]);
  const live = sb.games[0];
  assert.equal(live.state, "live");
  assert.equal(live.home.score, "14");
  assert.equal(live.possession, "away");
  assert.equal(live.down, "2nd & 7");
  assert.equal(live.tv, "FOX");
  assert.equal(live.home.rank, null); // 99 means unranked
  assert.equal(sb.games[1].home.rank, 1);
  assert.equal(sb.games[1].home.record, "11-1");
  assert.equal(sb.games[1].down, "");
});

test("page order: live, then upcoming soonest first, then finals newest first", () => {
  const g = (id, state, h) => ({ id, state, startsAt: new Date(T0 + h * 3600e3).toISOString(), home: {}, away: {} });
  const out = groupGames([g("f1", "final", -5), g("u2", "upcoming", 5), g("l1", "live", -1), g("f2", "final", -2), g("u1", "upcoming", 2)]);
  assert.deepEqual(out.live.map((x) => x.id), ["l1"]);
  assert.deepEqual(out.upcoming.map((x) => x.id), ["u1", "u2"]);
  assert.deepEqual(out.final.map((x) => x.id), ["f2", "f1"]);
  const ranked = { ...g("r", "upcoming", 1), home: { rank: 5 } };
  assert.deepEqual(groupGames([ranked, g("x", "upcoming", 1)], { top25: true }).upcoming.map((x) => x.id), ["r"]);
});

test("refreshes every 5 min during games, every 40 min otherwise, never two leagues in one run", () => {
  const idle = { games: [{ state: "upcoming", startsAt: new Date(T0 + 5 * 3600e3).toISOString() }] };
  const hot = { games: [{ state: "live", startsAt: new Date(T0).toISOString() }] };
  const count = (league, cached) => {
    let n = 0;
    for (let m = 0; m < 120; m++) if (isDue(league, cached, T0 + m * MIN)) n++;
    return n;
  };
  assert.equal(count("nfl", idle), 120 / IDLE_EVERY_MIN);
  assert.equal(count("nfl", hot), 120 / LIVE_EVERY_MIN);
  // Any mix of live and idle leagues: at most one is due in a given minute.
  const leagues = ["nfl", "cfb", "nba", "nhl", "cbb"];
  for (let mask = 0; mask < 32; mask++) {
    for (let m = 0; m < 600; m++) {
      const due = leagues.filter((l, i) => isDue(l, mask & (1 << i) ? hot : idle, T0 + m * MIN));
      assert.ok(due.length <= 1, `minute ${m}: ${due}`);
    }
  }
});

test("a full game day stays well under the free KV write limit (1,000/day)", async () => {
  const kv = fakeKV();
  let fetches = 0;
  let t = T0 - 3 * 3600e3;
  // Both football leagues have games on for 15 hours, and scores change on
  // every fetch. (The NBA's and NHL's own budgets are tested in nba.test.js and nhl.test.js.)
  globalThis.fetch = async (url) => {
    if (/basketball|hockey/.test(String(url))) return Response.json({ events: [] });
    fetches++;
    const st = t < T0 ? "pre" : t < T0 + 15 * 3600e3 ? "in" : "post";
    return Response.json({ week: { number: 15 }, events: [espnEvent("1", new Date(T0).toISOString(), st, { clock: String(t) })] });
  };
  for (let m = 0; m < 24 * 60; m++, t += MIN) await runFootball({ SCHEDULE: kv }, t);
  assert.ok(kv.writes < 700, `writes: ${kv.writes}`);
  assert.ok(fetches < 800, `fetches: ${fetches}`);
});

test("idle refreshes with no changes cost no KV writes", async () => {
  const kv = fakeKV();
  globalThis.fetch = async () => Response.json({ week: { number: 15 }, events: [espnEvent("1", new Date(T0 + 48 * 3600e3).toISOString(), "pre")] });
  for (let m = 0; m < 6 * 60; m++) await runFootball({ SCHEDULE: kv }, T0 + m * MIN);
  assert.equal(kv.writes, 8); // first fill for each league (NFL, CFB, NBA, NHL, CBB), then tomorrow once for NBA, NHL and CBB
});

test("an ESPN outage records the error once and keeps old scores", async () => {
  const kv = fakeKV();
  globalThis.fetch = async () => Response.json({ week: { number: 15 }, events: [espnEvent("1", new Date(T0).toISOString(), "in")] });
  await runFootball({ SCHEDULE: kv }, T0);
  globalThis.fetch = async () => new Response("down", { status: 503 });
  for (let m = 1; m < 120; m++) await runFootball({ SCHEDULE: kv }, T0 + m * MIN);
  const nfl = JSON.parse(kv.m.get(kvKey("nfl")));
  assert.equal(nfl.games.length, 1);
  assert.match(nfl.lastError, /503/);
  assert.ok(kv.writes <= 12, `writes: ${kv.writes}`); // five leagues
});

test("visitors never call ESPN once data is cached; an empty cache fills once", async () => {
  let calls = 0;
  globalThis.fetch = async () => { calls++; return new Response("no", { status: 500 }); };
  const env = { SCHEDULE: fakeKV(), ASSETS: { fetch: () => new Response("asset") } };
  for (let i = 0; i < 20; i++) {
    const res = await worker.fetch(new Request("https://fullslate.live/api/nfl"), env, { waitUntil() {} });
    assert.equal(res.status, 200);
    await worker.fetch(new Request("https://fullslate.live/api/cfb"), env, { waitUntil() {} });
  }
  assert.equal(calls, 4); // one first-fill try per league (two ESPN hosts each), then throttled
  const nfl = await readLeague(env, "nfl");
  assert.deepEqual(nfl.games, []);
  assert.match(nfl.error, /500/);

  calls = 0;
  globalThis.fetch = async () => { calls++; return Response.json({ week: { number: 14 }, events: [espnEvent("1", new Date(T0).toISOString(), "pre")] }); };
  const env2 = { SCHEDULE: fakeKV() };
  const first = await readLeague(env2, "nfl", T0 - 3600e3);
  assert.equal(first.games.length, 1);
  assert.equal(first.source, "espn");
  for (let i = 0; i < 20; i++) await readLeague(env2, "nfl", T0 - 3600e3);
  assert.equal(calls, 1);
});

test("the UFC cron still runs UFC, and the minute cron runs football", async () => {
  const urls = [];
  globalThis.fetch = async (url) => { urls.push(String(url)); return Response.json({ data: [], events: [] }); };
  const env = { SCHEDULE: fakeKV(), UFCALENDAR_KEY: "k" };
  const ctx = { p: [], waitUntil(p) { this.p.push(p); } };
  await worker.scheduled({ cron: "15 */8 * * *", scheduledTime: Date.UTC(2026, 11, 5, 0, 15) }, env, ctx);
  await Promise.all(ctx.p);
  assert.ok(urls.length === 1 && urls[0].includes("ufcalendar"));
  urls.length = 0;
  await worker.scheduled({ cron: "* * * * *", scheduledTime: Date.UTC(2026, 11, 5, 0, 16) }, env, ctx);
  await Promise.all(ctx.p);
  assert.ok(urls.length === 1 && urls[0].includes("espn.com"));
});

test("falls back to ESPN's second host when the first refuses", async () => {
  const seen = [];
  globalThis.fetch = async (url) => {
    seen.push(new URL(url).hostname);
    if (String(url).includes("site.api.espn.com")) return new Response("Forbidden", { status: 403 });
    return Response.json({ week: { number: 14 }, events: [espnEvent("1", new Date(T0).toISOString(), "pre")] });
  };
  const kv = fakeKV();
  const r = await runFootball({ SCHEDULE: kv }, T0);
  assert.equal(r.games.length, 1);
  assert.deepEqual(seen, ["site.api.espn.com", "site.web.api.espn.com"]);
  globalThis.fetch = async () => new Response("Forbidden", { status: 403 });
  const kv2 = fakeKV();
  await runFootball({ SCHEDULE: kv2 }, T0);
  assert.match(JSON.parse(kv2.m.get(kvKey("nfl"))).lastError, /site\.api\.espn\.com 403; site\.web\.api\.espn\.com 403/);
});

test("works out next week, including the jump to the playoffs", () => {
  assert.equal(nextWeekQuery({ week: 14, seasonType: 2, season: 2026 }), "dates=2026&seasontype=2&week=15");
  assert.equal(nextWeekQuery({ week: 18, seasonType: 2, season: 2026 }), "dates=2026&seasontype=3&week=1");
  assert.equal(nextWeekQuery({ week: 5, seasonType: 3, season: 2026 }), null);
});

test("NFL keeps next week's games, refreshed hourly and served with this week", async () => {
  const kv = fakeKV();
  const urls = [];
  globalThis.fetch = async (url) => {
    urls.push(String(url));
    const nextWk = String(url).includes("week=15");
    return Response.json({ week: { number: nextWk ? 15 : 14 }, season: { type: 2, year: 2026 },
      events: [espnEvent(nextWk ? "n1" : "c1", new Date(T0 + (nextWk ? 7 : 0) * 24 * 3600e3).toISOString(), nextWk ? "pre" : "post")] });
  };
  const env = { SCHEDULE: kv };
  const r = await readLeague(env, "nfl", T0);
  assert.equal(r.week, 14);
  assert.equal(r.next.week, 15);
  assert.deepEqual(r.next.games.map((g) => g.id), ["n1"]);
  assert.ok(urls.some((u) => u.includes("seasontype=2&week=15")));
  // Later visits read KV only.
  urls.length = 0;
  for (let i = 0; i < 10; i++) await readLeague(env, "nfl", T0);
  assert.equal(urls.length, 0);
  // The hourly refresh runs in the NFL's own minute (50) and writes nothing when unchanged.
  const writes = kv.writes;
  const at5 = Math.floor(T0 / 3600e3) * 3600e3 + 50 * MIN;
  await runFootball(env, at5);
  assert.equal(urls.length, 1);
  assert.equal(kv.writes, writes);
  assert.ok(kv.m.has(nextKey("nfl")));
  // College football doesn't fetch a next week.
  urls.length = 0;
  const c = await readLeague(env, "cfb", T0);
  assert.equal(c.next, null);
  assert.ok(urls.every((u) => !u.includes("week=")));
});

test("labels football holidays", () => {
  assert.equal(holidayName(new Date(2026, 10, 26)), "Thanksgiving");
  assert.equal(holidayName(new Date(2026, 10, 27)), "Black Friday");
  assert.equal(holidayName(new Date(2026, 11, 25)), "Christmas");
  assert.equal(holidayName(new Date(2027, 0, 18)), "MLK Day");
  assert.equal(holidayName(new Date(2026, 11, 6)), "");
});

test("live games always lead the page; finished games never sit above them", async () => {
  const { pageSections } = await import("../public/football-sort.js");
  const g = (id, state, h, home = "x", away = "y") => ({ id, state, startsAt: new Date(T0 + h * 3600e3).toISOString(), home: { slug: home }, away: { slug: away } });
  const games = [g("f1", "final", -6, "ohio-state"), g("l1", "live", -1), g("u1", "upcoming", 3, "ohio-state"), g("l2", "live", -2, "a", "ohio-state"), g("u2", "upcoming", 2), g("f2", "final", -5)];
  const isFav = (s) => s === "ohio-state";
  const s = pageSections(games, [], isFav);
  assert.deepEqual(s.live.map((x) => x.id), ["l2", "l1"]); // favorite's live game first
  assert.deepEqual(s.mine.map((x) => x.id), ["u1"]); // favorites' upcoming only
  assert.deepEqual(s.upcoming.map((x) => x.id), ["u2"]);
  assert.deepEqual(s.final.map((x) => x.id).sort(), ["f1", "f2"]); // favorite's final folded with the rest
  assert.equal(s.next.length, 0);
});

test("browsers never cache the scores JSON, and an old edge copy is ignored", async () => {
  const env = { SCHEDULE: fakeKV() };
  const g = (state) => JSON.stringify({ updatedAt: new Date().toISOString(), games: [{ id: "1", state, startsAt: new Date().toISOString(), home: {}, away: {} }] });
  await env.SCHEDULE.put(kvKey("cfb"), g("live"));
  const store = new Map();
  const old = globalThis.caches;
  globalThis.caches = { default: { match: async (r) => store.get(r.url)?.clone(), put: async (r, res) => { store.set(r.url, res); } } };
  try {
    const pending = [];
    const ctx = { waitUntil: (p) => pending.push(p) };
    const res = await worker.fetch(new Request("https://fullslate.live/api/cfb?t=1"), env, ctx);
    await Promise.all(pending);
    assert.equal(res.headers.get("Cache-Control"), "no-store");
    assert.equal((await res.json()).games[0].state, "live");
    // A stale edge copy (older than its TTL) must not be served.
    const [key] = store.keys();
    store.set(key, new Response(g("upcoming"), { headers: { "x-stored-at": String(Date.now() - 10 * 60e3), "x-ttl": "30" } }));
    const again = await worker.fetch(new Request("https://fullslate.live/api/cfb?t=2"), env, ctx);
    assert.equal((await again.json()).games[0].state, "live");
  } finally { globalThis.caches = old; }
});
