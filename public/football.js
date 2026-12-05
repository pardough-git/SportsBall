import { groupGames, byDay, holidayName, pageSections, pickFavorites } from "/football-sort.js";
import { LEAGUE_PATH } from "/team-slug.js";
import { getFavs } from "/favorites.js";
import { watchHtml } from "/watch-links.js";
import { gameCalEvent, calMenuHtml, calPath } from "/calendar.js";

const league = document.body.dataset.league; // "nfl" or "cfb"
const fmtDay = new Intl.DateTimeFormat(undefined, { weekday: "long", month: "short", day: "numeric" });
const fmtMonthDay = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
const fmtWeekday = new Intl.DateTimeFormat(undefined, { weekday: "long" });
const fmtShortWeekday = new Intl.DateTimeFormat(undefined, { weekday: "short" });
const fmtTime = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const tzName = Intl.DateTimeFormat().resolvedOptions().timeZone;
const dayKey = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

// "Thursday · Nov 26 · Thanksgiving", "Today · Sunday · Dec 6"
function dayLabel(d) {
  const today = new Date();
  const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  const rel = dayKey(d) === dayKey(today) ? "Today" : dayKey(d) === dayKey(tomorrow) ? "Tomorrow" : dayKey(d) === dayKey(yesterday) ? "Yesterday" : "";
  return [rel, fmtWeekday.format(d), fmtMonthDay.format(d), holidayName(d)].filter(Boolean).join(" · ");
}

// Day headers followed by that day's games.
function fillByDay(box, games) {
  box.replaceChildren();
  for (const day of byDay(games, dayKey)) {
    box.append(el("h3", "day", dayLabel(new Date(day.games[0].startsAt))));
    day.games.forEach((g) => box.append(gameCard(g)));
  }
}

const NFL_POST = ["", "Wild Card", "Divisional round", "Conference championships", "Pro Bowl", "Super Bowl"];
const weekName = (w, st) => (!w ? "" : st === 3 ? (league === "nfl" && NFL_POST[w]) || "Postseason" : st === 1 ? `Preseason week ${w}` : `Week ${w}`);

function teamRow(g, side) {
  const t = g[side];
  const row = el("div", "team");
  if (g.state === "final") row.classList.add(t.winner ? "won" : "lost");
  const name = el("span", "tname");
  if (t.rank) name.append(el("span", "rank", String(t.rank)));
  if (t.slug && favs.has(`${league}:${t.slug}`)) {
    row.classList.add("fav");
    name.append(el("span", "favstar", "★"));
  }
  if (t.slug) {
    const a = el("a", "tlink", t.name);
    a.href = `${LEAGUE_PATH[league]}/team/${t.slug}`;
    name.append(a);
  } else name.append(document.createTextNode(t.name));
  if (g.possession === side) name.append(el("span", "ball", "●"));
  row.append(name);
  if (t.record && g.state !== "live") row.append(el("span", "rec", t.record));
  if (g.state !== "upcoming") row.append(el("span", "score", t.score));
  return row;
}

// "Today", "Sun", or "Dec 14" for games further out (used in "Your teams").
function shortDay(d) {
  const now = new Date();
  if (dayKey(d) === dayKey(now)) return "Today";
  return d - now < 6 * 864e5 ? fmtShortWeekday.format(d) : fmtMonthDay.format(d);
}

function gameCard(g, withDay = false) {
  const c = el("article", `game ${g.state}${g.redZone ? " redzone" : ""}`);
  const teams = el("div", "teams");
  teams.append(teamRow(g, "away"), teamRow(g, "home"));
  const side = el("div", "gstatus");
  if (g.state === "upcoming" && g.detail && /postpon|cancel|delay/i.test(g.detail)) side.textContent = g.detail;
  else if (g.state === "cancelled") side.textContent = g.detail || "Postponed";
  else if (g.state === "upcoming") {
    const d = new Date(g.startsAt);
    const time = g.timeTbd ? "TBD" : fmtTime.format(d);
    side.textContent = withDay ? `${shortDay(d)} ${time}` : time;
  }
  else side.textContent = g.detail;
  c.append(teams, side);
  const meta = el("div", "gmeta");
  const text = [g.note, g.state === "live" ? g.down : ""].filter(Boolean).join(" · ");
  if (text) meta.append(text);
  if (g.state === "live" || g.state === "upcoming") {
    const w = watchHtml(g.tv, affiliates);
    if (w) {
      if (text) meta.append(" · ");
      meta.insertAdjacentHTML("beforeend", w);
    }
  }
  if (g.state === "upcoming" && Date.parse(g.startsAt) > Date.now() - 3 * 3600e3) {
    meta.insertAdjacentHTML("beforeend", calMenuHtml(calPath.game(league, g.id), gameCalEvent(league, g), "Add to calendar"));
  }
  if (meta.childNodes.length) c.append(meta);
  return c;
}

const top25Box = document.getElementById("top25");
let lastData = null;
let favs = new Set();
let affiliates = {};

function render(data) {
  lastData = data;
  affiliates = data.watch ?? {};
  favs = getFavs();
  const isFav = (slug) => Boolean(slug) && favs.has(`${league}:${slug}`);
  const top25 = Boolean(top25Box?.checked);
  const sec = pageSections(data.games, data.next?.games, isFav, { top25 });

  const live = document.getElementById("live");
  live.querySelector(".list").replaceChildren(...sec.live.map((g) => gameCard(g)));
  live.hidden = sec.live.length === 0;

  const mine = document.getElementById("mine");
  if (mine) {
    mine.querySelector(".list").replaceChildren(...sec.mine.map((g) => gameCard(g, true)));
    mine.hidden = sec.mine.length === 0;
  }
  const tip = document.getElementById("favtip");
  if (tip) tip.hidden = [...favs].some((f) => f.startsWith(`${league}:`));

  const up = document.getElementById("upcoming");
  fillByDay(up.querySelector(".list"), sec.upcoming);
  up.hidden = sec.upcoming.length === 0;

  const next = document.getElementById("next");
  if (next) {
    fillByDay(next.querySelector(".list"), sec.next);
    next.hidden = sec.next.length === 0;
  }

  const past = document.getElementById("final");
  fillByDay(past.querySelector(".list"), sec.final);
  past.querySelector("summary").textContent = `${sec.next.length ? `${weekName(data.week, data.seasonType)} final` : "Final"} scores (${sec.final.length})`;
  past.hidden = sec.final.length === 0;

  const status = document.getElementById("status");
  const none = !sec.live.length && !sec.mine.length && !sec.upcoming.length && !sec.final.length && !sec.next.length;
  status.hidden = !none;
  if (none) status.textContent = data.error ? "Couldn't reach the score feed. Trying again shortly."
    : data.source === "none" ? "Schedule is loading for the first time. Check back in a minute." : "No games this week.";

  const showingNext = sec.showingNext;
  document.getElementById("week").textContent = showingNext ? weekName(data.next.week, data.next.seasonType) : weekName(data.week, data.seasonType);
  document.getElementById("tz").textContent = `Times shown in your time zone (${tzName}).`;
  document.getElementById("updated").textContent = data.updatedAt
    ? `Scores updated ${fmtTime.format(new Date(data.updatedAt))}${data.live ? " · refreshing every few minutes" : ""}`
    : "";
}

let timer;
async function load() {
  clearTimeout(timer);
  let live = false;
  try {
    const res = await fetch(`/api/${league}`);
    if (!res.ok) throw new Error(res.status);
    const data = await res.json();
    live = data.live;
    render(data);
  } catch {
    if (!lastData) document.getElementById("status").textContent = "Couldn't load games. Pull down to retry.";
  }
  timer = setTimeout(load, live || !lastData?.games?.length ? 30_000 : 120_000);
}

if (top25Box) {
  top25Box.checked = localStorage.getItem("fs-top25") === "1";
  top25Box.addEventListener("change", () => {
    localStorage.setItem("fs-top25", top25Box.checked ? "1" : "0");
    if (lastData) render(lastData);
  });
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) load(); });
window.addEventListener("storage", (e) => { if (e.key === "fs-favs" && lastData) render(lastData); });
load();
