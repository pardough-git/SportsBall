import { fetchUfcEvents, fetchUfcEvent } from "./ufc.js";
import { sampleUfcEvents } from "./sample.js";
import { eventPage, notFoundPage, sitemap } from "./pages.js";
import { CARD_OVERRIDES, VENUE_OVERRIDES } from "./overrides.js";
import { runFootball, readLeague } from "./football.js";
import { loadSeason, upcomingFromSeason, seasonResponse, mergedSeason, seasonSlugs, weekPath, teamHref } from "./seasons.js";
import { nbaResponse, nbaSeason, nbaPaths } from "./nba.js";
import { nhlResponse, nhlSeason, nhlPaths } from "./nhl.js";
import { cbbResponse, loadIndex as cbbIndex, cbbPaths, withAllGames } from "./cbb.js";
import { fighterResponse, fighterSlugs } from "./fighters.js";
import { calendarResponse } from "./calendar-feed.js";
import { affiliateLinks } from "./watch.js";
import { liveApi } from "./live.js";
import { refreshResults, withResults, RESULTS_KEY } from "./ufc-results.js";
import { pastListResponse, pastEventResponse, pastSlugs, PAST_PATH } from "./ufc-archive.js";
import { readBoxing, boxingApi, boxingEventResponse, boxerResponse, boxerSlugs, eventHref } from "./boxing.js";

const UFC_CRON = "15 */8 * * *";
// Live scores JSON per league (NBA, NHL and college basketball share the football plumbing).
const FOOTBALL_API = { "/api/nfl": "nfl", "/api/cfb": "cfb", "/api/nba": "nba", "/api/nhl": "nhl", "/api/cbb": "cbb" };

const KV_KEY = "ufc:events";
const CARDS_KEY = "ufc:cards";
const STATUS_KEY = "ufc:status";
// Free UFCalendar plan: 100 calls a month. Visitors never call the API; they
// read the KV cache. The cron runs 3 times a day (00:15, 08:15, 16:15 UTC):
//   00:15  event list (dates, times, venues)
//   08:15  full fight card for the next event
//   16:15  full fight card for the event after it, or the next event again
//          when it is less than 3 days away (fight week: late card changes)
// Hand-checked cards in src/overrides.js win over the API's pairings (see
// mergeCard), so a fix merged there shows on the site right after deploy.
// About 93 calls a month. A hard cap of 95 stops every call past that.
const RETRY_MS = 8 * 60 * 60 * 1000;
const MONTHLY_CAP = 95;
const DAY = 24 * 3600 * 1000;

async function getStatus(env) {
  return (await env.SCHEDULE?.get(STATUS_KEY, "json")) ?? {};
}

// Runs fn() only if this month's call budget allows it, and records the result.
async function budgeted(env, label, fn) {
  if (!env.UFCALENDAR_KEY || !env.SCHEDULE) return null;
  const month = new Date().toISOString().slice(0, 7);
  const prev = await getStatus(env);
  const used = prev.month === month ? prev.callsThisMonth ?? 0 : 0;
  const cap = Number(env.UFC_MONTHLY_CAP ?? MONTHLY_CAP);
  if (used >= cap) {
    console.warn(`UFC monthly cap reached (${used}/${cap}); skipping ${label}`);
    return null;
  }
  const now = new Date().toISOString();
  const status = { ...prev, month, callsThisMonth: used + 1, lastAttempt: now, lastCall: label };
  await env.SCHEDULE.put(STATUS_KEY, JSON.stringify(status));
  try {
    const result = await fn();
    await env.SCHEDULE.put(STATUS_KEY, JSON.stringify({ ...status, lastSuccess: now, lastError: null }));
    return result;
  } catch (err) {
    const msg = String(err?.message ?? err);
    await env.SCHEDULE.put(STATUS_KEY, JSON.stringify({ ...status, lastError: `${label}: ${msg}` }));
    console.error(`UFC ${label} failed:`, msg);
    return null;
  }
}

// Match by slug, or by the UTC date at the end of the slug if ids differ.
function overrideFor(e) {
  if (CARD_OVERRIDES[e.id]) return CARD_OVERRIDES[e.id];
  const day = String(e.startsAt ?? "").slice(0, 10);
  const key = day && Object.keys(CARD_OVERRIDES).find((k) => k.endsWith(day));
  return key ? CARD_OVERRIDES[key] : undefined;
}

// Same matching as overrideFor, for the hand-entered venue list.
function venueFor(e) {
  if (VENUE_OVERRIDES[e.id]) return VENUE_OVERRIDES[e.id];
  const day = String(e.startsAt ?? "").slice(0, 10);
  const key = day && Object.keys(VENUE_OVERRIDES).find((k) => k.endsWith(day));
  return key ? VENUE_OVERRIDES[key] : "";
}

// Compare fighters by last name without accents, so "Ion Cuțelaba" and
// "Ion Cutelaba" count as the same bout.
const lastName = (n) => String(n ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim().split(/\s+/).pop();
const pairKey = (b) => [lastName(b.a), lastName(b.b)].sort().join("|");

// A hand-checked card (src/overrides.js) decides who fights whom, because the
// API can lag days behind cancellations and rebookings. Results, segments and
// title flags still come from the API for any pairing that appears in both.
export function mergeCard(checked, api = []) {
  const byPair = new Map(api.map((b) => [pairKey(b), b]));
  return checked.map((b) => {
    const m = byPair.get(pairKey(b));
    if (!m) return b;
    return { ...b, result: b.result || m.result || "", section: b.section || m.section || "", isTitle: b.isTitle || m.isTitle };
  });
}

export function withCards(events, cards) {
  return events.map((e) => {
    let out = e;
    if (!e.venue) {
      const venue = venueFor(e);
      if (venue) out = { ...out, venue };
    }
    const api = e.bouts?.length ? e.bouts : cards[e.id] ?? [];
    const checked = overrideFor(e);
    if (checked?.length) return { ...out, bouts: mergeCard(checked, api) };
    return api.length ? { ...out, bouts: api } : out;
  });
}

async function refreshList(env) {
  return budgeted(env, "list", async () => {
    const events = await fetchUfcEvents(env.UFCALENDAR_KEY);
    const cards = (await env.SCHEDULE.get(CARDS_KEY, "json")) ?? {};
    const payload = { updatedAt: new Date().toISOString(), source: "ufcalendar", events: withCards(events, cards) };
    await env.SCHEDULE.put(KV_KEY, JSON.stringify(payload));
    return payload;
  });
}

// Upcoming or live events, soonest first.
function nextEvents(events, now = Date.now()) {
  return events
    .filter((e) => e.status !== "completed" && e.status !== "cancelled" && Date.parse(e.startsAt) > now - DAY)
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
}

async function refreshCard(env, event) {
  if (!event) return null;
  return budgeted(env, `card:${event.id}`, async () => {
    const full = await fetchUfcEvent(env.UFCALENDAR_KEY, event.id);
    const bouts = full?.bouts ?? [];
    const cards = (await env.SCHEDULE.get(CARDS_KEY, "json")) ?? {};
    if (bouts.length) cards[event.id] = bouts;
    // Keep only cards for events still in the list.
    const payload = await env.SCHEDULE.get(KV_KEY, "json");
    const ids = new Set((payload?.events ?? []).map((e) => e.id));
    for (const k of Object.keys(cards)) if (!ids.has(k)) delete cards[k];
    await env.SCHEDULE.put(CARDS_KEY, JSON.stringify(cards));
    if (payload) {
      payload.events = payload.events.map((e) =>
        e.id === event.id && bouts.length ? { ...withCards([{ ...e, bouts }], {})[0], ...(full.venue && !e.venue ? { venue: full.venue } : {}), ...(full.mainCardAt ? { mainCardAt: full.mainCardAt } : {}), ...(full.prelimsAt ? { prelimsAt: full.prelimsAt } : {}) } : e,
      );
      await env.SCHEDULE.put(KV_KEY, JSON.stringify(payload));
    }
    return bouts.length;
  });
}

export async function runScheduled(env, scheduledTime = Date.now()) {
  // Paid plan: set UFC_FULL_REFRESH=true (and raise UFC_MONTHLY_CAP) to fetch
  // the list plus every upcoming card on each run.
  if (String(env.UFC_FULL_REFRESH).toLowerCase() === "true") {
    const fresh = await refreshList(env);
    for (const e of nextEvents(fresh?.events ?? [], scheduledTime)) await refreshCard(env, e);
    return fresh;
  }
  const hour = new Date(scheduledTime).getUTCHours();
  const cached = await env.SCHEDULE?.get(KV_KEY, "json");
  if (hour < 8 || !cached?.events?.length) return refreshList(env);
  const [first, second] = nextEvents(cached.events, scheduledTime);
  if (hour < 16) return refreshCard(env, first);
  const soon = first && Date.parse(first.startsAt) - scheduledTime < 3 * DAY;
  return refreshCard(env, soon || !second ? first : second);
}

async function readUfc(env) {
  if (env.SCHEDULE) {
    const [cached, results] = await Promise.all([env.SCHEDULE.get(KV_KEY, "json"), env.SCHEDULE.get(RESULTS_KEY, "json").catch(() => null)]);
    if (cached && cached.events?.length) return { ...cached, events: withResults(withCards(cached.events, {}), results) };
    const { lastAttempt } = await getStatus(env);
    if (!lastAttempt || Date.now() - Date.parse(lastAttempt) > RETRY_MS) {
      const fresh = await refreshList(env);
      if (fresh?.events?.length) return fresh;
    }
    if (cached) return cached;
  }
  return { updatedAt: new Date().toISOString(), source: "sample", events: sampleUfcEvents() };
}

const refreshUfc = refreshList;
export { refreshUfc, readUfc };

// Football JSON for the pages. Each Cloudflare location keeps a copy for up
// to 30 seconds (2 minutes when nothing is live), so many visitors share one
// KV read. Never calls ESPN. Browsers and any zone cache get no-store, so a
// phone that loaded the page before kickoff can never keep showing pre-game
// data; the edge copy is also dropped if it is older than its own TTL.
async function footballApi(request, env, ctx, league) {
  const cache = globalThis.caches?.default;
  const cacheKey = new Request(new URL(request.url).origin + "/api/" + league, { method: "GET" });
  const fresh = (body) => new Response(body, { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
  const hit = cache && (await cache.match(cacheKey));
  if (hit) {
    const age = Date.now() - Number(hit.headers.get("x-stored-at") || 0);
    const ttl = Number(hit.headers.get("x-ttl") || 0) * 1000;
    if (age >= 0 && age < ttl) return fresh(hit.body);
  }
  let data = await readLeague(env, league);
  // College basketball: add today's and tomorrow's other D-I games from the daily files.
  if (league === "cbb") data = await withAllGames(env, new URL(request.url).origin, data).catch(() => data);
  // NFL / college football: once this week is nearly over and the feed has no
  // next week, show what's left of the season (Army-Navy, bowls, playoff) from
  // the daily file.
  if ((league === "nfl" || league === "cfb") && !data.next && !data.games.some((g) => g.state === "live") && data.games.filter((g) => g.state === "upcoming").length < 5) {
    const season = await loadSeason(env, new URL(request.url).origin, league).catch(() => null);
    const rest = upcomingFromSeason(season, league, data.games);
    if (rest) data = { ...data, next: rest };
  }
  const body = JSON.stringify({ ...data, watch: affiliateLinks(env) });
  const ttl = data.live ? 30 : 120;
  if (cache && ctx && data.games.length) {
    const copy = new Response(body, { headers: { "Content-Type": "application/json", "Cache-Control": `public, max-age=${ttl}`, "x-stored-at": String(Date.now()), "x-ttl": String(ttl) } });
    ctx.waitUntil(cache.put(cacheKey, copy));
  }
  return fresh(body);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === "/api/ufc") {
      const data = await readUfc(env);
      return Response.json({ ...data, watch: affiliateLinks(env) }, { headers: { "Cache-Control": "public, max-age=60" } });
    }
    if (url.pathname === "/api/boxing") return boxingApi(env);
    if (url.pathname === "/api/live") return liveApi(request, env, ctx);
    if (FOOTBALL_API[url.pathname]) return footballApi(request, env, ctx, FOOTBALL_API[url.pathname]);
    if (url.pathname === "/api/status") {
      const cached = await env.SCHEDULE?.get(KV_KEY, "json");
      return Response.json(
        {
          hasKey: Boolean(env.UFCALENDAR_KEY),
          hasStorage: Boolean(env.SCHEDULE),
          cachedEvents: cached?.events?.length ?? 0,
          cachedAt: cached?.updatedAt ?? null,
          ...(await getStatus(env)),
          results: await env.SCHEDULE?.get(RESULTS_KEY, "json").then((r) => ({ updatedAt: r?.updatedAt ?? null, lastError: r?.lastError ?? null, events: Object.keys(r?.events ?? {}).length })).catch(() => null),
          football: Object.fromEntries(
            await Promise.all(["nfl", "cfb", "nba", "nhl", "cbb"].map(async (l) => {
              const c = await env.SCHEDULE?.get(`${l}:games`, "json");
              // Games whose stored state is clearly behind the clock: still
              // "upcoming" 45 min after kickoff, or "live" 8 hours after it.
              // The feed is only written when games change, so updatedAt alone
              // can be days old on a quiet week; this is the real staleness signal.
              const now = Date.now();
              const overdue = (c?.games ?? []).filter((g) => {
                const t = Date.parse(g.startsAt);
                return (g.state === "upcoming" && !g.timeTbd && now - t > 45 * 60e3) || (g.state === "live" && now - t > 8 * 3600e3);
              }).length;
              return [l, { games: c?.games?.length ?? 0, updatedAt: c?.updatedAt ?? null, overdue, lastError: c?.lastError ?? null, lastErrorAt: c?.lastErrorAt ?? null }];
            })),
          ),
        },
        { headers: { "Cache-Control": "no-store" } },
      );
    }
    const cal = await calendarResponse(request, env, ctx, () => readUfc(env));
    if (cal) return cal;
    const season = await seasonResponse(request, env, ctx);
    if (season) return season;
    const nba = await nbaResponse(request, env, ctx);
    if (nba) return nba;
    const nhl = await nhlResponse(request, env, ctx);
    if (nhl) return nhl;
    const cbb = await cbbResponse(request, env, ctx);
    if (cbb) return cbb;
    const bm = url.pathname.match(/^\/boxing\/fighter\/([^/]+)\/?$/);
    if (bm) return boxerResponse(request, env, bm[1]);
    const be = url.pathname.match(/^\/boxing\/([^/]+)\/?$/);
    if (be) return boxingEventResponse(env, decodeURIComponent(be[1]));
    const fm = url.pathname.match(/^\/ufc\/fighter\/([^/]+)\/?$/);
    if (fm) return fighterResponse(request, env, fm[1], () => readUfc(env));
    if (url.pathname === PAST_PATH || url.pathname === PAST_PATH + "/") return pastListResponse(request, env);
    const m = url.pathname.match(/^\/ufc\/([^/]+)\/?$/);
    if (m) {
      const id = decodeURIComponent(m[1]);
      // Finished cards in the archive show official results from UFCStats.
      const past = await pastEventResponse(request, env, id);
      if (past) return past;
      const data = await readUfc(env);
      const event = data.events.find((e) => String(e.id) === id);
      const html = event ? eventPage(event, env) : notFoundPage();
      return new Response(html, {
        status: event ? 200 : 404,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "public, max-age=300",
          ...(data.source === "sample" ? { "X-Robots-Tag": "noindex" } : {}),
        },
      });
    }
    if (url.pathname === "/sitemap.xml") {
      const data = await readUfc(env);
      const events = data.source === "sample" ? [] : data.events;
      const fighters = await fighterSlugs(env, url.origin).catch(() => []);
      const football = [PAST_PATH];
      const ids = new Set(events.map((e) => String(e.id)));
      for (const s of await pastSlugs(env, url.origin).catch(() => [])) if (!ids.has(s)) football.push(`/ufc/${s}`);
      for (const e of (await readBoxing(env)).events) football.push(eventHref(e.id));
      for (const s of await boxerSlugs(env, url.origin).catch(() => [])) football.push(`/boxing/fighter/${s}`);
      for (const league of ["nfl", "cfb"]) {
        const d = await mergedSeason(env, url.origin, league).catch(() => null);
        for (const w of d?.weeks ?? []) football.push(weekPath(league, w.seasonType, w.week));
        for (const slug of seasonSlugs(d)) football.push(teamHref(league, slug));
      }
      football.push(...nbaPaths(await nbaSeason(env, url.origin).catch(() => null)));
      football.push(...nhlPaths(await nhlSeason(env, url.origin).catch(() => null)));
      football.push(...cbbPaths(await cbbIndex(env, url.origin).catch(() => null)));
      return new Response(sitemap(events, fighters, football), {
        headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600" },
      });
    }
    return env.ASSETS.fetch(request);
  },

  async scheduled(event, env, ctx) {
    // The UFC cron keeps its own budget; every other run is football plus
    // UFC results.
    if (event.cron === UFC_CRON) ctx.waitUntil(runScheduled(env, event.scheduledTime));
    else {
      ctx.waitUntil(runFootball(env, event.scheduledTime));
      // UFC results from ESPN: only while an event is on or just ended.
      ctx.waitUntil(refreshResults(env, event.scheduledTime));
    }
  },
};
