/**
 * England's fifth tier, the National League, as far as My World needs it: the
 * clubs a new world starts with outside the Football League (from ESPN's
 * "eng.5" league, with its crests). After the world's first season they come
 * up to League Two in place of its two relegated clubs, who then wait in the
 * National League to swap places with the next season's relegated clubs, and
 * so on (src/lib/myWorld.ts).
 */
export const NATIONAL_LEAGUE_CLUBS = [
  { espnId: 2595, name: "Boreham Wood", shortName: "Boreham Wood", tla: "BOR", crest: "/badges/v1/64/2595.webp" },
  { espnId: 19262, name: "Harrogate Town", shortName: "Harrogate", tla: "HAR", crest: "/badges/v1/64/19262.webp" },
] as const;
