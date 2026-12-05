// Favorite teams and fighters, saved on this device (localStorage), no
// account. Ids: "nfl:<team-slug>", "cfb:<team-slug>", "ufc:<fighter-slug>".
const KEY = "fs-favs";

export function getFavs() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return new Set(Array.isArray(v) ? v : []);
  } catch {
    return new Set();
  }
}

export const isFav = (id) => getFavs().has(id);

export function toggleFav(id) {
  const s = getFavs();
  const on = !s.has(id);
  if (on) s.add(id);
  else s.delete(id);
  try {
    localStorage.setItem(KEY, JSON.stringify([...s]));
  } catch {}
  window.dispatchEvent(new CustomEvent("fs-favs"));
  return on;
}

// Wires up <button class="fav-btn" data-fav="nfl:bills"> on team and
// fighter pages.
export function wireFavButtons(root = document) {
  root.querySelectorAll("button.fav-btn[data-fav]").forEach((b) => {
    const paint = () => {
      const on = isFav(b.dataset.fav);
      b.setAttribute("aria-pressed", String(on));
      b.textContent = on ? "★ Favorite" : "☆ Favorite";
      b.title = on ? "Saved on this device. Tap to remove." : "Pin to the top of the schedule on this device";
    };
    b.addEventListener("click", () => {
      toggleFav(b.dataset.fav);
      paint();
    });
    paint();
    b.hidden = false;
  });
}
