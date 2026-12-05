// Show server-rendered ET times in the visitor's own time zone.
(() => {
  const f = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit", timeZoneName: "short" });
  document.querySelectorAll("time[data-local]").forEach((t) => {
    const d = new Date(t.getAttribute("datetime"));
    if (!isNaN(d)) t.textContent = f.format(d);
  });
})();
// Season pages: bring the selected week into view in the week strip.
document.querySelector(".weeks .on")?.scrollIntoView({ inline: "center", block: "nearest" });
