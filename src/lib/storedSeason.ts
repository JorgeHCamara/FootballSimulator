import { seasonsOf, type LeagueConfig } from "../config/leagues.ts";
import { rosterTeams } from "./clubRegistry.ts";
import { validateUefaDraw } from "./uefaDraw.ts";
import { seasonLayout } from "./seasonLayout.ts";
import { parseSeasonFacts, splitDraw, type StoredSeason } from "./seasonFacts.ts";
export { splitDraw, readGame, reviewedFacts, type StoredSeason } from "./seasonFacts.ts";

export function parseStoredSeason(league: LeagueConfig, year: number, raw: unknown, overrides: unknown): StoredSeason {
  const { code } = league;
  const { draw = [], ...facts } = splitDraw(raw, !!league.continental || !!league.estadual);
  const { meta, tables, byId } = seasonLayout(league, year, draw);
  const roster = rosterTeams(code, year);
  return parseSeasonFacts(league, year, facts, overrides, draw, { meta, tables, byId }, roster,
    seasonsOf(league) === "split", data => validateUefaDraw(league, data, draw));
}
