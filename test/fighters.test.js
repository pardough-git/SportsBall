import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { fighterSlug, fighterPath, isRealFighter } from "../public/fighter-slug.js";
import { parseCsv, buildFighters } from "../scripts/build-fighters.mjs";
import { fighterPage, fighterResponse } from "../src/fighters.js";
import { eventPage, sitemap } from "../src/pages.js";

test("fighter slugs drop accents and punctuation", () => {
  assert.equal(fighterSlug("Ion Cuțelaba"), "ion-cutelaba");
  assert.equal(fighterSlug("Sean Clancy Jr."), "sean-clancy-jr");
  assert.equal(fighterSlug("Dricus Du Plessis"), "dricus-du-plessis");
  assert.equal(fighterSlug("Jan Błachowicz"), "jan-blachowicz");
  assert.equal(fighterPath("Ian Machado Garry"), "/ufc/fighter/ian-machado-garry");
  assert.equal(isRealFighter("TBA"), false);
});

test("CSV parser handles quotes and commas", () => {
  const rows = parseCsv('A,B\n"x, y","say ""hi"""\r\n1,2\n');
  assert.deepEqual(rows, [{ A: "x, y", B: 'say "hi"' }, { A: "1", B: "2" }]);
});

const tables = {
  events: [
    { EVENT: "UFC 300: A vs. B", DATE: "April 13, 2024", LOCATION: "Las Vegas" },
    { EVENT: "UFC Fight Night: C", DATE: "May 4, 2024", LOCATION: "Vegas" },
  ],
  results: [
    { EVENT: "UFC 300: A vs. B", BOUT: "Al Ace vs. Bo Bee", OUTCOME: "W/L", WEIGHTCLASS: "UFC Lightweight Title Bout", METHOD: "Submission", ROUND: "2", TIME: "3:10", DETAILS: "Rear Naked Choke" },
    { EVENT: "UFC Fight Night: C", BOUT: "Bo Bee vs. Al Ace", OUTCOME: "NC/NC", WEIGHTCLASS: "Lightweight Bout", METHOD: "Overturned", ROUND: "1", TIME: "1:00", DETAILS: "" },
    { EVENT: "UFC Fight Night: C", BOUT: "Bruno Silva vs. Bo Bee", OUTCOME: "W/L", WEIGHTCLASS: "Flyweight Bout", METHOD: "Decision - Unanimous", ROUND: "3", TIME: "5:00", DETAILS: "30 - 27" },
  ],
  details: [
    { FIRST: "Al", LAST: "Ace", NICKNAME: "The Ace", URL: "http://x/fighter-details/a1" },
    { FIRST: "Bo", LAST: "Bee", NICKNAME: "", URL: "http://x/fighter-details/b1" },
    { FIRST: "Bruno", LAST: "Silva", NICKNAME: "", URL: "http://x/fighter-details/s1" },
    { FIRST: "Bruno", LAST: "Silva", NICKNAME: "", URL: "http://x/fighter-details/s2" },
  ],
  tott: [
    { URL: "http://x/fighter-details/s1", WEIGHT: "185 lbs." },
    { URL: "http://x/fighter-details/s2", WEIGHT: "125 lbs." },
  ],
};

test("builds UFC-only histories with results, records and dates", () => {
  const { files, index } = buildFighters(tables);
  const al = files["al-ace"];
  assert.deepEqual(al.record, { w: 1, l: 0, d: 0, nc: 1 });
  assert.equal(al.fights[0].date, "2024-05-04"); // newest first
  assert.equal(al.fights[1].res, "W");
  assert.equal(al.fights[1].title, true);
  assert.equal(al.fights[1].wc, "Lightweight");
  assert.equal(al.fights[1].detail, "Rear Naked Choke");
  assert.equal(al.fights[1].oppSlug, "bo-bee");
  assert.equal(files["bo-bee"].fights.find((x) => x.opp === "Al Ace" && x.res === "L").method, "Submission");
  assert.equal(index["al-ace"][0], "Al Ace");
});

test("same-name fighters are split by weight class", () => {
  const { files, dupes } = buildFighters(tables);
  // Only the flyweight Bruno Silva fought, so no clash.
  assert.ok(files["bruno-silva"]);
  assert.equal(Object.keys(dupes).length, 0);
  const t2 = { ...tables, results: [...tables.results, { EVENT: "UFC 300: A vs. B", BOUT: "Bruno Silva vs. Al Ace", OUTCOME: "L/W", WEIGHTCLASS: "Middleweight Bout", METHOD: "KO/TKO", ROUND: "1", TIME: "0:30", DETAILS: "Punch" }] };
  const b = buildFighters(t2);
  assert.ok(b.files["bruno-silva-flyweight"]);
  assert.ok(b.files["bruno-silva-middleweight"]);
  assert.equal(b.dupes["bruno-silva"].length, 2);
});

test("fighter page shows record, results and links opponents", () => {
  const { files } = buildFighters(tables);
  const html = fighterPage(files["al-ace"]);
  assert.match(html, /<h1>Al Ace<\/h1>/);
  assert.match(html, /UFC record<\/span> <strong>1-0 \(1 NC\)<\/strong>/);
  assert.match(html, /href="\/ufc\/fighter\/bo-bee"/);
  assert.match(html, /Submission \(Rear Naked Choke\) · R2 3:10/);
  assert.match(html, /"@type":"Person"/);
});

test("event page and sitemap link fighters", () => {
  const ev = { id: "x", title: "UFC X", startsAt: "2026-12-05T23:00:00Z", status: "upcoming", venue: "", bouts: [{ a: "Ion Cuțelaba", b: "TBA", weightClass: "", isTitle: false, isMain: true, result: "" }] };
  const html = eventPage(ev, {});
  assert.match(html, /<a class="f" href="\/ufc\/fighter\/ion-cutelaba">Ion Cuțelaba<\/a>/);
  assert.match(html, /<span class="f">TBA<\/span>/);
  assert.match(sitemap([], ["al-ace"]), /fullslate\.live\/ufc\/fighter\/al-ace/);
});

const env = (files) => ({
  ASSETS: { fetch: async (req) => {
    const name = new URL(req.url).pathname.split("/").pop();
    return name in files ? Response.json(files[name]) : new Response("nf", { status: 404 });
  } },
});
const req = (p) => new Request("https://fullslate.live" + p);

test("fighter route renders, redirects aliases and handles debuts", async () => {
  const { files } = buildFighters(tables);
  const e = env({ "al-ace.json": files["al-ace"], "_dupes.json": {} });
  const sched = async () => ({ events: [{ id: "ev1", title: "UFC Next", startsAt: new Date(Date.now() + 86400000).toISOString(), status: "upcoming", bouts: [{ a: "Al Ace", b: "New Guy", weightClass: "Lightweight" }] }] });
  const ok = await fighterResponse(req("/ufc/fighter/al-ace"), e, "al-ace", sched);
  assert.equal(ok.status, 200);
  const body = await ok.text();
  assert.match(body, /Next Fight/);
  assert.match(body, /href="\/ufc\/fighter\/new-guy"/);
  const red = await fighterResponse(req("/ufc/fighter/cameron-nelson"), e, "cameron-nelson", sched);
  assert.equal(red.status, 301);
  assert.match(red.headers.get("location"), /\/ufc\/fighter\/cam-nelson$/);
  const debut = await fighterResponse(req("/ufc/fighter/new-guy"), e, "new-guy", sched);
  assert.equal(debut.status, 404);
  assert.equal(debut.headers.get("x-robots-tag"), "noindex");
  assert.match(await debut.text(), /UFC debut/);
});

test("built data in the repo looks sane", { skip: !existsSync(new URL("../public/data/fighters/_index.json", import.meta.url)) }, () => {
  const idx = JSON.parse(readFileSync(new URL("../public/data/fighters/_index.json", import.meta.url)));
  assert.ok(Object.keys(idx.fighters).length > 2500);
  const f = JSON.parse(readFileSync(new URL("../public/data/fighters/israel-adesanya.json", import.meta.url)));
  assert.ok(f.fights.length > 10);
  assert.ok(f.fights.every((x) => ["W", "L", "D", "NC"].includes(x.res) && x.date && x.event));
});
