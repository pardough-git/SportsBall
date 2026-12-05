import { test } from "node:test";
import assert from "node:assert/strict";
import { eventPage, sitemap, esc } from "../src/pages.js";
import { sampleUfcEvents } from "../src/sample.js";

const ev = sampleUfcEvents(Date.UTC(2026, 11, 5))[2];

test("event page has title, JSON-LD, card and where to watch", () => {
  const html = eventPage(ev, {});
  assert.match(html, /<h1>Sample UFC 400: Upcoming<\/h1>/);
  assert.match(html, /"@type":"SportsEvent"/);
  assert.match(html, /Sample Fighter 1/);
  assert.match(html, /Paramount\+/);
  assert.match(html, /paramountplus\.com/);
});

test("affiliate URL from env is used and marked sponsored", () => {
  const html = eventPage(ev, { PARAMOUNT_AFFILIATE_URL: "https://example.com/aff" });
  assert.match(html, /href="https:\/\/example\.com\/aff" rel="sponsored noopener"/);
});

test("escapes event text", () => {
  assert.equal(esc('<a href="x">'), "&lt;a href=&quot;x&quot;&gt;");
  const html = eventPage({ ...ev, title: "<script>x</script>" }, {});
  assert.ok(!html.includes("<script>x</script>"));
});

test("sitemap lists event URLs", () => {
  assert.match(sitemap([ev]), /https:\/\/fullslate\.live\/ufc\/sample-next/);
});
