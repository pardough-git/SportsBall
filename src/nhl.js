// NHL 2026-27 season pages: the season page with standings and every game
// day (/nhl/2026-27), one page per day (/nhl/2026-27/2026-12-05) and team
// pages (/nhl/team/<slug>). Data is static JSON in public/data/nhl/, rebuilt
// daily from ESPN by scripts/build-nhl.mjs, with today's and tomorrow's
// scores laid on top from the Worker's KV cache. Visitors never call ESPN.
// The live page (/nhl) is public/nhl.html, which reads /api/nhl.
// Built the same way as src/nba.js; the season file format is the same.
import { layout, esc, SITE, favButton } from "./pages.js";
import { affiliateLinks } from "./watch.js";
import { watchHtml, DISCLOSURE_HTML } from "../public/watch-links.js";
import { calPath, subscribeMenuHtml } from "../public/calendar.js";
import { kvKey, nextKey } from "./football.js";
import { teamSlug } from "../public/team-slug.js";
import { expandSeason, overlayLive, etToday } from "./nba.js";
import { NHL_DIVISIONS, NHL_TEAM_INFO, isNhlTeam } from "./nhl-teams.js";

export const NHL_SEASON = "2026-27";
export const NHL_PATH = "/nhl";
export const seasonPath = () => `${NHL_PATH}/${NHL_SEASON}`;
export const dayPath = (ymd) => `${seasonPath()}/${ymd}`;
export const nhlTeamHref = (slug) => `${NHL_PATH}/team/${slug}`;

const etTime = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });
const dLong = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric", year: "numeric" });
const dShort = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" });
const dMonth = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long", year: "numeric" });
const dChip = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short", day: "numeric" });
const asDate = (ymd) => new Date(`${ymd}T12:00:00Z`);

const TYPE_LABEL = { 3: "Playoffs" };

// Regular-season games between two NHL clubs (not the playoffs, preseason
// or the All-Star tournament).
export const countsInStandings = (g) => !g.seasonType && isNhlTeam(g.home.abbr) && isNhlTeam(g.away.abbr);

// "Final/OT", "Final/2OT" -> "ot"; "Final/SO" -> "so"; "Final" -> "".
export const extraTime = (detail) => (/\bSO\b/i.test(detail ?? "") ? "so" : /\d*OT\b/i.test(detail ?? "") ? "ot" : "");

async function loadSeason(env, origin) {
  if (!env.ASSETS) return null;
  const res = await env.ASSETS.fetch(new Request(`${origin}/data/nhl/nhl-${NHL_SEASON}.json`));
  if (!res.ok) return null;
  try {
    return expandSeason(await res.json());
  } catch {
    return null;
  }
}

export async function nhlSeason(env, origin) {
  const data = await loadSeason(env, origin);
  if (!data) return null;
  const liveGames = [];
  for (const key of [nextKey("nhl"), kvKey("nhl")]) {
    const c = await env.SCHEDULE?.get(key, "json").catch(() => null);
    liveGames.push(...(c?.games ?? []));
  }
  return overlayLive(data, liveGames);
}

// ---- standings ----

const rec3 = (w, l, o) => `${w}-${l}-${o}`;

// Standings from final scores, NHL style: 2 points for a win, 1 for an
// overtime or shootout loss. Ranked by points, then points percentage,
// regulation wins, regulation plus overtime wins, total wins and goal
// differential (the NHL's head-to-head step is skipped).
export function nhlTable(data) {
  const rows = {};
  for (const [abbr, info] of Object.entries(NHL_TEAM_INFO)) {
    const t = data.teams?.[abbr];
    if (t) rows[abbr] = { ...t, ...info, gp: 0, w: 0, l: 0, otl: 0, rw: 0, row: 0, hw: 0, hl: 0, ho: 0, aw: 0, al: 0, ao: 0, gf: 0, ga: 0, results: [] };
  }
  for (const d of data.days) {
    for (const g of d.games) {
      if (g.state !== "final" || !countsInStandings(g)) continue;
      const extra = extraTime(g.detail);
      for (const [me, opp, home] of [[g.home, g.away, true], [g.away, g.home, false]]) {
        const r = rows[me.abbr];
        if (!r) continue;
        const a = Number(me.score) || 0, b = Number(opp.score) || 0;
        const won = me.winner || (!opp.winner && a > b);
        const res = won ? "W" : extra ? "OT" : "L";
        r.gp++;
        r.gf += a; r.ga += b;
        if (won) {
          r.w++;
          if (!extra) r.rw++;
          if (extra !== "so") r.row++;
        } else if (extra) r.otl++;
        else r.l++;
        const k = home ? "h" : "a";
        r[k + (res === "W" ? "w" : res === "OT" ? "o" : "l")]++;
        r.results.push(res);
      }
    }
  }
  return Object.values(rows).map((r) => {
    const pts = 2 * r.w + r.otl;
    const last10 = r.results.slice(-10);
    let streak = "";
    const lastRes = r.results.at(-1);
    if (lastRes) {
      let n = 0;
      for (let i = r.results.length - 1; i >= 0 && r.results[i] === lastRes; i--) n++;
      streak = `${lastRes}${n}`;
    }
    const count = (x) => last10.filter((y) => y === x).length;
    return { ...r, pts, ppct: r.gp ? pts / (2 * r.gp) : 0, diff: r.gf - r.ga, l10: rec3(count("W"), count("L"), count("OT")), streak };
  });
}

const rank = (x, y) =>
  y.pts - x.pts || y.ppct - x.ppct || y.rw - x.rw || y.row - x.row || y.w - x.w || y.diff - x.diff || x.name.localeCompare(y.name);

// Per conference, the playoff picture: the top three in each division, then
// the wild card race (the best two of the rest make the playoffs).
export function nhlStandings(data) {
  const all = nhlTable(data);
  return Object.entries(NHL_DIVISIONS).map(([conference, divs]) => {
    const divisions = Object.keys(divs).map((division) => ({
      division,
      teams: all.filter((r) => r.division === division).sort(rank),
    }));
    const leaders = new Set(divisions.flatMap((d) => d.teams.slice(0, 3).map((r) => r.abbr)));
    const wildcard = all.filter((r) => r.conference === conference && !leaders.has(r.abbr)).sort(rank);
    const ranked = all.filter((r) => r.conference === conference).sort(rank);
    return { conference, divisions, wildcard, ranked };
  });
}

const fmtPct = (p) => p.toFixed(3).replace(/^0/, "");

function tableHtml(title, teams, { cutAfter = 0, startAt = 1 } = {}) {
  return `<section class="standings nba-standings"><h3>${esc(title)}</h3><table><thead><tr><th scope="col">Team</th><th scope="col">GP</th><th scope="col">W-L-OT</th><th scope="col">PTS</th><th scope="col" class="wide">P%</th><th scope="col" class="wide">RW</th><th scope="col" class="wide">Diff</th><th scope="col">L10</th><th scope="col">Strk</th></tr></thead><tbody>${teams
    .map((r, i) => `<tr class="${cutAfter && i === cutAfter - 1 ? "cut-playoff" : ""}"><td><span class="seed">${i + startAt}</span><a class="tlink" href="${nhlTeamHref(r.slug)}">${esc(r.name)}</a></td><td>${r.gp}</td><td>${rec3(r.w, r.l, r.otl)}</td><td><strong>${r.pts}</strong></td><td class="wide">${fmtPct(r.ppct)}</td><td class="wide">${r.rw}</td><td class="wide ${r.diff > 0 ? "pos" : r.diff < 0 ? "neg" : ""}">${r.diff > 0 ? "+" : ""}${r.diff}</td><td>${r.l10}</td><td class="${r.streak.startsWith("W") ? "pos" : r.streak ? "neg" : ""}">${r.streak || "–"}</td></tr>`)
    .join("")}</tbody></table></section>`;
}

function standingsHtml(data) {
  const confs = nhlStandings(data)
    .map(({ conference, divisions, wildcard }) => `<div class="nhl-conf"><h3 class="conf-head">${esc(conference)}ern Conference</h3>${divisions
      .map((d) => tableHtml(d.division, d.teams.slice(0, 3)))
      .join("")}${tableHtml("Wild Card", wildcard, { cutAfter: 2 })}</div>`)
    .join("");
  return `<h2 id="standings">${NHL_SEASON} Standings</h2><div class="standings-grid nba-grid">${confs}</div><p class="small note">The top three teams in each division make the playoffs, plus two wild cards per conference (line under the second wild card). Wins are worth 2 points and overtime or shootout losses 1. Ties are broken by points percentage, regulation wins, regulation plus overtime wins, total wins, then goal differential (simplified from the NHL's tiebreakers).</p>`;
}

// ---- shared bits ----

const t = (iso, tbd) =>
  tbd ? "TBD" : `<time datetime="${esc(iso)}" data-local="time">${esc(etTime.format(new Date(iso)))} ET</time>`;

function teamLink(team) {
  if (!team.slug) return esc(team.name || "TBD");
  return `<a class="tlink" href="${nhlTeamHref(team.slug)}">${esc(team.name)}</a>`;
}

// National TV goes first; games on local TV only also get ESPN+, which
// streams out-of-market NHL games in the US.
export const nhlWatchHtml = (tv, aff = {}) => watchHtml(tv, aff, { fallback: "espn" });

function gameRow(g, aff = {}) {
  const fin = g.state === "final";
  const side = (team) => `<div class="team${fin ? (team.winner ? " won" : " lost") : ""}"><span class="tname">${teamLink(team)}</span>${g.state !== "upcoming" && g.state !== "cancelled" ? `<span class="score">${esc(team.score)}</span>` : ""}</div>`;
  const status = g.state === "upcoming" ? t(g.startsAt, g.timeTbd) : g.state === "live" ? esc(g.detail || "Live") : esc(g.detail || "Final");
  const showWatch = g.state !== "final" && g.state !== "cancelled";
  const label = TYPE_LABEL[g.seasonType];
  const meta = [label && !(g.note ?? "").includes(label) ? label : "", g.note ? esc(g.note) : "", showWatch ? nhlWatchHtml(g.tv, aff) : ""].filter(Boolean).join(" · ");
  return `<article class="game ${esc(g.state)}"><div class="teams">${side(g.away)}${side(g.home)}</div><div class="gstatus">${status}</div>${meta ? `<div class="gmeta">${meta}</div>` : ""}</article>`;
}

const crumbs = () =>
  `<p class="crumbs"><a href="${NHL_PATH}">NHL Live Scores</a> · <a href="${seasonPath()}">${NHL_SEASON} Season</a> · <a href="${seasonPath()}#standings">Standings</a></p>`;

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
  const title = `NHL Games ${long}: Scores, Schedule & TV | FullSlate`;
  const description = `All ${games.length} NHL game${games.length === 1 ? "" : "s"} on ${long}${done ? ", with final scores" : ", with puck drop times and TV channels"}.`;
  const body = `
<article class="season-page">
  ${crumbs()}
  <h1>NHL Games: ${esc(long)}</h1>
  <nav class="weeks" aria-label="Game days">${prev ? `<a class="wk" href="${dayPath(prev.date)}" aria-label="Previous game day">←</a>` : ""}${chips}${next ? `<a class="wk" href="${dayPath(next.date)}" aria-label="Next game day">→</a>` : ""}</nav>
  <div data-et-day>${games.map((g) => gameRow(g, aff)).join("")}</div>
  <p class="small note">Dates are Eastern. Times switch to the time zone picked at the top right. Tap a team for its full ${NHL_SEASON} schedule. <a href="${seasonPath()}#schedule">Every Game Day →</a> Source: ESPN.</p>
  ${games.some((g) => g.state !== "final" && g.state !== "cancelled") ? `<p class="disclose">${DISCLOSURE_HTML}</p>` : ""}
</article>`;
  return layout({ title, description, canonical: `${SITE}${dayPath(day.date)}`, body, active: "nhl" });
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
        const special = d.games.some((g) => g.seasonType) ? TYPE_LABEL[d.games.find((g) => g.seasonType).seasonType] ?? "" : /classic|stadium|global series/i.test(d.games.map((g) => g.note).join(" ")) ? "Special Event" : "";
        return `<a class="${cls}" href="${dayPath(d.date)}"><span class="dd">${esc(dShort.format(asDate(d.date)).replace(/, /, " · "))}</span><span class="dn">${d.games.length} game${d.games.length === 1 ? "" : "s"}${special ? ` · ${esc(special)}` : ""}</span></a>`;
      })
      .join("")}</div></section>`)
    .join("");
  const teamsList = Object.entries(NHL_DIVISIONS)
    .map(([conf, divs]) => `<section class="standings"><h3>${esc(conf)}</h3>${Object.entries(divs)
      .map(([div, abbrs]) => `<p class="small"><strong>${esc(div)}:</strong> ${abbrs.map((a) => data.teams[a]).filter(Boolean).map((tm) => `<a class="tlink" href="${nhlTeamHref(tm.slug)}">${esc(tm.name)}</a>`).join(" · ")}</p>`)
      .join("")}</section>`)
    .join("");
  const finals = data.days.reduce((n, d) => n + d.games.filter((g) => g.state === "final").length, 0);
  const total = data.days.reduce((n, d) => n + d.games.length, 0);
  const title = `NHL ${NHL_SEASON} Schedule, Scores & Standings | FullSlate`;
  const description = `The full NHL ${NHL_SEASON} season: every game day's schedule and final scores (${finals} of ${total} games played), standings with the wild card race and all 32 team schedules.`;
  const body = `
<article class="season-page">
  <p class="crumbs"><a href="${NHL_PATH}">NHL Live Scores</a> · <a href="#standings">Standings</a> · <a href="#schedule">Schedule</a> · <a href="#teams">Teams</a></p>
  <h1>NHL ${NHL_SEASON} Season</h1>
  ${cur ? `<p class="seasonbar"><strong><a href="${dayPath(cur.date)}">${cur.date === today ? "Today's Games" : `Next Game Day: ${esc(dShort.format(asDate(cur.date)))}`} →</a></strong></p>` : ""}
  ${standingsHtml(data)}
  <h2 id="schedule">Every Game Day</h2>
  ${cal}
  <h2 id="teams">Teams</h2>
  <div class="standings-grid">${teamsList}</div>
  <p class="small note">Regular season (84 games per team) and playoffs. Playoff games appear once they are scheduled. Source: ESPN.</p>
</article>`;
  return layout({ title, description, canonical: `${SITE}${seasonPath()}`, body, active: "nhl" });
}

export function nhlTeamGames(data, slug) {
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

export function nhlTeamPage(data, slug, games, aff = {}) {
  const me = games[0].me;
  const full = me.full;
  const info = NHL_TEAM_INFO[me.abbr];
  const st = nhlStandings(data).find((c) => c.ranked.some((r) => r.slug === slug));
  const div = st?.divisions.find((d) => d.teams.some((r) => r.slug === slug));
  const divPlace = div ? div.teams.findIndex((r) => r.slug === slug) + 1 : 0;
  const row = st?.ranked.find((r) => r.slug === slug);
  const rec = row ? rec3(row.w, row.l, row.otl) : "0-0-0";
  const played = games.filter((g) => g.state === "final");
  const rest = games.filter((g) => g.state !== "final");
  const line = (g) => {
    const extra = extraTime(g.detail);
    const res = g.state === "final" ? (g.me.winner ? "W" : extra ? "OTL" : "L") : "";
    const score = g.state === "final" ? `${esc(g.me.score)}-${esc(g.opp.score)}${extra ? ` · ${esc(String(g.detail).replace(/^Final\/?/, ""))}` : ""}` : g.state === "live" ? `${esc(g.me.score)}-${esc(g.opp.score)} · ${esc(g.detail)}` : g.state === "cancelled" ? esc(g.detail || "Postponed") : t(g.startsAt, g.timeTbd);
    const day = `<a href="${dayPath(g.date)}"><time datetime="${esc(g.startsAt)}" data-local="day">${esc(dShort.format(asDate(g.date)))}</time></a>`;
    const meta = [day, TYPE_LABEL[g.seasonType] ?? "", esc(g.note ?? "")].filter(Boolean);
    if (g.state === "upcoming" || g.state === "live") meta.push(nhlWatchHtml(g.tv, aff));
    const cls = res === "W" ? "w" : res ? "l" : "nc";
    return `<li class="fight res-${cls}"><span class="res">${res || (g.state === "live" ? "LIVE" : "–")}</span><div class="fight-body"><div class="opp">${g.home ? "vs" : "@"} ${teamLink(g.opp)}</div><div class="how">${score}</div><div class="meta">${meta.filter(Boolean).join(" · ")}</div></div></li>`;
  };
  const next = rest.find((g) => g.state !== "cancelled");
  const pts = row?.pts ?? 0;
  const place = divPlace ? `${ordinal(divPlace)} in the ${info.division}` : "";
  const title = `${full} ${NHL_SEASON} Schedule, Scores & Record (${rec}) | FullSlate`;
  const description = `${full} ${NHL_SEASON} season: ${rec} record, ${pts} points${place ? `, ${place}` : ""}, every game result with scores${next ? `, and the next game ${next.home ? "vs" : "at"} ${next.opp.full}` : ""}.`;
  const body = `
<article class="fighter-page team-page">
  ${crumbs()}
  <h1>${esc(full)}</h1>
  <div class="actions">${favButton(`nhl:${slug}`)}${rest.length ? subscribeMenuHtml(calPath.team("nhl", slug)) : ""}</div>
  <p class="record"><span>${NHL_SEASON} record</span> <strong>${esc(rec)}</strong> <span class="small">· ${pts} pts${place ? ` · ${esc(place)}` : ""}${row ? ` · Home ${rec3(row.hw, row.hl, row.ho)} · Road ${rec3(row.aw, row.al, row.ao)}` : ""}</span></p>
  ${rest.length ? `<section class="event card-full"><h2 class="pad">Remaining Schedule (${rest.length})</h2><ul class="fights">${rest.map(line).join("")}</ul></section><p class="disclose">${DISCLOSURE_HTML}</p>` : ""}
  ${played.length ? `<section class="event card-full"><h2 class="pad">${NHL_SEASON} Results</h2><ul class="fights">${[...played].reverse().map(line).join("")}</ul></section>` : ""}
  <p class="small note">Regular season and playoffs. OTL is an overtime or shootout loss (worth 1 point). Times switch to the time zone picked at the top right. Source: ESPN.</p>
</article>`;
  const jsonLd = { "@context": "https://schema.org", "@type": "SportsTeam", name: full, sport: "Ice Hockey", url: `${SITE}${nhlTeamHref(slug)}` };
  return layout({ title, description, canonical: `${SITE}${nhlTeamHref(slug)}`, body, jsonLd, active: "nhl" });
}

function missingPage(what) {
  return layout({
    title: `NHL ${NHL_SEASON} | FullSlate`,
    description: `NHL ${NHL_SEASON} season.`,
    canonical: `${SITE}${NHL_PATH}`,
    body: `<article class="prose"><p class="crumbs"><a href="${NHL_PATH}">NHL Live Scores</a></p><h1>${esc(what)}</h1><p>We couldn't find that. Try the <a href="${seasonPath()}">${NHL_SEASON} Season</a> page.</p></article>`,
    active: "nhl",
  });
}

// Paths for the sitemap.
export function nhlPaths(data) {
  if (!data) return [];
  const slugs = Object.values(data.teams ?? {}).map((tm) => tm.slug);
  return [seasonPath(), ...data.days.map((d) => dayPath(d.date)), ...slugs.map(nhlTeamHref)];
}

// Handles /nhl/... paths other than the live page. Returns null for paths it
// doesn't own.
export async function nhlResponse(request, env, ctx, now = Date.now()) {
  const url = new URL(request.url);
  const m = url.pathname.match(/^\/nhl\/(team\/[^/]+|\d{4}(?:-\d{2})?(?:\/\d{4}-\d{2}-\d{2})?)\/?$/);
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
  if (/^\d{4}$/.test(rest) && Number(rest) === Number(NHL_SEASON.slice(0, 4))) return Response.redirect(`${url.origin}${seasonPath()}`, 301);
  const data = await nhlSeason(env, url.origin);
  const today = etToday(now);
  if (rest.startsWith("team/")) {
    const raw = decodeURIComponent(rest.slice(5));
    const slug = teamSlug(raw);
    if (slug !== raw) return Response.redirect(`${url.origin}${nhlTeamHref(slug)}`, 301);
    const games = data ? nhlTeamGames(data, slug) : [];
    return games.length ? html(nhlTeamPage(data, slug, games, affiliateLinks(env))) : html(missingPage("Team not found"), 404);
  }
  const [season, ymd] = rest.split("/");
  if (season !== NHL_SEASON || !data) return html(missingPage(`${season} season not available`), 404);
  if (!ymd) return html(seasonPage(data, today));
  const day = data.days.find((d) => d.date === ymd);
  if (day) return html(dayPage(data, day, affiliateLinks(env), today));
  const after = data.days.find((d) => d.date > ymd);
  return after ? Response.redirect(`${url.origin}${dayPath(after.date)}`, 302) : html(missingPage("No games on that date"), 404);
}
