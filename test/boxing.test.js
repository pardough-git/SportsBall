import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { BOXING_EVENTS } from "../src/boxing-data.js";
import { BELTS, beltText, boxingPhase, groupBoxing, boxerPath, boxingIsAhead } from "../public/boxing-shared.js";
import { boxingEventPage, boxerPage, boxerBouts, recordText, readBoxing } from "../src/boxing.js";
import { parseRecord, tally, isoDate, scheduleBoxers } from "../scripts/build-boxers.mjs";
import { boxingCalEvent, icsCalendar } from "../public/calendar.js";
import worker from "../src/worker.js";

test("every boxing card is well formed and has a big-4 title fight", () => {
  const ids = new Set();
  for (const e of BOXING_EVENTS) {
    assert.ok(!ids.has(e.id), `duplicate id ${e.id}`);
    ids.add(e.id);
    assert.match(e.id, /^[a-z0-9-]+-\d{4}-\d{2}-\d{2}$/, e.id);
    assert.ok(e.id.endsWith(e.date), `${e.id} date ${e.date}`);
    assert.ok(e.title && e.bouts?.length, e.id);
    for (const k of ["startsAt", "mainCardAt", "ringWalkAt"]) {
      if (e[k] != null) assert.ok(/Z$/.test(e[k]) && !isNaN(Date.parse(e[k])), `${e.id} ${k}`);
    }
    if (e.mainCardAt && e.ringWalkAt) assert.ok(Date.parse(e.ringWalkAt) > Date.parse(e.mainCardAt), `${e.id} ring walk after main card`);
    const titles = e.bouts.filter((b) => b.belts?.length);
    assert.ok(titles.length, `${e.id} has no title fight`);
    for (const b of titles) {
      for (const belt of b.belts) assert.ok(BELTS.includes(belt), `${e.id} belt ${belt}`);
      assert.ok(["", "vacant", "interim", undefined].includes(b.titleNote), `${e.id} titleNote`);
    }
    assert.ok(e.sources?.length, `${e.id} needs a source`);
  }
});

test("belt labels", () => {
  assert.equal(beltText({ belts: ["WBA", "WBO"], titleNote: "" }), "WBA, WBO title");
  assert.equal(beltText({ belts: ["WBA"], titleNote: "vacant" }), "Vacant WBA title");
  assert.equal(beltText({ belts: [] }), "");
});

const ev = (over) => ({ id: "a-vs-b-2026-12-05", title: "A vs. B", date: "2026-12-05", bouts: [{ a: "Al Ace", b: "Bo Bee", belts: ["WBC"] }], watch: [], ...over });

test("cards with a time go live, cards without one never do", () => {
  const timed = ev({ startsAt: "2026-12-05T23:00:00Z", mainCardAt: "2026-12-06T01:00:00Z", ringWalkAt: "2026-12-06T03:45:00Z" });
  assert.equal(boxingPhase(timed, Date.parse("2026-12-05T22:00:00Z")), "upcoming");
  assert.equal(boxingPhase(timed, Date.parse("2026-12-06T04:30:00Z")), "live");
  assert.equal(boxingPhase(timed, Date.parse("2026-12-06T06:30:00Z")), "past");
  const tba = ev({ startsAt: null });
  assert.equal(boxingPhase(tba, Date.parse("2026-12-06T02:00:00Z")), "upcoming");
  assert.equal(boxingPhase(tba, Date.parse("2026-12-07T12:00:00Z")), "past");
  const g = groupBoxing([ev({ id: "x-2026-12-19", date: "2026-12-19" }), timed, tba], Date.parse("2026-12-06T04:00:00Z"));
  assert.equal(g.live[0], timed);
  assert.deepEqual(g.upcoming.map((e) => e.date), ["2026-12-05", "2026-12-19"]);
  const sameDay = groupBoxing([tba, timed], Date.parse("2026-12-05T12:00:00Z"));
  assert.deepEqual(sameDay.upcoming, [timed, tba]);
});

test("event page shows ring walks, belts, where to watch and boxer links", () => {
  const e = BOXING_EVENTS.find((x) => x.id === "benavidez-vs-cieslak-2026-12-05");
  const html = boxingEventPage(e, {});
  assert.match(html, /Main event ring walks \(est\.\)/);
  assert.match(html, /datetime="2026-12-06T03:45:00Z"/);
  assert.match(html, /WBA, WBO, WBC title/);
  assert.match(html, /DAZN \(PPV\)/);
  assert.match(html, /href="\/boxing\/fighter\/david-benavidez"/);
  assert.match(html, /aria-current="page" href="\/boxing"/);
  const tba = boxingEventPage(ev({ startsAt: null }), {});
  assert.match(tba, /Start time<\/span>TBA/);
  assert.match(tba, /US broadcaster not announced yet/);
});

test("calendar entry: timed and all-day", () => {
  const timed = boxingCalEvent(ev({ startsAt: "2026-12-05T23:00:00Z", ringWalkAt: "2026-12-06T03:45:00Z" }));
  assert.equal(timed.allDay, false);
  assert.equal(timed.start, Date.parse("2026-12-05T23:00:00Z"));
  assert.match(timed.description, /ring walks \(expected\): 10:45 PM ET/);
  const tba = boxingCalEvent(ev({ startsAt: null }));
  assert.equal(tba.allDay, true);
  assert.match(icsCalendar([tba], { now: 0 }), /DTSTART;VALUE=DATE:20261205/);
});

const WIKI = `<div class="mw-heading mw-heading2"><h2 id="Professional_boxing_record">Professional boxing record</h2></div>
<table class="wikitable" style="font-size:95%"><tbody><tr><td>3 fights</td><td>2 wins</td><td>1 loss</td></tr></tbody></table>
<table class="wikitable" style="text-align:center"><tbody>
<tr><th>No.</th><th>Result</th><th>Record</th><th>Opponent</th><th>Type</th><th>Round, time</th><th>Date</th><th>Location</th><th>Notes</th></tr>
<tr><td>3</td><td>Win</td><td>2–1</td><td style="text-align:left;"><a href="/wiki/Bo_Bee">Bo Bee</a></td><td>TKO</td><td>5 (12), 2:31</td><td>Jul 19, 2025</td><td style="text-align:left;">T-Mobile Arena, Paradise, Nevada, US</td><td style="text-align:left;">Won <a href="/wiki/WBC">WBC</a> title<sup class="reference">[12]</sup></td></tr>
<tr><td>2</td><td>Loss</td><td>1–1</td><td>Cy Sea</td><td>UD</td><td>12</td><td>3 Feb 2024</td><td>London &amp; Co</td><td></td></tr>
<tr><td>1</td><td>Win</td><td>1–0</td><td>Di Dee</td><td>RTD</td><td>3 (4), 3:00</td><td>Jan 1, 2020</td><td>Somewhere</td><td></td></tr>
</tbody></table>
<div class="mw-heading mw-heading2"><h2 id="References">References</h2></div>`;

test("Wikipedia record table parsing", () => {
  const fights = parseRecord(WIKI);
  assert.equal(fights.length, 3);
  assert.deepEqual(
    { ...fights[0] },
    { no: 3, res: "W", record: "2–1", opp: "Bo Bee", method: "TKO", round: "5", time: "2:31", date: "2025-07-19", dateText: "Jul 19, 2025", location: "T-Mobile Arena, Paradise, Nevada, US", notes: "Won WBC title" },
  );
  assert.equal(fights[1].location, "London & Co");
  assert.equal(fights[1].date, "2024-02-03");
  assert.deepEqual(tally(fights), { w: 2, l: 1, d: 0, nc: 0, ko: 2 });
  assert.equal(parseRecord("<h2 id=\"Career\">x</h2>"), null);
  // No heading at all (infobox-only layout): the single fight table is used.
  assert.equal(parseRecord(WIKI.replace(/<div class="mw-heading[^]*?<\/div>/g, "")).length, 3);
  // Exhibition tables are skipped in favour of the pro record.
  const exh = WIKI.replace('<h2 id="Professional_boxing_record">', '<h2 id="Exhibition_boxing_record">');
  assert.equal(parseRecord(exh), null);
  assert.equal(parseRecord(exh + WIKI.replace(/<td>3<\/td><td>Win/, "<td>3</td><td>Loss")).at(0).res, "L");
  assert.equal(isoDate("not a date"), "");
});

test("boxer page shows record, next fight and Wikipedia credit", () => {
  const fights = parseRecord(WIKI);
  const f = { slug: "david-benavidez", name: "David Benavidez", record: tally(fights), wiki: { title: "David Benavidez", url: "https://en.wikipedia.org/wiki/David_Benavidez" }, fights };
  const next = boxerBouts(BOXING_EVENTS, "david-benavidez", Date.parse("2026-12-01T00:00:00Z"))[0];
  assert.equal(next.opp, "Michal Cieslak");
  const html = boxerPage(f, next, new Set(["bo-bee"]));
  assert.match(html, /Pro record<\/span> <strong>2-1<\/strong>/);
  assert.match(html, /2 KOs/);
  assert.match(html, /href="\/boxing\/fighter\/bo-bee"/);
  assert.match(html, /CC BY-SA 4.0/);
  assert.match(html, /Next fight/);
  assert.equal(recordText({ w: 1, l: 0, d: 1, nc: 0 }), "1-0-1");
  assert.equal(boxerPath("Vergil Ortiz Jr."), "/boxing/fighter/vergil-ortiz-jr");
});

test("schedule boxers are listed once each", () => {
  const names = scheduleBoxers();
  assert.ok(names.size > 20);
  assert.equal(names.get("anthony-joshua"), "Anthony Joshua");
});

test("committed boxer files match the index", () => {
  const dir = new URL("../public/data/boxers/", import.meta.url);
  const idx = JSON.parse(readFileSync(new URL("_index.json", dir), "utf8")).boxers;
  const files = readdirSync(dir).filter((f) => f.endsWith(".json") && !f.startsWith("_"));
  for (const f of files) {
    const b = JSON.parse(readFileSync(new URL(f, dir), "utf8"));
    assert.equal(`${b.slug}.json`, f);
    assert.ok(b.fights.length && b.wiki.url.startsWith("https://en.wikipedia.org/wiki/"), f);
    assert.ok(idx[b.slug], `${f} missing from index`);
  }
});

test("worker serves the boxing API, event pages and calendar", async () => {
  const env = { ASSETS: { fetch: async () => new Response("nope", { status: 404 }) } };
  const api = await worker.fetch(new Request("https://fullslate.live/api/boxing"), env, {});
  const data = await api.json();
  assert.equal(data.events.length, (await readBoxing(env)).events.length);
  const page = await worker.fetch(new Request("https://fullslate.live/boxing/haney-vs-paro-2026-12-19"), env, {});
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Haney vs\. Paro/);
  const missing = await worker.fetch(new Request("https://fullslate.live/boxing/nope"), env, {});
  assert.equal(missing.status, 404);
  const cal = await worker.fetch(new Request("https://fullslate.live/cal/boxing/haney-vs-paro-2026-12-19.ics"), env, {});
  assert.match(await cal.text(), /DTSTART:20261220T010000Z/);
  const boxer = await worker.fetch(new Request("https://fullslate.live/boxing/fighter/devin-haney"), env, {});
  assert.match(await boxer.text(), /Next fight/);
  assert.ok(boxingIsAhead(BOXING_EVENTS[0], Date.parse("2026-12-01T00:00:00Z")));
});
