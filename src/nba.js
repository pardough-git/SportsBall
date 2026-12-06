// NBA 2026-27 season pages: the season page with standings and every game
// day (/nba/2026-27), one page per day (/nba/2026-27/2026-12-05) and team
// pages (/nba/team/<slug>). Data is static JSON in public/data/nba/, rebuilt
// daily from ESPN by scripts/build-nba.mjs, with today's and tomorrow's
// scores laid on top from the Worker's KV cache. Visitors never call ESPN.
// The live page (/nba) is public/nba.html, which reads /api/nba.
import { layout, esc, SITE, favButton } from "./pages.js";
import { affiliateLinks } from "./watch.js";
import { watchHtml, DISCLOSURE_HTML } from "../public/watch-links.js";
import { calPath, subscribeMenuHtml } from "../public/calendar.js";
import { kvKey, nextKey } from "./football.js";
import { teamSlug } from "../public/team-slug.js";
import { NBA_DIVISIONS, NBA_TEAM_INFO, isNbaTeam } from "./nba-teams.js";

export const NBA_SEASON = "2026-27";
export const NBA_PATH = "/nba";
export const seasonPath = () => `${NBA_PATH}/${NBA_SEASON}`;
export const dayPath = (ymd) => `${seasonPath()}/${ymd}`;
export const nbaTeamHref = (slug) => `${NBA_PATH}/team/${slug}`;

const etTime = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });
// Day pages are keyed by date string; format them as calendar dates (UTC noon).
const dLong = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric", year: "numeric" });
const dShort = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" });
const dMonth = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long", year: "numeric" });
const dChip = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short", day: "numeric" });
const asDate = (ymd) => new Date(`${ymd}T12:00:00Z`);
const etYmd = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" });
// Today's Eastern date, for "Today" labels on the season and day pages.
export const etToday = (now = Date.now()) => etYmd.format(new Date(now));

const TYPE_LABEL = { 3: "Playoffs", 5: "Play-In" };

// Games that don't count in the standings: the NBA Cup final (the semis and
// quarterfinals do count), the play-in and the playoffs, All-Star games.
export const countsInStandings = (g) =>
  !g.seasonType && isNbaTeam(g.home.abbr) && isNbaTeam(g.away.abbr) && !/cup\W*(championship|final\b)/i.test(g.note ?? "");

function expandTeam(teams, t) {
  const info = teams[t.abbr];
  const base = info ? { ...info } : { abbr: t.abbr ?? "", name: t.name || "TBD", full: t.name || "TBD", slug: "" };
  return { ...base, score: t.score ?? "", winner: Boolean(t.winner) };
}

// The compact file -> { teams, days: [{ date, games: [{ ..., home: {abbr, name, full, slug, score, winner} }] }] }
export function expandSeason(raw) {
  if (!raw?.days) return null;
  return {
    ...raw,
    days: raw.days.map((d) => ({
      date: d.date,
      games: d.games.map((g) => ({ ...g, home: expandTeam(raw.teams, g.home), away: expandTeam(raw.teams, g.away) })),
    })),
  };
}

async function loadSeason(env, origin) {
  if (!env.ASSETS) return null;
  const res = await env.ASSETS.fetch(new Request(`${origin}/data/nba/nba-${NBA_SEASON}.json`));
  if (!res.ok) return null;
  try {
    return expandSeason(await res.json());
  } catch {
    return null;
  }
}

// Lays the live KV copy (today and tomorrow) over the daily file, by game id.
export function overlayLive(data, liveGames) {
  const live = new Map(liveGames.map((g) => [String(g.id), g]));
  if (!live.size) return data;
  for (const d of data.days) {
    d.games = d.games.map((g) => {
      const l = live.get(g.id);
      if (!l) return g;
      const side = (t, lt) => ({ ...t, score: lt.state === "upcoming" ? "" : lt.score, winner: Boolean(lt.winner) });
      return { ...g, startsAt: l.startsAt, state: l.state, detail: l.detail, tv: l.tv || g.tv, home: side(g.home, l.home), away: side(g.away, l.away) };
    });
  }
  return data;
}

export async function nbaSeason(env, origin) {
  const data = await loadSeason(env, origin);
  if (!data) return null;
  const liveGames = [];
  for (const key of [nextKey("nba"), kvKey("nba")]) {
    const c = await env.SCHEDULE?.get(key, "json").catch(() => null);
    liveGames.push(...(c?.games ?? []));
  }
  return overlayLive(data, liveGames);
}

// ---- standings ----

const pct = (w, l) => (w + l ? w / (w + l) : 0);
const fmtPct = (p) => p.toFixed(3).replace(/^0/, "");

// Conference standings from final scores. Sorted by win percentage, then
// conference record, then point differential: a simplification of the NBA's
// tiebreakers (head-to-head comes first in the real rules).
export function nbaStandings(data) {
  const rows = {};
  for (const [abbr, info] of Object.entries(NBA_TEAM_INFO)) {
    const t = data.teams?.[abbr];
    if (t) rows[abbr] = { ...t, ...info, w: 0, l: 0, hw: 0, hl: 0, aw: 0, al: 0, cw: 0, cl: 0, pf: 0, pa: 0, results: [] };
  }
  for (const d of data.days) {
    for (const g of d.games) {
      if (g.state !== "final" || !countsInStandings(g)) continue;
      const sameConf = NBA_TEAM_INFO[g.home.abbr].conference === NBA_TEAM_INFO[g.away.abbr].conference;
      for (const [me, opp, home] of [[g.home, g.away, true], [g.away, g.home, false]]) {
        const r = rows[me.abbr];
        if (!r) continue;
        const a = Number(me.score) || 0, b = Number(opp.score) || 0;
        const won = me.winner || (!opp.winner && a > b);
        r.pf += a; r.pa += b;
        r[won ? "w" : "l"]++;
        r[home ? (won ? "hw" : "hl") : (won ? "aw" : "al")]++;
        if (sameConf) r[won ? "cw" : "cl"]++;
        r.results.push(won ? "W" : "L");
      }
    }
  }
  return Object.keys(NBA_DIVISIONS).map((conference) => {
    const teams = Object.values(rows)
      .filter((r) => r.conference === conference)
      .map((r) => {
        const last10 = r.results.slice(-10);
        let streak = "";
        const lastRes = r.results.at(-1);
        if (lastRes) {
          let n = 0;
          for (let i = r.results.length - 1; i >= 0 && r.results[i] === lastRes; i--) n++;
          streak = `${lastRes}${n}`;
        }
        return { ...r, pct: pct(r.w, r.l), cpct: pct(r.cw, r.cl), l10: `${last10.filter((x) => x === "W").length}-${last10.filter((x) => x === "L").length}`, streak };
      })
      .sort((x, y) => y.pct - x.pct || y.cpct - x.cpct || (y.pf - y.pa) - (x.pf - x.pa) || x.name.localeCompare(y.name));
    const lead = teams[0];
    for (const r of teams) r.gb = lead ? ((lead.w - r.w) + (r.l - lead.l)) / 2 : 0;
    return { conference, teams };
  });
}

function standingsHtml(data) {
  const confs = nbaStandings(data)
    .map(({ conference, teams }) => `<section class="standings nba-standings"><h3>${esc(conference)}ern Conference</h3><table><thead><tr><th scope="col">Team</th><th scope="col">W-L</th><th scope="col">Pct</th><th scope="col">GB</th><th scope="col" class="wide">Home</th><th scope="col" class="wide">Road</th><th scope="col">L10</th><th scope="col">Strk</th></tr></thead><tbody>${teams
      .map((r, i) => `<tr class="${i === 5 ? "cut-playoff" : i === 9 ? "cut-playin" : ""}"><td><span class="seed">${i + 1}</span><a class="tlink" href="${nbaTeamHref(r.slug)}">${esc(r.name)}</a></td><td>${r.w}-${r.l}</td><td>${fmtPct(r.pct)}</td><td>${r.gb ? r.gb.toFixed(1).replace(/\.0$/, "") : "–"}</td><td class="wide">${r.hw}-${r.hl}</td><td class="wide">${r.aw}-${r.al}</td><td>${r.l10}</td><td class="${r.streak.startsWith("W") ? "pos" : r.streak ? "neg" : ""}">${r.streak || "–"}</td></tr>`)
      .join("")}</tbody></table></section>`)
    .join("");
  return `<h2 id="standings">${NBA_SEASON} Standings</h2><div class="standings-grid nba-grid">${confs}</div><p class="small note">Seeds 1-6 make the playoffs; 7-10 go to the Play-In Tournament (lines under 6th and 10th). Ties are broken by conference record, then point differential (simplified from the NBA's tiebreakers). The NBA Cup final doesn't count in the standings.</p>`;
}

// ---- shared bits ----

const t = (iso, tbd) =>
  tbd ? "TBD" : `<time datetime="${esc(iso)}" data-local="time">${esc(etTime.format(new Date(iso)))} ET</time>`;

function teamLink(team) {
  if (!team.slug) return esc(team.name || "TBD");
  return `<a class="tlink" href="${nbaTeamHref(team.slug)}">${esc(team.name)}</a>`;
}

// National TV goes first; games with only local TV also get NBA League Pass,
// which streams out-of-market games.
export const nbaWatchHtml = (tv, aff = {}) => watchHtml(tv, aff, { fallback: "leaguepass" });

function gameRow(g, aff = {}) {
  const fin = g.state === "final";
  const side = (team) => `<div class="team${fin ? (team.winner ? " won" : " lost") : ""}"><span class="tname">${teamLink(team)}</span>${g.state !== "upcoming" && g.state !== "cancelled" ? `<span class="score">${esc(team.score)}</span>` : ""}</div>`;
  const status = g.state === "upcoming" ? t(g.startsAt, g.timeTbd) : g.state === "live" ? esc(g.detail || "Live") : esc(g.detail || "Final");
  const showWatch = g.state !== "final" && g.state !== "cancelled";
  const label = TYPE_LABEL[g.seasonType];
  const meta = [label && !(g.note ?? "").includes(label) ? label : "", g.note ? esc(g.note) : "", showWatch ? nbaWatchHtml(g.tv, aff) : ""].filter(Boolean).join(" · ");
  return `<article class="game ${esc(g.state)}"><div class="teams">${side(g.away)}${side(g.home)}</div><div class="gstatus">${status}</div>${meta ? `<div class="gmeta">${meta}</div>` : ""}</article>`;
}

const crumbs = (extra = "") =>
  `<p class="crumbs"><a href="${NBA_PATH}">NBA Live Scores</a> · <a href="${seasonPath()}">${NBA_SEASON} Season</a> · <a href="${seasonPath()}#standings">Standings</a>${extra}</p>`;

// The game day to open on: today if there are games, else the next game day,
// else the last one.
export function currentDay(data, today = etToday()) {
  return data.days.find((d) => d.date >= today) ?? data.days.at(-1);
}

// ---- pages ----

export function dayPage(data, day, aff = {}, today = etToday()) {
  const i = data.days.indexOf(day);
  const prev = data.days[i - 1], next = data.days[i + 1];
  const near = data.days.slice(Math.max(0, i - 3), i + 4);
  const chips = near
    .map((d) => `<a class="wk${d === day ? " on" : ""}" href="${dayPath(d.date)}"${d === day ? ' aria-current="page"' : ""}>${esc(d.date === today ? "Today" : dChip.format(asDate(d.date)))}</a>`)
    .join("");
  const games = [...day.games].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt) || a.id.localeCompare(b.id));
  const done = games.filter((g) => g.state === "final").length;
  const long = dLong.format(asDate(day.date));
  const title = `NBA Games ${long}: Scores, Schedule & TV | FullSlate`;
  const description = `All ${games.length} NBA game${games.length === 1 ? "" : "s"} on ${long}${done ? ", with final scores" : ", with tip-off times and TV channels"}.`;
  const body = `
<article class="season-page">
  ${crumbs()}
  <h1>NBA Games: ${esc(long)}</h1>
  <nav class="weeks" aria-label="Game days">${prev ? `<a class="wk" href="${dayPath(prev.date)}" aria-label="Previous game day">←</a>` : ""}${chips}${next ? `<a class="wk" href="${dayPath(next.date)}" aria-label="Next game day">→</a>` : ""}</nav>
  <div data-et-day>${games.map((g) => gameRow(g, aff)).join("")}</div>
  <p class="small note">Dates are Eastern. Times switch to the time zone picked at the top right. Tap a team for its full ${NBA_SEASON} schedule. <a href="${seasonPath()}#schedule">Every Game Day →</a> Source: ESPN.</p>
  ${games.some((g) => g.state !== "final" && g.state !== "cancelled") ? `<p class="disclose">${DISCLOSURE_HTML}</p>` : ""}
</article>`;
  return layout({ title, description, canonical: `${SITE}${dayPath(day.date)}`, body, active: "nba" });
}

export function seasonPage(data, today = etToday()) {
  const cur = currentDay(data, today);
  const months = [];
  for (const d of data.days) {
    const m = d.date.slice(0, 7);
    if (months.at(-1)?.m !== m) months.push({ m, days: [] });
    months.at(-1).days.push(d);
  }
  const cal = months
    .map(({ m, days }) => `<section class="month"><h3>${esc(dMonth.format(asDate(`${m}-15`)))}</h3><div class="daygrid">${days
      .map((d) => {
        const fin = d.games.every((g) => g.state === "final" || g.state === "cancelled");
        const cls = ["dchip", d.date === today ? "today" : "", fin ? "done" : ""].filter(Boolean).join(" ");
        const special = d.games.some((g) => g.seasonType) ? TYPE_LABEL[d.games.find((g) => g.seasonType).seasonType] : /cup/i.test(d.games.map((g) => g.note).join(" ")) ? "NBA Cup" : "";
        return `<a class="${cls}" href="${dayPath(d.date)}"><span class="dd">${esc(dShort.format(asDate(d.date)).replace(/, /, " · "))}</span><span class="dn">${d.games.length} game${d.games.length === 1 ? "" : "s"}${special ? ` · ${esc(special)}` : ""}</span></a>`;
      })
      .join("")}</div></section>`)
    .join("");
  const teamsList = Object.entries(NBA_DIVISIONS)
    .map(([conf, divs]) => `<section class="standings"><h3>${esc(conf)}</h3>${Object.entries(divs)
      .map(([div, abbrs]) => `<p class="small"><strong>${esc(div)}:</strong> ${abbrs.map((a) => data.teams[a]).filter(Boolean).map((tm) => `<a class="tlink" href="${nbaTeamHref(tm.slug)}">${esc(tm.name)}</a>`).join(" · ")}</p>`)
      .join("")}</section>`)
    .join("");
  const finals = data.days.reduce((n, d) => n + d.games.filter((g) => g.state === "final").length, 0);
  const total = data.days.reduce((n, d) => n + d.games.length, 0);
  const title = `NBA ${NBA_SEASON} Schedule, Scores & Standings | FullSlate`;
  const description = `The full NBA ${NBA_SEASON} season: every game day's schedule and final scores (${finals} of ${total} games played), conference standings and all 30 team schedules.`;
  const body = `
<article class="season-page">
  <p class="crumbs"><a href="${NBA_PATH}">NBA Live Scores</a> · <a href="#standings">Standings</a> · <a href="#schedule">Schedule</a> · <a href="#teams">Teams</a></p>
  <h1>NBA ${NBA_SEASON} Season</h1>
  ${cur ? `<p class="seasonbar"><strong><a href="${dayPath(cur.date)}">${cur.date === today ? "Today's Games" : `Next Game Day: ${esc(dShort.format(asDate(cur.date)))}`} →</a></strong></p>` : ""}
  ${standingsHtml(data)}
  <h2 id="schedule">Every Game Day</h2>
  ${cal}
  <h2 id="teams">Teams</h2>
  <div class="standings-grid">${teamsList}</div>
  <p class="small note">Regular season, NBA Cup, Play-In and playoffs. Playoff games appear once they are scheduled. Source: ESPN.</p>
</article>`;
  return layout({ title, description, canonical: `${SITE}${seasonPath()}`, body, active: "nba" });
}

export function nbaTeamGames(data, slug) {
  const out = [];
  for (const d of data.days) {
    for (const g of d.games) {
      const home = g.home.slug === slug, away = g.away.slug === slug;
      if (!home && !away) continue;
      out.push({ ...g, date: d.date, home, me: home ? g.home : g.away, opp: home ? g.away : g.home });
    }
  }
  return out.sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
}

const ordinal = (n) => `${n}${["th", "st", "nd", "rd"][(n % 100 > 10 && n % 100 < 14) || n % 10 > 3 ? 0 : n % 10]}`;

export function nbaTeamPage(data, slug, games, aff = {}) {
  const me = games[0].me;
  const full = me.full;
  const conf = nbaStandings(data).find((c) => c.teams.some((r) => r.slug === slug));
  const seed = conf ? conf.teams.findIndex((r) => r.slug === slug) + 1 : 0;
  const row = conf?.teams[seed - 1];
  const rec = row ? `${row.w}-${row.l}` : "0-0";
  const played = games.filter((g) => g.state === "final");
  const rest = games.filter((g) => g.state !== "final");
  const line = (g) => {
    const res = g.state === "final" ? (g.me.winner ? "W" : "L") : "";
    const score = g.state === "final" ? `${esc(g.me.score)}-${esc(g.opp.score)}${g.detail && g.detail !== "Final" ? ` · ${esc(g.detail.replace(/^Final\/?/, ""))}` : ""}` : g.state === "live" ? `${esc(g.me.score)}-${esc(g.opp.score)} · ${esc(g.detail)}` : g.state === "cancelled" ? esc(g.detail || "Postponed") : t(g.startsAt, g.timeTbd);
    const day = `<a href="${dayPath(g.date)}"><time datetime="${esc(g.startsAt)}" data-local="day">${esc(dShort.format(asDate(g.date)))}</time></a>`;
    const meta = [day, TYPE_LABEL[g.seasonType] ?? "", esc(g.note ?? "")].filter(Boolean);
    if (g.state === "upcoming" || g.state === "live") meta.push(nbaWatchHtml(g.tv, aff));
    return `<li class="fight res-${res ? res.toLowerCase() : "nc"}"><span class="res">${res || (g.state === "live" ? "LIVE" : "–")}</span><div class="fight-body"><div class="opp">${g.home ? "vs" : "@"} ${teamLink(g.opp)}</div><div class="how">${score}</div><div class="meta">${meta.filter(Boolean).join(" · ")}</div></div></li>`;
  };
  const next = rest.find((g) => g.state !== "cancelled");
  const info = NBA_TEAM_INFO[me.abbr];
  const title = `${full} ${NBA_SEASON} Schedule, Scores & Record (${rec}) | FullSlate`;
  const description = `${full} ${NBA_SEASON} season: ${rec} record${seed ? `, ${ordinal(seed)} in the ${info.conference}` : ""}, every game result with scores${next ? `, and the next game ${next.home ? "vs" : "at"} ${next.opp.full}` : ""}.`;
  const body = `
<article class="fighter-page team-page">
  ${crumbs()}
  <h1>${esc(full)}</h1>
  <div class="actions">${favButton(`nba:${slug}`)}${rest.length ? subscribeMenuHtml(calPath.team("nba", slug)) : ""}</div>
  <p class="record"><span>${NBA_SEASON} record</span> <strong>${esc(rec)}</strong>${seed ? ` <span class="small">· ${ordinal(seed)} in the ${esc(info.conference)} · Home ${row.hw}-${row.hl} · Road ${row.aw}-${row.al}</span>` : ""}</p>
  ${rest.length ? `<section class="event card-full"><h2 class="pad">Remaining Schedule (${rest.length})</h2><ul class="fights">${rest.map(line).join("")}</ul></section><p class="disclose">${DISCLOSURE_HTML}</p>` : ""}
  ${played.length ? `<section class="event card-full"><h2 class="pad">${NBA_SEASON} Results</h2><ul class="fights">${[...played].reverse().map(line).join("")}</ul></section>` : ""}
  <p class="small note">Regular season, NBA Cup, Play-In and playoffs. Times switch to the time zone picked at the top right. Source: ESPN.</p>
</article>`;
  const jsonLd = { "@context": "https://schema.org", "@type": "SportsTeam", name: full, sport: "Basketball", url: `${SITE}${nbaTeamHref(slug)}` };
  return layout({ title, description, canonical: `${SITE}${nbaTeamHref(slug)}`, body, jsonLd, active: "nba" });
}

function missingPage(what) {
  return layout({
    title: `NBA ${NBA_SEASON} | FullSlate`,
    description: `NBA ${NBA_SEASON} season.`,
    canonical: `${SITE}${NBA_PATH}`,
    body: `<article class="prose"><p class="crumbs"><a href="${NBA_PATH}">NBA Live Scores</a></p><h1>${esc(what)}</h1><p>We couldn't find that. Try the <a href="${seasonPath()}">${NBA_SEASON} Season</a> page.</p></article>`,
    active: "nba",
  });
}

// Paths for the sitemap.
export function nbaPaths(data) {
  if (!data) return [];
  const slugs = Object.values(data.teams ?? {}).map((tm) => tm.slug);
  return [seasonPath(), ...data.days.map((d) => dayPath(d.date)), ...slugs.map(nbaTeamHref)];
}

// Handles /nba/... paths other than the live page. Returns null for paths it
// doesn't own.
export async function nbaResponse(request, env, ctx, now = Date.now()) {
  const url = new URL(request.url);
  const m = url.pathname.match(/^\/nba\/(team\/[^/]+|\d{4}(?:-\d{2})?(?:\/\d{4}-\d{2}-\d{2})?)\/?$/);
  if (!m) return null;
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
  const rest = m[1];
  if (/^\d{4}$/.test(rest) && Number(rest) === Number(NBA_SEASON.slice(0, 4))) return Response.redirect(`${url.origin}${seasonPath()}`, 301);
  const data = await nbaSeason(env, url.origin);
  const today = etToday(now);
  if (rest.startsWith("team/")) {
    const raw = decodeURIComponent(rest.slice(5));
    const slug = teamSlug(raw);
    if (slug !== raw) return Response.redirect(`${url.origin}${nbaTeamHref(slug)}`, 301);
    const games = data ? nbaTeamGames(data, slug) : [];
    return games.length ? html(nbaTeamPage(data, slug, games, affiliateLinks(env))) : html(missingPage("Team not found"), 404);
  }
  const [season, ymd] = rest.split("/");
  if (season !== NBA_SEASON || !data) return html(missingPage(`${season} season not available`), 404);
  if (!ymd) return html(seasonPage(data, today));
  const day = data.days.find((d) => d.date === ymd);
  if (day) return html(dayPage(data, day, affiliateLinks(env), today));
  // A date with no games: send visitors to the next game day.
  const after = data.days.find((d) => d.date > ymd);
  return after ? Response.redirect(`${url.origin}${dayPath(after.date)}`, 302) : html(missingPage("No games on that date"), 404);
}
