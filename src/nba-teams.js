// NBA conferences and divisions (2026-27), by ESPN team abbreviation.
// ESPN's scoreboard doesn't carry them. Anything not listed here (All-Star
// teams, playoff placeholders) gets no team page and no standings row.
export const NBA_DIVISIONS = {
  East: {
    Atlantic: ["BOS", "BKN", "NY", "PHI", "TOR"],
    Central: ["CHI", "CLE", "DET", "IND", "MIL"],
    Southeast: ["ATL", "CHA", "MIA", "ORL", "WSH"],
  },
  West: {
    Northwest: ["DEN", "MIN", "OKC", "POR", "UTAH"],
    Pacific: ["GS", "LAC", "LAL", "PHX", "SAC"],
    Southwest: ["DAL", "HOU", "MEM", "NO", "SA"],
  },
};

export const NBA_TEAM_INFO = {};
for (const [conference, divs] of Object.entries(NBA_DIVISIONS)) {
  for (const [division, abbrs] of Object.entries(divs)) for (const a of abbrs) NBA_TEAM_INFO[a] = { conference, division };
}
export const isNbaTeam = (abbr) => Boolean(NBA_TEAM_INFO[abbr]);
