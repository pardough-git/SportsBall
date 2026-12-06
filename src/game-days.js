// Season-page schedule shared by NBA, NHL and college basketball: today and
// the game days after it come first, and past game days sit lower on the
// page, newest first. "today" is the Eastern game day, which rolls over at
// 9 AM ET (nbaDay) so last night's scores stay on top in the morning.
import { esc } from "./pages.js";

const dMonth = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long", year: "numeric" });
const asDate = (ymd) => new Date(`${ymd}T12:00:00Z`);

function byMonth(days, chip) {
  const months = [];
  for (const d of days) {
    const m = d.date.slice(0, 7);
    if (months.at(-1)?.m !== m) months.push({ m, days: [] });
    months.at(-1).days.push(d);
  }
  return months
    .map(({ m, days }) => `<section class="month"><h3>${esc(dMonth.format(asDate(`${m}-15`)))}</h3><div class="daygrid">${days.map(chip).join("")}</div></section>`)
    .join("");
}

// chip(day) renders one day's link. Returns the HTML for both sections.
export function gameDaySections(days, today, chip) {
  const upcoming = days.filter((d) => d.date >= today);
  const past = days.filter((d) => d.date < today).reverse();
  return {
    upcoming: upcoming.length
      ? byMonth(upcoming, chip)
      : `<p class="small">No more games are scheduled this season. <a href="#past">See past game days ↓</a></p>`,
    past: past.length ? byMonth(past, chip) : "",
  };
}
