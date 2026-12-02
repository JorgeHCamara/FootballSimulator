import { WORLD_CLUBS } from "../data/worldClubs.ts";
import { decodeWorldResult, type WorldResult } from "./worldCard.ts";
import { COUNTRY_LEAGUES, divisionConfig, divisionCountry, type DivisionCode } from "./worldCountries.ts";

/*
 * The club a My World result card names (PR #196's review): only a club of the site's own list of My World's leagues
 * (src/data/worldClubs.ts, `npm run world-clubs`), by its id. Server-side only (the card and its page): the list
 * stays out of the game's bundle. With the sample data (FOOTSIMU_SAMPLE_DATA=1, the e2e build), the sample leagues'
 * clubs instead, the ones a world started there has.
 */

/** The club's name, or undefined for an id that isn't a club of the division's country. */
export async function worldClubName(code: DivisionCode, clubId: number): Promise<string | undefined> {
  const country = divisionCountry(code);
  if (process.env.FOOTSIMU_SAMPLE_DATA === "1") {
    const { sampleLeague } = await import("./sampleLeague.ts");
    // Sample clubs are numbered within each league: the card's own division first.
    for (const division of [code, ...COUNTRY_LEAGUES[country].filter((c) => c !== code)]) {
      const team = sampleLeague(divisionConfig(division)).teams.find((t) => t.id === clubId);
      if (team) return team.name;
    }
    return undefined;
  }
  return WORLD_CLUBS[country]?.[clubId];
}

/** A link's result with its club's name, or undefined for a code that isn't a result or names no club of the list. */
export async function resolveWorldResult(code: string): Promise<(WorldResult & { club: string }) | undefined> {
  const result = decodeWorldResult(code);
  const club = result ? await worldClubName(result.code, result.clubId) : undefined;
  return result && club ? { ...result, club } : undefined;
}
