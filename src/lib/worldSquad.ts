import { badgeId } from "./crestImage.ts";
import { serieCClubId } from "./providerIds.ts";
import { clubCountry, clubDivision, type World, type WorldClub } from "./myWorld.ts";
import { worldQuality } from "./worldQuality.ts";
import { TOWNS } from "./sampleTeams.ts";

export function worldSquadId(club: WorldClub) {
  if (club.origin !== "real") return;
  // A save's sequential ID is never a registry ID. A registered crest also
  // resolves football-data's alternate IDs and the original Série C badges.
  const badge = badgeId(club.crest);
  if (badge !== undefined) return badge;
  if (club.realId === undefined) {
    // This promoted Série D club predates its registry ID in existing saves.
    if (clubCountry(club) === "BRA" && club.name === "Goiatuba") return 900000027;
    return;
  }
  if (TOWNS.includes(club.shortName)) return;
  return clubCountry(club) === "BRA" ? serieCClubId(club.realId) : club.realId;
}

// During review the engine has already prepared the next season. Keep the
// completed season's age, division and rating until the user starts the next.
export function worldSquadSeason(world: World, id: number) {
  const review = world.review ? world.history.at(-1) : undefined;
  const saved = review?.divisions.find(d => d.rows.some(row => row[0] === id));
  const division = review ? saved?.code : clubDivision(world, id);
  const level = world.levels[id];
  const quality = saved?.progress?.[saved.rows.findIndex(row => row[0] === id)]?.[0]
    ?? (division && level ? Math.round(worldQuality(division, ...level)) : undefined);
  return {
    year: review?.year ?? world.year,
    seasons: world.history.length - (review ? 1 : 0),
    division, quality,
  };
}
