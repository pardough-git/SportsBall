// NHL conferences and divisions (2026-27), by ESPN team abbreviation.
// ESPN's scoreboard doesn't carry them. Anything not listed here (All-Star
// teams, playoff placeholders) gets no team page and no standings row.
export const NHL_DIVISIONS = {
  East: {
    Atlantic: ["BOS", "BUF", "DET", "FLA", "MTL", "OTT", "TB", "TOR"],
    Metropolitan: ["CAR", "CBJ", "NJ", "NYI", "NYR", "PHI", "PIT", "WSH"],
  },
  West: {
    Central: ["CHI", "COL", "DAL", "MIN", "NSH", "STL", "UTAH", "WPG"],
    Pacific: ["ANA", "CGY", "EDM", "LA", "SEA", "SJ", "VAN", "VGK"],
  },
};

export const NHL_TEAM_INFO = {};
for (const [conference, divs] of Object.entries(NHL_DIVISIONS)) {
  for (const [division, abbrs] of Object.entries(divs)) for (const a of abbrs) NHL_TEAM_INFO[a] = { conference, division };
}
export const isNhlTeam = (abbr) => Boolean(NHL_TEAM_INFO[abbr]);
