// 2026 season history for the NFL and college football: week-by-week results
// pages (/nfl/2026, /nfl/2026/week-14) and team pages (/nfl/team/<slug>).
// Data is static JSON in public/data/football/, rebuilt daily from ESPN by
// scripts/build-football.mjs, with the live week's scores laid on top from
// the Worker's KV cache. Visitors never call ESPN.
import { layout, esc, SITE, favButton } from "./pages.js";
import { affiliateLinks } from "./watch.js";
import { watchHtml, DISCLOSURE_HTML } from "../public/watch-links.js";
import { calPath, subscribeMenuHtml } from "../public/calendar.js";
import { kvKey, nextKey } from "./football.js";
import { teamSlug, LEAGUE_PATH } from "../public/team-slug.js";

export const SEASON = 2026;
const NAME = { nfl: "NFL", cfb: "College Football" };
const NFL_POST = ["", "Wild Card", "Divisional Round", "Conference Championships", "Pro Bowl", "Super Bowl"];

const etDay = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric" });
const etLong = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "long", month: "short", day: "numeric" });
const etTime = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });
const etKey = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" });

// NFL divisions (2026). ESPN's scoreboard doesn't carry them.
export const NFL_DIVISIONS = {
  "AFC East": ["buffalo-bills", "miami-dolphins", "new-england-patriots", "new-york-jets"],
  "AFC North": ["baltimore-ravens", "cincinnati-bengals", "cleveland-browns", "pittsburgh-steelers"],
  "AFC South": ["houston-texans", "indianapolis-colts", "jacksonville-jaguars", "tennessee-titans"],
  "AFC West": ["denver-broncos", "kansas-city-chiefs", "las-vegas-raiders", "los-angeles-chargers"],
  "NFC East": ["dallas-cowboys", "new-york-giants", "philadelphia-eagles", "washington-commanders"],
  "NFC North": ["chicago-bears", "detroit-lions", "green-bay-packers", "minnesota-vikings"],
  "NFC South": ["atlanta-falcons", "carolina-panthers", "new-orleans-saints", "tampa-bay-buccaneers"],
  "NFC West": ["arizona-cardinals", "los-angeles-rams", "san-francisco-49ers", "seattle-seahawks"],
};

// Regular-season standings from final scores. Sorted by win percentage
// (ties count half), then division record, then point differential: a
// simplification of the NFL's full tiebreakers.
export function nflStandings(data) {
  const divOf = {};
  for (const [d, teams] of Object.entries(NFL_DIVISIONS)) for (const t of teams) divOf[t] = d;
  const rows = {};
  const row = (team) => (rows[team.slug] ??= { slug: team.slug, name: team.name, full: team.full, w: 0, l: 0, t: 0, dw: 0, dl: 0, dt: 0, pf: 0, pa: 0 });
  for (const w of data.weeks) {
    if (w.seasonType !== 2) continue;
    for (const g of w.games) {
      for (const t of [g.home, g.away]) if (divOf[t.slug]) row(t);
      if (g.state !== "final") continue;
      const sameDiv = divOf[g.home.slug] && divOf[g.home.slug] === divOf[g.away.slug];
      for (const [me, opp] of [[g.home, g.away], [g.away, g.home]]) {
        if (!divOf[me.slug]) continue;
        const r = row(me);
        const a = Number(me.score) || 0, b = Number(opp.score) || 0;
        r.pf += a; r.pa += b;
        const k = a > b ? "w" : a < b ? "l" : "t";
        r[k]++;
        if (sameDiv) r[`d${k}`]++;
      }
    }
  }
  const pct = (w, l, t) => (w + l + t ? (w + t / 2) / (w + l + t) : 0);
  return Object.entries(NFL_DIVISIONS).map(([division, teams]) => ({
    division,
    teams: teams
      .map((slug) => rows[slug])
      .filter(Boolean)
      .map((r) => ({ ...r, pct: pct(r.w, r.l, r.t), dpct: pct(r.dw, r.dl, r.dt) }))
      .sort((x, y) => y.pct - x.pct || y.dpct - x.dpct || (y.pf - y.pa) - (x.pf - x.pa) || x.name.localeCompare(y.name)),
  }));
}

function standingsHtml(league, data) {
  if (league !== "nfl") return "";
  const fmtPct = (p) => p.toFixed(3).replace(/^0/, "");
  const rec = (w, l, t) => `${w}-${l}${t ? `-${t}` : ""}`;
  const divs = nflStandings(data)
    .map(({ division, teams }) => `<section class="standings"><h3>${esc(division)}</h3><table><thead><tr><th scope="col">Team</th><th scope="col">W-L${teams.some((r) => r.t) ? "-T" : ""}</th><th scope="col">Pct</th><th scope="col">Div</th><th scope="col">Diff</th></tr></thead><tbody>${teams
      .map((r) => {
        const diff = r.pf - r.pa;
        return `<tr><td><a class="tlink" href="${teamHref(league, r.slug)}">${esc(r.name)}</a></td><td>${rec(r.w, r.l, r.t)}</td><td>${fmtPct(r.pct)}</td><td>${rec(r.dw, r.dl, r.dt)}</td><td class="${diff > 0 ? "pos" : diff < 0 ? "neg" : ""}">${diff > 0 ? "+" : ""}${diff}</td></tr>`;
      })
      .join("")}</tbody></table></section>`)
    .join("");
  return `<h2 id="standings">${SEASON} Division Standings</h2><div class="standings-grid">${divs}</div><p class="small note">Regular season. Ties in the table are broken by division record, then point differential (simplified from the NFL's full tiebreakers).</p>`;
}

export function weekLabel(league, st, wk) {
  if (st === 3) return league === "nfl" ? NFL_POST[wk] || `Postseason week ${wk}` : "Bowls & Playoff";
  if (st === 1) return `Preseason week ${wk}`;
  return `Week ${wk}`;
}
export const weekSlug = (st, wk) => (st === 3 ? `postseason-${wk}` : st === 1 ? `preseason-${wk}` : `week-${wk}`);
const seasonPath = (league) => `${LEAGUE_PATH[league]}/${SEASON}`;
export const weekPath = (league, st, wk) => `${seasonPath(league)}/${weekSlug(st, wk)}`;
export const teamHref = (league, slug) => `${LEAGUE_PATH[league]}/team/${slug}`;

export async function loadSeason(env, origin, league) {
  if (!env.ASSETS) return null;
  const res = await env.ASSETS.fetch(new Request(`${origin}/data/football/${league}-${SEASON}.json`));
  if (!res.ok) return null;
  try {
    return await res.json();
  } catch {
    return null;
  }
}

// Lays the live KV copy (this week and next) over the daily file, by game id.
export async function mergedSeason(env, origin, league) {
  const data = await loadSeason(env, origin, league);
  if (!data?.weeks) return null;
  const live = new Map();
  for (const key of [nextKey(league), kvKey(league)]) {
    const c = await env.SCHEDULE?.get(key, "json");
    for (const g of c?.games ?? []) live.set(g.id, g);
  }
  if (live.size) {
    for (const w of data.weeks) {
      w.games = w.games.map((g) => {
        const l = live.get(g.id);
        if (!l) return g;
        const side = (t, lt) => ({ ...t, score: lt.score, winner: lt.winner, rank: lt.rank ?? t.rank });
        return { ...g, startsAt: l.startsAt, state: l.state, detail: l.detail, tv: l.tv || g.tv, home: side(g.home, l.home), away: side(g.away, l.away) };
      });
    }
  }
  return data;
}

const t = (iso, tbd) =>
  tbd ? "TBD" : `<time datetime="${esc(iso)}" data-local="time">${esc(etTime.format(new Date(iso)))} ET</time>`;

function teamLink(league, team, cls = "tlink") {
  if (!team.slug || team.slug === "tbd") return esc(team.name || "TBD");
  const rank = team.rank ? `<span class="rank">${team.rank}</span>` : "";
  return `<a class="${cls}" href="${teamHref(league, team.slug || teamSlug(team.full))}">${rank}${esc(team.name)}</a>`;
}

function gameRow(league, g, aff = {}) {
  const fin = g.state === "final";
  const side = (team) => `<div class="team${fin ? (team.winner ? " won" : " lost") : ""}"><span class="tname">${teamLink(league, team)}</span>${g.state !== "upcoming" ? `<span class="score">${esc(team.score)}</span>` : ""}</div>`;
  const status = g.state === "upcoming" ? t(g.startsAt, g.timeTbd) : g.state === "live" ? esc(g.detail || "Live") : esc(g.detail || "Final");
  const showWatch = g.state !== "final" && g.state !== "cancelled";
  const meta = [g.note ? esc(g.note) : "", showWatch ? watchHtml(g.tv, aff) : ""].filter(Boolean).join(" · ");
  return `<article class="game ${esc(g.state)}"><div class="teams">${side(g.away)}${side(g.home)}</div><div class="gstatus">${status}</div>${meta ? `<div class="gmeta">${meta}</div>` : ""}</article>`;
}

function weekNav(league, data, cur) {
  const chips = data.weeks
    .map((w) => {
      const on = w.seasonType === cur?.seasonType && w.week === cur?.week;
      const label = w.seasonType === 2 ? String(w.week) : weekLabel(league, w.seasonType, w.week);
      return `<a class="wk${on ? " on" : ""}" href="${weekPath(league, w.seasonType, w.week)}"${on ? ' aria-current="page"' : ""}>${esc(label)}</a>`;
    })
    .join("");
  return `<nav class="weeks" aria-label="Weeks">${chips}</nav>`;
}

// The week to open /nfl/2026 on: the first week with games not yet final,
// or the last week once the season is over.
export function currentWeek(data) {
  return data.weeks.find((w) => w.games.some((g) => g.state !== "final" && g.state !== "cancelled")) ?? data.weeks.at(-1);
}

export function weekPage(league, data, w, aff = {}) {
  const label = weekLabel(league, w.seasonType, w.week);
  const days = [];
  for (const g of [...w.games].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))) {
    const k = etKey.format(new Date(g.startsAt));
    if (days.at(-1)?.k !== k) days.push({ k, label: etLong.format(new Date(g.startsAt)), games: [] });
    days.at(-1).games.push(g);
  }
  const done = w.games.filter((g) => g.state === "final").length;
  const title = `${NAME[league]} ${SEASON} ${label} Scores & Schedule | FullSlate`;
  const description = `Every ${NAME[league]} ${label} game of the ${SEASON} season${done ? ` with final scores` : ""}, kickoff times and TV channels.`;
  const body = `
<article class="season-page">
  <p class="crumbs"><a href="${LEAGUE_PATH[league]}">${esc(NAME[league])} Live Scores</a> · <a href="${seasonPath(league)}">${SEASON} Season</a>${league === "nfl" ? ` · <a href="#standings">Division Standings</a>` : ""}</p>
  <h1>${esc(NAME[league])} ${SEASON}: ${esc(label)}</h1>
  ${weekNav(league, data, w)}
  <div data-et-day>${days.map((d) => `<h3 class="day">${esc(d.label)}</h3>${d.games.map((g) => gameRow(league, g, aff)).join("")}`).join("")}</div>
  <p class="small note">Days are Eastern. Times switch to the time zone picked at the top right. Tap a team for its full ${SEASON} schedule and results. Source: ESPN.</p>
  ${w.games.some((g) => g.state !== "final" && g.state !== "cancelled") ? `<p class="disclose">${DISCLOSURE_HTML}</p>` : ""}
  ${standingsHtml(league, data)}
</article>`;
  return layout({ title, description, canonical: `${SITE}${weekPath(league, w.seasonType, w.week)}`, body, active: league });
}

export function teamGames(data, slug) {
  const out = [];
  for (const w of data.weeks) {
    for (const g of w.games) {
      const home = g.home.slug === slug, away = g.away.slug === slug;
      if (!home && !away) continue;
      const me = home ? g.home : g.away, opp = home ? g.away : g.home;
      out.push({ ...g, seasonType: w.seasonType, week: w.week, home, me, opp });
    }
  }
  return out.sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
}

export function teamRecord(games) {
  const r = { w: 0, l: 0, t: 0 };
  for (const g of games) {
    if (g.state !== "final") continue;
    if (g.me.winner) r.w++;
    else if (g.opp.winner) r.l++;
    else if (g.me.score !== "" && g.me.score === g.opp.score) r.t++;
  }
  return r;
}
const recText = (r) => `${r.w}-${r.l}${r.t ? `-${r.t}` : ""}`;

export function teamPage(league, slug, games, aff = {}) {
  const me = games.at(-1)?.me ?? games[0].me;
  const full = me.full;
  const rec = teamRecord(games);
  const played = games.filter((g) => g.state === "final");
  const rest = games.filter((g) => g.state !== "final");
  const row = (g) => {
    const res = g.state === "final" ? (g.me.winner ? "W" : g.opp.winner ? "L" : "T") : "";
    const where = g.home ? (g.neutral ? "vs" : "vs") : "@";
    const score = g.state === "final" ? `${esc(g.me.score)}-${esc(g.opp.score)}` : g.state === "live" ? `${esc(g.me.score)}-${esc(g.opp.score)} · ${esc(g.detail)}` : t(g.startsAt, g.timeTbd);
    const day = `<time datetime="${esc(g.startsAt)}" data-local="day">${esc(etDay.format(new Date(g.startsAt)))}</time>`;
    const meta = [esc(weekLabel(league, g.seasonType, g.week)), day, esc(g.note)].filter(Boolean);
    if (g.state === "upcoming" || g.state === "live") meta.push(watchHtml(g.tv, aff));
    return `<li class="fight res-${res ? res.toLowerCase() : "nc"}"><span class="res">${res || (g.state === "live" ? "LIVE" : "–")}</span><div class="fight-body"><div class="opp">${where} ${teamLink(league, g.opp)}</div><div class="how">${score}</div><div class="meta">${meta.filter(Boolean).join(" · ")}</div></div></li>`;
  };
  const next = rest[0];
  const title = `${full} ${SEASON} Schedule, Scores & Record (${recText(rec)}) | FullSlate`;
  const description = `${full} ${SEASON} season: ${recText(rec)} record, every game result with scores${next ? `, and the next game ${next.home ? "vs" : "at"} ${next.opp.full}` : ""}.`;
  const body = `
<article class="fighter-page team-page">
  <p class="crumbs"><a href="${LEAGUE_PATH[league]}">${esc(NAME[league])} Live Scores</a> · <a href="${seasonPath(league)}">${SEASON} Season</a>${league === "nfl" ? ` · <a href="${seasonPath(league)}#standings">Division Standings</a>` : ""}</p>
  <h1>${esc(full)}</h1>
  <div class="actions">${favButton(`${league}:${slug}`)}${rest.length ? subscribeMenuHtml(calPath.team(league, slug)) : ""}</div>
  <p class="record"><span>${SEASON} record</span> <strong>${esc(recText(rec))}</strong>${me.rank ? ` <span class="small">· No. ${me.rank} in the AP Top 25</span>` : ""}</p>
  ${rest.length ? `<section class="event card-full"><h2 class="pad">Remaining Schedule</h2><ul class="fights">${rest.map(row).join("")}</ul></section><p class="disclose">${DISCLOSURE_HTML}</p>` : ""}
  ${played.length ? `<section class="event card-full"><h2 class="pad">${SEASON} Results</h2><ul class="fights">${[...played].reverse().map(row).join("")}</ul></section>` : ""}
  <p class="small note">Regular season and postseason. Times switch to the time zone picked at the top right. Source: ESPN.</p>
</article>`;
  const jsonLd = { "@context": "https://schema.org", "@type": "SportsTeam", name: full, sport: "American football", url: `${SITE}${teamHref(league, slug)}` };
  return layout({ title, description, canonical: `${SITE}${teamHref(league, slug)}`, body, jsonLd, active: league });
}

function missingPage(league, what) {
  return layout({
    title: `${NAME[league]} ${SEASON} | FullSlate`,
    description: `${NAME[league]} ${SEASON} season.`,
    canonical: `${SITE}${LEAGUE_PATH[league]}`,
    body: `<article class="prose"><p class="crumbs"><a href="${LEAGUE_PATH[league]}">${esc(NAME[league])} Live Scores</a></p><h1>${esc(what)}</h1><p>We couldn't find that. Try the <a href="${seasonPath(league)}">${SEASON} Season</a> page.</p></article>`,
    active: league,
  });
}

export function seasonSlugs(data) {
  const s = new Set();
  for (const w of data?.weeks ?? []) for (const g of w.games) { s.add(g.home.slug); s.add(g.away.slug); }
  s.delete("");
  s.delete("tbd");
  return [...s];
}

// Handles /nfl/... and /college-football/... paths other than the live page.
// Returns null for paths it doesn't own.
export async function seasonResponse(request, env, ctx) {
  const url = new URL(request.url);
  const m = url.pathname.match(/^\/(nfl|college-football)\/(team\/[^/]+|\d{4}(?:\/(?:week|postseason|preseason)-\d+)?)\/?$/);
  if (!m) return null;
  const league = m[1] === "nfl" ? "nfl" : "cfb";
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
  const data = await mergedSeason(env, url.origin, league);
  const rest = m[2];
  if (rest.startsWith("team/")) {
    const raw = decodeURIComponent(rest.slice(5));
    const slug = teamSlug(raw);
    if (slug !== raw) return Response.redirect(`${url.origin}${teamHref(league, slug)}`, 301);
    const games = data ? teamGames(data, slug) : [];
    return games.length ? html(teamPage(league, slug, games, affiliateLinks(env))) : html(missingPage(league, "Team not found"), 404);
  }
  const [year, wk] = rest.split("/");
  if (Number(year) !== SEASON || !data) return html(missingPage(league, `${year} season not available`), 404);
  let w = currentWeek(data);
  if (wk) {
    const [kind, n] = wk.split("-");
    const st = kind === "postseason" ? 3 : kind === "preseason" ? 1 : 2;
    w = data.weeks.find((x) => x.seasonType === st && x.week === Number(n));
  }
  return w ? html(weekPage(league, data, w, affiliateLinks(env))) : html(missingPage(league, "Week not found"), 404);
}

// Games still to come after this week, from the daily season file, for when
// the live feed's week is over (e.g. after conference championships, the
// Army-Navy game and every bowl and playoff game). Within the next 60 days.
export function upcomingFromSeason(data, league, current = [], now = Date.now()) {
  const have = new Set(current.map((g) => g.id));
  const games = [];
  let st = null, wk = null, post = false;
  for (const w of data?.weeks ?? []) {
    for (const g of w.games) {
      const t = Date.parse(g.startsAt);
      if (have.has(g.id) || g.state === "final" || !(t > now - 4 * 3600e3) || t > now + 60 * 864e5) continue;
      if (st == null) { st = w.seasonType; wk = w.week; }
      if (w.seasonType === 3) post = true;
      games.push({ ...g, state: g.state === "live" ? "live" : g.state === "cancelled" ? "cancelled" : "upcoming" });
    }
  }
  if (!games.length) return null;
  games.sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  const label = league === "cfb" && post ? "Bowl Season" : null;
  return { week: wk, seasonType: st, label, games };
}
