// Share links use the original country-scoped numbers, including the CBF
// import's local IDs. Never accept an arbitrary club from another country.
import type { WorldCountry } from "../lib/worldCountries.ts";
import { clubById, registryId } from "../lib/clubRegistry.ts";
import countries from "./registry/worldIds.json" with { type: "json" };

export type WorldClubEntry = readonly [name: string, shortName: string, tla: string];
export const WORLD_CLUBS: Partial<Record<WorldCountry, Readonly<Record<number, WorldClubEntry>>>> = {};
for (const [country, ids] of Object.entries(countries)) {
  const entries: Record<number, WorldClubEntry> = {};
  for (const id of ids) {
    const club = clubById(country === "BRA" ? registryId("BSC", id) : id);
    if (!club) throw new Error(`Missing My World club ${country} ${id}`);
    entries[id] = [club.name, club.shortName, club.tla];
  }
  WORLD_CLUBS[country as WorldCountry] = entries;
}
