// Serves "Add to calendar" files from data the site already caches (KV and
// the static season files). Never calls UFCalendar or ESPN.
//   /cal/ufc/<event-id>.ics          one UFC card
//   /cal/boxing/<event-id>.ics       one boxing card
//   /cal/nfl/<game-id>.ics           one game (also /cal/cfb/...)
//   /cal/nfl/team/<slug>.ics         a team's whole season, subscribable
//   /cal/nba/<game-id>.ics, /cal/nba/team/<slug>.ics   the same for the NBA
//   /cal/nhl/<game-id>.ics, /cal/nhl/team/<slug>.ics   and the NHL
import { ufcCalEvent, gameCalEvent, boxingCalEvent, icsCalendar } from "../public/calendar.js";
import { readBoxing } from "./boxing.js";
import { kvKey, nextKey } from "./football.js";
import { mergedSeason, teamGames } from "./seasons.js";
import { nbaSeason, nbaTeamGames } from "./nba.js";
import { nhlSeason, nhlTeamGames } from "./nhl.js";

// Daily leagues: season loader and team games by slug (same file format).
const DAILY = { nba: [nbaSeason, nbaTeamGames], nhl: [nhlSeason, nhlTeamGames] };

const NAME = { nfl: "NFL", cfb: "College Football", nba: "NBA", nhl: "NHL" };

function ics(body, filename, maxAge) {
  return new Response(body, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `inline; filename="${filename}"`,
      "Cache-Control": `public, max-age=${maxAge}`,
      "X-Robots-Tag": "noindex",
    },
  });
}
const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "public, max-age=60" } });

async function findGame(env, origin, league, id) {
  for (const key of [kvKey(league), nextKey(league)]) {
    const c = await env.SCHEDULE?.get(key, "json");
    const g = c?.games?.find((x) => String(x.id) === id);
    if (g) return g;
  }
  if (DAILY[league]) {
    const data = await DAILY[league][0](env, origin).catch(() => null);
    for (const d of data?.days ?? []) {
      const g = d.games.find((x) => String(x.id) === id);
      if (g) return g;
    }
    return null;
  }
  const data = await mergedSeason(env, origin, league).catch(() => null);
  for (const w of data?.weeks ?? []) {
    const g = w.games.find((x) => String(x.id) === id);
    if (g) return g;
  }
  return null;
}

// Returns a Response for /cal/... paths, or null for other paths.
export async function calendarResponse(request, env, ctx, readUfc) {
  const url = new URL(request.url);
  const m = url.pathname.match(/^\/cal\/(ufc|boxing|nfl|cfb|nba|nhl)\/(team\/)?([^/]+)\.ics$/);
  if (!m) return null;
  const [, league, team, rawId] = m;
  const id = decodeURIComponent(rawId);

  const cache = globalThis.caches?.default;
  const cacheKey = new Request(url.origin + url.pathname, { method: "GET" });
  const hit = cache && (await cache.match(cacheKey));
  if (hit) return hit;
  const keep = (res) => {
    if (cache && ctx && res.status === 200) ctx.waitUntil(cache.put(cacheKey, res.clone()));
    return res;
  };

  if (league === "ufc") {
    if (team) return notFound();
    const data = await readUfc();
    const e = data?.source === "sample" ? null : data?.events?.find((x) => String(x.id) === id);
    const ev = e && ufcCalEvent(e);
    return ev ? keep(ics(icsCalendar([ev], { name: e.title }), `${id}.ics`, 600)) : notFound();
  }
  if (league === "boxing") {
    const e = team ? null : (await readBoxing(env)).events.find((x) => String(x.id) === id);
    const ev = e && boxingCalEvent(e);
    return ev ? keep(ics(icsCalendar([ev], { name: e.title }), `${id}.ics`, 600)) : notFound();
  }
  if (team) {
    const data = DAILY[league] ? await DAILY[league][0](env, url.origin).catch(() => null) : await mergedSeason(env, url.origin, league).catch(() => null);
    const games = data ? (DAILY[league] ? DAILY[league][1](data, id) : teamGames(data, id)) : [];
    if (!games.length) return notFound();
    const name = games.at(-1).me.full;
    // teamGames() turns "home" into a flag; put the two teams back.
    const evs = games
      .filter((g) => g.state !== "cancelled")
      .map((g) => gameCalEvent(league, { ...g, home: g.home ? g.me : g.opp, away: g.home ? g.opp : g.me }));
    return keep(ics(icsCalendar(evs, { name: `${name} (${NAME[league]})` }), `${id}.ics`, 3600));
  }
  const g = await findGame(env, url.origin, league, id);
  const ev = g && gameCalEvent(league, g);
  return ev ? keep(ics(icsCalendar([ev], { name: NAME[league] }), `${league}-${id}.ics`, 600)) : notFound();
}
