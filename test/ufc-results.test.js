import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeMma, methodText, resultLine, withResults, resultsDue, resultsMode, refreshResults, RESULTS_KEY, pairKey } from "../src/ufc-results.js";
import { eventPage } from "../src/pages.js";

const MIN = 60e3;
const START = Date.parse("2026-12-05T15:00:00Z");

function fakeKV(init = {}) {
  const m = new Map(Object.entries(init).map(([k, v]) => [k, JSON.stringify(v)]));
  let writes = 0;
  return {
    m,
    get writes() { return writes; },
    async get(k, type) { const v = m.get(k); return v == null ? null : type === "json" ? JSON.parse(v) : v; },
    async put(k, v) { writes++; m.set(k, v); },
  };
}

// Shaped like ESPN's live feed on 2026-12-05 (UFC Riyadh).
const fight = (a, b, { state = "post", name = "STATUS_FINAL", win = 0, period = 3, clock = "5:00", details = [] } = {}) => ({
  date: "2026-12-05T15:00Z",
  format: { regulation: { periods: 3 } },
  competitors: [
    { order: 1, winner: win === 1, athlete: { displayName: a } },
    { order: 2, winner: win === 2, athlete: { displayName: b } },
  ],
  status: { period, displayClock: clock, type: { name, state, completed: state === "post" } },
  details: details.map((text, i) => ({ id: String(i), type: { id: "22", text } })),
});
const feed = {
  events: [{
    id: "600062700", name: "UFC Fight Night: Adesanya vs Kopylov", date: "2026-12-05T15:00Z",
    competitions: [
      fight("Bruno Silva", "Jafel Filho", { win: 2, period: 1, clock: "3:23", details: ["Unofficial Winner Submission", "Results", "Fight Over"] }),
      fight("Mateusz Rębecki", "Elves Brener", { win: 2, period: 2, clock: "4:01", details: ["Unofficial Winner Kotko"] }),
      fight("Mehemmedeli Osmanli", "Pavel Andrusca", { win: 2, details: ["Fight Over", "Round End"] }),
      fight("Mairon Santos", "Akbar Abdullaev", { state: "in", name: "STATUS_PRE_FIGHT", period: 0, clock: "-" }),
      fight("Levan Chokheli", "Islam Dulatov", { state: "in", name: "STATUS_IN_PROGRESS", period: 2, clock: "1:12" }),
      fight("Israel Adesanya", "Roman Kopylov", { state: "pre", name: "STATUS_SCHEDULED", period: 0, clock: "-" }),
    ],
  }],
};

test("reads winners, methods and live state from ESPN", () => {
  const [e] = normalizeMma(feed);
  assert.equal(e.espnId, "600062700");
  const [filho, brener, andrusca, next, live, main] = e.fights;
  assert.deepEqual(filho, { a: "Bruno Silva", b: "Jafel Filho", state: "final", winner: "Jafel Filho", method: "Submission", round: 1, clock: "3:23" });
  assert.equal(brener.method, "KO/TKO");
  assert.equal(andrusca.method, "Decision"); // went the distance, no method listed yet
  assert.equal(next.state, "next");
  assert.equal(live.state, "live");
  assert.equal(main.state, "upcoming");
  assert.equal(resultLine(filho), "Submission · R1 3:23");
  assert.equal(resultLine(andrusca), "Decision");
  assert.equal(resultLine(live), "");
});

test("method labels", () => {
  assert.equal(methodText("Unofficial Winner Kotko"), "KO/TKO");
  assert.equal(methodText("Unofficial Winner Split Decision"), "Split decision");
  assert.equal(methodText("Unofficial Winner Dq"), "DQ");
  assert.equal(methodText(""), "");
});

test("pairs match across accents, order and suffixes", () => {
  assert.equal(pairKey("Mateusz Rebecki", "Elves Brener"), pairKey("Elves Brener", "Mateusz Rębecki"));
  assert.equal(pairKey("Joe Smith Jr.", "Al Doe"), pairKey("Al Doe", "Joe Smith"));
});

const siteEvent = () => ({
  id: "ufc-fight-night-2026-12-05", title: "UFC Fight Night: Adesanya vs. Kopylov", startsAt: "2026-12-05T18:00:00Z",
  prelimsAt: "2026-12-05T15:00:00Z", status: "upcoming",
  bouts: [
    { a: "Israel Adesanya", b: "Roman Kopylov", weightClass: "Middleweight", isMain: true, section: "main", result: "" },
    { a: "Levan Chokheli", b: "Islam Dulatov", weightClass: "Welterweight", section: "main", result: "" },
    { a: "Jafel Filho", b: "Bruno Silva", weightClass: "Flyweight", section: "prelims", result: "" },
  ],
});

test("merges results into the site's card by pairing", async () => {
  const kv = fakeKV();
  globalThis.fetch = async () => new Response(JSON.stringify(feed));
  await refreshResults({ SCHEDULE: kv }, START, true);
  const results = await kv.get(RESULTS_KEY, "json");
  const [e] = withResults([siteEvent()], results);
  const filho = e.bouts[2];
  assert.equal(filho.winner, "a"); // Filho is listed first on our card
  assert.equal(filho.result, "Submission · R1 3:23");
  assert.equal(e.bouts[1].live, true);
  assert.equal(e.bouts[0].result, "");
  assert.equal(e.status, "upcoming"); // not every fight is done
  const html = eventPage(e, {});
  assert.match(html, /Fight Card &amp; Results/);
  assert.match(html, /class="side won">.*Jafel Filho.*<span class="wmark">W<\/span>/);
  assert.match(html, /Live now/);
});

test("winner is listed first on the page", () => {
  const html = eventPage({ ...siteEvent(), bouts: [{ a: "Bruno Silva", b: "Jafel Filho", result: "Submission", winner: "b" }] }, {});
  const card = html.slice(html.indexOf('class="bouts"'));
  assert.ok(card.indexOf("Jafel Filho") < card.indexOf("Bruno Silva"));
  assert.match(html, /<span class="vs">def\.<\/span>/);
});

test("event becomes completed once every ESPN fight is final", () => {
  const done = { events: { x: { espnId: "x", date: "2026-12-05T15:00Z", fights: [{ a: "Bruno Silva", b: "Jafel Filho", state: "final", winner: "Jafel Filho", method: "Submission", round: 1, clock: "3:23" }] } } };
  const [e] = withResults([siteEvent()], done);
  assert.equal(e.status, "completed");
  // A different week's ESPN event never matches.
  const [other] = withResults([{ ...siteEvent(), startsAt: "2026-12-13T01:00:00Z" }], done);
  assert.equal(other.bouts[2].result, "");
});

test("calls ESPN only around events, every 3 minutes live and 30 after", () => {
  const events = [{ startsAt: "2026-12-05T18:00:00Z", prelimsAt: "2026-12-05T15:00:00Z" }];
  assert.equal(resultsMode(events, START - 2 * 3600e3), null);
  assert.equal(resultsMode(events, START - 30 * MIN), "hot");
  assert.equal(resultsMode(events, START + 9 * 3600e3), "hot");
  assert.equal(resultsMode(events, START + 20 * 3600e3), "cool");
  assert.equal(resultsMode(events, START + 40 * 3600e3), null);
  const due = (from, mins) => Array.from({ length: mins }, (_, i) => from + i * MIN).filter((t) => resultsDue(events, t)).length;
  assert.equal(due(START, 60), 20);
  assert.equal(due(START + 12 * 3600e3, 60), 2);
  assert.equal(due(START + 48 * 3600e3, 24 * 60), 0);
  // Never on a football minute (0 or 1 mod 3).
  for (let t = START; t < START + 3 * 3600e3; t += MIN) if (resultsDue(events, t)) assert.equal(Math.floor(t / MIN) % 3, 2);
});

test("skips the KV write when nothing changed and records errors once", async () => {
  const kv = fakeKV();
  globalThis.fetch = async () => new Response(JSON.stringify(feed));
  await refreshResults({ SCHEDULE: kv }, START, true);
  await refreshResults({ SCHEDULE: kv }, START + 3 * MIN, true);
  assert.equal(kv.writes, 1);
  globalThis.fetch = async () => new Response("no", { status: 503 });
  await refreshResults({ SCHEDULE: kv }, START + 6 * MIN, true);
  await refreshResults({ SCHEDULE: kv }, START + 9 * MIN, true);
  assert.equal(kv.writes, 2);
  assert.ok((await kv.get(RESULTS_KEY, "json")).events["600062700"]); // old results kept
});

test("no ESPN call when no event is near", async () => {
  let calls = 0;
  globalThis.fetch = async () => { calls++; return new Response("{}"); };
  const kv = fakeKV({ "ufc:events": { events: [{ startsAt: "2026-12-13T01:00:00Z" }] } });
  for (let t = START; t < START + 60 * MIN; t += MIN) await refreshResults({ SCHEDULE: kv }, t);
  assert.equal(calls, 0);
});
