import type { ClientLeague } from "./clientConfig.ts";
import type { LeagueData } from "./leagueData.ts";
import type { Slot } from "./seasonLayout.ts";
import { attachDraw } from "./seasonDraw.ts";
import { parseSeasonFacts, splitDraw } from "./seasonFacts.ts";
import { unpackSeason } from "./seasonBundle.ts";

// Trust only slots and clubs shipped in the reviewed build. A publication may
// change facts or register a validated title draw, never replace these IDs.
export function statePublication(league: ClientLeague, seed: LeagueData, text: string) {
  if (!league.estadual || !league.playoff || !seed.seasonYear ||
      seed.seasonKey !== league.code + ":" + seed.seasonYear) throw new Error("Unexpected season");
  const { season, overrides } = unpackSeason(text);
  const { draw = [], ...facts } = splitDraw(season);
  const games = seed.fixtures.map(({ id, homeId, awayId, matchday }) => ({ id, homeId, awayId, matchday }));
  const byId = new Map(games.map(g => [g.id, g]));
  const table = { games, playoffs: [] as Slot[], seasonKey: seed.seasonKey, season: seed.season,
    teamIds: seed.teams.map(t => t.id), stage: undefined };
  attachDraw(draw, league.playoff.rounds, table, byId);
  return parseSeasonFacts(league, seed.seasonYear, facts, overrides, draw,
    { meta: {}, tables: [table], byId }, seed.teams, false).data;
}
