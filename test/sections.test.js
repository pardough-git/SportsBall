import { test } from "node:test";
import assert from "node:assert/strict";
import { groupBouts, sectionOf } from "../public/card-sections.js";
import { eventPage } from "../src/pages.js";

const b = (a, section) => ({ a, b: "X", weightClass: "", section });

test("normalizes section names from the API and the hand-entered file", () => {
  for (const [raw, want] of [["main", "main"], ["Main Card", "main"], ["prelims", "prelims"], ["Preliminary Card", "prelims"],
    ["early prelims", "early"], ["early_prelims", "early"], ["", null], [undefined, null], ["undercard", null]]) {
    assert.equal(sectionOf(raw), want, String(raw));
  }
});

test("groups in main, prelims, early order with start times", () => {
  const ev = { mainCardAt: "M", prelimsAt: "P", earlyPrelimsAt: "E",
    bouts: [b("e1", "early prelims"), b("m1", "main"), b("p1", "prelims"), b("m2", "main")] };
  const g = groupBouts(ev);
  assert.deepEqual(g.map((x) => [x.label, x.time, x.bouts.map((y) => y.a)]),
    [["Main Card", "M", ["m1", "m2"]], ["Prelims", "P", ["p1"]], ["Early Prelims", "E", ["e1"]]]);
});

test("falls back to one plain list without section data", () => {
  const g = groupBouts({ bouts: [b("a"), b("b")] });
  assert.equal(g.length, 1);
  assert.equal(g[0].label, null);
  assert.deepEqual(groupBouts({ bouts: [] }), []);
});

test("bouts with unknown sections go last when others are known", () => {
  const g = groupBouts({ bouts: [b("x"), b("m", "main")] });
  assert.deepEqual(g.map((x) => x.label), ["Main Card", "More Fights"]);
});

test("event page shows section headers", () => {
  const html = eventPage({ id: "e", title: "UFC 1", startsAt: "2026-12-13T01:00:00Z", mainCardAt: "2026-12-13T01:00:00Z",
    prelimsAt: "2026-12-12T23:00:00Z", status: "upcoming", venue: "", bouts: [b("m", "main"), b("p", "prelims")] }, {});
  assert.match(html, /<h3 class="seg seg-main"><span class="seg-name">Main Card<\/span>/);
  assert.match(html, /seg-name">Prelims</);
});
