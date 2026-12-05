# FullSlate (fullslate.live)

Mobile-first sports schedules that open on what's **live now**, then what's next.
Starting with UFC (every announced card, including next year's), then NFL,
college football, NBA and NHL.

## How it works

- `public/` is the site (plain HTML, CSS and JS, no build step).
- `src/worker.js` is a Cloudflare Worker. It serves `/api/ufc` from a KV cache
  and, every 6 hours, refreshes that cache from the
  [UFCalendar API](https://www.ufcalendar.com/developers/ufc-api).
- Until the API key is set, `/api/ufc` returns fake sample data (`src/sample.js`)
  and the page shows a "sample data" banner.

## Run locally

```sh
npm install
npm run dev     # http://localhost:8787
npm test
```

## Go live on Cloudflare

The KV namespace (`fullslate-schedule`) already exists and is set in `wrangler.jsonc`.

From the Cloudflare dashboard (works on a phone):
1. Workers & Pages → Create → Import a repository → pick `SportsBall`. Leave the
   build settings at their defaults (deploy command `npx wrangler deploy`).
2. After the first deploy, open the `fullslate` Worker → Settings → Variables and
   Secrets → add a **Secret** named `UFCALENDAR_KEY` with your UFCalendar key.
3. Settings → Domains & Routes → Add → Custom domain → `fullslate.live`.

Or from a terminal: `npx wrangler login`, `npx wrangler secret put UFCALENDAR_KEY`,
`npm run deploy`, then add the custom domain as in step 3.
