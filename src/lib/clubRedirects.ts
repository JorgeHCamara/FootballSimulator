// Build time only. Former paths are editorial entries, never generated from
// a provider rename. A move between divisions may change the league prefix.
import { LEAGUES } from "../config/leagues.ts";
import { clubIdsForSeason, registeredSlug, rosterYear } from "./clubRegistry.ts";
import { competitionIds } from "../data/registry/competitions.ts";
import { clubPath, hasClubPages } from "./clubs.ts";
import routes from "../data/registry/clubUrls.json" with { type: "json" };

export function clubRedirects(records: readonly { id: number; formerPaths?: readonly string[] }[] = routes) {
  const destinations = new Map<number, string>();
  const occupied = new Set<string>();
  for (const league of LEAGUES.filter(hasClubPages)) {
    for (const id of clubIdsForSeason(competitionIds[league.code], rosterYear(league.code))) {
      const slug = registeredSlug(league.code, id);
      if (!slug || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) throw new Error(`Missing or invalid club slug for ${id}`);
      const path = clubPath(league, slug);
      if (occupied.has(path)) throw new Error(`Duplicate club path ${path}`);
      occupied.add(path);
      if (!league.estadual || !destinations.has(id)) destinations.set(id, path);
    }
  }
  return records.flatMap(({ id, formerPaths }) => (formerPaths ?? []).map(path => {
    const target = destinations.get(id);
    if (!target || occupied.has(path) || !/^\/[a-z0-9-]+\/team\/[a-z0-9-]+$/.test(path))
      throw new Error(`Invalid or occupied former club path ${path} for ${id}`);
    occupied.add(path);
    return { source: `/:locale(en|pt|es)${path}`, destination: `/:locale${target}`, permanent: true };
  }));
}
