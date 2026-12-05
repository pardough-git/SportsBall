// Turns UFCalendar API events into the small shape the page uses.
// Field names follow https://www.ufcalendar.com/developers/ufc-api and are
// read defensively, since parts of the schema are not fully documented.

const UPSTREAM = "https://api.ufcalendar.com/v1/events?org=ufc";

const BASE = "https://api.ufcalendar.com/v1/events";

async function getJson(url, apiKey) {
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${apiKey.trim()}`,
      Accept: "application/json",
      "User-Agent": "FullSlate/1.0 (+https://fullslate.live)",
    },
  });
  if (!res.ok) {
    const text = (await res.text()).slice(0, 200);
    throw new Error(`UFCalendar responded ${res.status}: ${text}`);
  }
  return res.json();
}

// One event with its full fight card (the list endpoint may omit bouts).
export async function fetchUfcEvent(apiKey, slug) {
  const body = await getJson(`${BASE}/${encodeURIComponent(slug)}`, apiKey);
  return normalizeEvent(body?.data ?? body);
}

export async function fetchUfcEvents(apiKey) {
  const body = await getJson(UPSTREAM, apiKey);
  const list = Array.isArray(body) ? body
    : Array.isArray(body?.data) ? body.data
    : Array.isArray(body?.events) ? body.events
    : Array.isArray(body?.data?.events) ? body.data.events
    : [];
  return list.map(normalizeEvent).filter(Boolean);
}

export function normalizeStatus(raw) {
  const s = String(raw ?? "").toLowerCase();
  if (["live", "in_progress", "in-progress", "ongoing"].includes(s)) return "live";
  if (["completed", "final", "finished", "complete"].includes(s)) return "completed";
  if (["cancelled", "canceled", "postponed"].includes(s)) return "cancelled";
  return "upcoming";
}

const placeName = (x) => (x && typeof x === "object" ? x.name ?? x.code ?? "" : x ?? "");

export function venueText(v, e = {}) {
  if (typeof v === "string" && v.trim()) return v.trim();
  const o = v && typeof v === "object" ? v : {};
  const parts = [
    o.name ?? e.venue_name,
    placeName(o.city ?? e.city),
    placeName(o.region ?? o.state ?? e.region ?? e.state),
    placeName(o.country ?? e.country),
  ].map((x) => String(x ?? "").trim()).filter(Boolean);
  if (!parts.length && typeof e.location === "string") return e.location.trim();
  return [...new Set(parts)].join(", ");
}

function fighterName(f) {
  if (!f) return "TBA";
  return typeof f === "string" ? f : f.name ?? "TBA";
}

// The API documents no per-bout status, but drop any bout it marks as
// cancelled, scrapped or removed rather than show it as still on.
export function isScrapped(b) {
  if (!b) return true;
  if (b.cancelled === true || b.canceled === true || b.is_cancelled === true) return true;
  const s = String(b.status ?? b.state ?? "").toLowerCase();
  return ["cancelled", "canceled", "scrapped", "removed", "off"].includes(s);
}

export function normalizeEvent(e) {
  if (!e || !e.starts_at) return null;
  const bouts = (Array.isArray(e.card) ? e.card : []).filter((b) => !isScrapped(b)).map((b) => ({
    a: fighterName(b.fighter_a),
    b: fighterName(b.fighter_b),
    weightClass: b.weight_class ?? "",
    isTitle: Boolean(b.is_title),
    isMain: Boolean(b.is_main),
    section: b.card_section ?? "",
    result: b.result
      ? [b.result.method, b.result.round && `R${b.result.round}`, b.result.time]
          .filter(Boolean)
          .join(" · ")
      : "",
  }));
  return {
    id: e.slug ?? e.id ?? e.starts_at,
    title: e.title ?? "UFC event",
    startsAt: e.starts_at,
    mainCardAt: e.main_card_at ?? null,
    prelimsAt: e.prelims_at ?? null,
    earlyPrelimsAt: e.early_prelims_at ?? null,
    status: normalizeStatus(e.status),
    venue: venueText(e.venue, e),
    bouts,
  };
}
