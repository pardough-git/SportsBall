// Men's college basketball (NCAA Division I) 2026-27 pages:
//   /college-basketball/2026-27                  rankings, conferences, every game day
//   /college-basketball/2026-27/2026-12-05       every D-I game that day
//   /college-basketball/conference/<slug>        conference standings
//   /college-basketball/team/<slug>              a team's season
//   /college-basketball/today                    redirect to today's day page
// Data is static JSON in public/data/cbb/2026-27/, rebuilt daily from ESPN by
// scripts/build-cbb.mjs and split into small files (season.json, one file per
// day, one per team) so each page parses only what it shows. Today's and
// tomorrow's scores from the Worker's KV cache are laid on top. Visitors
// never call ESPN. The live page (/college-basketball) is
// public/college-basketball.html, which reads /api/cbb.
import { layout, esc, SITE, favButton } from "./pages.js";
import { affiliateLinks } from "./watch.js";
import { watchHtml, DISCLOSURE_HTML } from "../public/watch-links.js";
import { calPath, subscribeMenuHtml } from "../public/calendar.js";
import { kvKey, nextKey, nbaDay, addDays, allGames } from "./football.js";
import { teamSlug } from "../public/team-slug.js";
import { etToday } from "./nba.js";

export const CBB_SEASON = "2026-27";
export const CBB_PATH = "/college-basketball";
export const seasonPath = () => `${CBB_PATH}/${CBB_SEASON}`;
export const dayPath = (ymd) => `${seasonPath()}/${ymd}`;
export const cbbTeamHref = (slug) => `${CBB_PATH}/team/${slug}`;
export const confHref = (slug) => `${CBB_PATH}/conference/${slug}`;
const DATA = `/data/cbb/${CBB_SEASON}`;

const etTime = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });
const dLong = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric", year: "numeric" });
const dShort = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" });
const dMonth = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long", year: "numeric" });
const dChip = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short", day: "numeric" });
const asDate = (ymd) => new Date(`${ymd}T12:00:00Z`);
const H = 3600e3;

// ---- data ----

async function asset(env, origin, file) {
  if (!env.ASSETS) return null;
  try {
    const res = await env.ASSETS.fetch(new Request(`${origin}${DATA}/${file}`));
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

export const loadIndex = (env, origin) => asset(env, origin, "season.json");
export const loadDay = (env, origin, ymd) => (/^\d{4}-\d{2}-\d{2}$/.test(ymd) ? asset(env, origin, `days/${ymd}.json`) : null);
export const loadTeam = (env, origin, slug) => (/^[a-z0-9-]+$/.test(slug) ? asset(env, origin, `teams/${slug}.json`) : null);

// A compact side ({ id, score, winner, rank } or, outside Division I,
// { id, name, full, ... }) -> the shape the pages and the live script use.
export function expandSide(teams, s) {
  const t = teams?.[s.id];
  const base = t
    ? { id: s.id, name: t.name, full: t.full, abbr: t.abbr, slug: t.slug }
    : { id: s.id ?? "", name: s.name || "TBD", full: s.full || s.name || "TBD", abbr: "", slug: "" };
  return { ...base, score: s.score ?? "", winner: Boolean(s.winner), rank: s.rank ?? null };
}

export const expandGame = (teams, g) => ({ ...g, home: expandSide(teams, g.home), away: expandSide(teams, g.away) });

// Lays the live KV copy over games from the daily files, by game id.
export function overlay(games, liveGames) {
  const live = new Map((liveGames ?? []).map((g) => [String(g.id), g]));
  return games.map((g) => {
    const l = live.get(String(g.id));
    if (!l) return g;
    const swap = l.home?.id && g.home.id && String(l.home.id) !== String(g.home.id);
    const [lh, la] = swap ? [l.away, l.home] : [l.home, l.away];
    const side = (t, lt) => ({ ...t, score: l.state === "upcoming" ? "" : lt.score, winner: Boolean(lt.winner), rank: lt.rank ?? t.rank ?? null });
    return { ...g, startsAt: l.startsAt, state: l.state, detail: l.detail, tv: l.tv || g.tv, timeTbd: l.timeTbd, home: side(g.home, lh), away: side(g.away, la), tracked: true };
  });
}

async function liveGames(env) {
  const out = [];
  for (const key of [kvKey("cbb"), nextKey("cbb")]) {
    const c = await env.SCHEDULE?.get(key, "json").catch(() => null);
    out.push(...(c?.games ?? []));
  }
  return out;
}

// For /api/cbb: the live feed covers Top 25 and featured games, so add the
// rest of today's and tomorrow's Division I games from the daily files
// (marked untracked: no live score until the next morning's rebuild). This
// keeps every favorite team's games on the live page.
export async function withAllGames(env, origin, data, now = Date.now()) {
  if (allGames("cbb", env)) return data;
  const day = data.day ?? nbaDay(now);
  const [index, today, tomorrow] = await Promise.all([loadIndex(env, origin), loadDay(env, origin, day), loadDay(env, origin, addDays(day, 1))]);
  if (!index) return data;
  const extra = (file, have) => {
    const ids = new Set((have ?? []).map((g) => String(g.id)));
    return (file?.games ?? []).filter((g) => !ids.has(String(g.id))).map((g) => ({ ...expandGame(index.teams, g), untracked: true }));
  };
  const games = [...data.games, ...extra(today, data.games)];
  const nextDay = data.next?.day ?? addDays(day, 1);
  const nextGames = [...(data.next?.games ?? []), ...extra(tomorrow, data.next?.games)];
  return {
    ...data,
    day,
    source: data.source === "none" && games.length ? "files" : data.source,
    games,
    next: nextGames.length ? { ...(data.next ?? {}), day: nextDay, games: nextGames } : data.next,
  };
}

const apRanks = (index) => {
  const ap = index?.polls?.find((p) => p.type === "ap") ?? index?.polls?.[0];
  return new Map((ap?.ranks ?? []).map((r) => [r.id, r.rank]));
};

// ---- shared bits ----

const t = (iso, tbd) =>
  tbd ? "TBD" : `<time datetime="${esc(iso)}" data-local="time">${esc(etTime.format(new Date(iso)))} ET</time>`;

function teamLink(team) {
  const rank = team.rank ? `<span class="rank">${team.rank}</span>` : "";
  if (!team.slug) return `${rank}${esc(team.name || "TBD")}`;
  return `${rank}<a class="tlink" href="${cbbTeamHref(team.slug)}">${esc(team.name)}</a>`;
}

export const cbbWatchHtml = (tv, aff = {}) => watchHtml(tv, aff);

// A game whose tip-off has passed but has no live score (outside the live
// feed): say so instead of showing a stale time.
const started = (g, now) => g.state === "upcoming" && !g.tracked && Date.parse(g.startsAt) < now;

function gameRow(g, aff = {}, now = Date.now()) {
  const fin = g.state === "final";
  const pending = started(g, now);
  const side = (team) => `<div class="team${fin ? (team.winner ? " won" : " lost") : ""}"><span class="tname">${teamLink(team)}</span>${g.state !== "upcoming" && g.state !== "cancelled" ? `<span class="score">${esc(team.score)}</span>` : ""}</div>`;
  const status = pending
    ? now - Date.parse(g.startsAt) < 3 * H ? "Started" : "Score Pending"
    : g.state === "upcoming" ? t(g.startsAt, g.timeTbd) : g.state === "live" ? esc(g.detail || "Live") : esc(g.detail || "Final");
  const showWatch = g.state !== "final" && g.state !== "cancelled" && !(pending && now - Date.parse(g.startsAt) > 3 * H);
  const meta = [g.note ? esc(g.note) : "", g.venue && g.neutral ? esc(g.venue) : "", showWatch ? cbbWatchHtml(g.tv, aff) : ""].filter(Boolean).join(" · ");
  return `<article class="game ${esc(g.state)}"><div class="teams">${side(g.away)}${side(g.home)}</div><div class="gstatus">${status}</div>${meta ? `<div class="gmeta">${meta}</div>` : ""}</article>`;
}

const crumbs = () =>
  `<p class="crumbs"><a href="${CBB_PATH}">College Basketball Live Scores</a> · <a href="${seasonPath()}">${CBB_SEASON} Season</a> · <a href="${seasonPath()}#rankings">Rankings</a> · <a href="${seasonPath()}#conferences">Standings</a></p>`;

export function currentDay(index, today = etToday()) {
  return index.days.find((d) => d.date >= today) ?? index.days.at(-1);
}

const ranked = (g) => Boolean(g.home.rank || g.away.rank);

// ---- pages ----

export function dayPage(index, day, games, aff = {}, today = etToday(), now = Date.now()) {
  const i = index.days.findIndex((d) => d.date === day);
  const prev = index.days[i - 1], next = index.days[i + 1];
  const near = index.days.slice(Math.max(0, i - 3), i + 4);
  const chips = near
    .map((d) => `<a class="wk${d.date === day ? " on" : ""}" href="${dayPath(d.date)}"${d.date === day ? ' aria-current="page"' : ""}>${esc(d.date === today ? "Today" : dChip.format(asDate(d.date)))}</a>`)
    .join("");
  const sorted = [...games].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt) || a.id.localeCompare(b.id));
  const top = sorted.filter(ranked);
  const rest = sorted.filter((g) => !ranked(g));
  const done = sorted.filter((g) => g.state === "final").length;
  const long = dLong.format(asDate(day));
  const title = `College Basketball Games ${long}: Scores, Schedule & TV | FullSlate`;
  const description = `All ${sorted.length} men's college basketball game${sorted.length === 1 ? "" : "s"} (Division I) on ${long}${top.length ? `, including ${top.length} with Top 25 teams` : ""}${done ? ", with final scores" : ", with tip-off times and TV channels"}.`;
  const pending = day === today && sorted.some((g) => started(g, now));
  const body = `
<article class="season-page">
  ${crumbs()}
  <h1>College Basketball: ${esc(long)}</h1>
  <nav class="weeks" aria-label="Game days">${prev ? `<a class="wk" href="${dayPath(prev.date)}" aria-label="Previous game day">←</a>` : ""}${chips}${next ? `<a class="wk" href="${dayPath(next.date)}" aria-label="Next game day">→</a>` : ""}</nav>
  ${top.length ? `<h2>Top 25 Games (${top.length})</h2><div data-et-day>${top.map((g) => gameRow(g, aff, now)).join("")}</div>` : ""}
  ${rest.length ? `<h2>${top.length ? "All Other Division I Games" : "Division I Games"} (${rest.length})</h2><div data-et-day>${rest.map((g) => gameRow(g, aff, now)).join("")}</div>` : ""}
  <p class="small note">Dates are Eastern. Times switch to the time zone picked at the top right. Ranks are the AP Top 25.${pending ? " Live scores cover Top 25 and featured games; every other final score is added by the next morning." : ""} <a href="${seasonPath()}#schedule">Every Game Day →</a> Source: ESPN.</p>
  ${sorted.some((g) => g.state !== "final" && g.state !== "cancelled") ? `<p class="disclose">${DISCLOSURE_HTML}</p>` : ""}
</article>`;
  return layout({ title, description, canonical: `${SITE}${dayPath(day)}`, body, active: "cbb" });
}

const pct = (w, l) => (w + l ? (w / (w + l)).toFixed(3).replace(/^0/, "") : ".000");
const wl = (w, l) => `${w}-${l}`;

function pollHtml(index, poll, { open = true } = {}) {
  const teams = index.teams;
  const rows = poll.ranks
    .map((r) => {
      const tm = teams[r.id];
      const move = r.prev && r.prev !== r.rank ? (r.prev > r.rank ? `<span class="pos">▲${r.prev - r.rank}</span>` : `<span class="neg">▼${r.rank - r.prev}</span>`) : r.prev ? "–" : `<span class="pos">New</span>`;
      const name = tm ? `<a class="tlink" href="${cbbTeamHref(tm.slug)}">${esc(tm.name)}</a>` : esc(r.id);
      return `<tr><td><span class="seed">${r.rank}</span>${name}${r.fpv ? ` <span class="small">(${r.fpv})</span>` : ""}</td><td>${esc(r.rec)}</td><td>${move}</td><td class="wide">${r.pts}</td></tr>`;
    })
    .join("");
  const others = (poll.others ?? []).slice(0, 12).map((o) => teams[o.id] && `<a class="tlink" href="${cbbTeamHref(teams[o.id].slug)}">${esc(teams[o.id].name)}</a> ${o.pts}`).filter(Boolean).join(", ");
  const table = `<table><thead><tr><th scope="col">Team</th><th scope="col">Record</th><th scope="col">Move</th><th scope="col" class="wide">Points</th></tr></thead><tbody>${rows}</tbody></table>${others ? `<p class="small">Others receiving votes: ${others}</p>` : ""}`;
  const head = `${esc(poll.name)}${poll.week ? ` · ${esc(poll.week)}` : ""}`;
  return open
    ? `<section class="standings nba-standings"><h3>${head}</h3>${table}</section>`
    : `<details class="standings nba-standings poll"><summary><h3>${head}</h3></summary>${table}</details>`;
}

function standingsTable(index, conf, ap) {
  const rows = conf.standings ?? [];
  return `<table><thead><tr><th scope="col">Team</th><th scope="col">Conf</th><th scope="col">Overall</th><th scope="col" class="wide">Pct</th><th scope="col" class="wide">Home</th><th scope="col" class="wide">Away</th><th scope="col">Strk</th></tr></thead><tbody>${rows
    .map((r, i) => {
      const tm = index.teams[r.id];
      const rk = ap.get(r.id);
      return `<tr><td><span class="seed">${i + 1}</span>${rk ? `<span class="rank">${rk}</span>` : ""}<a class="tlink" href="${cbbTeamHref(tm.slug)}">${esc(tm.name)}</a></td><td>${wl(r.cw, r.cl)}</td><td>${wl(r.w, r.l)}</td><td class="wide">${pct(r.w, r.l)}</td><td class="wide">${wl(r.hw, r.hl)}</td><td class="wide">${wl(r.aw, r.al)}</td><td class="${r.streak.startsWith("W") ? "pos" : r.streak ? "neg" : ""}">${r.streak || "–"}</td></tr>`;
    })
    .join("")}</tbody></table>`;
}

export function seasonPage(index, today = etToday()) {
  const cur = currentDay(index, today);
  const months = [];
  for (const d of index.days) {
    const m = d.date.slice(0, 7);
    if (months.at(-1)?.m !== m) months.push({ m, days: [] });
    months.at(-1).days.push(d);
  }
  const cal = months
    .map(({ m, days }) => `<section class="month"><h3>${esc(dMonth.format(asDate(`${m}-15`)))}</h3><div class="daygrid">${days
      .map((d) => {
        const cls = ["dchip", d.date === today ? "today" : "", d.date < today ? "done" : ""].filter(Boolean).join(" ");
        return `<a class="${cls}" href="${dayPath(d.date)}"><span class="dd">${esc(dShort.format(asDate(d.date)).replace(/, /, " · "))}</span><span class="dn">${d.n} game${d.n === 1 ? "" : "s"}${d.top ? ` · ${d.top} Top 25` : ""}</span></a>`;
      })
      .join("")}</div></section>`)
    .join("");
  const polls = (index.polls ?? []).filter((p) => p.ranks?.length);
  const pollsHtml = polls.length
    ? polls.map((p, i) => pollHtml(index, p, { open: i === 0 })).join("")
    : `<p class="small">Rankings appear once the first poll of the season is out.</p>`;
  const confs = index.conferences
    .map((c) => {
      const leaders = (c.standings ?? []).slice(0, 3).map((r) => index.teams[r.id]).filter(Boolean);
      return `<a class="dchip conf-chip" href="${confHref(c.slug)}"><span class="dd">${esc(c.short)}</span><span class="dn">${leaders.length ? `Leads: ${esc(leaders[0].name)}` : `${c.teams.length} teams`}</span></a>`;
    })
    .join("");
  const total = index.days.reduce((n, d) => n + d.n, 0);
  const title = `Men's College Basketball ${CBB_SEASON} Schedule, Scores, Rankings & Standings | FullSlate`;
  const description = `The ${CBB_SEASON} men's college basketball season: the AP Top 25 and Coaches Poll, standings for all ${index.conferences.length} Division I conferences, every game day's schedule and scores (${total} games) and all ${Object.keys(index.teams).length} team schedules.`;
  const body = `
<article class="season-page">
  <p class="crumbs"><a href="${CBB_PATH}">College Basketball Live Scores</a> · <a href="#rankings">Rankings</a> · <a href="#conferences">Standings</a> · <a href="#schedule">Schedule</a></p>
  <h1>Men's College Basketball ${CBB_SEASON}</h1>
  ${cur ? `<p class="seasonbar"><strong><a href="${dayPath(cur.date)}">${cur.date === today ? "Today's Games" : `Next Game Day: ${esc(dShort.format(asDate(cur.date)))}`} →</a></strong></p>` : ""}
  <h2 id="rankings">Rankings</h2>
  <div class="standings-grid nba-grid">${pollsHtml}</div>
  <h2 id="conferences">Conference Standings</h2>
  <div class="daygrid confgrid">${confs}</div>
  <h2 id="schedule">Every Game Day</h2>
  ${cal}
  <p class="small note">NCAA Division I men's basketball: regular season, conference tournaments and the NCAA Tournament (games appear once they are scheduled). Rankings and standings update every morning. Source: ESPN.</p>
</article>`;
  return layout({ title, description, canonical: `${SITE}${seasonPath()}`, body, active: "cbb" });
}

export function conferencePage(index, conf) {
  const ap = apRanks(index);
  const leader = index.teams[conf.standings?.[0]?.id];
  const title = `${conf.short} Men's Basketball Standings ${CBB_SEASON} | FullSlate`;
  const description = `${conf.name} men's basketball standings for ${CBB_SEASON}: conference and overall records for all ${conf.teams.length} teams${leader && conf.standings[0].cw + conf.standings[0].cl ? `, led by ${leader.full}` : ""}, with links to every team's schedule.`;
  const others = index.conferences.filter((c) => c !== conf).map((c) => `<a href="${confHref(c.slug)}">${esc(c.short)}</a>`).join(" · ");
  const body = `
<article class="season-page">
  ${crumbs()}
  <h1>${esc(conf.short)} Standings ${CBB_SEASON}</h1>
  ${conf.short !== conf.name ? `<p class="small">${esc(conf.name)}</p>` : ""}
  <section class="standings nba-standings">${standingsTable(index, conf, ap)}</section>
  <p class="small note">Ranked by conference record, then overall record (simplified: conferences also use head-to-head results). Conference record is regular season only. Small numbers before a team are AP Top 25 ranks. Updated every morning. Source: ESPN.</p>
  <h2>Other Conferences</h2>
  <p class="small">${others}</p>
</article>`;
  return layout({ title, description, canonical: `${SITE}${confHref(conf.slug)}`, body, active: "cbb" });
}

// A team's games with its side marked: { ...game, date, home: bool, me, opp }.
export function teamGames(index, file) {
  const slug = file?.slug;
  return (file?.games ?? [])
    .map((raw) => {
      const g = expandGame(index.teams, raw);
      const home = g.home.slug === slug;
      return { ...g, home, me: home ? g.home : g.away, opp: home ? g.away : g.home };
    })
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
}

const ordinal = (n) => `${n}${["th", "st", "nd", "rd"][(n % 100 > 10 && n % 100 < 14) || n % 10 > 3 ? 0 : n % 10]}`;

export function cbbTeamPage(index, slug, games, aff = {}, now = Date.now()) {
  const id = Object.keys(index.teams).find((k) => index.teams[k].slug === slug);
  const tm = index.teams[id];
  const conf = index.conferences.find((c) => c.id === tm.conf);
  const row = conf?.standings?.find((r) => r.id === id);
  const place = row ? conf.standings.indexOf(row) + 1 : 0;
  const rk = apRanks(index).get(id);
  // The record counts finals, including any from today's live feed.
  const played = games.filter((g) => g.state === "final");
  const w = played.filter((g) => g.me.winner).length;
  const rec = wl(w, played.length - w);
  const confPlayed = played.filter((g) => g.confGame);
  const cw = confPlayed.filter((g) => g.me.winner).length;
  const rest = games.filter((g) => g.state !== "final");
  const line = (g) => {
    const res = g.state === "final" ? (g.me.winner ? "W" : "L") : "";
    const pending = started(g, now);
    const score = g.state === "final" ? `${esc(g.me.score)}-${esc(g.opp.score)}${/OT/.test(g.detail ?? "") ? ` · ${esc(String(g.detail).replace(/^Final\/?/, ""))}` : ""}` : g.state === "live" ? `${esc(g.me.score)}-${esc(g.opp.score)} · ${esc(g.detail)}` : g.state === "cancelled" ? esc(g.detail || "Postponed") : pending ? "Score Pending" : t(g.startsAt, g.timeTbd);
    const day = `<a href="${dayPath(g.date)}"><time datetime="${esc(g.startsAt)}" data-local="day">${esc(dShort.format(asDate(g.date)))}</time></a>`;
    const meta = [day, g.confGame ? "Conference" : "", esc(g.note ?? "")].filter(Boolean);
    if ((g.state === "upcoming" && !pending) || g.state === "live") meta.push(cbbWatchHtml(g.tv, aff));
    const cls = res === "W" ? "w" : res ? "l" : "nc";
    return `<li class="fight res-${cls}"><span class="res">${res || (g.state === "live" ? "LIVE" : "–")}</span><div class="fight-body"><div class="opp">${g.neutral ? "vs" : g.home ? "vs" : "@"} ${teamLink(g.opp)}</div><div class="how">${score}</div><div class="meta">${meta.filter(Boolean).join(" · ")}</div></div></li>`;
  };
  const next = rest.find((g) => g.state !== "cancelled");
  const confText = conf ? `${confPlayed.length ? `${wl(cw, confPlayed.length - cw)} ${conf.short}` : conf.short}${place && confPlayed.length ? `, ${ordinal(place)}` : ""}` : "";
  const title = `${tm.full} Basketball ${CBB_SEASON} Schedule, Scores & Record (${rec}) | FullSlate`;
  const description = `${tm.full} men's basketball ${CBB_SEASON}: ${rec} record${rk ? `, No. ${rk} in the AP Top 25` : ""}${conf ? `, ${conf.short}` : ""}, every game result with scores${next ? `, and the next game ${next.home ? "vs" : "at"} ${next.opp.full}` : ""}.`;
  const body = `
<article class="fighter-page team-page">
  ${crumbs()}
  <h1>${rk ? `<span class="rank big">${rk}</span> ` : ""}${esc(tm.full)}</h1>
  <div class="actions">${favButton(`cbb:${slug}`)}${rest.length ? subscribeMenuHtml(calPath.team("cbb", slug)) : ""}</div>
  <p class="record"><span>${CBB_SEASON} record</span> <strong>${esc(rec)}</strong> <span class="small">${confText ? `· <a href="${confHref(conf.slug)}">${esc(confText)}</a>` : ""}${row ? ` · Home ${wl(row.hw, row.hl)} · Away ${wl(row.aw, row.al)}` : ""}</span></p>
  ${rest.length ? `<section class="event card-full"><h2 class="pad">Remaining Schedule (${rest.length})</h2><ul class="fights">${rest.map(line).join("")}</ul></section><p class="disclose">${DISCLOSURE_HTML}</p>` : ""}
  ${played.length ? `<section class="event card-full"><h2 class="pad">${CBB_SEASON} Results</h2><ul class="fights">${[...played].reverse().map(line).join("")}</ul></section>` : ""}
  <p class="small note">Regular season, conference tournament and postseason games. Times switch to the time zone picked at the top right. Source: ESPN.</p>
</article>`;
  const jsonLd = { "@context": "https://schema.org", "@type": "SportsTeam", name: tm.full, sport: "Basketball", url: `${SITE}${cbbTeamHref(slug)}`, ...(conf ? { memberOf: { "@type": "SportsOrganization", name: conf.name } } : {}) };
  return layout({ title, description, canonical: `${SITE}${cbbTeamHref(slug)}`, body, jsonLd, active: "cbb" });
}

function missingPage(what) {
  return layout({
    title: `Men's College Basketball ${CBB_SEASON} | FullSlate`,
    description: `Men's college basketball ${CBB_SEASON} season.`,
    canonical: `${SITE}${CBB_PATH}`,
    body: `<article class="prose"><p class="crumbs"><a href="${CBB_PATH}">College Basketball Live Scores</a></p><h1>${esc(what)}</h1><p>We couldn't find that. Try the <a href="${seasonPath()}">${CBB_SEASON} Season</a> page.</p></article>`,
    active: "cbb",
  });
}

// Paths for the sitemap.
export function cbbPaths(index) {
  if (!index) return [];
  return [
    seasonPath(),
    ...index.conferences.map((c) => confHref(c.slug)),
    ...index.days.map((d) => dayPath(d.date)),
    ...Object.values(index.teams).map((tm) => cbbTeamHref(tm.slug)),
  ];
}

// Handles /college-basketball/... paths other than the live page. Returns
// null for paths it doesn't own.
export async function cbbResponse(request, env, ctx, now = Date.now()) {
  const url = new URL(request.url);
  const m = url.pathname.match(/^\/college-basketball\/(today|team\/[^/]+|conference\/[^/]+|\d{4}(?:-\d{2})?(?:\/\d{4}-\d{2}-\d{2})?)\/?$/);
  if (!m) return null;
  const rest = m[1];
  if (rest === "today") return new Response(null, { status: 302, headers: { Location: `${url.origin}${dayPath(nbaDay(now))}`, "Cache-Control": "public, max-age=300" } });
  if (/^\d{4}$/.test(rest) && [Number(CBB_SEASON.slice(0, 4)), Number(CBB_SEASON.slice(0, 4)) + 1].includes(Number(rest))) return Response.redirect(`${url.origin}${seasonPath()}`, 301);
  const cache = globalThis.caches?.default;
  const cacheKey = new Request(url.origin + url.pathname.replace(/\/$/, ""), { method: "GET" });
  const hit = cache && (await cache.match(cacheKey));
  if (hit) return hit;
  const html = (body, status = 200) => {
    const res = new Response(body, {
      status,
      headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=120", ...(status === 200 ? {} : { "X-Robots-Tag": "noindex" }) },
    });
    if (status === 200 && cache && ctx) ctx.waitUntil(cache.put(cacheKey, res.clone()));
    return res;
  };
  const index = await loadIndex(env, url.origin);
  const today = etToday(now);
  if (rest.startsWith("team/")) {
    const raw = decodeURIComponent(rest.slice(5));
    const slug = teamSlug(raw);
    if (slug !== raw) return Response.redirect(`${url.origin}${cbbTeamHref(slug)}`, 301);
    const file = index && Object.values(index.teams).some((x) => x.slug === slug) ? await loadTeam(env, url.origin, slug) : null;
    if (!file?.games?.length) return html(missingPage("Team not found"), 404);
    const live = await liveGames(env);
    const games = teamGames(index, { slug, games: overlay(file.games.map((g) => expandGame(index.teams, g)), live) });
    return html(cbbTeamPage(index, slug, games, affiliateLinks(env), now));
  }
  if (rest.startsWith("conference/")) {
    const slug = decodeURIComponent(rest.slice(11));
    const conf = index?.conferences.find((c) => c.slug === slug);
    return conf ? html(conferencePage(index, conf)) : html(missingPage("Conference not found"), 404);
  }
  const [season, ymd] = rest.split("/");
  if (season !== CBB_SEASON || !index) return html(missingPage(`${season} season not available`), 404);
  if (!ymd) return html(seasonPage(index, today));
  if (index.days.some((d) => d.date === ymd)) {
    const file = await loadDay(env, url.origin, ymd);
    if (!file) return html(missingPage("No games on that date"), 404);
    const games = overlay(file.games.map((g) => expandGame(index.teams, g)), await liveGames(env));
    return html(dayPage(index, ymd, games, affiliateLinks(env), today, now));
  }
  const after = index.days.find((d) => d.date > ymd);
  return after ? Response.redirect(`${url.origin}${dayPath(after.date)}`, 302) : html(missingPage("No games on that date"), 404);
}
