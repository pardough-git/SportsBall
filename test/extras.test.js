import { test } from "node:test";
import assert from "node:assert/strict";
import { ufcCalEvent, gameCalEvent, icsCalendar, googleCalUrl, googleSubscribeUrl, calMenuHtml, ufcIsAhead } from "../public/calendar.js";
import { streamsFor, streamLink, watchHtml } from "../public/watch-links.js";
import { pickFavorites } from "../public/football-sort.js";
import { affiliateLinks } from "../src/watch.js";
import { teamPage, teamGames } from "../src/seasons.js";
import { eventPage } from "../src/pages.js";
import { teamSlug } from "../public/team-slug.js";
import worker from "../src/worker.js";

const NOW = Date.UTC(2026, 11, 5, 12);
const ufc = {
  id: "ufc-323-2026-12-06", title: "UFC 323: Dvalishvili vs Yan 2", status: "upcoming",
  startsAt: "2026-12-06T23:00:00Z", earlyPrelimsAt: "2026-12-06T23:00:00Z", prelimsAt: "2026-12-07T01:00:00Z", mainCardAt: "2026-12-07T03:00:00Z",
  venue: "T-Mobile Arena, Las Vegas, NV",
  bouts: [{ a: "Merab Dvalishvili", b: "Petr Yan", isMain: true }],
};
const team = (full, name) => ({ full, name, slug: teamSlug(full), score: "", winner: false });
const nflGame = { id: "401", startsAt: "2026-12-06T18:00:00Z", state: "upcoming", tv: "CBS", note: "", venue: "Highmark Stadium, Orchard Park, NY", home: team("Buffalo Bills", "Bills"), away: team("Kansas City Chiefs", "Chiefs") };

test("UFC calendar entry starts with the first segment and ends after the main card", () => {
  const ev = ufcCalEvent(ufc);
  assert.equal(new Date(ev.start).toISOString(), "2026-12-06T23:00:00.000Z");
  assert.equal(new Date(ev.end).toISOString(), "2026-12-07T06:00:00.000Z");
  assert.match(ev.description, /Main card: 10:00 PM ET/);
  assert.match(ev.description, /Early prelims: 6:00 PM ET/);
  assert.match(ev.description, /Watch: Paramount\+/);
  assert.ok(ufcIsAhead(ufc, NOW));
  assert.ok(!ufcIsAhead({ ...ufc, status: "completed" }, NOW));
  assert.ok(!ufcIsAhead(ufc, Date.UTC(2026, 11, 8)));
});

test("game calendar entry: title with TV, 3.5 hours, all-day when time is TBD", () => {
  const ev = gameCalEvent("nfl", nflGame);
  assert.equal(ev.title, "Kansas City Chiefs at Buffalo Bills (CBS)");
  assert.equal(ev.end - ev.start, 3.5 * 3600e3);
  assert.equal(ev.uid, "nfl-401@fullslate.live");
  assert.equal(gameCalEvent("cfb", { ...nflGame, neutral: true, timeTbd: true }).allDay, true);
  assert.match(gameCalEvent("cfb", { ...nflGame, neutral: true }).title, / vs /);
});

test("ics file is valid: CRLF, escaped text, folded lines, alarm for future events", () => {
  const body = icsCalendar([ufcCalEvent(ufc), gameCalEvent("nfl", { ...nflGame, timeTbd: true })], { name: "Test", now: NOW });
  assert.ok(body.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n"));
  assert.ok(body.endsWith("END:VCALENDAR\r\n"));
  assert.ok(!/[^\r]\n/.test(body), "every line ends in CRLF");
  assert.match(body, /DTSTART:20261206T230000Z/);
  assert.match(body, /DTEND:20261207T060000Z/);
  assert.match(body, /LOCATION:T-Mobile Arena\\, Las Vegas\\, NV/);
  assert.match(body, /DTSTART;VALUE=DATE:20261206/);
  assert.match(body, /TRIGGER:-PT30M/);
  for (const line of body.split("\r\n")) assert.ok(new TextEncoder().encode(line).length <= 75, line);
  assert.equal((body.match(/BEGIN:VEVENT/g) ?? []).length, 2);
});

test("Google Calendar links", () => {
  const url = new URL(googleCalUrl(gameCalEvent("nfl", nflGame)));
  assert.equal(url.hostname, "calendar.google.com");
  assert.equal(url.searchParams.get("dates"), "20261206T180000Z/20261206T213000Z");
  assert.equal(url.searchParams.get("text"), "Kansas City Chiefs at Buffalo Bills (CBS)");
  assert.match(googleSubscribeUrl("https://fullslate.live/cal/nfl/team/x.ics"), /cid=webcal%3A%2F%2Ffullslate\.live/);
  const html = calMenuHtml("/cal/nfl/401.ics", gameCalEvent("nfl", nflGame));
  assert.match(html, /href="\/cal\/nfl\/401\.ics"/);
  assert.match(html, /Google Calendar/);
});

test("where to watch maps networks to streaming services", () => {
  assert.deepEqual(streamsFor("CBS"), ["paramount"]);
  assert.deepEqual(streamsFor("ESPN, ABC"), ["espn"]);
  assert.deepEqual(streamsFor("FOX, FS1"), ["foxone"]);
  assert.deepEqual(streamsFor("NBC, Peacock"), ["peacock"]);
  assert.deepEqual(streamsFor("Prime Video"), ["prime"]);
  assert.deepEqual(streamsFor("Netflix"), ["netflix"]);
  assert.deepEqual(streamsFor("Big Ten Network"), ["foxone"]);
  assert.deepEqual(streamsFor("SEC Network"), ["espn"]);
  assert.deepEqual(streamsFor("NFL Net"), ["nflplus"]);
  assert.deepEqual(streamsFor("TNT"), ["hbomax"]);
  assert.deepEqual(streamsFor("DAZN"), ["dazn"]);
  assert.deepEqual(streamsFor("Fubo Sports"), ["fubo"]);
  assert.deepEqual(streamsFor(""), []);
  assert.equal(streamLink("paramount", { paramount: "https://aff.example/p" }).affiliate, true);
  assert.match(watchHtml("CBS"), /CBS<\/span> · <a class="stream" href="https:\/\/www\.paramountplus\.com\/"/);
  assert.match(watchHtml("Prime Video"), /^<span class="watch-line"><a class="stream"[^>]*>Prime Video<\/a><\/span>$/);
  assert.match(watchHtml("CBS", { paramount: "https://aff.example/p" }), /href="https:\/\/aff\.example\/p" target="_blank" rel="sponsored noopener"/);
  assert.equal(watchHtml(""), "");
});

test("affiliate links come from <KEY>_AFFILIATE_URL variables (https only)", () => {
  assert.deepEqual(affiliateLinks({ PARAMOUNT_AFFILIATE_URL: "https://a/p", PEACOCK_AFFILIATE_URL: "javascript:x", OTHER: "https://x" }), { paramount: "https://a/p" });
  assert.deepEqual(affiliateLinks({ FUBO_AFFILIATE_URL: "https://a/f", DAZN_AFFILIATE_URL: "https://a/d" }), { fubo: "https://a/f", dazn: "https://a/d" });
});

test("favorite teams' games are pulled out and ordered live, upcoming, final", () => {
  const g = (id, state, h, home = "x", away = "y") => ({ id, state, startsAt: new Date(NOW + h * 3600e3).toISOString(), home: { slug: home }, away: { slug: away } });
  const games = [g("f", "final", -30, "bills"), g("u2", "upcoming", 50, "a", "bills"), g("l", "live", 0, "bills"), g("u1", "upcoming", 5, "chiefs"), g("o", "upcoming", 3)];
  const { mine, rest } = pickFavorites(games, (s) => s === "bills" || s === "chiefs");
  assert.deepEqual(mine.map((x) => x.id), ["l", "u1", "u2", "f"]);
  assert.deepEqual(rest.map((x) => x.id), ["o"]);
});

test("team page has a favorite star and a season calendar; UFC event page has Add to calendar", () => {
  const data = { weeks: [{ seasonType: 2, week: 14, games: [nflGame] }] };
  const html = teamPage("nfl", "buffalo-bills", teamGames(data, "buffalo-bills"), {});
  assert.match(html, /class="fav-btn" data-fav="nfl:buffalo-bills"/);
  assert.match(html, /webcal:\/\/fullslate\.live\/cal\/nfl\/team\/buffalo-bills\.ics/);
  assert.match(html, /Paramount\+/);
  assert.match(html, /class="disclose">We may earn a commission[^<]*<a href="\/privacy#affiliate-links">/);
  assert.match(html, /<script type="module" src="\/page.js"><\/script>/);
  const ev = eventPage({ ...ufc, startsAt: "2030-01-01T00:00:00Z", mainCardAt: "2030-01-01T03:00:00Z" }, {});
  assert.match(ev, /href="\/cal\/ufc\/ufc-323-2026-12-06\.ics"/);
  assert.match(ev, /<section class="watch">.*class="disclose">We may earn a commission/s);
  assert.ok(!eventPage({ ...ufc, status: "completed" }, {}).includes("/cal/ufc/"));
});

test("/cal routes serve .ics from cached data and never call upstream", async () => {
  let calls = 0;
  globalThis.fetch = async () => { calls++; return new Response("no", { status: 500 }); };
  const kv = new Map([
    ["ufc:events", JSON.stringify({ source: "ufcalendar", updatedAt: new Date().toISOString(), events: [ufc] })],
    ["nfl:games", JSON.stringify({ games: [nflGame] })],
  ]);
  const env = {
    SCHEDULE: { get: async (k, t) => (kv.has(k) ? (t === "json" ? JSON.parse(kv.get(k)) : kv.get(k)) : null), put: async () => {} },
    ASSETS: { fetch: async (req) => (new URL(req.url).pathname === "/data/football/nfl-2026.json" ? Response.json({ weeks: [{ seasonType: 2, week: 14, games: [nflGame] }] }) : new Response("nf", { status: 404 })) },
  };
  const get = (p) => worker.fetch(new Request("https://fullslate.live" + p), env, { waitUntil() {} });
  let r = await get("/cal/ufc/ufc-323-2026-12-06.ics");
  assert.equal(r.status, 200);
  assert.match(r.headers.get("Content-Type"), /text\/calendar/);
  assert.match(await r.text(), /SUMMARY:UFC 323: Dvalishvili vs Yan 2/);
  r = await get("/cal/nfl/401.ics");
  assert.match(await r.text(), /SUMMARY:Kansas City Chiefs at Buffalo Bills \(CBS\)/);
  r = await get("/cal/nfl/team/kansas-city-chiefs.ics");
  const team = await r.text();
  assert.match(team, /X-WR-CALNAME:Kansas City Chiefs \(NFL\)/);
  assert.equal((await get("/cal/nfl/999.ics")).status, 404);
  assert.equal((await get("/cal/ufc/nope.ics")).status, 404);
  const api = await (await get("/api/ufc")).json();
  assert.deepEqual(api.watch, {});
  assert.equal(calls, 0);
});
