// Groups a UFC event's bouts into Main card / Prelims / Early prelims.
// Shared by the browser (homepage) and the Worker (event pages).

export function sectionOf(raw) {
  const s = String(raw ?? "").toLowerCase().replace(/[_-]+/g, " ").trim();
  if (!s) return null;
  if (s.includes("early")) return "early";
  if (s.includes("prelim")) return "prelims";
  if (s.includes("main")) return "main";
  return null;
}

const LABELS = { main: "Main card", prelims: "Prelims", early: "Early prelims" };
const TIME_FIELD = { main: "mainCardAt", prelims: "prelimsAt", early: "earlyPrelimsAt" };

// Returns [{ key, label, time, bouts }]. With no section data at all, one
// group with label null (render as a plain list).
export function groupBouts(event) {
  const bouts = event?.bouts ?? [];
  if (!bouts.some((b) => sectionOf(b.section))) {
    return bouts.length ? [{ key: "all", label: null, time: null, bouts }] : [];
  }
  const groups = { main: [], prelims: [], early: [], other: [] };
  for (const b of bouts) groups[sectionOf(b.section) ?? "other"].push(b);
  const out = ["main", "prelims", "early"]
    .filter((k) => groups[k].length)
    .map((k) => ({ key: k, label: LABELS[k], time: event[TIME_FIELD[k]] ?? null, bouts: groups[k] }));
  if (groups.other.length) out.push({ key: "other", label: "More fights", time: null, bouts: groups.other });
  return out;
}
