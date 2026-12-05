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
};

// Shown next to watch links (FTC disclosure). Links to /privacy#affiliate-links.
export const DISCLOSURE_HTML =
  'We may earn a commission if you sign up through streaming links. <a href="/privacy#affiliate-links">How this works</a>';

// First match wins for each network name.
const RULES = [
  [/dazn/i, "dazn"],
  [/fubo/i, "fubo"],
  [/^(cbs|cbssn|cbs sports)|paramount/i, "paramount"],
  [/nbc|peacock|usa net/i, "peacock"],
  [/prime/i, "prime"],
  [/netflix/i, "netflix"],
  [/youtube/i, "youtube"],
  [/espn|abc|sec ?n|acc ?n|longhorn/i, "espn"],
  [/fox|fs1|fs2|big ten|btn/i, "foxone"],
  [/nfl ?net|nfl\+/i, "nflplus"],
  [/tnt|trutv|tbs|hbo/i, "hbomax"],
  [/^cw$/i, "cw"],
];

// "CBS, Paramount+" -> ["paramount"]; "ESPN, ABC" -> ["espn"].
export function streamsFor(tv) {
  const out = [];
  for (const net of String(tv ?? "").split(/\s*,\s*/).filter(Boolean)) {
    const hit = RULES.find(([re]) => re.test(net));
    if (hit && !out.includes(hit[1])) out.push(hit[1]);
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
export function watchHtml(tv, affiliates = {}) {
  if (!tv) return "";
  const links = streamsFor(tv).map((k) => streamLink(k, affiliates)).filter(Boolean);
  const a = (l) => `<a class="stream" href="${escHtml(l.url)}" target="_blank" rel="${l.affiliate ? "sponsored " : ""}noopener">${escHtml(l.name)}</a>`;
  const same = links.length === 1 && links[0].name.toLowerCase() === String(tv).trim().toLowerCase();
  const parts = same ? [a(links[0])] : [`<span class="tv">${escHtml(tv)}</span>`, ...links.map(a)];
  return `<span class="watch-line">${parts.join(" · ")}</span>`;
}
