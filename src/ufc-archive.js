// Past UFC events: /ufc/past lists every card since ARCHIVE_FROM (see
// scripts/build-fighters.mjs) and /ufc/<id> shows one card's full results
// when the live schedule no longer has it. Data is static JSON
// (public/data/ufc-past.json), rebuilt daily from UFCStats with the fighter
// pages. Never calls the UFCalendar API or ESPN.
import { layout, esc, SITE } from "./pages.js";
import { fighterHref } from "./fighters.js";

const DATA = "/data/ufc-past.json";
export const PAST_PATH = "/ufc/past";
const fmtDay = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric", year: "numeric" });
const fmtLong = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric", year: "numeric" });
const fmtMonth = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long", year: "numeric" });
const at = (iso) => new Date(`${iso}T12:00:00Z`);

export const isNumbered = (title) => /^UFC\s+\d+\b/i.test(String(title));
export const kindOf = (e) => (isNumbered(e.title) ? "Numbered event" : "Fight Night");
export const pastHref = (e) => `/ufc/${encodeURIComponent(e.slug)}`;

export async function readArchive(env, origin) {
  if (!env.ASSETS) return null;
  const res = await env.ASSETS.fetch(new Request(origin + DATA));
  if (!res.ok) return null;
  try {
    return await res.json();
  } catch {
    return null;
  }
}

// "Decision - Unanimous" -> "Unanimous decision", "KO/TKO" stays.
export function methodLabel(m) {
  const s = String(m ?? "").trim();
  const d = s.match(/^Decision\s*-\s*(\w+)/i);
  if (d) return `${d[1].charAt(0).toUpperCase()}${d[1].slice(1).toLowerCase()} decision`;
  if (/^TKO\s*-\s*Doctor/i.test(s)) return "TKO (doctor stoppage)";
  if (/^Overturned/i.test(s)) return "No contest (overturned)";
  if (/^Could Not Continue/i.test(s)) return "No contest (could not continue)";
  return s;
}

// One line: "KO/TKO (Punch to head) · R2 4:58" or "Unanimous decision (30-27, 30-27, 29-28)".
export function howText(b) {
  const m = methodLabel(b.method);
  const extra = b.scores?.length ? b.scores.map(([x, y]) => `${x}-${y}`).join(", ") : b.detail ?? "";
  const decision = /decision/i.test(m);
  return [extra ? `${m} (${extra})` : m, !decision && b.round ? `R${b.round}${b.time ? ` ${b.time}` : ""}` : decision && b.round ? `${b.round} rounds` : ""]
    .filter(Boolean)
    .join(" · ");
}

const name = (n, slug) => (slug ? `<a class="f" href="${fighterHref(slug)}">${esc(n)}</a>` : `<span class="f">${esc(n)}</span>`);

// Plain-text headline result for lists: "Stirling def. Prochazka (KO/TKO, R2)".
function headline(b) {
  if (!b) return "";
  const last = (n) => String(n).split(/\s+/).slice(-1)[0];
  if (b.winner) {
    const [w, l] = b.winner === "a" ? [b.a, b.b] : [b.b, b.a];
    const m = methodLabel(b.method);
    return `${last(w)} def. ${last(l)} (${m}${/decision/i.test(m) ? "" : `, R${b.round}`})`;
  }
  return `${b.a} vs ${b.b}: ${b.res === "D" ? "Draw" : "No contest"}`;
}

function boutLi(b, i) {
  const [x, y] = b.winner === "b" ? [["b", b.b, b.bSlug], ["a", b.a, b.aSlug]] : [["a", b.a, b.aSlug], ["b", b.b, b.bSlug]];
  const side = ([key, n, slug]) =>
    b.winner ? `<span class="side ${b.winner === key ? "won" : "lost"}">${name(n, slug)}${b.winner === key ? `<span class="wmark">W</span>` : ""}</span>` : name(n, slug);
  const vs = b.winner ? "def." : b.res === "D" ? "drew with" : "vs";
  const tags = [i === 0 ? "Main event" : "", b.wc, b.title ? "Title fight" : "", !b.winner ? (b.res === "D" ? "Draw" : "No contest") : ""].filter(Boolean).join(" · ");
  return `<li class="bout done"><div class="names">${side(x)}<span class="vs">${vs}</span>${side(y)}</div><div class="how">${esc(howText(b))}</div><div class="meta">${esc(tags)}</div></li>`;
}

export function pastEventPage(e, archive) {
  const main = e.bouts[0];
  const date = fmtLong.format(at(e.date));
  const title = `${e.title} Results: Full Card, Winners & Methods | FullSlate`;
  const description = `${e.title} results from ${date}${e.location ? ` in ${e.location}` : ""}. ${main ? `${headline(main)}. ` : ""}Every fight with winner, method, round and time.`;
  const list = archive?.events ?? [];
  const i = list.findIndex((x) => x.slug === e.slug);
  const newer = i > 0 ? list[i - 1] : null, older = i >= 0 ? list[i + 1] : null;
  const nav = [older && `<a href="${pastHref(older)}">← ${esc(older.title)}</a>`, newer && `<a href="${pastHref(newer)}">${esc(newer.title)} →</a>`].filter(Boolean).join("");
  const body = `
<article class="event-page past-event">
  <p class="crumbs"><a href="/">UFC Schedule</a> › <a href="${PAST_PATH}">Past Events</a></p>
  <h1>${esc(e.title)}</h1>
  <p class="when">${esc(date)} · <span class="kind${isNumbered(e.title) ? " num" : ""}">${esc(kindOf(e))}</span></p>
  ${e.location ? `<p class="venue">${esc(e.location)}</p>` : ""}
  <section class="event card-full"><h2 class="pad">Results</h2><ul class="bouts">${e.bouts.map(boutLi).join("")}</ul></section>
  ${nav ? `<nav class="past-nav">${nav}</nav>` : ""}
  <p class="small note">Official results from UFCStats. Decisions list the three judges' scores, winner first.</p>
</article>`;
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "SportsEvent",
    name: e.title,
    startDate: e.date,
    eventStatus: "https://schema.org/EventScheduled",
    sport: "Mixed Martial Arts",
    url: `${SITE}${pastHref(e)}`,
    ...(e.location ? { location: { "@type": "Place", name: e.location, address: e.location } } : {}),
    ...(main ? { competitor: [{ "@type": "Person", name: main.a }, { "@type": "Person", name: main.b }] } : {}),
  };
  return layout({ title, description, canonical: `${SITE}${pastHref(e)}`, body, jsonLd });
}

export function pastListPage(archive) {
  const events = archive?.events ?? [];
  const months = new Map();
  for (const e of events) {
    const k = fmtMonth.format(at(e.date));
    months.set(k, [...(months.get(k) ?? []), e]);
  }
  const card = (e) => {
    const n = isNumbered(e.title);
    return `<li><a class="past-card" href="${pastHref(e)}"><span class="when">${esc(fmtDay.format(at(e.date)))}<span class="kind${n ? " num" : ""}">${esc(kindOf(e))}</span></span><span class="title">${esc(e.title)}</span><span class="headline">${esc(headline(e.bouts[0]))}</span>${e.location ? `<span class="venue">${esc(e.location)}</span>` : ""}</a></li>`;
  };
  const sections = [...months]
    .map(([m, list]) => `<h2>${esc(m)}</h2><ul class="past-list">${list.map(card).join("")}</ul>`)
    .join("");
  const since = archive?.from ? fmtMonth.format(at(archive.from)) : "";
  const body = `
<article class="past-page">
  <p class="crumbs"><a href="/">UFC Schedule</a></p>
  <h1>Past UFC Events &amp; Results</h1>
  <p class="intro">Every UFC card${since ? ` since ${esc(since)}` : ""}, numbered events and Fight Nights, newest first. Tap a card for every fight's winner, method, round and time.</p>
  ${sections || `<p class="status">No past events yet.</p>`}
  <p class="small note">Official results from UFCStats, usually added a few days after each event. The latest card's live results are on the <a href="/">UFC Schedule</a>.</p>
</article>`;
  return layout({
    title: "Past UFC Events & Results: Every Recent Card | FullSlate",
    description: `Results from every recent UFC event${since ? ` since ${since}` : ""}: numbered cards and Fight Nights with winner, method, round and time for every fight.`,
    canonical: `${SITE}${PAST_PATH}`,
    body,
  });
}

const html = (body, status = 200, extra = {}) =>
  new Response(body, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=3600", ...extra } });

export async function pastListResponse(request, env) {
  return html(pastListPage(await readArchive(env, new URL(request.url).origin)));
}

// Archived card for /ufc/<id>, or null so the live schedule can answer.
export async function pastEventResponse(request, env, id) {
  const archive = await readArchive(env, new URL(request.url).origin).catch(() => null);
  const e = archive?.events?.find((x) => x.slug === id);
  return e ? html(pastEventPage(e, archive)) : null;
}

export async function pastSlugs(env, origin) {
  return ((await readArchive(env, origin))?.events ?? []).map((e) => e.slug);
}
