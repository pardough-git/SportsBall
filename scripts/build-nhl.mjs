// Builds the 2026-27 NHL season file used by the NHL season, day and team
// pages: public/data/nhl/nhl-2026-27.json. One ESPN scoreboard call per day
// from late September to the end of June (about 285 calls, a few minutes).
// Run daily by .github/workflows/nhl-data.yml. The live page still reads
// the Worker's KV cache; this file is history plus the remaining schedule.
//
// The file is compact: teams are listed once, and each game refers to them
// by abbreviation. src/nhl.js expands it.
import fs from "node:fs";
import path from "node:path";
import { LEAGUES, HOSTS, normalizeScoreboard, addDays } from "../src/football.js";
import { teamSlug } from "../public/team-slug.js";
import { isNhlTeam } from "../src/nhl-teams.js";

const SEASON = process.env.NHL_SEASON ?? "2026-27";
const START = process.env.NHL_START ?? `${SEASON.slice(0, 4)}-09-20`;
const END = process.env.NHL_END ?? `${Number(SEASON.slice(0, 4)) + 1}-06-30`;
const OUT = path.join(path.dirname(new URL(import.meta.url).pathname), "..", "public", "data", "nhl");

async function getDay(ymd) {
  const url = LEAGUES.nhl.path + `?dates=${ymd.replace(/-/g, "")}`;
  let last;
  for (const host of HOSTS) {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await fetch(host + url, { headers: { Accept: "application/json" } });
        if (res.ok) {
          const body = await res.json();
          return { sb: normalizeScoreboard(body), raw: body };
        }
        last = `${res.status}`;
        if (res.status < 500) break;
      } catch (e) {
        last = e.message;
      }
      await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
    }
  }
  throw new Error(`nhl ${ymd}: ${last}`);
}

// ESPN season types: 1 preseason, 2 regular season, 3 playoffs.
const typeOf = (raw, id) => Number(raw.events?.find((e) => String(e.id) === id)?.season?.type ?? 2);

async function build() {
  const teams = {};
  const days = [];
  const seen = new Set();
  const unknown = {}; // abbreviations not in src/nhl-teams.js, to spot a renamed team
  for (let d = START; d <= END; d = addDays(d, 1)) {
    const { sb, raw } = await getDay(d);
    const games = [];
    for (const g of sb.games) {
      const st = typeOf(raw, g.id);
      if (st === 1 || seen.has(g.id)) continue; // skip preseason
      seen.add(g.id);
      for (const t of [g.home, g.away]) {
        if (!isNhlTeam(t.abbr)) {
          const k = `${t.abbr} (${t.full})`;
          unknown[k] = (unknown[k] ?? 0) + 1;
          continue;
        }
        teams[t.abbr] ??= { abbr: t.abbr, name: t.name, full: t.full, slug: teamSlug(t.full) };
      }
      const side = (t) => ({ abbr: t.abbr, ...(isNhlTeam(t.abbr) ? {} : { name: t.name }), score: g.state === "upcoming" ? "" : t.score, ...(t.winner ? { winner: true } : {}) });
      games.push({
        id: g.id,
        startsAt: g.startsAt,
        state: g.state,
        ...(g.state === "final" || g.state === "cancelled" ? { detail: g.detail } : {}),
        ...(st !== 2 ? { seasonType: st } : {}),
        ...(g.timeTbd ? { timeTbd: true } : {}),
        ...(g.tv ? { tv: g.tv } : {}),
        ...(g.note ? { note: g.note } : {}),
        ...(g.venue ? { venue: g.venue } : {}),
        home: side(g.home),
        away: side(g.away),
      });
    }
    if (games.length) days.push({ date: d, games });
    await new Promise((r) => setTimeout(r, 200));
  }
  const odd = Object.entries(unknown).filter(([, n]) => n >= 10);
  if (odd.length) console.log(`not in src/nhl-teams.js: ${odd.map(([k, n]) => `${k} x${n}`).join(", ")}`);
  const total = days.reduce((n, x) => n + x.games.length, 0);
  // A regular season is 1,344 games (84 each); refuse to overwrite with a broken pull.
  if (total < 1100 || Object.keys(teams).length < 32) throw new Error(`only ${total} games / ${Object.keys(teams).length} teams found; not overwriting`);
  return { league: "nhl", season: SEASON, source: "espn", teams, days };
}

fs.mkdirSync(OUT, { recursive: true });
const data = await build();
const file = path.join(OUT, `nhl-${SEASON}.json`);
const old = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
const next = JSON.stringify(data);
if (old !== next) fs.writeFileSync(file, next);
const games = data.days.flatMap((d) => d.games);
console.log(`nhl: ${data.days.length} days, ${games.length} games, ${games.filter((g) => g.state === "final").length} final${old === next ? " (unchanged)" : ""}`);
