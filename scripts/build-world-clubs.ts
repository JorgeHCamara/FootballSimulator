// Refresh the country allowlist for share cards offline. Retain every old ID
// so a deep link survives promotion, relegation and a change of provider.
import { writeFileSync } from "node:fs";
import { WORLD_LEAGUES, LOWER_LEAGUE_CLUBS, divisionCountry, type WorldCountry } from "../src/lib/worldCountries.ts";
import { registrySeason, rosterTeams } from "../src/lib/clubRegistry.ts";
import legacy from "../src/data/registry/worldIds.json" with { type: "json" };

const entries = Object.entries(legacy).map(([key, ids]) => {
  const country = key as WorldCountry;
  const clubs = new Set(ids);
  for (const code of WORLD_LEAGUES) {
    if (divisionCountry(code) === country) for (const team of rosterTeams(code, registrySeason)) clubs.add(team.id);
  }
  for (const team of LOWER_LEAGUE_CLUBS[country]) if (team.espnId !== undefined) clubs.add(team.espnId);
  return [country, [...clubs].sort((a, b) => a - b)];
});
writeFileSync(new URL("../src/data/registry/worldIds.json", import.meta.url), JSON.stringify(Object.fromEntries(entries)) + "\n");
