// Red dot on each header tab whose sport has something live (/api/live).
// Checks on load and every 2 minutes while the page is visible.
const EVERY_MS = 2 * 60 * 1000;

export function applyLive(nav, live) {
  for (const a of nav.querySelectorAll("a[data-sport]")) {
    const on = Boolean(live?.[a.dataset.sport]);
    a.classList.toggle("is-live", on);
    let dot = a.querySelector(".tab-live");
    if (on && !dot) {
      dot = document.createElement("span");
      dot.className = "tab-live";
      dot.innerHTML = '<span class="sr-only"> (live now)</span>';
      a.append(dot);
    } else if (!on && dot) dot.remove();
  }
}

export function mountLiveTabs() {
  const nav = document.querySelector("nav.sports");
  if (!nav || nav.dataset.liveWired) return;
  nav.dataset.liveWired = "1";
  const check = () =>
    fetch("/api/live")
      .then((r) => (r.ok ? r.json() : null))
      .then((live) => live && applyLive(nav, live))
      .catch(() => {});
  check();
  setInterval(() => document.visibilityState === "visible" && check(), EVERY_MS);
}
