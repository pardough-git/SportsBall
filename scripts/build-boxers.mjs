// Builds public/data/boxers/*.json: the pro record of every boxer on the
// hand-checked boxing schedule (src/boxing-data.js), from the "Professional
// boxing record" table of their English Wikipedia article (CC BY-SA 4.0; the
// pages credit and link the article). One or two API calls per boxer, one
// at a time. Run: node scripts/build-boxers.mjs
// A GitHub Action (.github/workflows/boxer-data.yml) runs it every day.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { BOXING_EVENTS, BOXER_WIKI } from "../src/boxing-data.js";
import { boxerSlug, isRealBoxer } from "../public/boxing-shared.js";

const API = process.env.WIKI_API || "https://en.wikipedia.org/w/api.php";
const OUT = fileURLToPath(new URL("../public/data/boxers/", import.meta.url));
const UA = "FullSlateBot/1.0 (https://fullslate.live; hello@fullslate.live)";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- HTML table parsing (Wikipedia's parsed article HTML) ----

const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", minus: "−" };
export function text(html) {
  return String(html ?? "")
    .replace(/<sup[^>]*class="[^"]*reference[^"]*"[^>]*>[\s\S]*?<\/sup>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => ENT[n.toLowerCase()] ?? m)
    .replace(/\[\d+\]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const tableRows = (inner) =>
  inner.split(/<tr[\s>]/i).slice(1)
    .map((r) => [...r.matchAll(/<t[hd](?![a-z])[^>]*>([\s\S]*?)(?=<t[hd](?![a-z])|<\/tr>|$)/gi)].map((c) => text(c[1])))
    .filter((r) => r.length);

// Every <table class="wikitable"> as { heading, rows }, where heading is the
// id of the nearest heading above it ("Professional_boxing_record").
export function wikiTables(html) {
  const out = [];
  const re = /<h[2-4][^>]*\sid="([^"]+)"|<table[^>]*class="[^"]*wikitable[^"]*"[^>]*>([\s\S]*?)<\/table>/gi;
  let heading = "", m;
  while ((m = re.exec(html))) {
    if (m[1]) heading = m[1];
    else out.push({ heading, rows: tableRows(m[2]) });
  }
  return out;
}

const isFightTable = (rows) => {
  const h = (rows[0] ?? []).map((x) => x.toLowerCase());
  return h.some((x) => /opponent/.test(x)) && h.some((x) => /^res/.test(x)) && h.some((x) => /^(type|method)/.test(x));
};
const OTHER = /exhibition|amateur|kickbox|mixed_martial|mma|bare_knuckle|muay/i;

// The pro record table: under a "Professional boxing record" heading, else a
// "Boxing record" one, else the only fight table not under an amateur,
// exhibition or other-sport heading.
export function recordTable(html) {
  const fights = wikiTables(html).filter((t) => isFightTable(t.rows));
  const pick =
    fights.find((t) => /professional_boxing_record/i.test(t.heading)) ??
    fights.find((t) => /boxing_record/i.test(t.heading) && !OTHER.test(t.heading)) ??
    (fights.filter((t) => !OTHER.test(t.heading)).length === 1 ? fights.find((t) => !OTHER.test(t.heading)) : null);
  return pick?.rows ?? null;
}

const RESULT = { win: "W", loss: "L", draw: "D", nc: "NC", "no contest": "NC", "no decision": "NC" };

export function isoDate(s) {
  const d = new Date(`${String(s).replace(/(\d+)(st|nd|rd|th)/, "$1")} 12:00 UTC`);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
}

// The record table, newest fight first. Returns null when the HTML has none.
export function parseRecord(html) {
  const table = recordTable(html);
  if (!table) return null;
  const head = table[0].map((h) => h.toLowerCase());
  const col = (re) => head.findIndex((h) => re.test(h));
  const c = {
    no: col(/^no\.?$/), res: col(/^res/), record: col(/^record/), opp: col(/opponent/), type: col(/^type|method/),
    round: col(/^round/), time: col(/^time/), date: col(/^date/), loc: col(/location/), notes: col(/notes/),
  };
  const fights = [];
  for (const r of table.slice(1)) {
    const res = RESULT[String(r[c.res] ?? "").toLowerCase()];
    if (!res || !r[c.opp]) continue;
    let round = c.round >= 0 ? r[c.round] ?? "" : "";
    let time = c.time >= 0 ? r[c.time] ?? "" : "";
    const rt = round.match(/^(\d+)\s*(?:\((\d+)\))?\s*,?\s*(\d+:\d{2})?/);
    if (rt) {
      round = rt[1];
      time ||= rt[3] ?? "";
    }
    const dateText = c.date >= 0 ? r[c.date] ?? "" : "";
    fights.push({
      no: Number(r[c.no]) || null,
      res,
      record: c.record >= 0 ? r[c.record] ?? "" : "",
      opp: r[c.opp],
      method: c.type >= 0 ? r[c.type] ?? "" : "",
      round,
      time,
      date: isoDate(dateText),
      dateText,
      location: c.loc >= 0 ? r[c.loc] ?? "" : "",
      notes: c.notes >= 0 ? r[c.notes] ?? "" : "",
    });
  }
  if (!fights.length) return null;
  // Wikipedia lists newest first; sort anyway in case an article doesn't.
  fights.sort((a, b) => (b.no ?? 0) - (a.no ?? 0) || String(b.date).localeCompare(String(a.date)));
  return fights;
}

export function tally(fights) {
  const r = { w: 0, l: 0, d: 0, nc: 0, ko: 0 };
  for (const f of fights) {
    if (f.res === "W") {
      r.w++;
      if (/^(t?ko|rtd)/i.test(f.method)) r.ko++;
    } else if (f.res === "L") r.l++;
    else if (f.res === "D") r.d++;
    else r.nc++;
  }
  return r;
}

// ---- Wikipedia ----

async function parsePage(title) {
  const q = new URLSearchParams({ action: "parse", page: title, prop: "text", redirects: "1", format: "json", formatversion: "2", maxlag: "5" });
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(`${API}?${q}`, { headers: { "User-Agent": UA, "Api-User-Agent": UA, Accept: "application/json" } });
    if (res.status === 429 || res.status >= 500) {
      await sleep(5000 * (attempt + 1));
      continue;
    }
    if (!res.ok) throw new Error(`Wikipedia ${res.status} for ${title}`);
    const body = await res.json();
    if (body.error?.code === "missingtitle") return null;
    if (body.error?.code === "maxlag") {
      await sleep(5000);
      continue;
    }
    if (body.error) throw new Error(`Wikipedia ${body.error.code} for ${title}`);
    return { title: body.parse.title, html: body.parse.text };
  }
  throw new Error(`Wikipedia busy for ${title}`);
}

export function scheduleBoxers(events = BOXING_EVENTS) {
  const names = new Map();
  for (const e of events) for (const b of e.bouts ?? []) for (const n of [b.a, b.b]) if (isRealBoxer(n)) names.set(boxerSlug(n), n);
  return names;
}

async function findRecord(slug, name) {
  if (BOXER_WIKI[slug] === false) return null;
  const plain = name.replace(/\s+(Jr\.?|Sr\.?)$/i, "");
  const titles = [...new Set([BOXER_WIKI[slug], `${name} (boxer)`, name, plain !== name ? `${plain} (boxer)` : null, plain !== name ? plain : null].filter(Boolean))];
  for (const t of titles) {
    const page = await parsePage(t);
    await sleep(800);
    if (!page) continue;
    const fights = parseRecord(page.html);
    if (fights) return { title: page.title, fights };
  }
  return null;
}

async function readJson(path) {
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch {
    return null;
  }
}

async function main() {
  await mkdir(OUT, { recursive: true });
  const prev = (await readJson(`${OUT}_index.json`))?.boxers ?? {};
  const index = {};
  const missing = [];
  let errors = 0;
  for (const [slug, name] of scheduleBoxers()) {
    try {
      const found = await findRecord(slug, name);
      if (!found) {
        missing.push(name);
        continue;
      }
      const record = tally(found.fights);
      const wiki = { title: found.title, url: `https://en.wikipedia.org/wiki/${encodeURIComponent(found.title.replace(/ /g, "_"))}` };
      await writeFile(`${OUT}${slug}.json`, JSON.stringify({ slug, name, record, wiki, fights: found.fights }) + "\n");
      index[slug] = { name, record };
      const last = found.fights[0];
      console.log(`${name}: ${record.w}-${record.l}-${record.d} (${record.ko} KO), ${found.fights.length} fights, last ${last.res} vs ${last.opp} ${last.date} [${found.title}]`);
    } catch (err) {
      errors++;
      console.error(String(err?.message ?? err));
      if (prev[slug]) index[slug] = prev[slug]; // keep yesterday's file
    }
  }
  const total = scheduleBoxers().size;
  // Boxers who dropped off the schedule keep their pages (last known record).
  for (const [slug, v] of Object.entries(prev)) if (!index[slug] && !scheduleBoxers().has(slug)) index[slug] = v;
  console.log(`Records for ${Object.keys(index).length} boxers (${total} on the schedule). No Wikipedia record: ${missing.join(", ") || "none"}.`);
  const have = [...scheduleBoxers().keys()].filter((s) => index[s]).length;
  if (have < total / 2) throw new Error(`Only ${have} of ${total} records found; not writing the index.`);
  if (errors > total / 3) throw new Error(`${errors} Wikipedia errors; not writing the index.`);
  const sorted = Object.fromEntries(Object.entries(index).sort(([a], [b]) => a.localeCompare(b)));
  await writeFile(`${OUT}_index.json`, JSON.stringify({ boxers: sorted }, null, 1) + "\n");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
