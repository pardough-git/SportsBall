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

1. `npx wrangler login`
2. `npx wrangler kv namespace create SCHEDULE` and paste the id into `wrangler.jsonc`.
3. `npx wrangler secret put UFCALENDAR_KEY` (free key from ufcalendar.com/account/api).
4. `npm run deploy`, then in the Cloudflare dashboard add `fullslate.live` as a
   custom domain for the `fullslate` Worker.
