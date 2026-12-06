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

// US holidays that football is played on, by the visitor's local date.
export function holidayName(d) {
  const m = d.getMonth() + 1, day = d.getDate(), wd = d.getDay();
  if (m === 11 && wd === 4 && day >= 22 && day <= 28) return "Thanksgiving";
  if (m === 11 && wd === 5 && day >= 23 && day <= 29) return "Black Friday";
  if (m === 12 && day === 24) return "Christmas Eve";
  if (m === 12 && day === 25) return "Christmas";
  if (m === 12 && day === 31) return "New Year's Eve";
  if (m === 1 && day === 1) return "New Year's Day";
  if (m === 1 && wd === 1 && day >= 15 && day <= 21) return "MLK Day";
  if (m === 9 && wd === 1 && day <= 7) return "Labor Day";
  return "";
}

// Pulls games involving a favorite team out of the list, so they can be
// pinned in "Your teams" at the top. isFav(slug) -> boolean.
// "mine" is ordered live, then upcoming (soonest first), then finals (latest first).
export function pickFavorites(games, isFav) {
  const mine = [], rest = [];
  for (const g of games ?? []) (isFav(g.home?.slug) || isFav(g.away?.slug) ? mine : rest).push(g);
  const rank = { live: 0, upcoming: 1, cancelled: 1, final: 2 };
  const t = (g) => Date.parse(g.startsAt);
  mine.sort((a, b) => (rank[a.state] ?? 1) - (rank[b.state] ?? 1) || (a.state === "final" ? t(b) - t(a) : t(a) - t(b)));
  return { mine, rest };
}

// The whole page's order, in one place: live games first (favorite teams'
// live games leading), then favorites' upcoming games, then the rest of the
// upcoming games, next week once this week is done, and finished games last.
// alwaysNext: show the next set of games even while today's are still on
// (the NBA plays daily, so tomorrow's slate is always useful).
export function pageSections(games, nextGames, isFav, { top25 = false, alwaysNext = false } = {}) {
  const picked = pickFavorites(games, isFav);
  const groups = groupGames(picked.rest, { top25 });
  const live = [...picked.mine.filter((g) => g.state === "live"), ...groups.live];
  const weekLeft = live.length || groups.upcoming.length || picked.mine.some((g) => g.state !== "final");
  const nextPicked = weekLeft && !alwaysNext ? { mine: [], rest: [] } : pickFavorites(nextGames ?? [], isFav);
  const next = groupGames(nextPicked.rest, { top25 }).upcoming;
  const mine = [...picked.mine.filter((g) => g.state !== "final" && g.state !== "live"), ...nextPicked.mine.filter((g) => g.state !== "final")];
  const final = [...groups.final, ...picked.mine.filter((g) => g.state === "final")].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  return { live, mine, upcoming: groups.upcoming, next, final, showingNext: next.length > 0 || nextPicked.mine.length > 0 };
}
