// Hand-checked boxing schedule: every upcoming card with a WBC, WBA, IBF or
// WBO world title fight (full, vacant or interim). CAP chose this free route
// on 2026-12-05; a Boxerbook API feed can replace it later by returning the
// same shape from src/boxing.js (see readBoxing).
//
// Times are UTC ISO strings. Leave a time null until a promoter, broadcaster
// or major outlet states it; the page then says "Time TBA". date is the US
// (Eastern) calendar day of the card and is used when no time is known.
//   startsAt    first broadcast start (prelims or the whole card)
//   mainCardAt  main card start
//   ringWalkAt  expected main event ring walks (always an estimate)
// watch: US options, first is the main one. key matches STREAMS in
// public/watch-links.js so affiliate links apply; ppv marks pay-per-view.
// bouts: main event first. belts lists sanctioning bodies at stake;
// titleNote is "vacant", "interim" or "" (full title).
// status: "upcoming" (default) or "cancelled". Add result to a bout after it.

export const CHECKED_AT = "2026-12-06";

export const BOXING_EVENTS = [
  {
    id: "benavidez-vs-cieslak-2026-12-05",
    title: "Benavidez vs. Cieslak",
    date: "2026-12-05",
    startsAt: "2026-12-05T23:00:00Z",
    mainCardAt: "2026-12-06T01:00:00Z",
    ringWalkAt: "2026-12-06T03:45:00Z",
    venue: "Desert Diamond Arena, Glendale, Arizona",
    watch: [
      { name: "DAZN", key: "dazn", ppv: true, note: "Pay-per-view." },
      { name: "Prime Video", key: "prime", ppv: true, note: "Also sold as pay-per-view on Prime Video." },
    ],
    bouts: [
      { a: "David Benavidez", b: "Michal Cieslak", weightClass: "Cruiserweight", belts: ["WBA", "WBO", "WBC"], titleNote: "", rounds: 12, result: "Benavidez won by TKO, round 3" },
      { a: "Vergil Ortiz Jr.", b: "Brian Mendoza", weightClass: "Middleweight", belts: [], rounds: 12 },
      { a: "Emiliano Vargas", b: "Omar Juarez", weightClass: "Junior welterweight", belts: [], rounds: 10 },
      { a: "Nikita Tszyu", b: "Roberto Valenzuela Jr.", weightClass: "Junior middleweight", belts: [], rounds: 8 },
      { a: "Marc Romero", b: "Cruse Stewart", weightClass: "Middleweight", belts: [], rounds: 8 },
    ],
    sources: [
      "https://dknetwork.draftkings.com/2026/12/05/david-benavidez-vs-michal-cieslak-full-card-odds-start-time-how-to-watch/",
      "https://www.espn.com/boxing/story/_/id/12508267/boxing-schedule",
      "https://www.aljazeera.com/sports/2026/12/6/david-benavidez-stops-michal-cieslak-to-win-wbc-cruiserweight-belt",
    ],
  },
  {
    id: "vazquez-vs-pineiro-2026-12-05",
    title: "Vazquez vs. Pineiro",
    date: "2026-12-05",
    startsAt: null,
    venue: "Bayamón, Puerto Rico",
    watch: [{ name: "Wynn Records Network", note: "" }],
    bouts: [
      { a: "Litzy Vazquez", b: "Stephanie Pineiro", weightClass: "Women's junior welterweight", belts: ["WBA", "WBC"], titleNote: "vacant", rounds: 10 },
    ],
    sources: ["https://www.espn.com/boxing/story/_/id/12508267/boxing-schedule"],
  },
  {
    id: "fury-vs-joshua-2026-12-11",
    title: "Fury vs. Joshua",
    date: "2026-12-11",
    startsAt: "2026-12-11T20:00:00Z",
    mainCardAt: "2026-12-11T23:00:00Z",
    ringWalkAt: "2026-12-12T01:00:00Z",
    venue: "Principality Stadium, Cardiff, Wales",
    watch: [{ name: "Netflix", key: "netflix", note: "Included with a Netflix subscription. Prelims stream on Netflix's TikTok." }],
    bouts: [
      { a: "Tyson Fury", b: "Anthony Joshua", weightClass: "Heavyweight", belts: ["WBA"], titleNote: "vacant", rounds: 12 },
      { a: "Deontay Wilder", b: "Martin Bakole", weightClass: "Heavyweight", belts: [], rounds: 10 },
      { a: "Joe Cordina", b: "Mauricio Lara", weightClass: "Lightweight", belts: [] },
      { a: "Moses Jolly", b: "Igor Adiel Macedo", belts: [] },
      { a: "Da'Mazion Vanhouter", b: "Michael Essomba", belts: [] },
    ],
    sources: [
      "https://www.boxingscene.com/articles/tyson-fury-anthony-joshua-ring-walk-time-officially-confirmed-by-authorities",
      "https://dave.sport/boxing/fights/fury-vs-joshua/how-to-watch/",
      "https://www.netflix.com/tudum/features/tyson-fury-anthony-joshua-live-on-netflix",
      "https://www.boxingscene.com/articles/how-to-watch-tyson-fury-vs-anthony-joshua",
    ],
  },
  {
    id: "bivol-vs-smith-2026-12-12",
    title: "Bivol vs. Smith",
    date: "2026-12-12",
    startsAt: null,
    venue: "Yekaterinburg, Russia",
    watch: [{ name: "DAZN", key: "dazn", note: "" }],
    bouts: [
      { a: "Dmitry Bivol", b: "Callum Smith", weightClass: "Light heavyweight", belts: ["WBA", "IBF", "WBO"], titleNote: "", rounds: 12 },
      { a: "Albert Ramirez", b: "Sharabutdin Ataev", weightClass: "Light heavyweight", belts: [], rounds: 12 },
    ],
    sources: ["https://www.boxingscene.com/articles/dmitry-bivol-callum-smith-officially-confirmed-for-december-12-in-russia"],
  },
  {
    id: "lara-vs-tszyu-2026-12-12",
    title: "Lara vs. Tszyu",
    date: "2026-12-12",
    startsAt: null,
    venue: "Cbus Super Stadium, Gold Coast, Australia",
    watch: [{ name: "DAZN", key: "dazn", note: "Sunday Dec 13 in Australia." }],
    bouts: [
      { a: "Erislandy Lara", b: "Tim Tszyu", weightClass: "Middleweight", belts: ["WBA"], titleNote: "", rounds: 12 },
      { a: "Jermell Charlo", b: "Brock Jarvis", weightClass: "Middleweight", belts: [], rounds: 10 },
      { a: "Elnur Samedov", b: "Liam Wilson", weightClass: "Junior lightweight", belts: ["WBA"], titleNote: "", rounds: 12 },
    ],
    sources: ["https://www.fightmag.com/lara-vs-tszyu-full-fight-card/"],
  },
  {
    id: "haney-vs-paro-2026-12-19",
    title: "Haney vs. Paro",
    date: "2026-12-19",
    startsAt: "2026-12-20T01:00:00Z",
    mainCardAt: "2026-12-20T01:00:00Z",
    venue: "Chase Center, San Francisco, California",
    watch: [{ name: "DAZN", key: "dazn", ppv: true, note: "Pay-per-view." }],
    bouts: [
      { a: "Devin Haney", b: "Liam Paro", weightClass: "Welterweight", belts: ["WBO", "IBF"], titleNote: "", rounds: 12 },
      { a: "Jesus Ramos Jr.", b: "Francis Hogan", weightClass: "Middleweight", belts: ["WBC"], titleNote: "interim", rounds: 12 },
      { a: "Brian Norman Jr.", b: "Abel Ramos", weightClass: "Welterweight", belts: [], rounds: 10 },
      { a: "Tiger Johnson", b: "Julio Luna", weightClass: "Welterweight", belts: [], rounds: 10 },
    ],
    sources: [
      "https://www.sportsgrid.com/boxing/article/devin-haney-liam-paro-welterweight-unification-official-for-dec-19-at-chase-center",
      "https://www.fightmag.com/haney-vs-paro-undercard-johnson-faces-luna-ramos-meets-hogan/",
    ],
  },
  {
    id: "cacace-vs-ball-2026-12-19",
    title: "Cacace vs. Ball",
    date: "2026-12-19",
    startsAt: null,
    venue: "Belfast, Northern Ireland",
    watch: [{ name: "DAZN", key: "dazn", note: "" }],
    bouts: [
      { a: "Anthony Cacace", b: "Nick Ball", weightClass: "Junior lightweight", belts: ["WBA"], titleNote: "", rounds: 12 },
      { a: "Lewis Crocker", b: "Owen Cooper", weightClass: "Welterweight", belts: [], rounds: 10 },
    ],
    sources: ["https://www.ringmagazine.com/news/christmas-will-come-early-for-nick-ball-against-cacace-7C0fBOcnHTpidn1BqQmqoC"],
  },
  {
    id: "paul-vs-doumbe-2026-12-24",
    title: "Paul vs. Doumbé",
    date: "2026-12-24",
    startsAt: "2026-12-24T19:00:00Z",
    mainCardAt: "2026-12-24T19:00:00Z",
    venue: "Coca-Cola Arena, Dubai, UAE",
    watch: [
      { name: "Prime Video", key: "prime", ppv: true, note: "Pay-per-view." },
      { name: "DAZN", key: "dazn", ppv: true, note: "Pay-per-view." },
    ],
    bouts: [
      { a: "Jake Paul", b: "Cédric Doumbé", weightClass: "Cruiserweight", belts: [], rounds: 8 },
      { a: "Chantelle Cameron", b: "Mikaela Mayer", weightClass: "Women's junior middleweight", belts: ["WBO", "WBA", "WBC"], titleNote: "", rounds: 10 },
      { a: "Alistair Overeem", b: "Jimi Manuwa", weightClass: "Heavyweight", belts: [] },
      { a: "Jahmal Harvey", b: "Craig Morgan", weightClass: "Lightweight", belts: [] },
    ],
    sources: [
      "https://www.espn.com/boxing/story/_/id/12508267/boxing-schedule",
      "https://bleacherreport.com/articles/25541209-jake-paul-vs-cedric-doumbe-live-stream-tv-schedule-start-time-set-christmas-eve-boxing-fight",
      "https://www.boxingscene.com/articles/jake-pauls-return-will-be-streamed-by-prime-video-and-dazn",
    ],
  },
  {
    id: "serrano-vs-falzon-2027-01-09",
    title: "Serrano vs. Falzon",
    date: "2027-01-09",
    startsAt: null,
    venue: "San Juan, Puerto Rico",
    watch: [
      { name: "TNT", key: "hbomax", note: "Streams on HBO Max." },
      { name: "DAZN", key: "dazn", note: "" },
    ],
    bouts: [
      { a: "Amanda Serrano", b: "Skye Falzon", weightClass: "Women's featherweight", belts: ["WBA", "WBO"], titleNote: "", rounds: 12 },
      { a: "Oscar Collazo", b: "Joey Canoy", weightClass: "Strawweight", belts: ["WBA"], titleNote: "", rounds: 12 },
    ],
    sources: ["https://www.espn.com/boxing/story/_/id/12508267/boxing-schedule"],
  },
  {
    id: "garner-vs-dickens-2027-01-09",
    title: "Garner vs. Dickens",
    date: "2027-01-09",
    startsAt: null,
    venue: "Bournemouth, England",
    watch: [{ name: "DAZN", key: "dazn", note: "" }],
    bouts: [
      { a: "Ryan Garner", b: "James Dickens", weightClass: "Junior lightweight", belts: ["WBC"], titleNote: "interim", rounds: 12 },
    ],
    sources: ["https://www.espn.com/boxing/story/_/id/12508267/boxing-schedule"],
  },
  {
    id: "iwata-vs-santiago-2027-01-11",
    title: "Iwata vs. Santiago",
    date: "2027-01-11",
    startsAt: null,
    venue: "Tokyo, Japan",
    watch: [],
    bouts: [
      { a: "Shokichi Iwata", b: "Rene Santiago", weightClass: "Junior flyweight", belts: ["WBC", "WBA", "WBO"], titleNote: "", rounds: 12 },
      { a: "Tenshin Nasukawa", b: "Antonio Vargas", weightClass: "Bantamweight", belts: [], rounds: 10 },
    ],
    sources: ["https://ringmagazine.com/en/schedule/fights/iwata-vs-santiago"],
  },
  {
    id: "bank-vs-alimkhanuly-2027-01-23",
    title: "Bank vs. Alimkhanuly",
    date: "2027-01-23",
    startsAt: null,
    venue: "Horsens, Denmark",
    watch: [],
    bouts: [
      { a: "Jacob Bank", b: "Zhanibek Alimkhanuly", weightClass: "Super middleweight", belts: ["WBO"], titleNote: "vacant", rounds: 12 },
    ],
    sources: ["https://www.espn.com/boxing/story/_/id/12508267/boxing-schedule"],
  },
  {
    id: "dubois-vs-parker-2027-01-30",
    title: "Dubois vs. Parker",
    date: "2027-01-30",
    startsAt: null,
    venue: "Manchester, England",
    watch: [{ name: "DAZN", key: "dazn", note: "" }],
    bouts: [
      { a: "Daniel Dubois", b: "Joseph Parker", weightClass: "Heavyweight", belts: ["WBO"], titleNote: "", rounds: 12 },
    ],
    sources: ["https://www.espn.com/boxing/story/_/id/12508267/boxing-schedule"],
  },
  {
    id: "dubois-vs-han-2027-02-20",
    title: "Dubois vs. Han",
    date: "2027-02-20",
    startsAt: null,
    venue: "El Paso, Texas",
    watch: [{ name: "ESPN", key: "espn", note: "" }],
    bouts: [
      { a: "Caroline Dubois", b: "Stephanie Han", weightClass: "Women's lightweight", belts: ["WBC", "WBO", "WBA"], titleNote: "", rounds: 10 },
    ],
    sources: ["https://www.espn.com/boxing/story/_/id/12508267/boxing-schedule"],
  },
  {
    id: "ennis-vs-kelly-2027-02-27",
    title: "Ennis vs. Kelly",
    date: "2027-02-27",
    startsAt: null,
    venue: "Atlanta, Georgia",
    watch: [
      { name: "TNT", key: "hbomax", note: "Streams on HBO Max." },
      { name: "DAZN", key: "dazn", note: "" },
    ],
    bouts: [
      { a: "Jaron Ennis", b: "Josh Kelly", weightClass: "Junior middleweight", belts: ["WBO", "WBA", "IBF"], titleNote: "", rounds: 12 },
    ],
    sources: ["https://www.espn.com/boxing/story/_/id/12508267/boxing-schedule"],
  },
];

// Wikipedia article titles for boxers whose plain name or "Name (boxer)" is
// not their article (used by scripts/build-boxers.mjs). false skips a boxer
// whose likely titles belong to someone else.
export const BOXER_WIKI = {
  "liam-wilson": false, // "Liam Wilson (boxer)" is a different fighter
  "michal-cieslak": "Michał Cieślak (boxer)",
  "rene-santiago": "René Santiago",
};
