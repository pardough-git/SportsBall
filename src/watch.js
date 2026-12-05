// Where-to-watch info. Swap PARAMOUNT_URL for the Impact affiliate link once
// the Paramount+ affiliate application is approved (set it as the
// PARAMOUNT_AFFILIATE_URL variable in Cloudflare; no code change needed).
export const PARAMOUNT_URL = "https://www.paramountplus.com/";

export function watchOptions(event, env = {}) {
  const link = env.PARAMOUNT_AFFILIATE_URL || PARAMOUNT_URL;
  const numbered = /^UFC\s+\d+/i.test(event.title ?? "");
  const opts = [
    {
      name: "Paramount+",
      note: "Streams every UFC event in the US. Essential plan is enough.",
      url: link,
      affiliate: Boolean(env.PARAMOUNT_AFFILIATE_URL),
    },
  ];
  if (numbered) {
    opts.push({ name: "CBS", note: "Some numbered events also air on CBS (local channel).", url: null, affiliate: false });
  }
  return opts;
}
