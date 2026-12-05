import { groupGames, byDay } from "/football-sort.js";

const league = document.body.dataset.league; // "nfl" or "cfb"
const fmtDay = new Intl.DateTimeFormat(undefined, { weekday: "long", month: "short", day: "numeric" });
const fmtShortDay = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric" });
const fmtTime = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const tzName = Intl.DateTimeFormat().resolvedOptions().timeZone;
const dayKey = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

function dayLabel(d) {
  const today = new Date();
  const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
  if (dayKey(d) === dayKey(today)) return `Today · ${fmtShortDay.format(d)}`;
  if (dayKey(d) === dayKey(tomorrow)) return `Tomorrow · ${fmtShortDay.format(d)}`;
  return fmtDay.format(d);
}

function teamRow(g, side) {
  const t = g[side];
  const row = el("div", "team");
  if (g.state === "final") row.classList.add(t.winner ? "won" : "lost");
  const name = el("span", "tname");
  if (t.rank) name.append(el("span", "rank", String(t.rank)));
  name.append(document.createTextNode(t.name));
  if (g.possession === side) name.append(el("span", "ball", "●"));
  row.append(name);
  if (t.record && g.state !== "live") row.append(el("span", "rec", t.record));
  if (g.state !== "upcoming") row.append(el("span", "score", t.score));
  return row;
}

function gameCard(g) {
  const c = el("article", `game ${g.state}${g.redZone ? " redzone" : ""}`);
  const teams = el("div", "teams");
  teams.append(teamRow(g, "away"), teamRow(g, "home"));
  const side = el("div", "gstatus");
  if (g.state === "upcoming" && g.detail && /postpon|cancel|delay/i.test(g.detail)) side.textContent = g.detail;
  else if (g.state === "cancelled") side.textContent = g.detail || "Postponed";
  else if (g.state === "upcoming") side.textContent = g.timeTbd ? "TBD" : fmtTime.format(new Date(g.startsAt));
  else side.textContent = g.detail;
  c.append(teams, side);
  const meta = [g.note, g.state === "live" ? g.down : "", g.tv].filter(Boolean).join(" · ");
  if (meta) c.append(el("div", "gmeta", meta));
  return c;
}

const top25Box = document.getElementById("top25");
let lastData = null;

function render(data) {
  lastData = data;
  const top25 = Boolean(top25Box?.checked);
  const groups = groupGames(data.games, { top25 });

  const live = document.getElementById("live");
  live.querySelector(".list").replaceChildren(...groups.live.map(gameCard));
  live.hidden = groups.live.length === 0;

  const up = document.getElementById("upcoming");
  const box = up.querySelector(".list");
  box.replaceChildren();
  for (const day of byDay(groups.upcoming, dayKey)) {
    box.append(el("h3", "day", dayLabel(new Date(day.games[0].startsAt))));
    day.games.forEach((g) => box.append(gameCard(g)));
  }
  up.hidden = groups.upcoming.length === 0;

  const past = document.getElementById("final");
  past.querySelector(".list").replaceChildren(...groups.final.map(gameCard));
  past.querySelector("summary").textContent = `Final scores (${groups.final.length})`;
  past.hidden = groups.final.length === 0;

  const status = document.getElementById("status");
  const none = !groups.live.length && !groups.upcoming.length && !groups.final.length;
  status.hidden = !none;
  if (none) status.textContent = data.error ? "Couldn't reach the score feed. Trying again shortly."
    : data.source === "none" ? "Schedule is loading for the first time. Check back in a minute." : "No games this week.";

  const week = data.week ? (data.seasonType === 3 ? "Postseason" : data.seasonType === 1 ? `Preseason week ${data.week}` : `Week ${data.week}`) : "";
  document.getElementById("week").textContent = week;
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
load();
