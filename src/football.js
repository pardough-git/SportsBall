// NFL, college football, the NBA, men's college basketball and the NHL from
// ESPN's free, unofficial scoreboard feeds.
// No key needed. Visitors never call ESPN: a cron fetches into KV and the
// pages read the cached JSON. Swap this module for a paid feed later.

import { teamSlug } from "../public/team-slug.js";

export const LEAGUES = {
  nfl: {
    key: "nfl",
    name: "NFL",
    path: "/apis/site/v2/sports/football/nfl/scoreboard",
    offset: 0,
    // Also keep next week's games, shown once this week's games are done.
    nextWeek: true,
  },
  cfb: {
    key: "cfb",
    name: "College Football",
    // groups=80 is every FBS game, not just ESPN's featured ones.
    path: "/apis/site/v2/sports/football/college-football/scoreboard?groups=80&limit=300",
    offset: 1,
  },
  nba: {
    key: "nba",
    name: "NBA",
    path: "/apis/site/v2/sports/basketball/nba/scoreboard",
    offset: 2,
    // Games are by day, not by week: "today" is the Eastern date until 9 AM,
    // so last night's scores stay up through the morning (and the daily season
    // file, built around 6 AM ET, has them by the time they roll off). Tomorrow's games
    // are kept as "next" (refreshed hourly, like the NFL's next week).
    daily: true,
    nextWeek: true,
  },
  nhl: {
    key: "nhl",
    name: "NHL",
    path: "/apis/site/v2/sports/hockey/nhl/scoreboard",
    offset: 3,
    // By day like the NBA, with the same 9 AM Eastern rollover and tomorrow
    // kept as "next".
    daily: true,
    nextWeek: true,
  },
  cbb: {
    key: "cbb",
    name: "College Basketball",
    // ESPN's default men's college basketball scoreboard: Top 25 and featured
    // games. Every Division I game (groups=50) can be 150+ games and 2 MB of
    // JSON on a busy Saturday, far past the free plan's 10 ms CPU per run, so
    // it is only used when CBB_ALL_GAMES=true (Workers Paid). The daily
    // season file still lists every D-I game with final scores.
    path: "/apis/site/v2/sports/basketball/mens-college-basketball/scoreboard?limit=200",
    allPath: "/apis/site/v2/sports/basketball/mens-college-basketball/scoreboard?groups=50&limit=400",
    offset: 4,
    daily: true,
    nextWeek: true,
  },
};

// Feeds bigger than this are refused instead of parsed: parsing them could
// blow the free plan's CPU limit and kill the whole cron run.
export const MAX_FEED_CHARS = 1_500_000;
export const MAX_FEED_CHARS_ALL = 4_000_000;

// The NBA/NHL/college basketball day a moment belongs to: the Eastern date, rolling over at 9 AM ET.
const etYmd = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" });
export const ROLLOVER_HOURS = 9;
export const nbaDay = (now = Date.now()) => etYmd.format(new Date(now - ROLLOVER_HOURS * 3600e3));
export const addDays = (ymd, n) => new Date(Date.parse(`${ymd}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const compact = (ymd) => ymd.replace(/-/g, "");

export const kvKey = (league) => `${league}:games`;
export const nextKey = (league) => `${league}:next`;

const MIN = 60 * 1000;
// A game counts as "hot" from 20 minutes before kickoff until it is final,
// or 6 hours after kickoff if the feed never says so.
const HOT_BEFORE_MS = 20 * MIN;
const HOT_AFTER_MS = 6 * 60 * MIN;
// Five leagues share a 5-minute cycle, one minute each (offsets 0-4), so no
// two ever fetch in the same run. The idle interval is a multiple of 5 so an
// idle league's minutes never land on another league's live minutes.
export const LIVE_EVERY_MIN = 5; // refresh while any game is hot
export const IDLE_EVERY_MIN = 40; // refresh otherwise
// Once an hour each league spends its own minute on next week / tomorrow
// instead (minute 50 + offset, so 50-54), never sharing a run with another league.
export const NEXT_MINUTE = 50;

function state(raw) {
  const s = String(raw ?? "").toLowerCase();
  if (s === "in") return "live";
  if (s === "post") return "final";
  return "upcoming";
}

function teamOf(c) {
  const t = c?.team ?? {};
  const rank = Number(c?.curatedRank?.current);
  const record = (c?.records ?? []).find((r) => r.type === "total" || r.name === "overall" || r.name === "All Splits")?.summary
    ?? c?.records?.[0]?.summary ?? "";
  return {
    slug: teamSlug(t.displayName ?? t.shortDisplayName ?? ""),
    name: t.shortDisplayName ?? t.displayName ?? t.name ?? "TBD",
    full: t.displayName ?? t.shortDisplayName ?? "TBD",
    abbr: t.abbreviation ?? "",
    id: t.id ?? "",
    logo: t.logo ?? "",
    rank: rank >= 1 && rank <= 25 ? rank : null,
    record,
    score: c?.score ?? "",
    winner: Boolean(c?.winner),
  };
}

export function normalizeGame(e) {
  const comp = e?.competitions?.[0];
  if (!e?.date || !comp) return null;
  const status = comp.status ?? e.status ?? {};
  const type = status.type ?? {};
  const cs = comp.competitors ?? [];
  const home = cs.find((c) => c.homeAway === "home") ?? cs[0];
  const away = cs.find((c) => c.homeAway === "away") ?? cs[1];
  const sit = comp.situation ?? {};
  const v = comp.venue ?? {};
  let st = state(type.state);
  if (/postpon|cancel/i.test(type.name ?? "")) st = "cancelled";
  const possession = sit.possession ? (String(sit.possession) === String(home?.team?.id) ? "home" : "away") : "";
  return {
    id: String(e.id),
    startsAt: e.date,
    state: st,
    detail: type.shortDetail ?? type.detail ?? "",
    timeTbd: comp.timeValid === false,
    home: teamOf(home),
    away: teamOf(away),
    down: st === "live" ? sit.shortDownDistanceText ?? sit.downDistanceText ?? "" : "",
    possession: st === "live" ? possession : "",
    redZone: st === "live" && Boolean(sit.isRedZone),
    tv: [...new Set((comp.broadcasts ?? []).flatMap((b) => b.names ?? []))].join(", "),
    venue: [v.fullName, v.address?.city, v.address?.state].filter(Boolean).join(", "),
    note: comp.notes?.[0]?.headline ?? "",
    neutral: Boolean(comp.neutralSite),
  };
}

export function normalizeScoreboard(body) {
  const games = (body?.events ?? []).map(normalizeGame).filter(Boolean);
  games.sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt) || a.id.localeCompare(b.id));
  return {
    week: body?.week?.number ?? null,
    seasonType: body?.season?.type ?? null,
    season: body?.season?.year ?? null,
    games,
  };
}

// ESPN serves the same public feed from two hosts. Try them in order and
// keep the reason each one failed, so /api/status shows what happened.
export const HOSTS = ["https://site.api.espn.com", "https://site.web.api.espn.com"];

// Which feed a league uses: college basketball can switch to every D-I game.
export const allGames = (league, env = {}) => Boolean(LEAGUES[league]?.allPath) && String(env.CBB_ALL_GAMES ?? "").toLowerCase() === "true";

export async function fetchScoreboard(league, query = "", { all = false } = {}) {
  const errors = [];
  const base = all && LEAGUES[league].allPath ? LEAGUES[league].allPath : LEAGUES[league].path;
  const path = base + (query ? (base.includes("?") ? "&" : "?") + query : "");
  const max = all ? MAX_FEED_CHARS_ALL : MAX_FEED_CHARS;
  for (const host of HOSTS) {
    try {
      const res = await fetch(host + path, { headers: { Accept: "application/json" } });
      if (res.ok) {
        const text = await res.text();
        // Same feed on both hosts, so don't try the other one.
        if (text.length > max) throw Object.assign(new Error(`ESPN ${league} feed too big (${Math.round(text.length / 1000)} KB); not parsed`), { final: true });
        return normalizeScoreboard(JSON.parse(text));
      }
      errors.push(`${new URL(host).hostname} ${res.status}`);
    } catch (err) {
      if (err?.final) throw err;
      errors.push(`${new URL(host).hostname} ${String(err?.message ?? err).slice(0, 80)}`);
    }
  }
  throw new Error(`ESPN ${league} failed: ${errors.join("; ")}`);
}

export function isHot(games, now = Date.now()) {
  return (games ?? []).some((g) => {
    if (g.state === "live") return true;
    if (g.state !== "upcoming") return false;
    const start = Date.parse(g.startsAt);
    return now >= start - HOT_BEFORE_MS && now < start + HOT_AFTER_MS;
  });
}

// Stateless schedule: the cron runs every minute, and each league owns
// different minutes so no two ever fetch in the same run (keeps each run
// small for the free plan's CPU limit). No KV write is needed to remember
// when we last fetched.
export function isDue(league, cached, now = Date.now()) {
  const minute = Math.floor(now / MIN);
  const { offset } = LEAGUES[league];
  const every = !cached?.games || isHot(cached.games, now) ? LIVE_EVERY_MIN : IDLE_EVERY_MIN;
  return minute % every === offset;
}

// Only the games list decides whether KV needs a write, so idle refreshes
// that change nothing cost no writes.
const sameGames = (a, b) => JSON.stringify(a?.games ?? null) === JSON.stringify(b?.games ?? null)
  && a?.week === b?.week && a?.day === b?.day;

export async function refreshLeague(env, league, now = Date.now(), force = false) {
  if (!env.SCHEDULE) return null;
  const cached = await env.SCHEDULE.get(kvKey(league), "json");
  if (!force && !isDue(league, cached, now)) return null;
  try {
    const day = LEAGUES[league].daily ? nbaDay(now) : undefined;
    const fresh = { ...(await fetchScoreboard(league, day ? `dates=${compact(day)}` : "", { all: allGames(league, env) })), ...(day ? { day } : {}) };
    if (cached && sameGames(cached, fresh) && !cached.lastError) return { wrote: false, ...cached };
    const payload = { ...fresh, league, source: "espn", updatedAt: new Date(now).toISOString(), lastError: null };
    await env.SCHEDULE.put(kvKey(league), JSON.stringify(payload));
    return { wrote: true, ...payload };
  } catch (err) {
    const msg = String(err?.message ?? err);
    console.error(`${league} refresh failed:`, msg);
    // Record a new or changed error, or refresh it hourly, so a long outage
    // can't burn KV writes.
    const stale = !cached?.lastErrorAt || now - Date.parse(cached.lastErrorAt) > 60 * MIN;
    if (!cached || cached.lastError !== msg || stale) {
      const base = cached ?? { league, games: null, updatedAt: null };
      await env.SCHEDULE.put(kvKey(league), JSON.stringify({ ...base, lastError: msg, lastErrorAt: new Date(now).toISOString() }));
    }
    return null;
  }
}

// Which week comes after this one. ESPN season types: 1 pre, 2 regular, 3 post.
// For a daily league (NBA) it is the next day: { day: "2026-12-06" }.
export function weekAfter({ week, seasonType, day } = {}) {
  if (day) return { day: addDays(day, 1) };
  if (!week || !seasonType) return null;
  let st = seasonType, wk = week + 1;
  if (st === 1 && wk > 4) { st = 2; wk = 1; }
  if (st === 2 && wk > 18) { st = 3; wk = 1; }
  if (st === 3 && wk > 5) return null;
  return { seasonType: st, week: wk };
}

export function nextWeekQuery(cur) {
  const n = weekAfter(cur ?? {});
  if (n?.day) return `dates=${compact(n.day)}`;
  return n ? `${cur.season ? `dates=${cur.season}&` : ""}seasontype=${n.seasonType}&week=${n.week}` : null;
}

// Next week's games change rarely, so they refresh once an hour (in the
// league's own minute, see NEXT_MINUTE) and are only written when changed.
export async function refreshNext(env, league, now = Date.now()) {
  if (!LEAGUES[league]?.nextWeek || !env.SCHEDULE) return null;
  const cur = await env.SCHEDULE.get(kvKey(league), "json");
  const q = cur?.games ? nextWeekQuery(cur) : null;
  if (!q) return null;
  try {
    // Label it with the week we asked for, whatever the feed echoes back.
    const fresh = { ...(await fetchScoreboard(league, q, { all: allGames(league, env) })), ...weekAfter(cur) };
    const old = await env.SCHEDULE.get(nextKey(league), "json");
    if (old && sameGames(old, fresh)) return old;
    const payload = { ...fresh, updatedAt: new Date(now).toISOString() };
    await env.SCHEDULE.put(nextKey(league), JSON.stringify(payload));
    return payload;
  } catch (err) {
    console.error(`${league} next-week refresh failed:`, String(err?.message ?? err));
    return null;
  }
}

// The league whose hourly next-week minute this is, if any.
export function nextDue(now = Date.now()) {
  const m = Math.floor(now / MIN) % 60;
  return Object.keys(LEAGUES).find((l) => LEAGUES[l].nextWeek && m === NEXT_MINUTE + LEAGUES[l].offset) ?? null;
}

export async function runFootball(env, now = Date.now()) {
  const nl = nextDue(now);
  if (nl) return refreshNext(env, nl, now);
  // At most one league fetches per run.
  for (const league of Object.keys(LEAGUES)) {
    const cached = await env.SCHEDULE?.get(kvKey(league), "json");
    if (isDue(league, cached, now)) return refreshLeague(env, league, now, true);
  }
  return null;
}

const FILL_EVERY_SEC = 180;

// If the cron hasn't filled a league yet (first deploy, or a long outage
// before any data), the first visitor request fetches once. A short-lived
// KV marker limits this to one ESPN call per league every 3 minutes, no
// matter how many visitors arrive, and it stops once data is cached.
async function firstFill(env, league, now = Date.now(), what = "fill") {
  const marker = `${league}:${what}`;
  if (await env.SCHEDULE.get(marker)) return null;
  // Next week can wait for the hourly refresh, so its retry is slower.
  await env.SCHEDULE.put(marker, "1", { expirationTtl: what === "fill" ? FILL_EVERY_SEC : 3600 });
  return what === "fill" ? refreshLeague(env, league, now, true) : refreshNext(env, league, now);
}

export async function readLeague(env, league, now = Date.now()) {
  let cached = await env.SCHEDULE?.get(kvKey(league), "json");
  if (env.SCHEDULE && !cached?.games) {
    const fresh = await firstFill(env, league, now);
    cached = fresh ?? (await env.SCHEDULE.get(kvKey(league), "json")) ?? cached;
  }
  let next = null;
  if (LEAGUES[league]?.nextWeek && env.SCHEDULE && cached?.games) {
    const want = weekAfter(cached);
    next = await env.SCHEDULE.get(nextKey(league), "json");
    const matches = (n) => want && n && (want.day ? n.day === want.day : n.week === want.week && n.seasonType === want.seasonType);
    if (want && !matches(next)) next = (await firstFill(env, league, now, "fillnext")) ?? next;
    if (!matches(next)) next = null; // e.g. ESPN rolled over and the hourly refresh hasn't caught up
  }
  return {
    league,
    source: cached?.games ? cached?.source ?? "espn" : "none",
    updatedAt: cached?.updatedAt ?? null,
    week: cached?.week ?? null,
    seasonType: cached?.seasonType ?? null,
    games: cached?.games ?? [],
    live: isHot(cached?.games ?? [], now),
    error: cached?.games ? null : cached?.lastError ?? null,
    day: cached?.day ?? null,
    next: next?.games?.length ? { week: next.week, seasonType: next.seasonType, day: next.day ?? null, games: next.games } : null,
  };
}
