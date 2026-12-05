import { groupEvents } from "/schedule.js";
import { fighterPath, fighterSlug, isRealFighter } from "/fighter-slug.js";
import { groupBouts } from "/card-sections.js";
import { getFavs } from "/favorites.js";
import { streamLink } from "/watch-links.js";
import { tzFormat, tzFooterText, onTzChange, mountTzPicker } from "/tz.js";
import { ufcCalEvent, ufcIsAhead, calMenuHtml, calPath } from "/calendar.js";

let favs = new Set();
let affiliates = {};
// Favorite ids come from fighter pages; same-name fighters there have a
// division on the end ("ufc:john-smith-lightweight").
function isFavFighter(name) {
  if (!isRealFighter(name) || !favs.size) return false;
  const id = `ufc:${fighterSlug(name)}`;
  return favs.has(id) || [...favs].some((f) => f.startsWith(`${id}-`) && /weight$/.test(f));
}
const hasFav = (e) => (e.bouts ?? []).some((b) => isFavFighter(b.a) || isFavFighter(b.b));

const fmtDate = tzFormat({ weekday: "short", month: "short", day: "numeric", year: "numeric" });
const fmtTime = tzFormat({ hour: "numeric", minute: "2-digit" });
let lastData = null;

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

function timesLine(e) {
  const parts = [];
  if (e.mainCardAt) parts.push(`Main card ${fmtTime.format(new Date(e.mainCardAt))}`);
  if (e.prelimsAt) parts.push(`Prelims ${fmtTime.format(new Date(e.prelimsAt))}`);
  if (e.earlyPrelimsAt) parts.push(`Early prelims ${fmtTime.format(new Date(e.earlyPrelimsAt))}`);
  if (!parts.length) parts.push(fmtTime.format(new Date(e.startsAt)));
  return parts.join(" · ");
}

function fighter(name) {
  if (!isRealFighter(name)) return el("span", "f", name);
  const a = el("a", "f", name);
  a.href = fighterPath(name);
  if (!isFavFighter(name)) return a;
  const wrap = el("span", "favname");
  wrap.append(el("span", "favstar", "★"), a);
  return wrap;
}

// Winner's name in bold with a check, loser dimmed; live fights get a tag.
function side(name, b, key) {
  const n = fighter(name);
  if (!b.winner) return n;
  const wrap = el("span", b.winner === key ? "side won" : "side lost");
  wrap.append(n);
  if (b.winner === key) wrap.append(el("span", "wmark", "W"));
  return wrap;
}

function boutRow(b) {
  const row = el("li", `bout${b.live ? " live" : ""}${b.winner ? " done" : ""}`);
  const names = el("div", "names");
  names.append(side(b.a, b, "a"), el("span", "vs", b.winner ? "def." : "vs"), side(b.b, b, "b"));
  if (b.winner === "b") names.append(...[...names.children].reverse());
  const meta = el("div", "meta");
  if (b.live || b.next) meta.append(el("span", "fight-tag", b.live ? "Live now" : "Up next"));
  meta.append([b.weightClass, b.isTitle ? "Title fight" : "", b.result].filter(Boolean).join(" · "));
  if (b.result) meta.title = "Results from ESPN, unofficial until confirmed";
  row.append(names, meta);
  return row;
}

function card(e, open) {
  const d = el("details", `event ${e.status === "cancelled" ? "cancelled" : ""}`);
  d.open = open;
  const s = el("summary");
  const when = el("div", "when", fmtDate.format(new Date(e.startsAt)));
  const title = el("div", "title", e.title);
  const times = el("div", "times", e.status === "cancelled" ? "Cancelled" : timesLine(e));
  s.append(when, title, times);
  if (e.venue) s.append(el("div", "venue", e.venue));
  d.append(s);
  const groups = groupBouts(e);
  if (groups.length) {
    for (const g of groups) {
      if (g.label) {
        const h = el("div", `seg seg-${g.key}`);
        h.append(el("span", "seg-name", g.label));
        if (g.time) h.append(el("span", "seg-time", fmtTime.format(new Date(g.time))));
        d.append(h);
      }
      const ul = el("ul", "bouts");
      g.bouts.forEach((b) => ul.append(boutRow(b)));
      d.append(ul);
    }
  } else {
    d.append(el("p", "empty", "Full fight card coming soon."));
  }
  if (ufcIsAhead(e)) {
    const actions = el("div", "actions pad");
    const p = streamLink("paramount", affiliates);
    const w = el("a", "watch-btn sm", `Watch on ${p.name}`);
    w.href = p.url;
    w.target = "_blank";
    w.rel = `${p.affiliate ? "sponsored " : ""}noopener`;
    actions.append(w);
    actions.insertAdjacentHTML("beforeend", calMenuHtml(calPath.ufc(e.id), ufcCalEvent(e), "Calendar"));
    d.append(actions);
  }
  const more = el("a", "more", "Start times, full card & where to watch →");
  more.href = `/ufc/${encodeURIComponent(e.id)}`;
  d.append(more);
  return d;
}

function render(data) {
  lastData = data;
  favs = getFavs();
  affiliates = data.watch ?? {};
  const groups = groupEvents(data.events ?? []);
  // Upcoming cards with a favorite fighter are pinned in "Your fighters".
  const mine = groups.upcoming.filter(hasFav);
  groups.upcoming = groups.upcoming.filter((e) => !hasFav(e));
  const fill = (id, list, openFirst) => {
    const sec = document.getElementById(id);
    if (!sec) return; // an older cached page without this section
    const box = sec.querySelector(".list");
    box.replaceChildren(...list.map((e, i) => card(e, openFirst && i === 0)));
    sec.hidden = list.length === 0;
  };
  fill("live", groups.live, true);
  fill("mine", mine, groups.live.length === 0);
  fill("upcoming", groups.upcoming, groups.live.length === 0 && mine.length === 0);
  const tip = document.getElementById("favtip");
  if (tip) tip.hidden = [...favs].some((f) => f.startsWith("ufc:"));
  fill("past", groups.past, false);

  const status = document.getElementById("status");
  status.hidden = true;
  if (!groups.live.length && !mine.length && !groups.upcoming.length && !groups.past.length) {
    status.hidden = false;
    status.textContent = "No events found right now.";
  }
  if (data.source === "sample") {
    status.hidden = false;
    status.className = "status sample";
    status.textContent = "Showing sample data. Real schedule coming soon.";
  }
  document.getElementById("tz").textContent = tzFooterText();
  document.getElementById("updated").textContent = `Updated ${fmtDate.format(new Date(data.updatedAt))} ${fmtTime.format(new Date(data.updatedAt))}`;
}

async function load() {
  try {
    const res = await fetch("/api/ufc");
    if (!res.ok) throw new Error(res.status);
    render(await res.json());
  } catch {
    document.getElementById("status").textContent = "Couldn't load the schedule. Pull down to retry.";
  }
}

mountTzPicker();
onTzChange(() => { if (lastData) render(lastData); });
load();
setInterval(load, 60_000);
window.addEventListener("storage", (e) => { if (e.key === "fs-favs") load(); });
