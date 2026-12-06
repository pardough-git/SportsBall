import { watchOptions } from "./watch.js";
import { DISCLOSURE_HTML } from "../public/watch-links.js";
import { fighterPath, isRealFighter } from "../public/fighter-slug.js";
import { groupBouts } from "../public/card-sections.js";
import { ufcCalEvent, ufcIsAhead, calMenuHtml, calPath } from "../public/calendar.js";

// Header tab order: football first (most searched), then basketball (each
// college tab next to its pro league), the NHL, then the fight sports. Keep public/*.html headers in the same order.
export const SPORT_TABS = [
  ["nfl", "/nfl", "NFL"],
  ["cfb", "/college-football", "College FB"],
  ["nba", "/nba", "NBA"],
  ["cbb", "/college-basketball", "College BB"],
  ["nhl", "/nhl", "NHL"],
  ["ufc", "/", "UFC"],
  ["boxing", "/boxing", "Boxing"],
];

export const SITE = "https://fullslate.live";

export const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const etDate = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "long", month: "long", day: "numeric", year: "numeric" });
const etTime = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });

// A fighter's name, linked to their UFC fight history page.
export const fighterName = (name) =>
  isRealFighter(name) ? `<a class="f" href="${esc(fighterPath(name))}">${esc(name)}</a>` : `<span class="f">${esc(name)}</span>`;

// Star button for team and fighter pages; /page.js shows and wires it.
export const favButton = (id) =>
  `<button type="button" class="fav-btn" data-fav="${esc(id)}" aria-pressed="false" hidden>☆ Favorite</button>`;

const t = (iso) => (iso ? `<time datetime="${esc(iso)}" data-local="time">${esc(etTime.format(new Date(iso)))} ET</time>` : "");

export function layout({ title, description, canonical, body, jsonLd, active = "ufc" }) {
  const tab = (key, href, label) => `<a${active === key ? ' class="active" aria-current="page"' : ""} href="${href}" data-sport="${key}">${label}</a>`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(canonical)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(canonical)}">
<meta name="theme-color" content="#0f1115">
<link rel="icon" href="/favicon.ico" sizes="32x32">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
<link rel="stylesheet" href="/styles.css">
${jsonLd ? `<script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, "\\u003c")}</script>` : ""}
</head>
<body>
<header class="top">
  <a class="brand" href="/" aria-label="FullSlate home"><img class="brand-mark" src="/favicon.svg" width="32" height="32" alt=""><span class="brand-text"><span class="brand-name">FullSlate</span><span class="brand-tag">Every game. Live first.</span></span></a>
  <nav class="sports" aria-label="Sports">
    ${SPORT_TABS.map(([key, href, label]) => tab(key, href, label)).join("")}
  </nav>
</header>
<main>${body}</main>
<footer class="foot">
  <p><a href="/about">About</a> · <a href="/contact">Contact</a> · <a href="/privacy">Privacy</a></p>
  <p class="small">FullSlate is independent and not affiliated with the UFC, any league or any promoter. Some links may earn us a commission (<a href="/privacy#affiliate-links">details</a>).</p>
</footer>
<script type="module" src="/local-time.js"></script>
<script type="module" src="/page.js"></script>
</body>
</html>`;
}

function watchBox(event, env) {
  const items = watchOptions(event, env)
    .map((o) => {
      const name = o.url
        ? `<a class="watch-btn" href="${esc(o.url)}" rel="${o.affiliate ? "sponsored " : ""}noopener" target="_blank">${esc(o.name)}</a>`
        : `<span class="watch-btn plain">${esc(o.name)}</span>`;
      return `<li>${name}<span class="meta">${esc(o.note)}</span></li>`;
    })
    .join("");
  return `<section class="watch"><h2>Where to Watch (US)</h2><ul>${items}</ul><p class="disclose">${DISCLOSURE_HTML}</p></section>`;
}

export function eventPage(event, env) {
  const date = etDate.format(new Date(event.startsAt));
  const main = event.bouts.find((b) => b.isMain) ?? event.bouts[0];
  const headline = main ? `${main.a} vs ${main.b}` : "";
  const title = `${event.title}: Date, Start Time, Fight Card & Where to Watch | FullSlate`;
  const description = `${event.title}${headline && !event.title.includes(main.a) ? ` (${headline})` : ""} on ${date}. Main card and prelim start times, the full fight card, and where to watch.`;
  const times = [
    event.mainCardAt && `<li><span>Main Card</span>${t(event.mainCardAt)}</li>`,
    event.prelimsAt && `<li><span>Prelims</span>${t(event.prelimsAt)}</li>`,
    event.earlyPrelimsAt && `<li><span>Early Prelims</span>${t(event.earlyPrelimsAt)}</li>`,
  ].filter(Boolean);
  if (!times.length) times.push(`<li><span>Starts</span>${t(event.startsAt)}</li>`);
  // Winner first and bold with a W, loser dimmed; live fights get a tag.
  const side = (name, b, key) =>
    !b.winner ? fighterName(name)
      : `<span class="side ${b.winner === key ? "won" : "lost"}">${fighterName(name)}${b.winner === key ? `<span class="wmark">W</span>` : ""}</span>`;
  const boutLi = (b) => {
    const [x, y] = b.winner === "b" ? [["b", b.b], ["a", b.a]] : [["a", b.a], ["b", b.b]];
    const tag = b.live ? `<span class="fight-tag">Live now</span>` : b.next ? `<span class="fight-tag">Up next</span>` : "";
    return `<li class="bout${b.live ? " live" : ""}${b.winner ? " done" : ""}"><div class="names">${side(x[1], b, x[0])}<span class="vs">${b.winner ? "def." : "vs"}</span>${side(y[1], b, y[0])}</div><div class="meta">${tag}${esc(
      [b.weightClass, b.isTitle ? "Title fight" : "", b.result].filter(Boolean).join(" · "),
    )}</div></li>`;
  };
  const anyResult = event.bouts.some((b) => b.winner || b.live);
  const groups = groupBouts(event);
  const bouts = groups.length
    ? groups
        .map(
          (g) =>
            (g.label ? `<h3 class="seg seg-${g.key}"><span class="seg-name">${esc(g.label)}</span>${g.time ? `<span class="seg-time">${t(g.time)}</span>` : ""}</h3>` : "") +
            `<ul class="bouts">${g.bouts.map(boutLi).join("")}</ul>`,
        )
        .join("")
    : `<p class="empty">Full fight card coming soon.</p>`;
  const body = `
<article class="event-page">
  <p class="crumbs"><a href="/">UFC Schedule</a></p>
  <h1>${esc(event.title)}</h1>
  <p class="when"><time datetime="${esc(event.startsAt)}" data-local="date">${esc(date)}</time>${event.status === "cancelled" ? " · <strong>Cancelled</strong>" : ""}</p>
  ${event.venue ? `<p class="venue">${esc(event.venue)}</p>` : ""}
  <ul class="start-times">${times.join("")}</ul>
  ${ufcIsAhead(event) ? `<div class="actions">${calMenuHtml(calPath.ufc(event.id), ufcCalEvent(event))}</div>` : ""}
  ${watchBox(event, env)}
  <section class="event card-full"><h2 class="pad">${anyResult ? "Fight Card &amp; Results" : "Fight Card"}</h2>${bouts}${anyResult ? `<p class="small pad">Results from ESPN, unofficial until confirmed by the commission.</p>` : ""}</section>
</article>`;
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "SportsEvent",
    name: event.title,
    startDate: event.startsAt,
    eventStatus: event.status === "cancelled" ? "https://schema.org/EventCancelled" : "https://schema.org/EventScheduled",
    sport: "Mixed Martial Arts",
    url: `${SITE}/ufc/${event.id}`,
    ...(event.venue ? { location: { "@type": "Place", name: event.venue, address: event.venue } } : {}),
    ...(main ? { competitor: [{ "@type": "Person", name: main.a }, { "@type": "Person", name: main.b }] } : {}),
  };
  return layout({ title, description, canonical: `${SITE}/ufc/${encodeURIComponent(event.id)}`, body, jsonLd });
}

export function notFoundPage() {
  return layout({
    title: "Event not found | FullSlate",
    description: "This event could not be found.",
    canonical: SITE,
    body: `<p class="status">We couldn't find that event. <a href="/">See the full UFC schedule</a>.</p>`,
  });
}

export function sitemap(events, fighterSlugs = [], extra = []) {
  const urls = [
    "/", "/nfl", "/college-football", "/boxing", "/nfl/2026", "/college-football/2026", "/about", "/contact", "/privacy",
    ...events.map((e) => `/ufc/${encodeURIComponent(e.id)}`),
    ...fighterSlugs.map((s) => `/ufc/fighter/${s}`),
    ...extra,
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${esc(SITE + u)}</loc></url>`).join("\n")}
</urlset>`;
}
