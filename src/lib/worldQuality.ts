import { clubLevel, clubQuality } from "../engine/clubQuality.ts";
import { CLUB_TIERS } from "../engine/leagueStrength.ts";
import type { TeamId } from "../engine/types.ts";
import type { DivisionCode, World } from "./myWorld.ts";

import { MIN_LEVEL, MAX_LEVEL } from "../engine/clubEvolution.ts";

export function worldQuality(code: DivisionCode, attack: number, defence: number) {
  const level = clubLevel(attack, defence, CLUB_TIERS[code]!.tier);
  return Math.max(1, Math.min(99, clubQuality(level, MIN_LEVEL, MAX_LEVEL)));
}

/** Opening quality for all playable clubs. Omitted outsiders have no division scale.
 * This is a reporting metric only. Fixtures and cups use their existing models. */
export function worldClubQualities(world: Pick<World, "divisions" | "ratings">): Map<TeamId, number> {
  const qualities = new Map<TeamId, number>();
  for (const division of world.divisions) {
    for (const id of division.clubs) {
      const [attack, defence] = world.ratings[id]!;
      qualities.set(id, worldQuality(division.code, attack, defence));
    }
  }
  return qualities;
}
