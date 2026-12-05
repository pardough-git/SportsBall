// One slug rule for fighter page URLs, shared by the page script, the Worker
// and scripts/build-fighters.mjs: "Ion Cuțelaba" -> "ion-cutelaba".
export function fighterSlug(name) {
  return String(name ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ß/g, "ss")
    .replace(/[øØ]/g, "o")
    .replace(/[łŁ]/g, "l")
    .toLowerCase()
    .replace(/['’.]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export const fighterPath = (name) => `/ufc/fighter/${fighterSlug(name)}`;

// Card names that are placeholders, not real fighters.
export const isRealFighter = (name) => Boolean(fighterSlug(name)) && !/^(tba|tbd|to be announced)$/i.test(String(name).trim());
