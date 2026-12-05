// Where-to-watch info. Affiliate links come from Cloudflare variables, so no
// code change is needed once a program approves you: set
// PARAMOUNT_AFFILIATE_URL (Impact link for Paramount+), PEACOCK_AFFILIATE_URL,
// PRIME_AFFILIATE_URL, ESPN_AFFILIATE_URL, FOXONE_AFFILIATE_URL,
// FUBO_AFFILIATE_URL, DAZN_AFFILIATE_URL, and so on
// (one per key in STREAMS in public/watch-links.js).
import { STREAMS, streamLink } from "../public/watch-links.js";

export const PARAMOUNT_URL = STREAMS.paramount.url;

// Affiliate URLs that are set, by stream key. Sent to the pages with the
// schedule data so their watch links use them.
export function affiliateLinks(env = {}) {
  const out = {};
  for (const key of Object.keys(STREAMS)) {
    const v = env[`${key.toUpperCase()}_AFFILIATE_URL`];
    if (typeof v === "string" && /^https:\/\//.test(v.trim())) out[key] = v.trim();
  }
  return out;
}

export function watchOptions(event, env = {}) {
  const p = streamLink("paramount", affiliateLinks(env));
  const numbered = /^UFC\s+\d+/i.test(event.title ?? "");
  const opts = [
    {
      name: p.name,
      note: "Streams every UFC event in the US. Essential plan is enough.",
      url: p.url,
      affiliate: p.affiliate,
    },
  ];
  if (numbered) {
    opts.push({ name: "CBS", note: "Some numbered events also air on CBS (local channel).", url: null, affiliate: false });
  }
  return opts;
}
