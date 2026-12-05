// Sorting rules for the page: live first, then upcoming (any year), then past.
const LIVE_WINDOW_MS = 7 * 3600 * 1000; // a UFC card runs roughly 5-7 hours

export function phase(event, now = Date.now()) {
  const start = Date.parse(event.startsAt);
  if (event.status === "completed") return "past";
  if (event.status === "live") return "live";
  if (event.status === "cancelled") return start < now ? "past" : "upcoming";
  if (now >= start && now < start + LIVE_WINDOW_MS) return "live";
  if (now >= start + LIVE_WINDOW_MS) return "past";
  return "upcoming";
}

export function groupEvents(events, now = Date.now(), pastLimit = 10) {
  const out = { live: [], upcoming: [], past: [] };
  for (const e of events) out[phase(e, now)].push(e);
  const t = (e) => Date.parse(e.startsAt);
  out.live.sort((x, y) => t(x) - t(y));
  out.upcoming.sort((x, y) => t(x) - t(y));
  out.past.sort((x, y) => t(y) - t(x));
  out.past = out.past.slice(0, pastLimit);
  return out;
}
