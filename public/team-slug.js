// One slug rule for team page URLs (football and NBA), shared by the page script, the
// Worker and scripts/build-football.mjs: "Texas A&M Aggies" -> "texas-a-and-m-aggies".
export function teamSlug(name) {
  return String(name ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, "-and-")
    .replace(/['’.]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export const LEAGUE_PATH = { nfl: "/nfl", cfb: "/college-football", nba: "/nba" };
export const teamPath = (league, full) => `${LEAGUE_PATH[league]}/team/${teamSlug(full)}`;
