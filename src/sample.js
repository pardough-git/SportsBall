// Placeholder data used until the UFCalendar key is set. Dates are relative
// to "now" so the page always shows a live, an upcoming, a next-year and a
// past event. Names are deliberately fake.

const H = 3600 * 1000;
const D = 24 * H;

function bouts(n) {
  return Array.from({ length: n }, (_, i) => ({
    a: `Sample Fighter ${i * 2 + 1}`,
    b: `Sample Fighter ${i * 2 + 2}`,
    weightClass: ["Lightweight", "Welterweight", "Middleweight", "Featherweight", "Bantamweight"][i % 5],
    isTitle: i === 0,
    isMain: i === 0,
    section: i < 5 ? "main" : "prelims",
    result: "",
  }));
}

export function sampleUfcEvents(now = Date.now()) {
  const nextYear = new Date(now).getUTCFullYear() + 1;
  const ev = (id, title, startMs, status, n) => ({
    id,
    title,
    startsAt: new Date(startMs).toISOString(),
    mainCardAt: new Date(startMs + 2 * H).toISOString(),
    prelimsAt: new Date(startMs).toISOString(),
    earlyPrelimsAt: null,
    status,
    venue: "Sample Arena, Las Vegas, NV",
    bouts: bouts(n),
  });
  return [
    ev("sample-past", "Sample Fight Night: Past Event", now - 6 * D, "completed", 8),
    ev("sample-live", "Sample Fight Night: Live Now", now - 1 * H, "live", 10),
    ev("sample-next", "Sample UFC 400: Upcoming", now + 8 * D, "upcoming", 12),
    ev("sample-nextyear", `Sample UFC Event: January ${nextYear}`, Date.UTC(nextYear, 0, 17, 23), "upcoming", 5),
  ];
}
