// Boxing: the schedule (/api/boxing, /boxing/<id>) and boxer pages
// (/boxing/fighter/<slug>).
//
// Today the schedule is the hand-checked list in src/boxing-data.js. To move
// to the Boxerbook API later, have readBoxing() fetch it (from a cron into KV,
// like the UFC data) and return the same event shape; nothing else changes.
// Boxer records are static JSON in public/data/boxers/, rebuilt daily from
// Wikipedia by scripts/build-boxers.mjs.
import { BOXING_EVENTS, CHECKED_AT } from "./boxing-data.js";
import { layout, esc, SITE, favButton } from "./pages.js";
import { streamLink, DISCLOSURE_HTML } from "../public/watch-links.js";
import { affiliateLinks } from "./watch.js";
import { boxerPath, boxerSlug, isRealBoxer, beltText, isTitleBout, boxingIsAhead, groupBoxing, sortTime } from "../public/boxing-shared.js";
import { boxingCalEvent, calMenuHtml, calPath } from "../public/calendar.js";

export async function readBoxing(env) {
  return { updatedAt: `${CHECKED_AT}T12:00:00Z`, source: "hand-checked", events: BOXING_EVENTS };
}

const etDate = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "long", month: "long", day: "numeric", year: "numeric" });
const utcDate = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric", year: "numeric" });
const etTime = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });
const t = (iso) => `<time datetime="${esc(iso)}" data-local="time">${esc(etTime.format(new Date(iso)))} ET</time>`;

export const eventHref = (id) => `/boxing/${encodeURIComponent(id)}`;

export const boxerLink = (name) =>
  isRealBoxer(name) ? `<a class="f" href="${esc(boxerPath(name))}">${esc(name)}</a>` : `<span class="f">${esc(name)}</span>`;

function dateHtml(e) {
  if (e.startsAt || e.ringWalkAt) {
    const iso = e.startsAt || e.ringWalkAt;
    return `<time datetime="${esc(iso)}" data-local="date">${esc(etDate.format(new Date(iso)))}</time>`;
  }
  return esc(utcDate.format(new Date(`${e.date}T12:00:00Z`)));
}

// Start time rows, ring walks first because that is what people look for.
export function timeRows(e) {
  const rows = [];
  if (e.ringWalkAt) rows.push(`<li class="ringwalk"><span>Main event ring walks (est.)</span>${t(e.ringWalkAt)}</li>`);
  if (e.mainCardAt) rows.push(`<li><span>Main Card</span>${t(e.mainCardAt)}</li>`);
  if (e.startsAt && e.startsAt !== e.mainCardAt) rows.push(`<li><span>Card starts</span>${t(e.startsAt)}</li>`);
  if (!rows.length) rows.push(`<li><span>Start time</span>TBA</li>`);
  return rows.join("");
}

function watchBox(e, env) {
  const aff = affiliateLinks(env);
  const items = (e.watch ?? []).map((w) => {
    const l = w.key ? streamLink(w.key, aff) : null;
    const label = `${w.name}${w.ppv ? " (PPV)" : ""}`;
    const name = l
      ? `<a class="watch-btn" href="${esc(l.url)}" rel="${l.affiliate ? "sponsored " : ""}noopener" target="_blank">${esc(label)}</a>`
      : `<span class="watch-btn plain">${esc(label)}</span>`;
    const note = [l && l.name !== w.name ? `Streams on ${l.name}.` : "", w.note].filter(Boolean).join(" ");
    return `<li>${name}${note ? `<span class="meta">${esc(note)}</span>` : ""}</li>`;
  });
  const body = items.length ? `<ul>${items.join("")}</ul><p class="disclose">${DISCLOSURE_HTML}</p>` : `<p class="meta">US broadcaster not announced yet.</p>`;
  return `<section class="watch"><h2>Where to Watch (US)</h2>${body}</section>`;
}

const boutMeta = (b) => [b.weightClass, b.rounds ? `${b.rounds} rounds` : "", b.result].filter(Boolean).join(" · ");
const beltBadge = (b) => (isTitleBout(b) ? `<span class="belt">${esc(beltText(b))}</span>` : "");

export function boutLi(b) {
  return `<li class="bout${isTitleBout(b) ? " title-bout" : ""}"><div class="names">${boxerLink(b.a)}<span class="vs">vs</span>${boxerLink(b.b)}</div><div class="meta">${beltBadge(b)}${esc(boutMeta(b))}</div></li>`;
}

export function boxingEventPage(e, env = {}) {
  const main = e.bouts?.[0];
  const titles = (e.bouts ?? []).filter(isTitleBout);
  const when = e.startsAt || e.ringWalkAt ? etDate.format(new Date(e.startsAt || e.ringWalkAt)) : utcDate.format(new Date(`${e.date}T12:00:00Z`));
  const title = `${e.title}: Start Time, Ring Walks & Where to Watch | FullSlate`;
  const description = `${main ? `${main.a} vs ${main.b}` : e.title}${titles.length ? ` (${beltText(titles[0])})` : ""} on ${when}${e.venue ? ` in ${e.venue}` : ""}. Start time, expected ring walks, the fight card and where to watch.`;
  const ev = boxingIsAhead(e) ? boxingCalEvent(e) : null;
  const body = `
<article class="event-page boxing">
  <p class="crumbs"><a href="/boxing">Boxing Schedule</a></p>
  <h1>${esc(e.title)}</h1>
  <p class="when">${dateHtml(e)}${e.status === "cancelled" ? " · <strong>Cancelled</strong>" : ""}</p>
  ${e.venue ? `<p class="venue">${esc(e.venue)}</p>` : ""}
  <ul class="start-times">${timeRows(e)}</ul>
  ${ev ? `<div class="actions">${calMenuHtml(calPath.boxing(e.id), ev)}</div>` : ""}
  ${watchBox(e, env)}
  <section class="event card-full"><h2 class="pad">Fight Card</h2><ul class="bouts">${(e.bouts ?? []).map(boutLi).join("")}</ul></section>
  <p class="small note">Ring walk times are estimates and move with the undercard. Times are checked by hand against promoter and broadcaster announcements.</p>
</article>`;
  const iso = e.startsAt || e.ringWalkAt || e.date;
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "SportsEvent",
    name: e.title,
    startDate: iso,
    eventStatus: e.status === "cancelled" ? "https://schema.org/EventCancelled" : "https://schema.org/EventScheduled",
    sport: "Boxing",
    url: `${SITE}${eventHref(e.id)}`,
    ...(e.venue ? { location: { "@type": "Place", name: e.venue, address: e.venue } } : {}),
    ...(main ? { competitor: [{ "@type": "Person", name: main.a }, { "@type": "Person", name: main.b }] } : {}),
  };
  return layout({ title, description, canonical: `${SITE}${eventHref(e.id)}`, body, jsonLd, active: "boxing" });
}

function notFound() {
  return layout({
    title: "Fight not found | FullSlate",
    description: "This boxing card could not be found.",
    canonical: `${SITE}/boxing`,
    body: `<p class="status">We couldn't find that card. <a href="/boxing">See the boxing schedule</a>.</p>`,
    active: "boxing",
  });
}

const html = (body, status = 200, extra = {}) =>
  new Response(body, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=300", ...extra } });

export async function boxingEventResponse(env, id) {
  const e = (await readBoxing(env)).events.find((x) => String(x.id) === id);
  return e ? html(boxingEventPage(e, env)) : html(notFound(), 404, { "X-Robots-Tag": "noindex" });
}

export async function boxingApi(env) {
  const data = await readBoxing(env);
  return Response.json({ ...data, watch: affiliateLinks(env) }, { headers: { "Cache-Control": "public, max-age=300" } });
}

// ---- Boxer pages ----

const DATA = "/data/boxers/";
const RES = { W: "Win", L: "Loss", D: "Draw", NC: "No contest" };

async function asset(env, origin, path) {
  if (!env.ASSETS) return null;
  const res = await env.ASSETS.fetch(new Request(origin + DATA + path));
  if (!res.ok) return null;
  try {
    return await res.json();
  } catch {
    return null;
  }
}

export async function boxerSlugs(env, origin) {
  const idx = await asset(env, origin, "_index.json");
  return Object.keys(idx?.boxers ?? {});
}

// The boxer's upcoming cards from the schedule, soonest first.
export function boxerBouts(events, slug, now = Date.now()) {
  const g = groupBoxing(events, now);
  const out = [];
  for (const e of [...g.live, ...g.upcoming]) {
    for (const b of e.bouts ?? []) {
      if (boxerSlug(b.a) === slug) out.push({ event: e, bout: b, name: b.a, opp: b.b });
      else if (boxerSlug(b.b) === slug) out.push({ event: e, bout: b, name: b.b, opp: b.a });
    }
  }
  return out.sort((x, y) => sortTime(x.event) - sortTime(y.event));
}

export const recordText = (r) => `${r.w}-${r.l}${r.d ? `-${r.d}` : ""}${r.nc ? ` (${r.nc} NC)` : ""}`;

function nextBox(next) {
  if (!next) return "";
  const e = next.event;
  const when = e.startsAt || e.ringWalkAt ? `<time datetime="${esc(e.startsAt || e.ringWalkAt)}" data-local="date-short">${esc(etDate.format(new Date(e.startsAt || e.ringWalkAt)))}</time>` : esc(utcDate.format(new Date(`${e.date}T12:00:00Z`)));
  const belts = beltText(next.bout);
  return `<section class="next-fight"><h2>Next Fight</h2><p><strong>vs ${boxerLink(next.opp)}</strong>${next.bout.weightClass ? ` · ${esc(next.bout.weightClass)}` : ""}${belts ? ` · <span class="belt">${esc(belts)}</span>` : ""}</p><p class="meta"><a href="${eventHref(e.id)}">${esc(e.title)}</a> · ${when}${e.ringWalkAt ? ` · ring walks about ${t(e.ringWalkAt)}` : ""}</p></section>`;
}

const day = (iso) => (iso ? new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" }).format(new Date(`${iso}T12:00:00Z`)) : "");

export function boxerPage(f, next = null, known = new Set()) {
  const r = f.record;
  const rec = recordText(r);
  const title = `${f.name} Boxing Record (${rec}) & Fight History | FullSlate`;
  const description = `${f.name} is ${rec}${r.ko ? ` with ${r.ko} KOs` : ""} as a pro boxer. Every pro fight with opponent, result, method, round, date and titles${next ? `, plus the next fight vs ${next.opp}` : ""}.`;
  const rows = f.fights
    .map((x) => {
      const oppSlug = boxerSlug(x.opp);
      const opp = known.has(oppSlug) ? `<a href="/boxing/fighter/${oppSlug}">${esc(x.opp)}</a>` : esc(x.opp);
      const how = [x.method, x.round && `R${x.round}${x.time ? ` ${x.time}` : ""}`].filter(Boolean).join(" · ");
      const meta = [day(x.date) || x.dateText, x.location].filter(Boolean).join(" · ");
      return `<li class="fight res-${esc((x.res || "NC").toLowerCase())}"><span class="res" title="${esc(RES[x.res] ?? "")}">${esc(x.res || "NC")}</span><div class="fight-body"><div class="opp">vs ${opp}${x.record ? ` <span class="small">(${esc(x.record)})</span>` : ""}</div>${how ? `<div class="how">${esc(how)}</div>` : ""}<div class="meta">${esc(meta)}</div>${x.notes ? `<div class="meta notes">${esc(x.notes)}</div>` : ""}</div></li>`;
    })
    .join("");
  const body = `
<article class="fighter-page">
  <p class="crumbs"><a href="/boxing">Boxing Schedule</a></p>
  <h1>${esc(f.name)}</h1>
  ${favButton(`boxing:${f.slug}`)}
  <p class="record"><span>Pro record</span> <strong>${esc(rec)}</strong> <span class="small">(W-L${r.d ? "-D" : ""})${r.ko ? ` · ${r.ko} KOs` : ""}</span></p>
  ${nextBox(next)}
  <section class="event card-full"><h2 class="pad">Pro Fight History</h2><ul class="fights">${rows}</ul></section>
  <p class="small note">Newest first. Record from <a href="${esc(f.wiki.url)}" rel="noopener">Wikipedia</a> (${esc(f.wiki.title)}), available under <a href="https://creativecommons.org/licenses/by-sa/4.0/" rel="license noopener">CC BY-SA 4.0</a>; updated daily, so the latest result may take a day or two.</p>
</article>`;
  const jsonLd = { "@context": "https://schema.org", "@type": "Person", name: f.name, url: `${SITE}/boxing/fighter/${f.slug}`, description: `Professional boxer, record ${rec}.` };
  return layout({ title, description, canonical: `${SITE}/boxing/fighter/${f.slug}`, body, jsonLd, active: "boxing" });
}

function noRecordPage(name, slug, next) {
  return layout({
    title: `${name}: Boxing Record | FullSlate`,
    description: `${name}'s next fight, start time and where to watch.`,
    canonical: `${SITE}/boxing/fighter/${slug}`,
    body: `<article class="fighter-page"><p class="crumbs"><a href="/boxing">Boxing Schedule</a></p><h1>${esc(name)}</h1>${favButton(`boxing:${slug}`)}<p class="status">We don't have this boxer's full record yet.</p>${nextBox(next)}</article>`,
    active: "boxing",
  });
}

const titleCase = (slug) => slug.split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");

export async function boxerResponse(request, env, raw) {
  const origin = new URL(request.url).origin;
  const slug = boxerSlug(decodeURIComponent(raw));
  if (!slug) return html(notFound(), 404, { "X-Robots-Tag": "noindex" });
  if (slug !== raw) return Response.redirect(`${origin}/boxing/fighter/${slug}`, 301);
  const { events } = await readBoxing(env);
  const next = boxerBouts(events, slug)[0] ?? null;
  const [f, idx] = await Promise.all([asset(env, origin, `${slug}.json`), asset(env, origin, "_index.json")]);
  const known = new Set(Object.keys(idx?.boxers ?? {}));
  if (f?.fights?.length) return html(boxerPage(f, next, known), 200, { "Cache-Control": "public, max-age=3600" });
  if (next) return html(noRecordPage(next.name, slug, next), 200, { "X-Robots-Tag": "noindex" });
  return html(noRecordPage(titleCase(slug), slug, null), 404, { "X-Robots-Tag": "noindex" });
}
