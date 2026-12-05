// Time zone choice for every page. Times show in the visitor's detected
// zone unless they pick another in the header (saved in localStorage).
export const TZ_KEY = "fs-tz";
export const TZ_EVENT = "fs-tz-change";
export const ET = "America/New_York";

// Popular zones, grouped by region. [IANA zone, label]
export const ZONES = [
  ["North America", [
    ["America/New_York", "Eastern (New York)"],
    ["America/Chicago", "Central (Chicago)"],
    ["America/Denver", "Mountain (Denver)"],
    ["America/Phoenix", "Arizona (Phoenix)"],
    ["America/Los_Angeles", "Pacific (Los Angeles)"],
    ["America/Anchorage", "Alaska (Anchorage)"],
    ["Pacific/Honolulu", "Hawaii (Honolulu)"],
    ["America/Halifax", "Atlantic (Halifax)"],
    ["America/Mexico_City", "Mexico City"],
  ]],
  ["South America", [
    ["America/Bogota", "Bogotá / Lima"],
    ["America/Sao_Paulo", "São Paulo / Rio"],
    ["America/Argentina/Buenos_Aires", "Buenos Aires"],
  ]],
  ["Europe & Africa", [
    ["UTC", "UTC"],
    ["Europe/London", "London / Dublin / Lisbon"],
    ["Europe/Paris", "Paris / Berlin / Madrid"],
    ["Europe/Athens", "Athens / Helsinki / Kyiv"],
    ["Europe/Istanbul", "Istanbul"],
    ["Europe/Moscow", "Moscow"],
    ["Africa/Lagos", "Lagos"],
    ["Africa/Johannesburg", "Johannesburg / Cairo"],
  ]],
  ["Asia & Pacific", [
    ["Asia/Dubai", "Dubai / Abu Dhabi"],
    ["Asia/Riyadh", "Riyadh"],
    ["Asia/Kolkata", "India (Mumbai / Delhi)"],
    ["Asia/Bangkok", "Bangkok / Jakarta"],
    ["Asia/Singapore", "Singapore / Manila / Beijing"],
    ["Asia/Tokyo", "Tokyo / Seoul"],
    ["Australia/Perth", "Perth"],
    ["Australia/Sydney", "Sydney / Melbourne"],
    ["Pacific/Auckland", "Auckland"],
  ]],
];

const valid = (z) => {
  try { new Intl.DateTimeFormat("en-US", { timeZone: z }); return true; } catch { return false; }
};

export function detectedTz() {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"; } catch { return "UTC"; }
}

function saved() {
  try { return globalThis.localStorage?.getItem(TZ_KEY) || ""; } catch { return ""; }
}

// The zone times are shown in right now.
export function getTz() {
  const z = saved();
  return z && valid(z) ? z : detectedTz();
}

// "" goes back to the detected zone.
export function setTz(z) {
  try {
    if (!z || !valid(z)) localStorage.removeItem(TZ_KEY);
    else localStorage.setItem(TZ_KEY, z);
  } catch {}
  document.dispatchEvent(new CustomEvent(TZ_EVENT, { detail: getTz() }));
}

// Re-render when the zone changes here or in another tab.
export function onTzChange(cb) {
  document.addEventListener(TZ_EVENT, () => cb(getTz()));
  window.addEventListener("storage", (e) => { if (e.key === TZ_KEY) cb(getTz()); });
}

// Drop-in for Intl.DateTimeFormat that always uses the current zone.
export function tzFormat(opts, locale) {
  let zone, f;
  const get = () => {
    const z = getTz();
    if (z !== zone) { zone = z; f = new Intl.DateTimeFormat(locale, { ...opts, timeZone: z }); }
    return f;
  };
  return { format: (d) => get().format(d), formatToParts: (d) => get().formatToParts(d) };
}

const part = (f, d, type) => f.formatToParts(d).find((p) => p.type === type)?.value ?? "";

// "CST", "PST"; "GMT+1" where there is no common letters abbreviation.
export function tzAbbr(z = getTz(), d = new Date()) {
  const s = part(new Intl.DateTimeFormat("en-US", { timeZone: z, timeZoneName: "short" }), d, "timeZoneName");
  return s || z;
}

// "UTC−6", "UTC+5:30"
export function tzOffset(z, d = new Date()) {
  let s = "";
  try { s = part(new Intl.DateTimeFormat("en-US", { timeZone: z, timeZoneName: "shortOffset" }), d, "timeZoneName"); } catch {}
  if (!s) return "";
  return s.replace(/^GMT/, "UTC").replace("-", "−") || "UTC";
}

export function zoneLabel(z) {
  for (const [, list] of ZONES) for (const [id, label] of list) if (id === z) return label;
  return z.split("/").pop().replace(/_/g, " ");
}

// YYYY-MM-DD of a moment in a zone (current zone by default).
const keyFmts = {};
export function dayKeyIn(d, z = getTz()) {
  keyFmts[z] ??= new Intl.DateTimeFormat("en-CA", { timeZone: z, year: "numeric", month: "2-digit", day: "2-digit" });
  return keyFmts[z].format(d);
}

// A local Date whose year/month/day/weekday are that moment's date in the
// current zone, for date math that uses getDate()/getDay().
export function wallDate(d) {
  const [y, m, day] = dayKeyIn(d).split("-").map(Number);
  return new Date(y, m - 1, day);
}

const optionText = (id, label) => `${label} · ${tzOffset(id) || tzAbbr(id)}`;

// The compact picker in the top-right of the header.
export function mountTzPicker() {
  // Every page with the header calls this, so wire the live tab dots here too.
  // (Loaded lazily so Node tests can import this file.)
  import("/live-tabs.js").then((m) => m.mountLiveTabs()).catch(() => {});
  const header = document.querySelector("header.top");
  if (!header || header.querySelector(".tzpick")) return;
  const wrap = document.createElement("label");
  wrap.className = "tzpick";
  const face = document.createElement("span");
  face.className = "tzface";
  face.setAttribute("aria-hidden", "true");
  const sel = document.createElement("select");
  sel.setAttribute("aria-label", "Time zone for game times");

  const det = detectedTz();
  const auto = new Option(`Auto: ${zoneLabel(det)} · ${tzOffset(det) || tzAbbr(det)}`, "");
  sel.append(auto);
  for (const [region, list] of ZONES) {
    const g = document.createElement("optgroup");
    g.label = region;
    for (const [id, label] of list) if (valid(id)) g.append(new Option(optionText(id, label), id));
    sel.append(g);
  }

  const sync = () => {
    const s = saved();
    sel.value = s && valid(s) ? s : "";
    if (sel.value !== s) sel.value = ""; // saved zone not in the list
    const z = getTz();
    face.textContent = tzAbbr(z);
    wrap.title = `Times shown in ${zoneLabel(z)} (${tzAbbr(z)}). Tap to change.`;
  };
  sel.addEventListener("change", () => setTz(sel.value));
  onTzChange(sync);
  sync();
  wrap.append(face, sel);
  header.append(wrap);
}

// Footer line: "Times shown in Central (Chicago), CST. Change it at the top right."
export function tzFooterText() {
  const z = getTz();
  const mine = !saved();
  return `Times shown in ${mine ? "your time zone, " : ""}${zoneLabel(z)}, ${tzAbbr(z)}. Change it at the top right.`;
}
