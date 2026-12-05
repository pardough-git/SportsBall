import { fetchUfcEvents } from "./ufc.js";
import { sampleUfcEvents } from "./sample.js";
import { eventPage, notFoundPage, sitemap } from "./pages.js";

const KV_KEY = "ufc:events";
const STATUS_KEY = "ufc:status";
// The free UFCalendar plan allows 100 calls a month. Visitors never call the
// API: they read the KV cache. The cron runs 3 times a day; a visitor can only
// trigger a fetch when the cache is empty and nothing was tried in 8 hours.
// A hard monthly cap stops all fetches before the limit, whatever happens.
const RETRY_MS = 8 * 60 * 60 * 1000;
export const MONTHLY_CAP = 95;

async function getStatus(env) {
  return (await env.SCHEDULE?.get(STATUS_KEY, "json")) ?? {};
}

async function refreshUfc(env) {
  if (!env.UFCALENDAR_KEY || !env.SCHEDULE) return null;
  const month = new Date().toISOString().slice(0, 7);
  const prevStatus = await getStatus(env);
  const used = prevStatus.month === month ? prevStatus.callsThisMonth ?? 0 : 0;
  const cap = Number(env.UFC_MONTHLY_CAP ?? MONTHLY_CAP);
  if (used >= cap) {
    console.warn(`UFC monthly cap reached (${used}/${cap}); skipping refresh`);
    return null;
  }
  const status = { lastAttempt: new Date().toISOString(), month, callsThisMonth: used + 1 };
  await env.SCHEDULE.put(STATUS_KEY, JSON.stringify({ ...prevStatus, ...status }));
  try {
    const events = await fetchUfcEvents(env.UFCALENDAR_KEY);
    const payload = { updatedAt: status.lastAttempt, source: "ufcalendar", events };
    await env.SCHEDULE.put(KV_KEY, JSON.stringify(payload));
    status.lastSuccess = status.lastAttempt;
    status.lastCount = events.length;
    await env.SCHEDULE.put(STATUS_KEY, JSON.stringify({ ...status, lastError: null }));
    return payload;
  } catch (err) {
    status.lastError = String(err?.message ?? err);
    await env.SCHEDULE.put(STATUS_KEY, JSON.stringify({ ...prevStatus, ...status }));
    console.error("UFC refresh failed:", status.lastError);
    return null;
  }
}

async function readUfc(env) {
  if (env.SCHEDULE) {
    const cached = await env.SCHEDULE.get(KV_KEY, "json");
    if (cached && cached.events?.length) return cached;
    const { lastAttempt } = await getStatus(env);
    if (!lastAttempt || Date.now() - Date.parse(lastAttempt) > RETRY_MS) {
      const fresh = await refreshUfc(env);
      if (fresh?.events?.length) return fresh;
    }
    if (cached) return cached;
  }
  return { updatedAt: new Date().toISOString(), source: "sample", events: sampleUfcEvents() };
}

export { refreshUfc, readUfc };

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/ufc") {
      const data = await readUfc(env);
      return Response.json(data, { headers: { "Cache-Control": "public, max-age=60" } });
    }
    if (url.pathname === "/api/status") {
      const cached = await env.SCHEDULE?.get(KV_KEY, "json");
      return Response.json(
        {
          hasKey: Boolean(env.UFCALENDAR_KEY),
          hasStorage: Boolean(env.SCHEDULE),
          cachedEvents: cached?.events?.length ?? 0,
          cachedAt: cached?.updatedAt ?? null,
          ...(await getStatus(env)),
        },
        { headers: { "Cache-Control": "no-store" } },
      );
    }
    const m = url.pathname.match(/^\/ufc\/([^/]+)\/?$/);
    if (m) {
      const id = decodeURIComponent(m[1]);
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
      return new Response(sitemap(events), {
        headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600" },
      });
    }
    return env.ASSETS.fetch(request);
  },

  async scheduled(_event, env, ctx) {
    ctx.waitUntil(refreshUfc(env));
  },
};
