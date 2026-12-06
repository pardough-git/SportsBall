// Daily site health check, run by .github/workflows/site-health.yml.
// Fetches fullslate.live/api/status and a few pages, prints a summary, and
// exits 1 if anything is stale or failing.
const SITE = process.env.SITE ?? "https://fullslate.live";
const HOUR = 3600e3;
const problems = [];
const notes = [];

const age = (iso) => (iso ? (Date.now() - Date.parse(iso)) / HOUR : Infinity);
const fmt = (h) => (h === Infinity ? "never" : `${h.toFixed(1)}h ago`);

async function get(path) {
  const res = await fetch(SITE + path, { headers: { "User-Agent": "fullslate-health-check" } });
  return res;
}

export function evaluate(s, now = Date.now()) {
  const out = { problems: [], notes: [] };
  const a = (iso) => (iso ? (now - Date.parse(iso)) / HOUR : Infinity);
  if (!s.hasKey) out.problems.push("UFC: UFCALENDAR_KEY is not set on the Worker");
  if (!s.hasStorage) out.problems.push("Storage (KV) is not bound to the Worker");
  if (!(s.cachedEvents > 0)) out.problems.push("UFC: no events cached");
  // List refreshes once a day (00:15 UTC); allow a few hours of slack.
  if (a(s.cachedAt) > 30) out.problems.push(`UFC: event list last updated ${fmt(a(s.cachedAt))}`);
  if (s.lastError && a(s.lastAttempt) < 30) out.problems.push(`UFC: last API call failed: ${s.lastError}`);
  if (s.callsThisMonth >= 90) out.notes.push(`UFC: ${s.callsThisMonth} of 95 monthly API calls used`);
  out.notes.push(`UFC: ${s.cachedEvents} events, updated ${fmt(a(s.cachedAt))}`);
  for (const [k, label] of [["nfl", "NFL"], ["cfb", "College football"]]) {
    const f = s.football?.[k];
    if (!f) { out.problems.push(`${label}: missing from status`); continue; }
    // updatedAt only moves when a game changes, so a quiet stretch (e.g.
    // NFL from Friday to Sunday) is normal. Stale means games that should
    // have kicked off or finished by now still show the old state.
    if (f.overdue > 0) out.problems.push(`${label}: ${f.overdue} game(s) not updated after kickoff (games last changed ${fmt(a(f.updatedAt))})`);
    if (!f.updatedAt) out.problems.push(`${label}: no games cached yet`);
    if (f.lastError && a(f.lastErrorAt) < 26 && a(f.lastErrorAt) <= a(f.updatedAt)) out.problems.push(`${label}: last refresh failed: ${f.lastError}`);
    out.notes.push(`${label}: ${f.games} games, updated ${fmt(a(f.updatedAt))}`);
  }
  // College basketball: flag a failing live feed (e.g. a feed too big to parse
  // on the free plan), but not a quiet day.
  const c = s.football?.cbb;
  if (c) {
    if (c.lastError && a(c.lastErrorAt) < 26 && a(c.lastErrorAt) <= a(c.updatedAt)) out.problems.push(`College basketball: last refresh failed: ${c.lastError}`);
    out.notes.push(`College basketball: ${c.games} games, updated ${fmt(a(c.updatedAt))}`);
  }
  return out;
}

async function main() {
  try {
    const res = await get("/api/status");
    if (!res.ok) problems.push(`/api/status returned HTTP ${res.status}`);
    else {
      const r = evaluate(await res.json());
      problems.push(...r.problems);
      notes.push(...r.notes);
    }
  } catch (e) {
    problems.push(`/api/status unreachable: ${e.message}`);
  }
  for (const path of ["/", "/nfl", "/college-football", "/college-basketball", "/sitemap.xml"]) {
    try {
      const res = await get(path);
      if (!res.ok) problems.push(`${path} returned HTTP ${res.status}`);
    } catch (e) {
      problems.push(`${path} unreachable: ${e.message}`);
    }
  }
  const text = [
    problems.length ? `## ❌ ${problems.length} problem(s)` : "## ✅ fullslate.live is healthy",
    ...problems.map((p) => `- ${p}`),
    "",
    ...notes.map((n) => `- ${n}`),
  ].join("\n");
  console.log(text);
  if (process.env.GITHUB_STEP_SUMMARY) {
    const { appendFileSync } = await import("node:fs");
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, text + "\n");
  }
  process.exit(problems.length ? 1 : 0);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
