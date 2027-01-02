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
  // The first recorded opening belongs to this save, including its original form.
  // Later openings follow the same local club ID across promotion and relegation.
  let opening: number | undefined;
  let latest: number | undefined;
  let reviewedDivision: typeof world.divisions[number]["code"] | undefined;
  for (const season of world.history) {
    for (const d of season.divisions) {
      const row = d.rows.findIndex(([club]) => club === id);
      if (row < 0) continue;
      if (season === review) reviewedDivision = d.code;
      const rating = d.progress?.[row]?.[0];
      if (rating !== undefined) {
        opening ??= rating;
        latest = rating;
      }
      break;
    }
  }
  const division = review ? reviewedDivision : clubDivision(world, id);
  const level = world.levels[id];
  const quality = review ? (reviewedDivision ? latest : undefined)
    : division && level ? Math.round(worldQuality(division, ...level)) : undefined;
  // Keep the last known shift while the club is outside the playable pyramid.
  const qualityChange = opening === undefined ? 0 : (quality ?? latest!) - opening;
  return {
    year: review?.year ?? world.year,
    seasons: world.history.length - (review ? 1 : 0),
    division, quality, qualityChange,
  };
}
