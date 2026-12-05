// UFC fight results from ESPN's free, unofficial MMA scoreboard feed (the
// same kind of feed the football pages use). No key needed. Visitors never
// call ESPN: the every-minute cron fetches into KV only while a UFC event is
// on (every 3 minutes) and for a day after it (every 30 minutes, to pick up
// late corrections). Every other minute makes no call at all.
//
// ESPN gives each fight a winner flag, the round and clock it ended, and a
// "details" list whose newest entries include "Unofficial Winner <method>".

import { HOSTS } from "./football.js";

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
export const RESULTS_KEY = "ufc:results";
const PATH = "/apis/site/v2/sports/mma/ufc/scoreboard";
// Refresh from 45 minutes before the first bout until 10 hours after it
// (early prelims to the main event is about 6-7 hours), then slowly for a day.
const HOT_BEFORE_MS = 45 * MIN;
const HOT_AFTER_MS = 10 * HOUR;
const COOL_AFTER_MS = 34 * HOUR;
export const HOT_EVERY_MIN = 3;
export const COOL_EVERY_MIN = 30;
// Football uses minutes 0 and 1 (mod 3); UFC results take minute 2, so a
// run never calls ESPN twice.
const OFFSET = 2;
const KEEP_EVENTS = 30;

// Compare fighters by last name without accents or suffixes, so
// "Mateusz Rębecki" matches "Mateusz Rebecki" and "Jr." is ignored.
const SUFFIX = new Set(["jr", "jr.", "sr", "sr.", "ii", "iii", "iv"]);
export function lastName(n) {
  const parts = String(n ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim().split(/\s+/);
  while (parts.length > 1 && SUFFIX.has(parts[parts.length - 1])) parts.pop();
  return parts.pop() ?? "";
}
export const pairKey = (a, b) => [lastName(a), lastName(b)].sort().join("|");

// "Unofficial Winner Kotko" -> "KO/TKO", "... Submission" -> "Submission".
export function methodText(raw) {
  const s = String(raw ?? "").replace(/^\s*(unofficial\s+)?winner\s*/i, "").trim();
  const l = s.toLowerCase();
  if (!l) return "";
  if (/kotko|\bt?ko\b|ko\/tko|knockout/.test(l)) return "KO/TKO";
  if (/sub/.test(l)) return "Submission";
  if (/split/.test(l)) return "Split decision";
  if (/majority/.test(l)) return "Majority decision";
  if (/unanimous/.test(l)) return "Unanimous decision";
  if (/decision/.test(l)) return "Decision";
  if (/dq|disqualif/.test(l)) return "DQ";
  if (/no contest|\bnc\b/.test(l)) return "No contest";
  if (/draw/.test(l)) return "Draw";
  return s.replace(/\b\w/g, (c) => c.toUpperCase());
}

function boutState(type = {}) {
  const s = String(type.state ?? "").toLowerCase();
  if (s === "post" || type.completed) return "final";
  if (s === "in") return /pre.?fight/i.test(type.name ?? "") ? "next" : "live";
  return "upcoming";
}

export function normalizeFight(c) {
  const cs = [...(c?.competitors ?? [])].sort((x, y) => (x.order ?? 0) - (y.order ?? 0));
  if (cs.length < 2) return null;
  const name = (x) => x?.athlete?.displayName ?? x?.athlete?.fullName ?? "";
  const [a, b] = [name(cs[0]), name(cs[1])];
  if (!a || !b) return null;
  const st = c.status ?? {};
  const state = boutState(st.type);
  const winner = cs[0].winner === true ? a : cs[1].winner === true ? b : "";
  const detail = (c.details ?? []).map((d) => d?.type?.text ?? "").find((t) => /winner|draw|no contest/i.test(t));
  let method = methodText(detail ?? st.result?.displayName ?? st.result?.name ?? "");
  const round = Number(st.period) || 0;
  const rounds = Number(c.format?.regulation?.periods) || 0;
  const clock = st.displayClock && st.displayClock !== "-" ? st.displayClock : "";
  // Went the distance with a winner but ESPN listed no method yet.
  if (!method && state === "final" && winner && rounds && round === rounds && clock === "5:00") method = "Decision";
  return { a, b, state, winner, method, round, clock };
}

export function normalizeMma(body) {
  return (body?.events ?? [])
    .map((e) => ({
      espnId: String(e.id ?? ""),
      name: e.name ?? e.shortName ?? "",
      date: e.date ?? e.competitions?.[0]?.date ?? "",
      fights: (e.competitions ?? []).map(normalizeFight).filter(Boolean),
    }))
    .filter((e) => e.date && e.fights.length);
}

export async function fetchMma() {
  const errors = [];
  for (const host of HOSTS) {
    try {
      const res = await fetch(host + PATH, { headers: { Accept: "application/json" } });
      if (res.ok) return normalizeMma(await res.json());
      errors.push(`${new URL(host).hostname} ${res.status}`);
    } catch (err) {
      errors.push(`${new URL(host).hostname} ${String(err?.message ?? err).slice(0, 80)}`);
    }
  }
  throw new Error(`ESPN UFC failed: ${errors.join("; ")}`);
}

// Earliest known bout time of a cached event.
const firstBout = (e) => Math.min(...[e.earlyPrelimsAt, e.prelimsAt, e.mainCardAt, e.startsAt].map((x) => Date.parse(x ?? "")).filter(Number.isFinite));

// "hot" during an event, "cool" for a day after it, otherwise null.
export function resultsMode(events, now = Date.now()) {
  let mode = null;
  for (const e of events ?? []) {
    if (e.status === "cancelled") continue;
    const start = firstBout(e);
    if (!Number.isFinite(start)) continue;
    if (now >= start - HOT_BEFORE_MS && now < start + HOT_AFTER_MS) return "hot";
    if (now >= start + HOT_AFTER_MS && now < start + COOL_AFTER_MS) mode = "cool";
  }
  return mode;
}

export function resultsDue(events, now = Date.now()) {
  const mode = resultsMode(events, now);
  if (!mode) return false;
  const minute = Math.floor(now / MIN);
  if (mode === "hot") return minute % HOT_EVERY_MIN === OFFSET;
  return minute % COOL_EVERY_MIN === OFFSET + 15;
}

// Store each ESPN event's fights by ESPN id, keeping the newest 30 events.
// Only writes to KV when a fight's state, winner or method changed.
export async function refreshResults(env, now = Date.now(), force = false) {
  if (!env.SCHEDULE) return null;
  if (!force) {
    const ufc = await env.SCHEDULE.get("ufc:events", "json");
    if (!resultsDue(ufc?.events, now)) return null;
  }
  const old = (await env.SCHEDULE.get(RESULTS_KEY, "json")) ?? { events: {} };
  let fresh;
  try {
    fresh = await fetchMma();
  } catch (err) {
    const msg = String(err?.message ?? err);
    console.error("UFC results refresh failed:", msg);
    if (old.lastError !== msg) await env.SCHEDULE.put(RESULTS_KEY, JSON.stringify({ ...old, lastError: msg, lastErrorAt: new Date(now).toISOString() }));
    return null;
  }
  const events = { ...(old.events ?? {}) };
  let changed = Boolean(old.lastError);
  for (const e of fresh) {
    if (JSON.stringify(events[e.espnId]?.fights) !== JSON.stringify(e.fights)) changed = true;
    events[e.espnId] = e;
  }
  if (!changed) return { wrote: false, ...old };
  const keep = Object.values(events).sort((x, y) => Date.parse(y.date) - Date.parse(x.date)).slice(0, KEEP_EVENTS);
  const payload = { updatedAt: new Date(now).toISOString(), lastError: null, events: Object.fromEntries(keep.map((e) => [e.espnId, e])) };
  await env.SCHEDULE.put(RESULTS_KEY, JSON.stringify(payload));
  return { wrote: true, ...payload };
}

// Method line for a finished fight: "Submission · R1 3:23". The winner is
// shown by the name order and W badge, so it isn't repeated here.
export function resultLine(f) {
  if (f.state !== "final") return "";
  const how = f.method && !/decision/i.test(f.method) && f.round ? `R${f.round}${f.clock ? ` ${f.clock}` : ""}` : "";
  return [f.method || (f.winner ? "Final" : "No winner"), how].filter(Boolean).join(" · ");
}

// ESPN event for a site event: same day (within 36 hours of its start).
function espnEventFor(e, results) {
  const t = Date.parse(e.startsAt);
  return Object.values(results?.events ?? {}).find((r) => Math.abs(Date.parse(r.date) - t) < 36 * HOUR);
}

// Adds ESPN results to each bout: result text, winner ("a"/"b") and a
// live flag. ESPN's result wins over UFCalendar's when both exist.
export function withResults(events, results) {
  if (!results?.events) return events;
  return events.map((e) => {
    if (!e.bouts?.length) return e;
    const r = espnEventFor(e, results);
    if (!r) return e;
    const byPair = new Map(r.fights.map((f) => [pairKey(f.a, f.b), f]));
    let any = false;
    const bouts = e.bouts.map((b) => {
      const f = byPair.get(pairKey(b.a, b.b));
      if (!f) return b;
      any = true;
      const winner = f.winner ? (lastName(f.winner) === lastName(b.a) ? "a" : "b") : "";
      return { ...b, result: resultLine(f) || b.result || "", winner, live: f.state === "live", next: f.state === "next" };
    });
    if (!any) return e;
    const done = r.fights.length && r.fights.every((f) => f.state === "final");
    return { ...e, bouts, ...(done && e.status !== "cancelled" ? { status: "completed" } : {}) };
  });
}
