import { fetchUfcEvents } from "./ufc.js";
import { sampleUfcEvents } from "./sample.js";

const KV_KEY = "ufc:events";

async function refreshUfc(env) {
  if (!env.UFCALENDAR_KEY || !env.SCHEDULE) return null;
  const events = await fetchUfcEvents(env.UFCALENDAR_KEY);
  const payload = { updatedAt: new Date().toISOString(), source: "ufcalendar", events };
  await env.SCHEDULE.put(KV_KEY, JSON.stringify(payload));
  return payload;
}

async function readUfc(env) {
  if (env.SCHEDULE) {
    const cached = await env.SCHEDULE.get(KV_KEY, "json");
    if (cached) return cached;
    // First visit after deploy: fill the cache now instead of waiting for cron.
    try {
      const fresh = await refreshUfc(env);
      if (fresh) return fresh;
    } catch (err) {
      console.error("UFC refresh failed", err);
    }
  }
  return { updatedAt: new Date().toISOString(), source: "sample", events: sampleUfcEvents() };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/ufc") {
      const data = await readUfc(env);
      return Response.json(data, {
        headers: { "Cache-Control": "public, max-age=60" },
      });
    }
    return env.ASSETS.fetch(request);
  },

  async scheduled(_event, env, ctx) {
    ctx.waitUntil(refreshUfc(env));
  },
};
