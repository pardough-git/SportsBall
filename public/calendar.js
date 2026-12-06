// "Add to calendar": .ics files (Apple Calendar, Outlook, most Android
// calendars) and Google Calendar links. Shared by the pages and the Worker,
// which serves the .ics files at /cal/... from cached data (no upstream calls).

export const SITE = "https://fullslate.live";
const H = 3600 * 1000;
const etTime = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });
const etDate = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }); // YYYY-MM-DD

const LEAGUE_PATH = { nfl: "/nfl", cfb: "/college-football", nba: "/nba", nhl: "/nhl", cbb: "/college-basketball" };

// 2026-12-06T18:00:00.000Z -> 20261206T180000Z
const stamp = (ms) => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const dateOnly = (ms) => etDate.format(new Date(ms)).replace(/-/g, "");

// One calendar entry: { uid, title, start, end, allDay, description, location, url }
// (start/end are epoch ms). Returns null when there is no usable date.

export function ufcCalEvent(e, { watch = "Paramount+" } = {}) {
  if (!e?.startsAt) return null;
  const segs = [
    ["Early prelims", e.earlyPrelimsAt],
    ["Prelims", e.prelimsAt],
    ["Main card", e.mainCardAt],
  ].filter(([, at]) => at && !isNaN(Date.parse(at)));
  const times = segs.map(([, at]) => Date.parse(at));
  const start = times.length ? Math.min(...times) : Date.parse(e.startsAt);
  if (isNaN(start)) return null;
  const end = (e.mainCardAt ? Date.parse(e.mainCardAt) : start + 2 * H) + 3 * H;
  const main = e.bouts?.find((b) => b.isMain) ?? e.bouts?.[0];
  const url = `${SITE}/ufc/${encodeURIComponent(e.id)}`;
  const description = [
    main && !String(e.title).includes(main.a) ? `${main.a} vs ${main.b}` : "",
    ...segs.map(([label, at]) => `${label}: ${etTime.format(new Date(at))} ET`),
    watch ? `Watch: ${watch}` : "",
    `Full card and start times: ${url}`,
  ].filter(Boolean).join("\n");
  return { uid: `ufc-${e.id}@fullslate.live`, title: e.title, start, end, allDay: false, description, location: e.venue ?? "", url };
}

export function gameCalEvent(league, g) {
  if (!g?.startsAt) return null;
  const start = Date.parse(g.startsAt);
  if (isNaN(start)) return null;
  const away = g.away?.full || g.away?.name || "TBD";
  const home = g.home?.full || g.home?.name || "TBD";
  const title = `${away} ${g.neutral ? "vs" : "at"} ${home}${g.tv ? ` (${g.tv})` : ""}`;
  const url = `${SITE}${LEAGUE_PATH[league] ?? ""}`;
  const description = [
    g.note,
    g.tv ? `TV: ${g.tv}` : "",
    g.timeTbd ? (league === "nba" || league === "cbb" ? "Tip-off time not announced yet." : league === "nhl" ? "Puck drop time not announced yet." : "Kickoff time not announced yet.") : "",
    `Live scores: ${url}`,
  ].filter(Boolean).join("\n");
  return {
    uid: `${league}-${g.id}@fullslate.live`,
    title,
    start,
    end: start + (league === "nba" || league === "nhl" ? 2.5 : league === "cbb" ? 2.25 : 3.5) * H,
    allDay: Boolean(g.timeTbd),
    description,
    location: g.venue ?? "",
    url,
  };
}

// A boxing card. With no announced time it is an all-day entry on its date.
export function boxingCalEvent(e) {
  if (!e?.date) return null;
  const times = [e.startsAt, e.mainCardAt, e.ringWalkAt].map((x) => Date.parse(x)).filter((n) => !isNaN(n));
  const url = `${SITE}/boxing/${encodeURIComponent(e.id)}`;
  const main = e.bouts?.[0];
  const watch = (e.watch ?? []).map((w) => w.name).join(", ");
  const description = [
    main ? `${main.a} vs ${main.b}` : "",
    e.startsAt ? `Card starts: ${etTime.format(new Date(e.startsAt))} ET` : "",
    e.mainCardAt && e.mainCardAt !== e.startsAt ? `Main card: ${etTime.format(new Date(e.mainCardAt))} ET` : "",
    e.ringWalkAt ? `Main event ring walks (expected): ${etTime.format(new Date(e.ringWalkAt))} ET` : "",
    times.length ? "" : "Start time not announced yet.",
    watch ? `Watch: ${watch}` : "",
    `Start times and where to watch: ${url}`,
  ].filter(Boolean).join("\n");
  const base = { uid: `boxing-${e.id}@fullslate.live`, title: e.title, description, location: e.venue ?? "", url };
  if (!times.length) {
    const start = Date.parse(`${e.date}T12:00:00Z`);
    return isNaN(start) ? null : { ...base, start, end: start, allDay: true };
  }
  const start = Math.min(...times);
  const end = Math.max(...times) + 2 * H;
  return { ...base, start, end: Math.max(end, start + 3 * H), allDay: false };
}

// True while a UFC card hasn't finished: worth offering "Add to calendar".
export const ufcIsAhead = (e, now = Date.now()) =>
  e?.status !== "completed" && e?.status !== "cancelled" && Date.parse(e?.mainCardAt || e?.startsAt) + 3 * H > now;

// ---- .ics ----

const icsText = (s) => String(s ?? "").replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/([,;])/g, "\\$1");

// Lines longer than 75 bytes are folded (RFC 5545), without splitting a
// multi-byte character.
function fold(line) {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const out = [];
  let cur = "", bytes = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (bytes + n > (out.length ? 74 : 75)) {
      out.push(cur);
      cur = "", bytes = 0;
    }
    cur += ch;
    bytes += n;
  }
  out.push(cur);
  return out.join("\r\n ");
}

function vevent(ev, now) {
  const lines = ["BEGIN:VEVENT", `UID:${ev.uid}`, `DTSTAMP:${stamp(now)}`];
  if (ev.allDay) {
    lines.push(`DTSTART;VALUE=DATE:${dateOnly(ev.start)}`, `DTEND;VALUE=DATE:${dateOnly(ev.start + 24 * H)}`);
  } else {
    lines.push(`DTSTART:${stamp(ev.start)}`, `DTEND:${stamp(ev.end)}`);
  }
  lines.push(`SUMMARY:${icsText(ev.title)}`);
  if (ev.description) lines.push(`DESCRIPTION:${icsText(ev.description)}`);
  if (ev.location) lines.push(`LOCATION:${icsText(ev.location)}`);
  if (ev.url) lines.push(`URL:${ev.url}`);
  if (!ev.allDay && ev.start > now) {
    lines.push("BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${icsText(ev.title)}`, "TRIGGER:-PT30M", "END:VALARM");
  }
  lines.push("END:VEVENT");
  return lines;
}

export function icsCalendar(events, { name = "FullSlate", now = Date.now() } = {}) {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//FullSlate//fullslate.live//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${icsText(name)}`,
    "REFRESH-INTERVAL;VALUE=DURATION:PT12H",
    ...events.filter(Boolean).flatMap((e) => vevent(e, now)),
    "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}

// ---- Google Calendar ----

export function googleCalUrl(ev) {
  const dates = ev.allDay ? `${dateOnly(ev.start)}/${dateOnly(ev.start + 24 * H)}` : `${stamp(ev.start)}/${stamp(ev.end)}`;
  const q = new URLSearchParams({ action: "TEMPLATE", text: ev.title, dates, details: ev.description ?? "" });
  if (ev.location) q.set("location", ev.location);
  return `https://calendar.google.com/calendar/render?${q}`;
}

// Subscribe to a whole calendar feed (a team's season) in Google Calendar.
export const googleSubscribeUrl = (icsUrl) =>
  `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(icsUrl.replace(/^https?:/, "webcal:"))}`;

// Paths of the .ics files the Worker serves.
export const calPath = {
  ufc: (id) => `/cal/ufc/${encodeURIComponent(id)}.ics`,
  boxing: (id) => `/cal/boxing/${encodeURIComponent(id)}.ics`,
  game: (league, id) => `/cal/${league}/${encodeURIComponent(id)}.ics`,
  team: (league, slug) => `/cal/${league}/team/${slug}.ics`,
};

const escHtml = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// The "Add to calendar" menu, as HTML (a <details> so it needs no script).
// ics: path of the .ics file; ev: the calendar entry for the Google link.
export function calMenuHtml(ics, ev, label = "Add to calendar") {
  if (!ev) return "";
  return `<details class="cal"><summary>${escHtml(label)}</summary><div class="cal-opts">` +
    `<a href="${escHtml(ics)}" rel="nofollow">Apple / Outlook / other (.ics)</a>` +
    `<a href="${escHtml(googleCalUrl(ev))}" target="_blank" rel="noopener nofollow">Google Calendar</a>` +
    `</div></details>`;
}

// Subscribe menu for a team's whole season (updates itself as games change).
export function subscribeMenuHtml(ics, label = "Add full schedule to calendar") {
  const abs = SITE + ics;
  return `<details class="cal"><summary>${escHtml(label)}</summary><div class="cal-opts">` +
    `<a href="${escHtml(abs.replace(/^https:/, "webcal:"))}" rel="nofollow">Apple Calendar / Outlook (subscribe)</a>` +
    `<a href="${escHtml(googleSubscribeUrl(abs))}" target="_blank" rel="noopener nofollow">Google Calendar (subscribe)</a>` +
    `<a href="${escHtml(ics)}" rel="nofollow">Download .ics</a>` +
    `</div></details>`;
}
