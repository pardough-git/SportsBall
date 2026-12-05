// NFL and college football from ESPN's free, unofficial scoreboard feeds.
// No key needed. Visitors never call ESPN: a cron fetches into KV and the
// pages read the cached JSON. Swap this module for a paid feed later.

export const LEAGUES = {
  nfl: {
    key: "nfl",
    name: "NFL",
    path: "/apis/site/v2/sports/football/nfl/scoreboard",
    offset: 0,
  },
  cfb: {
    key: "cfb",
    name: "College Football",
    // groups=80 is every FBS game, not just ESPN's featured ones.
    path: "/apis/site/v2/sports/football/college-football/scoreboard?groups=80&limit=300",
    offset: 1,
  },
};

export const kvKey = (league) => `${league}:games`;

const MIN = 60 * 1000;
// A game counts as "hot" from 20 minutes before kickoff until it is final,
// or 6 hours after kickoff if the feed never says so.
const HOT_BEFORE_MS = 20 * MIN;
const HOT_AFTER_MS = 6 * 60 * MIN;
export const LIVE_EVERY_MIN = 3; // refresh while any game is hot
export const IDLE_EVERY_MIN = 30; // refresh otherwise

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

export async function fetchScoreboard(league) {
  const errors = [];
  for (const host of HOSTS) {
    try {
      const res = await fetch(host + LEAGUES[league].path, { headers: { Accept: "application/json" } });
      if (res.ok) return normalizeScoreboard(await res.json());
      errors.push(`${new URL(host).hostname} ${res.status}`);
    } catch (err) {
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
// different minutes so the two never fetch in the same run (keeps each run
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
  && a?.week === b?.week;

export async function refreshLeague(env, league, now = Date.now(), force = false) {
  if (!env.SCHEDULE) return null;
  const cached = await env.SCHEDULE.get(kvKey(league), "json");
  if (!force && !isDue(league, cached, now)) return null;
  try {
    const fresh = await fetchScoreboard(league);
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

export async function runFootball(env, now = Date.now()) {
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
async function firstFill(env, league, now = Date.now()) {
  const marker = `${league}:fill`;
  if (await env.SCHEDULE.get(marker)) return null;
  await env.SCHEDULE.put(marker, "1", { expirationTtl: FILL_EVERY_SEC });
  return refreshLeague(env, league, now, true);
}

export async function readLeague(env, league, now = Date.now()) {
  let cached = await env.SCHEDULE?.get(kvKey(league), "json");
  if (env.SCHEDULE && !cached?.games) {
    const fresh = await firstFill(env, league, now);
    cached = fresh ?? (await env.SCHEDULE.get(kvKey(league), "json")) ?? cached;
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
  };
}
