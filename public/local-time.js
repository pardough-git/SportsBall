// Server-rendered pages print Eastern times; show them in the visitor's
// chosen time zone (see /tz.js) and re-render when it changes.
import { tzFormat, tzAbbr, dayKeyIn, ET, getTz, onTzChange, mountTzPicker } from "/tz.js";

const FMT = {
  time: tzFormat({ hour: "numeric", minute: "2-digit" }),
  date: tzFormat({ weekday: "long", month: "long", day: "numeric", year: "numeric" }),
  day: tzFormat({ weekday: "short", month: "short", day: "numeric" }),
  "date-short": tzFormat({ weekday: "short", month: "short", day: "numeric", year: "numeric" }),
};
const wd = tzFormat({ weekday: "short" });

function render() {
  const z = getTz();
  document.querySelectorAll("time[data-local]").forEach((t) => {
    const kind = t.dataset.local;
    const d = new Date(t.getAttribute("datetime"));
    if (isNaN(d) || !FMT[kind]) return;
    let text = FMT[kind].format(d);
    if (kind === "time") {
      text += ` ${tzAbbr(z, d)}`;
      // Grouped under an Eastern date; say so when it falls on another day here.
      if (t.closest("[data-et-day]") && dayKeyIn(d, ET) !== dayKeyIn(d)) text = `${wd.format(d)} ${text}`;
    }
    t.textContent = text;
  });
}

mountTzPicker();
render();
onTzChange(render);
// Season pages: bring the selected week into view in the week strip.
document.querySelector(".weeks .on")?.scrollIntoView({ inline: "center", block: "nearest" });
