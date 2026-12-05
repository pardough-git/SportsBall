// Sorting rules for the football pages: live first, then upcoming (soonest
// first), then finals (most recent first). Shared by the page and the tests.
export function groupGames(games, { top25 = false } = {}) {
  const out = { live: [], upcoming: [], final: [] };
  for (const g of games ?? []) {
    if (top25 && !g.home?.rank && !g.away?.rank) continue;
    if (g.state === "live") out.live.push(g);
    else if (g.state === "final") out.final.push(g);
    else out.upcoming.push(g); // includes postponed/cancelled, shown as such
  }
  const t = (g) => Date.parse(g.startsAt);
  out.live.sort((a, b) => t(a) - t(b));
  out.upcoming.sort((a, b) => t(a) - t(b));
  out.final.sort((a, b) => t(b) - t(a));
  return out;
}

// Splits upcoming games into days in the visitor's own time zone.
export function byDay(games, dayKey) {
  const days = [];
  for (const g of games) {
    const k = dayKey(new Date(g.startsAt));
    const last = days[days.length - 1];
    if (last && last.key === k) last.games.push(g);
    else days.push({ key: k, games: [g] });
  }
  return days;
}
