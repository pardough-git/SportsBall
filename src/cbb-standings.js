// Conference standings for men's college basketball, computed from final
// scores by scripts/build-cbb.mjs (the Worker reads the result from
// season.json). Overall record counts every game, as the NCAA does, including
// games against teams outside Division I. Conference record counts regular
// season conference games only (not conference tournaments).

// Ranked by conference win percentage, then conference wins, then overall
// win percentage (simplified: conferences use head-to-head and other steps).
export function rankRows(a, b) {
  const pct = (w, l) => (w + l ? w / (w + l) : 0);
  return pct(b.cw, b.cl) - pct(a.cw, a.cl) || b.cw - a.cw || a.cl - b.cl || pct(b.w, b.l) - pct(a.w, a.l) || b.w - a.w;
}

export function computeStandings(teams, conferences, days) {
  const rows = {};
  for (const id of Object.keys(teams)) rows[id] = { id, w: 0, l: 0, cw: 0, cl: 0, hw: 0, hl: 0, aw: 0, al: 0, results: [] };
  for (const d of days) {
    for (const g of d.games) {
      if (g.state !== "final") continue;
      for (const [me, opp, where] of [[g.home, g.away, g.neutral ? "n" : "h"], [g.away, g.home, g.neutral ? "n" : "a"]]) {
        const r = rows[me.id];
        if (!r) continue;
        const won = me.winner || (!opp.winner && Number(me.score) > Number(opp.score));
        if (won) r.w++;
        else r.l++;
        if (g.confGame) won ? r.cw++ : r.cl++;
        if (where === "h") won ? r.hw++ : r.hl++;
        if (where === "a") won ? r.aw++ : r.al++;
        r.results.push(won ? "W" : "L");
      }
    }
  }
  const out = {};
  for (const c of conferences) {
    out[c.id] = c.teams
      .map((id) => rows[id])
      .filter(Boolean)
      .map(({ results, ...r }) => {
        const last = results.at(-1);
        let n = 0;
        for (let i = results.length - 1; i >= 0 && results[i] === last; i--) n++;
        return { ...r, streak: last ? `${last}${n}` : "" };
      })
      .sort((a, b) => rankRows(a, b) || teams[a.id].name.localeCompare(teams[b.id].name));
  }
  return out;
}
