import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { buildFighters, eventSlug, judgeScores, cleanDetail, winnerFirst } from "../scripts/build-fighters.mjs";
import { pastEventPage, pastListPage, methodLabel, howText, pastEventResponse, pastListResponse } from "../src/ufc-archive.js";
import { fighterPage } from "../src/fighters.js";
import worker from "../src/worker.js";

const tables = {
  events: [
    { EVENT: "UFC 334: Gane vs. Hokit", DATE: "November 14, 2026", LOCATION: "New York City, New York, USA" },
    { EVENT: "Noche UFC: Silva vs. Delgado", DATE: "September 12, 2026", LOCATION: "Glendale, Arizona, USA" },
    { EVENT: "UFC Fight Night: Old", DATE: "May 4, 2024", LOCATION: "Vegas" },
  ],
  results: [
    { EVENT: "UFC 334: Gane vs. Hokit", BOUT: "Ciryl Gane vs. Josh Hokit", OUTCOME: "L/W", WEIGHTCLASS: "UFC Heavyweight Title Bout", METHOD: "Decision - Split", ROUND: "5", TIME: "5:00", DETAILS: "Judge A 48 - 47.Judge B 47 - 48.Judge C 47 - 48." },
    { EVENT: "UFC 334: Gane vs. Hokit", BOUT: "Al Ace vs. Bo Bee", OUTCOME: "W/L", WEIGHTCLASS: "Lightweight Bout", METHOD: "KO/TKO", ROUND: "2", TIME: "4:58", DETAILS: "Punch to Head At Distance" },
    { EVENT: "Noche UFC: Silva vs. Delgado", BOUT: "Al Ace vs. Cy Sea", OUTCOME: "D/D", WEIGHTCLASS: "Lightweight Bout", METHOD: "Decision - Majority", ROUND: "3", TIME: "5:00", DETAILS: "29 - 28.28 - 28.28 - 28." },
    { EVENT: "UFC Fight Night: Old", BOUT: "Al Ace vs. Bo Bee", OUTCOME: "W/L", WEIGHTCLASS: "Lightweight Bout", METHOD: "Submission", ROUND: "1", TIME: "1:00", DETAILS: "Armbar" },
  ],
  details: [
    { FIRST: "Ciryl", LAST: "Gane", NICKNAME: "", URL: "http://x/fighter-details/g" },
    { FIRST: "Josh", LAST: "Hokit", NICKNAME: "", URL: "http://x/fighter-details/h" },
    { FIRST: "Al", LAST: "Ace", NICKNAME: "", URL: "http://x/fighter-details/a" },
    { FIRST: "Bo", LAST: "Bee", NICKNAME: "", URL: "http://x/fighter-details/b" },
    { FIRST: "Cy", LAST: "Sea", NICKNAME: "", URL: "http://x/fighter-details/c" },
  ],
  tott: [],
};

test("event ids follow the schedule's scheme", () => {
  assert.equal(eventSlug("UFC 334: Gane vs. Hokit", "2026-11-14"), "ufc-334-2026-11-14");
  assert.equal(eventSlug("UFC Fight Night: Prochazka vs. Stirling", "2026-11-21"), "ufc-fight-night-2026-11-21");
  assert.equal(eventSlug("Noche UFC: Silva vs. Delgado", "2026-09-12"), "noche-ufc-2026-09-12");
  assert.deepEqual(judgeScores("A 27 - 30.B 28 - 29."), [[27, 30], [28, 29]]);
  assert.deepEqual(winnerFirst([[26, 30], [26, 30], [26, 30]], "a"), [[30, 26], [30, 26], [30, 26]]);
  assert.equal(cleanDetail("Kick to Head At DistanceWheel Kick"), "Kick to Head At Distance, Wheel Kick");
  assert.equal(cleanDetail("Rear Naked Choke"), "Rear Naked Choke");
  assert.equal(cleanDetail("toKnee Injury"), "Knee Injury");
  assert.equal(cleanDetail("Ron McCarthy 29 - 28."), "Ron McCarthy 29 - 28.");
});

test("archive keeps cards since the start date, newest first, with full results", () => {
  const { archive, files } = buildFighters(tables, { archiveFrom: "2026-09-01" });
  assert.deepEqual(archive.map((e) => e.slug), ["ufc-334-2026-11-14", "noche-ufc-2026-09-12"]);
  const [main, ko] = archive[0].bouts;
  assert.equal(main.a, "Ciryl Gane");
  assert.equal(main.winner, "b");
  assert.equal(main.title, true);
  assert.deepEqual(main.scores, [[47, 48], [48, 47], [48, 47]]); // winner first, dissent kept
  assert.equal(ko.detail, "Punch to Head At Distance");
  assert.equal(ko.bSlug, "bo-bee");
  const draw = archive[1].bouts[0];
  assert.equal(draw.winner, "");
  assert.equal(draw.res, "D");
  // Fighter histories link archived fights to their event, older ones not.
  const al = files["al-ace"].fights;
  assert.equal(al.find((x) => x.date === "2026-11-14").ev, "ufc-334-2026-11-14");
  assert.equal(al.find((x) => x.date === "2024-05-04").ev, undefined);
  assert.match(fighterPage(files["al-ace"]), /<a href="\/ufc\/ufc-334-2026-11-14">UFC 334: Gane vs. Hokit<\/a>/);
});

test("methods read naturally", () => {
  assert.equal(methodLabel("Decision - Unanimous"), "Unanimous decision");
  assert.equal(methodLabel("KO/TKO"), "KO/TKO");
  assert.equal(howText({ method: "KO/TKO", detail: "Punch", round: "2", time: "4:58" }), "KO/TKO (Punch) · R2 4:58");
  assert.equal(howText({ method: "Decision - Split", scores: [[48, 47], [47, 48], [48, 47]], round: "5", time: "5:00" }), "Split decision (48-47, 47-48, 48-47) · 5 rounds");
});

test("past pages render results, links and labels", () => {
  const { archive } = buildFighters(tables, { archiveFrom: "2026-09-01" });
  const data = { from: "2026-09-01", events: archive };
  const ev = pastEventPage(archive[0], data);
  assert.match(ev, /<h1>UFC 334: Gane vs. Hokit<\/h1>/);
  assert.match(ev, /href="\/ufc\/fighter\/josh-hokit">Josh Hokit<\/a><span class="wmark">W<\/span>/);
  assert.match(ev, /Main event · Heavyweight · Title fight/);
  assert.match(ev, /Numbered event/);
  assert.match(ev, /href="\/ufc\/noche-ufc-2026-09-12">← Noche UFC/);
  const list = pastListPage(data);
  assert.match(list, /<h2>November 2026<\/h2>/);
  assert.match(list, /Hokit def\. Gane \(Split decision\)/);
  assert.match(list, /Fight Night/);
  assert.match(list, /since September 2026/);
});

const assets = (files) => ({
  fetch: async (req) => {
    const p = new URL(req.url).pathname;
    return p in files ? Response.json(files[p]) : new Response("nf", { status: 404 });
  },
});

test("routes: /ufc/past, archived event ids, unknown ids fall through", async () => {
  const { archive } = buildFighters(tables, { archiveFrom: "2026-09-01" });
  const env = { ASSETS: assets({ "/data/ufc-past.json": { from: "2026-09-01", events: archive } }) };
  const r = (p) => new Request("https://fullslate.live" + p);
  const list = await worker.fetch(r("/ufc/past"), env, null);
  assert.equal(list.status, 200);
  assert.match(await list.text(), /Past UFC Events/);
  const ev = await worker.fetch(r("/ufc/ufc-334-2026-11-14"), env, null);
  assert.equal(ev.status, 200);
  assert.match(await ev.text(), /Gane vs. Hokit Results/);
  assert.equal(await pastEventResponse(r("/ufc/nope"), env, "nope"), null);
  const empty = await pastListResponse(r("/ufc/past"), { ASSETS: assets({}) });
  assert.match(await empty.text(), /No past events yet/);
  const sm = await (await worker.fetch(r("/sitemap.xml"), env, null)).text();
  assert.match(sm, /\/ufc\/past</);
  assert.match(sm, /\/ufc\/noche-ufc-2026-09-12</);
});

test("built archive in the repo covers about three months of cards", { skip: !existsSync(new URL("../public/data/ufc-past.json", import.meta.url)) }, () => {
  const d = JSON.parse(readFileSync(new URL("../public/data/ufc-past.json", import.meta.url)));
  assert.ok(d.events.length >= 10);
  assert.ok(d.events.every((e) => e.date >= d.from && e.bouts.length && e.bouts.every((b) => b.method && (b.winner || b.res))));
});
