// Boxing schedule page: live cards first, then every upcoming world title
// card, with the expected main event ring walk front and center.
import { groupBoxing, boxerPath, boxerSlug, isRealBoxer, beltText, isTitleBout, boxingIsAhead } from "/boxing-shared.js";
import { getFavs } from "/favorites.js";
import { streamLink } from "/watch-links.js";
import { tzFormat, tzAbbr, tzFooterText, onTzChange, mountTzPicker } from "/tz.js";
import { boxingCalEvent, calMenuHtml, calPath } from "/calendar.js";

let favs = new Set();
let affiliates = {};
let lastData = null;

const isFavBoxer = (name) => isRealBoxer(name) && favs.has(`boxing:${boxerSlug(name)}`);
const hasFav = (e) => (e.bouts ?? []).some((b) => isFavBoxer(b.a) || isFavBoxer(b.b));

const fmtDate = tzFormat({ weekday: "short", month: "short", day: "numeric", year: "numeric" });
const fmtTime = tzFormat({ hour: "numeric", minute: "2-digit" });
const utcDate = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric", year: "numeric" });
const time = (iso) => `${fmtTime.format(new Date(iso))} ${tzAbbr(undefined, new Date(iso))}`;

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

function dateText(e) {
  const iso = e.startsAt || e.ringWalkAt;
  return iso ? fmtDate.format(new Date(iso)) : utcDate.format(new Date(`${e.date}T12:00:00Z`));
}

// "Ring walks ~10:45 PM EST" is the line people look for.
function timesLine(e) {
  if (e.status === "cancelled") return "Cancelled";
  const parts = [];
  if (e.ringWalkAt) parts.push(`Ring walks ~${time(e.ringWalkAt)}`);
  if (e.mainCardAt) parts.push(`Main Card ${time(e.mainCardAt)}`);
  else if (e.startsAt) parts.push(`Starts ${time(e.startsAt)}`);
  return parts.length ? parts.join(" · ") : "Start time TBA";
}

function boxer(name) {
  if (!isRealBoxer(name)) return el("span", "f", name);
  const a = el("a", "f", name);
  a.href = boxerPath(name);
  if (!isFavBoxer(name)) return a;
  const wrap = el("span", "favname");
  wrap.append(el("span", "favstar", "★"), a);
  return wrap;
}

function boutRow(b) {
  const row = el("li", `bout${isTitleBout(b) ? " title-bout" : ""}`);
  const names = el("div", "names");
  names.append(boxer(b.a), el("span", "vs", "vs"), boxer(b.b));
  const meta = el("div", "meta");
  if (isTitleBout(b)) meta.append(el("span", "belt", beltText(b)));
  meta.append([b.weightClass, b.rounds ? `${b.rounds} rounds` : "", b.result].filter(Boolean).join(" · "));
  row.append(names, meta);
  return row;
}

function watchLinks(e) {
  return (e.watch ?? []).map((w) => {
    const l = w.key ? streamLink(w.key, affiliates) : null;
    const label = `${w.name}${w.ppv ? " PPV" : ""}`;
    if (!l) return el("span", "watch-btn sm plain", label);
    const a = el("a", "watch-btn sm", label);
    a.href = l.url;
    a.target = "_blank";
    a.rel = `${l.affiliate ? "sponsored " : ""}noopener`;
    return a;
  });
}

function card(e, open) {
  const d = el("details", `event boxing ${e.status === "cancelled" ? "cancelled" : ""}`);
  d.open = open;
  const s = el("summary");
  s.append(el("div", "when", dateText(e)), el("div", "title", e.title));
  const tb = (e.bouts ?? []).find(isTitleBout);
  if (tb) {
    const line = el("div", "titleline");
    line.append(el("span", "belt", beltText(tb)), tb.weightClass ?? "");
    s.append(line);
  }
  s.append(el("div", "times", timesLine(e)));
  const watch = (e.watch ?? []).map((w) => `${w.name}${w.ppv ? " PPV" : ""}`).join(" · ");
  s.append(el("div", "venue", [e.venue, watch ? `Watch: ${watch}` : "Broadcaster TBA"].filter(Boolean).join(" · ")));
  d.append(s);
  const ul = el("ul", "bouts");
  (e.bouts ?? []).forEach((b) => ul.append(boutRow(b)));
  d.append(ul);
  if (boxingIsAhead(e)) {
    const actions = el("div", "actions pad");
    actions.append(...watchLinks(e));
    actions.insertAdjacentHTML("beforeend", calMenuHtml(calPath.boxing(e.id), boxingCalEvent(e), "Calendar"));
    d.append(actions);
  }
  const more = el("a", "more", "Start times, full card & where to watch →");
  more.href = `/boxing/${encodeURIComponent(e.id)}`;
  d.append(more);
  return d;
}

function render(data) {
  lastData = data;
  favs = getFavs();
  affiliates = data.watch ?? {};
  const groups = groupBoxing(data.events ?? []);
  const mine = groups.upcoming.filter(hasFav);
  groups.upcoming = groups.upcoming.filter((e) => !hasFav(e));
  const fill = (id, list, openFirst) => {
    const sec = document.getElementById(id);
    sec.querySelector(".list").replaceChildren(...list.map((e, i) => card(e, openFirst && i === 0)));
    sec.hidden = list.length === 0;
  };
  fill("live", groups.live, true);
  fill("mine", mine, groups.live.length === 0);
  fill("upcoming", groups.upcoming, groups.live.length === 0 && mine.length === 0);
  fill("past", groups.past, false);
  document.getElementById("favtip").hidden = [...favs].some((f) => f.startsWith("boxing:"));
  const status = document.getElementById("status");
  status.hidden = Boolean(groups.live.length || mine.length || groups.upcoming.length || groups.past.length);
  if (!status.hidden) status.textContent = "No title fights scheduled right now.";
  document.getElementById("tz").textContent = tzFooterText();
  document.getElementById("updated").textContent = `Cards checked ${utcDate.format(new Date(data.updatedAt))}`;
}

async function load() {
  try {
    const res = await fetch("/api/boxing");
    if (!res.ok) throw new Error(res.status);
    render(await res.json());
  } catch {
    document.getElementById("status").textContent = "Couldn't load the schedule. Pull down to retry.";
  }
}

mountTzPicker();
onTzChange(() => { if (lastData) render(lastData); });
load();
setInterval(load, 5 * 60_000);
window.addEventListener("storage", (e) => { if (e.key === "fs-favs") load(); });
