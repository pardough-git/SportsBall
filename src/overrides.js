// Hand-entered fight cards, keyed by UFCalendar event slug (the part after
// /ufc/ in the page URL). Used only when the API has no bouts for that event.
// Bout shape: { a, b, weightClass, isTitle, isMain }
export const CARD_OVERRIDES = {
  // "ufc-fight-night-example-2026-12-05": [
  //   { a: "Fighter One", b: "Fighter Two", weightClass: "Middleweight", isMain: true },
  // ],
};
