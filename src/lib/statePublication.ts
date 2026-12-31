import type { ClientLeague } from "./clientConfig.ts";
import type { Team } from "../engine/types.ts";
import type { Slot } from "./seasonDraw.ts";
import { attachDraw } from "./seasonDraw.ts";
import { parseSeasonFacts, splitDraw } from "./seasonFacts.ts";
import { unpackSeason } from "./seasonBundle.ts";

// Trust only slots and clubs shipped in the reviewed build. A publication may
// change facts or register a validated title draw, never replace these IDs.
export function statePublication(league: ClientLeague, seed: { seasonYear?: number; seasonKey: string; fixtures: Slot[]; teams: Team[] }, text: string) {
  if (!league.estadual || !league.playoff || !seed.seasonYear ||
      seed.seasonKey !== league.code + ":" + seed.seasonYear) throw new Error("Unexpected season");
  const { season, overrides } = unpackSeason(text);
  const { draw = [], ...facts } = splitDraw(season);
  const games = seed.fixtures.map(({ id, homeId, awayId, matchday }) => ({ id, homeId, awayId, matchday }));
  const byId = new Map(games.map(g => [g.id, g]));
  const table = { games, playoffs: [] as Slot[] };
  attachDraw(draw, league.playoff.rounds, table, byId);
  return parseSeasonFacts(league, seed.seasonYear, facts, overrides, draw, table, byId, seed.teams).data;
}
