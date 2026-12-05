// Builds public/data/fighters/*.json: every UFC fighter's UFC-only fight
// history, from ufcstats.com data as published daily in CSV form by
// github.com/Greco1899/scrape_ufc_stats. Run: node scripts/build-fighters.mjs
// A GitHub Action (.github/workflows/fighter-data.yml) runs it every day.
// It never touches the UFCalendar API.
import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { fighterSlug } from "../public/fighter-slug.js";

const SRC = process.env.FIGHTER_DATA_SRC || "https://raw.githubusercontent.com/Greco1899/scrape_ufc_stats/main";
const OUT = fileURLToPath(new URL("../public/data/fighters/", import.meta.url));

// Minimal RFC 4180 CSV parser -> array of objects keyed by header.
export function parseCsv(text) {
  const rows = [];
  let row = [], field = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') q = false;
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.length > 1 || row[0] !== "") rows.push(row);
      row = [];
    } else field += c;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  const [head, ...body] = rows;
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), (r[i] ?? "").trim()])));
}

const idOf = (url) => String(url).split("/").filter(Boolean).pop();
const clean = (s) => (s === "--" ? "" : s);

const DIVISION_LBS = { Strawweight: 115, Flyweight: 125, Bantamweight: 135, Featherweight: 145, Lightweight: 155, Welterweight: 170, Middleweight: 185, "Light Heavyweight": 205, Heavyweight: 240 };
function divisionLbs(wc) {
  const s = String(wc);
  for (const k of ["Light Heavyweight", ...Object.keys(DIVISION_LBS)]) if (s.includes(k)) return DIVISION_LBS[k];
  const n = s.match(/(\d{3})/);
  return n ? Number(n[1]) : null;
}
function divisionName(lbs) {
  let best = null, gap = Infinity;
  for (const [k, v] of Object.entries(DIVISION_LBS)) if (Math.abs(v - lbs) < gap) { best = k; gap = Math.abs(v - lbs); }
  return best;
}

function isoDate(s) {
  const d = new Date(`${s} 12:00 UTC`);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
}

function resultCode(s) {
  const r = String(s).toUpperCase();
  return { W: "W", L: "L", D: "D", NC: "NC" }[r] ?? "";
}

// Pure transform from the four CSV tables to { files, index, dupes }.
export function buildFighters({ events, results, details, tott }) {
  const eventInfo = new Map(events.map((e) => [e.EVENT, { date: isoDate(e.DATE), location: e.LOCATION }]));
  const tottById = new Map(tott.map((t) => [idOf(t.URL), t]));

  const fighters = new Map(); // id -> fighter
  const byName = new Map(); // name -> [id]
  for (const d of details) {
    const id = idOf(d.URL);
    const name = `${d.FIRST} ${d.LAST}`.trim();
    if (!name) continue;
    const t = tottById.get(id) ?? {};
    const weight = Number.parseInt(t.WEIGHT, 10) || null;
    fighters.set(id, {
      id, name, nickname: d.NICKNAME || "",
      height: clean(t.HEIGHT ?? ""), reach: clean(t.REACH ?? ""), stance: t.STANCE ?? "", weight,
      fights: [],
    });
    byName.set(name, [...(byName.get(name) ?? []), id]);
  }

  // Name in a bout -> fighter id. Same-name fighters are told apart by the
  // listed weight closest to the bout's weight class.
  const resolve = (name, wc) => {
    const ids = byName.get(name);
    if (!ids) {
      const id = `name:${name}`;
      if (!fighters.has(id)) {
        fighters.set(id, { id, name, nickname: "", height: "", reach: "", stance: "", weight: null, fights: [] });
        byName.set(name, [id]);
      }
      return id;
    }
    if (ids.length === 1) return ids[0];
    const lbs = divisionLbs(wc);
    if (!lbs) return ids[0];
    return [...ids].sort((x, y) => Math.abs((fighters.get(x).weight ?? 999) - lbs) - Math.abs((fighters.get(y).weight ?? 999) - lbs))[0];
  };

  for (const r of results) {
    const names = r.BOUT.split(/\s+vs\.\s+/);
    if (names.length !== 2) continue;
    const [oa, ob] = r.OUTCOME.split("/");
    const ev = eventInfo.get(r.EVENT) ?? { date: "", location: "" };
    const wc = r.WEIGHTCLASS.replace(/\s*Bout$/i, "");
    const method = r.METHOD;
    const isDecision = /decision/i.test(method);
    const base = {
      date: ev.date, event: r.EVENT, wc: wc.replace(/^UFC\s+/, "").replace(/\s*Title$/i, "").trim(),
      title: /title/i.test(wc), method, detail: isDecision ? "" : r.DETAILS, round: r.ROUND, time: r.TIME,
    };
    const ia = resolve(names[0].trim(), wc), ib = resolve(names[1].trim(), wc);
    fighters.get(ia).fights.push({ ...base, res: resultCode(oa), opp: ib });
    fighters.get(ib).fights.push({ ...base, res: resultCode(ob), opp: ia });
  }

  // Slugs: plain name slug, or name + division when two fighters share a name.
  const active = [...fighters.values()].filter((f) => f.fights.length);
  const groups = new Map();
  for (const f of active) {
    const s = fighterSlug(f.name);
    if (s) groups.set(s, [...(groups.get(s) ?? []), f]);
  }
  const dupes = {};
  for (const [s, list] of groups) {
    if (list.length === 1) { list[0].slug = s; continue; }
    const used = new Set();
    for (const f of list) {
      const wcs = f.fights.map((x) => x.wc).filter((w) => DIVISION_LBS[w]);
      const common = wcs.sort((a, b) => wcs.filter((w) => w === b).length - wcs.filter((w) => w === a).length)[0];
      let slug = `${s}-${fighterSlug(common ?? (f.weight ? divisionName(f.weight) : f.id))}`;
      if (used.has(slug)) slug = `${slug}-${fighterSlug(f.id).slice(0, 6)}`;
      used.add(slug);
      f.slug = slug;
    }
    dupes[s] = list.map((f) => ({ slug: f.slug, name: f.name, division: f.slug.slice(s.length + 1) }));
  }

  const files = {};
  const index = {};
  for (const f of active) {
    if (!f.slug) continue;
    const fights = f.fights
      .map((x) => {
        const o = fighters.get(x.opp);
        return { ...x, opp: o.name, oppSlug: o.slug ?? "" };
      })
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
    const record = { w: 0, l: 0, d: 0, nc: 0 };
    for (const x of fights) {
      if (x.res === "W") record.w++;
      else if (x.res === "L") record.l++;
      else if (x.res === "D") record.d++;
      else record.nc++;
    }
    files[f.slug] = {
      name: f.name, slug: f.slug, nickname: f.nickname, height: f.height, reach: f.reach, stance: f.stance,
      record, fights,
    };
    index[f.slug] = [f.name, fights[0]?.date ?? ""];
  }
  const dataThrough = Object.values(index).reduce((m, [, d]) => (d > m ? d : m), "");
  return { files, index, dupes, dataThrough };
}

async function getCsv(name) {
  const res = await fetch(`${SRC}/${name}`);
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  return parseCsv(await res.text());
}

async function main() {
  const [events, results, details, tott] = await Promise.all(
    ["ufc_event_details.csv", "ufc_fight_results.csv", "ufc_fighter_details.csv", "ufc_fighter_tott.csv"].map(getCsv),
  );
  const { files, index, dupes, dataThrough } = buildFighters({ events, results, details, tott });
  const count = Object.keys(files).length;
  // Guard against a broken or truncated upstream file wiping the pages.
  if (count < 2500) throw new Error(`Only ${count} fighters parsed; refusing to overwrite`);
  await mkdir(OUT, { recursive: true });
  for (const f of await readdir(OUT)) if (f.endsWith(".json")) await rm(OUT + f);
  for (const [slug, data] of Object.entries(files)) await writeFile(`${OUT}${slug}.json`, JSON.stringify(data));
  await writeFile(`${OUT}_index.json`, JSON.stringify({ dataThrough, fighters: index }));
  await writeFile(`${OUT}_dupes.json`, JSON.stringify(dupes));
  console.log(`Wrote ${count} fighters, data through ${dataThrough}, ${Object.keys(dupes).length} shared names`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
