// Boxing helpers shared by the Boxing page (browser) and the Worker.
import { fighterSlug, isRealFighter } from "./fighter-slug.js";

const H = 3600 * 1000;
// A big boxing card runs about 5 hours from the first bell; the main event
// usually ends within 90 minutes of the ring walks.
const LIVE_WINDOW_MS = 6 * H;

export const BELTS = ["WBC", "WBA", "IBF", "WBO"];

export const boxerSlug = fighterSlug;
export const boxerPath = (name) => `/boxing/fighter/${fighterSlug(name)}`;
export const isRealBoxer = isRealFighter;

// "WBC, WBO" / "vacant WBA" / "interim WBC". "" for non-title bouts.
export function beltText(b) {
  const belts = (b?.belts ?? []).filter(Boolean);
  if (!belts.length) return "";
  return `${b.titleNote ? `${b.titleNote} ` : ""}${belts.join(", ")} title`.replace(/^./, (c) => c.toUpperCase());
}
export const isTitleBout = (b) => (b?.belts ?? []).length > 0;

// The earliest known time, or null when no time has been announced.
export function firstTime(e) {
  const t = [e.startsAt, e.mainCardAt, e.ringWalkAt].map((x) => Date.parse(x)).filter((n) => !isNaN(n));
  return t.length ? Math.min(...t) : null;
}

// Sort key: a known time, else late on the card's date (Eastern), so cards
// with a time come first on a shared day.
export const sortTime = (e) => firstTime(e) ?? Date.parse(`${e.date}T23:30:00-05:00`);

// Cards without a time are never shown as live; they move to results the day
// after their date (Eastern).
export function boxingPhase(e, now = Date.now()) {
  if (e.status === "completed") return "past";
  if (e.status === "live") return "live";
  const start = firstTime(e);
  const last = Math.max(...[e.ringWalkAt, e.mainCardAt].map((x) => Date.parse(x)).filter((n) => !isNaN(n)), start ?? -Infinity);
  if (e.status === "cancelled") return (start ?? sortTime(e)) < now ? "past" : "upcoming";
  if (start == null) return now > Date.parse(`${e.date}T00:00:00-05:00`) + 30 * H ? "past" : "upcoming";
  const end = Math.max(start + LIVE_WINDOW_MS, last + 2 * H);
  if (now >= start && now < end) return "live";
  return now >= end ? "past" : "upcoming";
}

export function groupBoxing(events, now = Date.now(), pastLimit = 10) {
  const out = { live: [], upcoming: [], past: [] };
  for (const e of events) out[boxingPhase(e, now)].push(e);
  out.live.sort((x, y) => sortTime(x) - sortTime(y));
  out.upcoming.sort((x, y) => sortTime(x) - sortTime(y));
  out.past.sort((x, y) => sortTime(y) - sortTime(x));
  out.past = out.past.slice(0, pastLimit);
  return out;
}

// True while a card hasn't finished: worth offering "Add to calendar".
export const boxingIsAhead = (e, now = Date.now()) => e?.status !== "cancelled" && boxingPhase(e, now) !== "past";
