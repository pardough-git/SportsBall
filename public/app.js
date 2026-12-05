import { groupEvents } from "/schedule.js";
import { fighterPath, isRealFighter } from "/fighter-slug.js";
import { groupBouts } from "/card-sections.js";

const fmtDate = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" });
const fmtTime = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const tzName = Intl.DateTimeFormat().resolvedOptions().timeZone;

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
  return a;
}

function boutRow(b) {
  const row = el("li", "bout");
  const names = el("div", "names");
  names.append(fighter(b.a), el("span", "vs", "vs"), fighter(b.b));
  const meta = el("div", "meta");
  meta.textContent = [b.weightClass, b.isTitle ? "Title fight" : "", b.result].filter(Boolean).join(" · ");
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
  const more = el("a", "more", "Start times, full card & where to watch →");
  more.href = `/ufc/${encodeURIComponent(e.id)}`;
  d.append(more);
  return d;
}

function render(data) {
  const groups = groupEvents(data.events ?? []);
  const fill = (id, list, openFirst) => {
    const sec = document.getElementById(id);
    const box = sec.querySelector(".list");
    box.replaceChildren(...list.map((e, i) => card(e, openFirst && i === 0)));
    sec.hidden = list.length === 0;
  };
  fill("live", groups.live, true);
  fill("upcoming", groups.upcoming, groups.live.length === 0);
  fill("past", groups.past, false);

  const status = document.getElementById("status");
  status.hidden = true;
  if (!groups.live.length && !groups.upcoming.length && !groups.past.length) {
    status.hidden = false;
    status.textContent = "No events found right now.";
  }
  if (data.source === "sample") {
    status.hidden = false;
    status.className = "status sample";
    status.textContent = "Showing sample data. Real schedule coming soon.";
  }
  document.getElementById("tz").textContent = `Times shown in your time zone (${tzName}).`;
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

load();
setInterval(load, 60_000);
