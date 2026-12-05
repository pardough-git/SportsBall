// Fighter pages: /ufc/fighter/<slug> lists a fighter's UFC fights only.
// Data is static JSON in public/data/fighters/, rebuilt daily from UFCStats by
// scripts/build-fighters.mjs. Never calls the UFCalendar API.
import { layout, esc, SITE, favButton } from "./pages.js";
import { fighterSlug } from "../public/fighter-slug.js";
import { FIGHTER_ALIASES } from "./fighter-aliases.js";

const DATA = "/data/fighters/";
const fmtDate = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" });
const day = (iso) => (iso ? fmtDate.format(new Date(`${iso}T12:00:00Z`)) : "");
const RES = { W: "Win", L: "Loss", D: "Draw", NC: "No contest" };

export const fighterHref = (slug) => `/ufc/fighter/${slug}`;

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

export async function fighterSlugs(env, origin) {
  const idx = await asset(env, origin, "_index.json");
  return Object.keys(idx?.fighters ?? {});
}

// The fighter's next scheduled UFC bout from the cached schedule, if any.
function nextBout(events, slug, now = Date.now()) {
  const upcoming = (events ?? [])
    .filter((e) => e.status !== "completed" && e.status !== "cancelled" && Date.parse(e.startsAt) > now - 86400000)
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  for (const e of upcoming) {
    for (const b of e.bouts ?? []) {
      const sa = fighterSlug(b.a), sb = fighterSlug(b.b);
      const match = (s) => s === slug || FIGHTER_ALIASES[s] === slug;
      if (match(sa)) return { event: e, name: b.a, opp: b.b, wc: b.weightClass };
      if (match(sb)) return { event: e, name: b.b, opp: b.a, wc: b.weightClass };
    }
  }
  return null;
}

function recordText(r) {
  return `${r.w}-${r.l}${r.d ? `-${r.d}` : ""}${r.nc ? ` (${r.nc} NC)` : ""}`;
}

function nextBox(next) {
  if (!next) return "";
  const when = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric", year: "numeric" }).format(new Date(next.event.startsAt));
  return `<section class="next-fight"><h2>Next Fight</h2><p><strong>vs <a href="${fighterHref(fighterSlug(next.opp))}">${esc(next.opp)}</a></strong>${next.wc ? ` · ${esc(next.wc)}` : ""}</p><p class="meta"><a href="/ufc/${encodeURIComponent(next.event.id)}">${esc(next.event.title)}</a> · <time datetime="${esc(next.event.startsAt)}" data-local="date-short">${esc(when)}</time></p></section>`;
}

export function fighterPage(f, next = null) {
  const r = f.record;
  const rec = recordText(r);
  const last = f.fights[0];
  const title = `${f.name} UFC Record (${rec}) & Fight History | FullSlate`;
  const description = `${f.name}${f.nickname ? ` "${f.nickname}"` : ""} is ${rec} in the UFC. Every UFC fight with opponent, result, method, round and event${last ? `, most recently vs ${last.opp} (${day(last.date)})` : ""}.`;
  const facts = [f.height && `Height ${f.height}`, f.reach && `Reach ${f.reach}`, f.stance && `${f.stance} stance`].filter(Boolean).join(" · ");
  const rows = f.fights
    .map((x) => {
      const opp = x.oppSlug ? `<a href="${fighterHref(x.oppSlug)}">${esc(x.opp)}</a>` : esc(x.opp);
      const how = [x.method && (x.detail ? `${x.method} (${x.detail})` : x.method), x.round && `R${x.round}${x.time ? ` ${x.time}` : ""}`].filter(Boolean).join(" · ");
      const tags = [x.wc, x.title ? "Title fight" : ""].filter(Boolean).join(" · ");
      return `<li class="fight res-${esc(x.res || "NC").toLowerCase()}"><span class="res" title="${esc(RES[x.res] ?? "")}">${esc(x.res || "NC")}</span><div class="fight-body"><div class="opp">vs ${opp}</div><div class="how">${esc(how)}</div><div class="meta">${x.ev ? `<a href="/ufc/${encodeURIComponent(x.ev)}">${esc(x.event)}</a>` : esc(x.event)} · ${esc(day(x.date))}${tags ? ` · ${esc(tags)}` : ""}</div></div></li>`;
    })
    .join("");
  const body = `
<article class="fighter-page">
  <p class="crumbs"><a href="/">UFC Schedule</a></p>
  <h1>${esc(f.name)}</h1>
  ${favButton(`ufc:${f.slug}`)}
  ${f.nickname ? `<p class="nick">"${esc(f.nickname)}"</p>` : ""}
  <p class="record"><span>UFC record</span> <strong>${esc(rec)}</strong> <span class="small">(W-L${r.d ? "-D" : ""})</span></p>
  ${facts ? `<p class="facts">${esc(facts)}</p>` : ""}
  ${nextBox(next)}
  <section class="event card-full"><h2 class="pad">UFC Fight History</h2><ul class="fights">${rows}</ul></section>
  <p class="small note">UFC fights only (not other promotions), newest first. Results usually appear a few days after each event. Source: UFCStats.</p>
</article>`;
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Person",
    name: f.name,
    ...(f.nickname ? { alternateName: f.nickname } : {}),
    url: `${SITE}${fighterHref(f.slug)}`,
    description: `UFC fighter, record ${rec}.`,
  };
  return layout({ title, description, canonical: `${SITE}${fighterHref(f.slug)}`, body, jsonLd });
}

function choicePage(base, list) {
  const name = list[0]?.name ?? base;
  const items = list.map((d) => `<li><a href="${fighterHref(d.slug)}">${esc(d.name)} (${esc(d.division.replace(/-/g, " "))})</a></li>`).join("");
  return layout({
    title: `${name}: UFC Fighters | FullSlate`,
    description: `More than one UFC fighter is named ${name}. Pick one to see their UFC fight history.`,
    canonical: `${SITE}${fighterHref(base)}`,
    body: `<article class="prose"><p class="crumbs"><a href="/">UFC Schedule</a></p><h1>${esc(name)}</h1><p>More than one UFC fighter has this name:</p><ul>${items}</ul></article>`,
  });
}

function noHistoryPage(name, next, slug = "") {
  return layout({
    title: `${name}: UFC Fight History | FullSlate`,
    description: `${name} has no UFC fights on record yet.`,
    canonical: SITE,
    body: `<article class="fighter-page"><p class="crumbs"><a href="/">UFC Schedule</a></p><h1>${esc(name)}</h1>${slug ? favButton(`ufc:${slug}`) : ""}<p class="status">No UFC fights on record yet${next ? ". This looks like a UFC debut" : ""}. New results usually show up a few days after an event.</p>${nextBox(next)}</article>`,
  });
}

const titleCase = (slug) => slug.split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");

// Handles /ufc/fighter/<raw>. readSchedule() returns the cached UFC data.
export async function fighterResponse(request, env, raw, readSchedule) {
  const origin = new URL(request.url).origin;
  const html = (body, status = 200, extra = {}) =>
    new Response(body, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=3600", ...extra } });
  const slug = fighterSlug(decodeURIComponent(raw));
  if (!slug) return html(noHistoryPage("Fighter", null), 404, { "X-Robots-Tag": "noindex" });
  const target = FIGHTER_ALIASES[slug] ?? (slug !== raw ? slug : null);
  if (target) return Response.redirect(origin + fighterHref(target), 301);

  const schedule = await readSchedule().catch(() => null);
  const next = nextBout(schedule?.events, slug);
  const f = await asset(env, origin, `${slug}.json`);
  if (f?.fights) return html(fighterPage(f, next));
  const dupes = (await asset(env, origin, "_dupes.json"))?.[slug];
  if (dupes?.length) return html(choicePage(slug, dupes));
  return html(noHistoryPage(next?.name ?? titleCase(slug), next, slug), 404, { "X-Robots-Tag": "noindex", "Cache-Control": "public, max-age=600" });
}
