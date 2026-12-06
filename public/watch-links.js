// Where to watch: maps a TV network (from ESPN's broadcasts field) to the
// streaming service that carries it in the US. Shared by the pages and the
// Worker. Affiliate links replace the default URLs when a Cloudflare variable
// named <KEY>_AFFILIATE_URL is set (e.g. PARAMOUNT_AFFILIATE_URL,
// PEACOCK_AFFILIATE_URL); see affiliateLinks() in src/watch.js.

export const STREAMS = {
  paramount: { name: "Paramount+", url: "https://www.paramountplus.com/" },
  peacock: { name: "Peacock", url: "https://www.peacocktv.com/" },
  prime: { name: "Prime Video", url: "https://www.amazon.com/gp/video/storefront" },
  espn: { name: "ESPN", url: "https://www.espn.com/watch/" },
  foxone: { name: "Fox One", url: "https://www.foxone.com/" },
  netflix: { name: "Netflix", url: "https://www.netflix.com/" },
  youtube: { name: "YouTube", url: "https://www.youtube.com/" },
  nflplus: { name: "NFL+", url: "https://www.nfl.com/plus/" },
  hbomax: { name: "HBO Max", url: "https://www.hbomax.com/" },
  cw: { name: "The CW app", url: "https://www.cwtv.com/" },
  fubo: { name: "Fubo", url: "https://www.fubo.tv/" },
  dazn: { name: "DAZN", url: "https://www.dazn.com/" },
  leaguepass: { name: "NBA League Pass", url: "https://www.nba.com/watch/league-pass-stream" },
  sportsnet: { name: "Sportsnet+", url: "https://www.sportsnet.ca/plus/" },
  b1gplus: { name: "B1G+", url: "https://www.bigtenplus.com/" },
  flo: { name: "FloCollege", url: "https://www.flocollege.com/" },
};

// Shown next to watch links (FTC disclosure). Links to /privacy#affiliate-links.
export const DISCLOSURE_HTML =
  'We may earn a commission if you sign up through streaming links. <a href="/privacy#affiliate-links">How This Works</a>';

// First match wins for each network name. A null key means "no streaming
// link" (regional channels that would otherwise match a national rule).
const RULES = [
  [/^nbcs[ -]|nbc sports (ba\b|bay|boston|phil|chicago|calif|wash)/i, null],
  [/^fox \d+/i, null], // local Fox stations ("Fox 11 Plus")
  [/nba ?tv|league pass/i, "leaguepass"],
  [/fubo/i, "fubo"],
  // College streams: Big Ten Plus (not the Big Ten Network) and FloSports.
  [/b1g ?\+|big ten plus/i, "b1gplus"],
  [/^flo/i, "flo"],
  [/^(cbs|cbssn|cbs sports)|paramount/i, "paramount"],
  [/nbc|peacock|usa net/i, "peacock"],
  [/prime/i, "prime"],
  [/netflix/i, "netflix"],
  [/youtube/i, "youtube"],
  [/espn|abc|sec ?n|acc ?n|longhorn|disney\+|hulu/i, "espn"],
  [/fox|fs1|fs2|big ten|btn/i, "foxone"],
  [/nfl ?net|nfl\+/i, "nflplus"],
  [/tnt|trutv|tbs|hbo|^max$/i, "hbomax"],
  // Canada: Sportsnet channels (not SNY, the Mets/Nets channel).
  [/^(sn[1epow]?|sportsnet)\b/i, "sportsnet"],
  [/^cw$/i, "cw"],
  [/dazn/i, "dazn"],
];

// "CBS, Paramount+" -> ["paramount"]; "ESPN, ABC" -> ["espn"].
export function streamsFor(tv) {
  const out = [];
  for (const net of String(tv ?? "").split(/\s*,\s*/).filter(Boolean)) {
    const hit = RULES.find(([re]) => re.test(net));
    if (hit?.[1] && !out.includes(hit[1])) out.push(hit[1]);
  }
  return out;
}

// { key, name, url, affiliate } using affiliate overrides when present.
export function streamLink(key, affiliates = {}) {
  const s = STREAMS[key];
  if (!s) return null;
  const aff = affiliates?.[key];
  return { key, name: s.name, url: aff || s.url, affiliate: Boolean(aff) };
}

const escHtml = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// "CBS · Paramount+" with the streaming service linked. When the network is
// itself the streamer ("Prime Video"), just the link. "" when no TV info.
// fallback: a stream key to link when no listed network has a streamer
// (NBA games on local TV only get NBA League Pass).
export function watchHtml(tv, affiliates = {}, { fallback } = {}) {
  if (!tv && !fallback) return "";
  let keys = streamsFor(tv);
  if (!keys.length && fallback) keys = [fallback];
  const links = keys.map((k) => streamLink(k, affiliates)).filter(Boolean);
  const a = (l) => `<a class="stream" href="${escHtml(l.url)}" target="_blank" rel="${l.affiliate ? "sponsored " : ""}noopener">${escHtml(l.name)}</a>`;
  if (!tv) return links.length ? `<span class="watch-line">${links.map(a).join(" · ")}</span>` : "";
  const same = links.length === 1 && links[0].name.toLowerCase() === String(tv).trim().toLowerCase();
  const parts = same ? [a(links[0])] : [`<span class="tv">${escHtml(tv)}</span>`, ...links.map(a)];
  return `<span class="watch-line">${parts.join(" · ")}</span>`;
}
