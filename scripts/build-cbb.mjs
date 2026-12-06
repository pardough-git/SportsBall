// Builds the 2026-27 men's college basketball (NCAA Division I) season files
// used by the college basketball season, day, conference and team pages:
//   public/data/cbb/2026-27/season.json        teams, conferences with
//                                              standings, polls, game counts per day
//   public/data/cbb/2026-27/days/<date>.json   every D-I game that day
//   public/data/cbb/2026-27/teams/<slug>.json  one team's whole season
// About 5,800 games is too much for one file (the Worker would parse it on
// every page view, past the free plan's CPU limit), so pages load only the
// small pieces they need.
//
// One ESPN scoreboard call per day (groups=50, every D-I game) from November
// to the national championship, plus the standings (conference membership)
// and rankings feeds. Days more than 3 days old whose games are all final are
// reused from the last build, so a daily run makes about 130 calls early in
// the season and a handful by March; CBB_FULL=1 refetches every day.
// Run daily by .github/workflows/cbb-data.yml. Live scores still come from
// the Worker's KV cache; this is history plus the remaining schedule.
import fs from "node:fs";
import path from "node:path";
import { HOSTS, normalizeScoreboard, addDays } from "../src/football.js";
import { teamSlug } from "../public/team-slug.js";
import { computeStandings } from "../src/cbb-standings.js";

const SEASON = process.env.CBB_SEASON ?? "2026-27";
const Y1 = Number(SEASON.slice(0, 4));
const START = process.env.CBB_START ?? `${Y1}-11-01`;
const END = process.env.CBB_END ?? `${Y1 + 1}-04-10`;
const FULL = process.env.CBB_FULL === "1";
// Sanity floors (lowered only to test the builder with a fake feed).
const MIN_TEAMS = Number(process.env.CBB_MIN_TEAMS ?? 330);
const MIN_GAMES = Number(process.env.CBB_MIN_GAMES ?? 3000);
const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), "..", "public", "data", "cbb", SEASON);
const BASE = "/apis/site/v2/sports/basketball/mens-college-basketball";
const etYmd = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" });
const TODAY = etYmd.format(new Date());

async function getJson(url) {
  let last;
  for (const host of HOSTS) {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await fetch(host + url, { headers: { Accept: "application/json" } });
        if (res.ok) return await res.json();
        last = `${res.status}`;
        if (res.status < 500) break;
      } catch (e) {
        last = e.message;
      }
      await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
    }
  }
  throw new Error(`${url}: ${last}`);
}

// Conferences and their teams, from ESPN's standings feed. Only teams listed
// here count as Division I (opponents from other divisions get no team page).
async function getConferences() {
  const body = await getJson(`/apis/v2/sports/basketball/mens-college-basketball/standings?season=${Y1 + 1}`);
  const confs = [];
  const walk = (node) => {
    const entries = node?.standings?.entries;
    if (entries?.length) {
      confs.push({
        id: String(node.id),
        name: node.name ?? "",
        short: node.shortName || node.abbreviation || node.name || "",
        teams: entries.map((e) => e.team).filter((t) => t?.id),
      });
    }
    for (const c of node?.children ?? []) walk(c);
  };
  walk(body);
  return confs;
}

// "Atlantic Coast Conference" -> short labels people search for.
const SHORT = {
  "Atlantic Coast Conference": "ACC",
  "Southeastern Conference": "SEC",
  "Big 12 Conference": "Big 12",
  "Big Ten Conference": "Big Ten",
  "Big East Conference": "Big East",
  "Pac-12 Conference": "Pac-12",
  "West Coast Conference": "WCC",
  "Mountain West Conference": "Mountain West",
  "American Conference": "American",
  "American Athletic Conference": "American",
  "Atlantic 10 Conference": "Atlantic 10",
  "Missouri Valley Conference": "Missouri Valley",
  "Conference USA": "Conference USA",
  "Mid-American Conference": "MAC",
  "Sun Belt Conference": "Sun Belt",
  "Western Athletic Conference": "WAC",
  "Coastal Athletic Association": "CAA",
  "Metro Atlantic Athletic Conference": "MAAC",
  "Mid-Eastern Athletic Conference": "MEAC",
  "Southwestern Athletic Conference": "SWAC",
  "Ohio Valley Conference": "OVC",
  "Northeast Conference": "NEC",
  "ASUN Conference": "ASUN",
  "Atlantic Sun Conference": "ASUN",
  "America East Conference": "America East",
  // ESPN calls the MAAC "Metro Conference".
  "Metro Conference": "MAAC",
};
const shortName = (c) => SHORT[c.name] ?? (c.short && c.short.length <= 16 ? c.short : c.name.replace(/\s+Conference$/, ""));
const confSlug = (s) => teamSlug(s);

async function getPolls() {
  const body = await getJson(`${BASE}/rankings`);
  return (body.rankings ?? [])
    .filter((r) => r.type === "ap" || r.type === "usa")
    .map((r) => ({
      type: r.type,
      name: r.type === "ap" ? "AP Top 25" : "Coaches Poll",
      week: r.occurrence?.displayValue ?? "",
      date: String(r.date ?? "").slice(0, 10),
      ranks: (r.ranks ?? []).map((x) => ({
        rank: x.current,
        id: String(x.team?.id ?? ""),
        prev: x.previous || 0,
        pts: Math.round(x.points ?? 0),
        fpv: x.firstPlaceVotes || 0,
        rec: x.recordSummary ?? "",
      })),
      others: (r.others ?? []).filter((x) => x.points > 0).map((x) => ({ id: String(x.team?.id ?? ""), pts: Math.round(x.points) })),
    }));
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

// ESPN season types: 1 preseason, 2 regular season, 3 postseason.
async function getDay(ymd) {
  const raw = await getJson(`${BASE}/scoreboard?groups=50&limit=500&dates=${ymd.replace(/-/g, "")}`);
  const sb = normalizeScoreboard(raw);
  const byId = new Map((raw.events ?? []).map((e) => [String(e.id), e]));
  return sb.games.map((g) => {
    const e = byId.get(g.id);
    return { ...g, seasonType: Number(e?.season?.type ?? 2), confGame: Boolean(e?.competitions?.[0]?.conferenceCompetition) };
  });
}

const settled = (day) => day.games.every((g) => g.state === "final" || g.state === "cancelled");

async function build() {
  const confs = await getConferences();
  const teams = {};
  const conferences = confs
    .map((c) => {
      const short = shortName(c);
      for (const t of c.teams) {
        const full = t.displayName ?? t.shortDisplayName ?? "";
        teams[String(t.id)] = { name: t.shortDisplayName ?? t.location ?? full, full, abbr: t.abbreviation ?? "", slug: teamSlug(full), conf: c.id };
      }
      return { id: c.id, name: c.name, short, slug: confSlug(short), teams: c.teams.map((t) => String(t.id)) };
    })
    .sort((a, b) => a.short.localeCompare(b.short));
  if (Object.keys(teams).length < MIN_TEAMS) throw new Error(`only ${Object.keys(teams).length} D-I teams in the standings feed; not overwriting`);
  // Two schools can't share a page address.
  const slugs = new Map();
  for (const [id, t] of Object.entries(teams)) {
    if (slugs.has(t.slug)) t.slug = `${t.slug}-${id}`;
    slugs.set(t.slug, id);
  }

  let polls = [];
  try {
    polls = await getPolls();
  } catch (e) {
    console.log(`rankings unavailable: ${e.message}`);
    polls = readJson(path.join(ROOT, "season.json"))?.polls ?? [];
  }

  const seen = new Set();
  const days = [];
  let fetched = 0;
  for (let d = START; d <= END; d = addDays(d, 1)) {
    const old = !FULL && d < addDays(TODAY, -3) ? readJson(path.join(ROOT, "days", `${d}.json`)) : null;
    let games;
    if (old && settled(old)) games = old.games;
    else {
      const list = await getDay(d);
      fetched++;
      games = [];
      for (const raw of list) {
        if (raw.seasonType === 1 || seen.has(raw.id)) continue; // skip exhibitions
        // A game in progress during the build is saved as not yet final, so a
        // stale "live" score never sits in the file (the live feed or the next
        // build fills it in).
        const g = raw.state === "live" ? { ...raw, state: "upcoming" } : raw;
        const h = teams[g.home.id], a = teams[g.away.id];
        if (!h && !a) continue;
        const side = (t) => ({
          id: t.id,
          ...(teams[t.id] ? {} : { name: t.name, full: t.full }),
          score: g.state === "upcoming" ? "" : t.score,
          ...(t.winner ? { winner: true } : {}),
          ...(t.rank ? { rank: t.rank } : {}),
        });
        const conf = (g.confGame || (h && a && h.conf === a.conf)) && g.seasonType === 2 && !/tournament|championship/i.test(g.note ?? "");
        games.push({
          id: g.id,
          startsAt: g.startsAt,
          state: g.state,
          ...(g.state === "final" || g.state === "cancelled" ? { detail: g.detail } : {}),
          ...(g.seasonType !== 2 ? { seasonType: g.seasonType } : {}),
          ...(conf ? { confGame: true } : {}),
          ...(g.timeTbd ? { timeTbd: true } : {}),
          ...(g.tv ? { tv: g.tv } : {}),
          ...(g.note ? { note: g.note } : {}),
          ...(g.venue ? { venue: g.venue } : {}),
          ...(g.neutral ? { neutral: true } : {}),
          home: side(g.home),
          away: side(g.away),
        });
      }
      await new Promise((r) => setTimeout(r, 150));
    }
    for (const g of games) seen.add(g.id);
    if (games.length) days.push({ date: d, games });
  }
  const total = days.reduce((n, x) => n + x.games.length, 0);
  // A season is about 5,800 D-I games; refuse to overwrite with a broken pull.
  if (total < MIN_GAMES) throw new Error(`only ${total} games found; not overwriting`);

  const standings = computeStandings(teams, conferences, days);
  for (const c of conferences) c.standings = standings[c.id] ?? [];
  const season = {
    league: "cbb",
    season: SEASON,
    source: "espn",
    teams,
    conferences,
    polls,
    days: days.map((d) => ({ date: d.date, n: d.games.length, top: d.games.filter((g) => g.home.rank || g.away.rank).length })),
  };
  return { season, days, fetched };
}

function writeIfChanged(file, data) {
  const next = JSON.stringify(data);
  const old = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
  if (old === next) return false;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, next);
  return true;
}

const { season, days, fetched } = await build();
let changed = 0;
changed += writeIfChanged(path.join(ROOT, "season.json"), season);
for (const d of days) changed += writeIfChanged(path.join(ROOT, "days", `${d.date}.json`), d);
// One file per team: its games with the date, so a team page reads ~10 KB.
const byTeam = {};
for (const d of days) {
  for (const g of d.games) {
    for (const s of [g.home, g.away]) {
      const t = season.teams[s.id];
      if (t) (byTeam[t.slug] ??= []).push({ ...g, date: d.date });
    }
  }
}
for (const [slug, games] of Object.entries(byTeam)) changed += writeIfChanged(path.join(ROOT, "teams", `${slug}.json`), { slug, games });
// Remove files for days or teams that no longer exist (moved games, renamed teams).
const keep = { days: new Set(days.map((d) => `${d.date}.json`)), teams: new Set(Object.keys(byTeam).map((s) => `${s}.json`)) };
for (const dir of ["days", "teams"]) {
  for (const f of fs.existsSync(path.join(ROOT, dir)) ? fs.readdirSync(path.join(ROOT, dir)) : []) {
    if (!keep[dir].has(f)) {
      fs.unlinkSync(path.join(ROOT, dir, f));
      changed++;
    }
  }
}
const games = days.flatMap((d) => d.games);
console.log(`cbb: ${Object.keys(season.teams).length} teams, ${season.conferences.length} conferences, ${days.length} days (${fetched} fetched), ${games.length} games, ${games.filter((g) => g.state === "final").length} final, ${changed} files changed`);
