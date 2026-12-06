// Which sports have something live right now, for the red dot on the header
// tabs (/api/live, read by /live-tabs.js). Reads only what is already in KV
// or bundled, never calls an upstream API, and each Cloudflare location keeps
// the answer for 60 seconds so many visitors share one set of KV reads.
import { kvKey } from "./football.js";
import { BOXING_EVENTS } from "./boxing-data.js";
import { phase } from "../public/schedule.js";
import { boxingPhase } from "../public/boxing-shared.js";

const CACHE_SEC = 60;

export async function liveSports(env, now = Date.now()) {
  const [ufc, nfl, cfb, nba, nhl, cbb] = await Promise.all(
    ["ufc:events", kvKey("nfl"), kvKey("cfb"), kvKey("nba"), kvKey("nhl"), kvKey("cbb")].map((k) => env.SCHEDULE?.get(k, "json").catch(() => null) ?? null),
  );
  const games = (d) => (d?.games ?? []).some((g) => g.state === "live");
  return {
    nfl: games(nfl),
    cfb: games(cfb),
    nba: games(nba),
    nhl: games(nhl),
    cbb: games(cbb),
    ufc: (ufc?.events ?? []).some((e) => phase(e, now) === "live"),
    boxing: BOXING_EVENTS.some((e) => boxingPhase(e, now) === "live"),
  };
}

export async function liveApi(request, env, ctx) {
  const cache = globalThis.caches?.default;
  const cacheKey = new Request(new URL(request.url).origin + "/api/live", { method: "GET" });
  const hit = cache && (await cache.match(cacheKey));
  if (hit) return hit;
  const res = Response.json(await liveSports(env), { headers: { "Cache-Control": `public, max-age=${CACHE_SEC}` } });
  if (cache && ctx) ctx.waitUntil(cache.put(cacheKey, res.clone()));
  return res;
}
