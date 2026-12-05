// Builds the 2026 NFL and college football season data used by the team and
// season results pages: public/data/football/<league>-<season>.json.
// Run daily by .github/workflows/football-data.yml (about 45 ESPN calls).
// The live pages still read the Worker's KV cache; this is history and the
// remaining schedule.
import fs from "node:fs";
import path from "node:path";
import { LEAGUES, HOSTS, normalizeScoreboard } from "../src/football.js";
import { teamSlug } from "../public/team-slug.js";

const SEASON = Number(process.env.SEASON ?? 2026);
const OUT = path.join(path.dirname(new URL(import.meta.url).pathname), "..", "public", "data", "football");
// [seasonType, week] pairs to fetch. 1 pre, 2 regular, 3 post.
const PLAN = {
  nfl: [...Array.from({ length: 18 }, (_, i) => [2, i + 1]), ...Array.from({ length: 5 }, (_, i) => [3, i + 1])],
  cfb: [...Array.from({ length: 16 }, (_, i) => [2, i + 1]), [3, 1]],
};

async function getWeek(league, st, wk) {
  const base = LEAGUES[league].path;
  const q = `dates=${SEASON}&seasontype=${st}&week=${wk}`;
  let last;
  for (const host of HOSTS) {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await fetch(host + base + (base.includes("?") ? "&" : "?") + q, { headers: { Accept: "application/json" } });
        if (res.ok) return normalizeScoreboard(await res.json());
        last = `${res.status}`;
        if (res.status < 500) break;
      } catch (e) {
        last = e.message;
      }
      await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
    }
  }
  throw new Error(`${league} ${st}/${wk}: ${last}`);
}

const slim = (t) => ({ name: t.name, full: t.full, abbr: t.abbr, slug: teamSlug(t.full), rank: t.rank, score: t.score, winner: t.winner });

async function build(league) {
  const weeks = [];
  const seen = new Set();
  for (const [st, wk] of PLAN[league]) {
    const sb = await getWeek(league, st, wk);
    // ESPN sometimes answers an out-of-range week with another week's games.
    const games = sb.games.filter((g) => !seen.has(g.id) && new Date(g.startsAt).getUTCFullYear() >= SEASON);
    games.forEach((g) => seen.add(g.id));
    if (!games.length) continue;
    weeks.push({
      seasonType: st,
      week: wk,
      games: games.map((g) => ({
        id: g.id, startsAt: g.startsAt, state: g.state, detail: g.state === "final" ? g.detail : "",
        timeTbd: g.timeTbd, tv: g.tv, note: g.note, venue: g.venue, neutral: g.neutral,
        home: slim(g.home), away: slim(g.away),
      })),
    });
    await new Promise((r) => setTimeout(r, 300));
  }
  const total = weeks.reduce((n, w) => n + w.games.length, 0);
  if (total < (league === "nfl" ? 200 : 500)) throw new Error(`${league}: only ${total} games found; not overwriting`);
  return { league, season: SEASON, source: "espn", weeks };
}

fs.mkdirSync(OUT, { recursive: true });
for (const league of process.argv.slice(2).length ? process.argv.slice(2) : ["nfl", "cfb"]) {
  const data = await build(league);
  const file = path.join(OUT, `${league}-${SEASON}.json`);
  const old = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
  const next = JSON.stringify(data);
  if (old !== next) fs.writeFileSync(file, next);
  console.log(`${league}: ${data.weeks.length} weeks, ${data.weeks.reduce((n, w) => n + w.games.length, 0)} games${old === next ? " (unchanged)" : ""}`);
}
