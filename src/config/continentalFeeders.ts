import { continentOf } from "./continents.ts";
import { LEAGUES, type CompetitionCode, type LeagueConfig } from "./leagues.ts";

/**
 * League strength in tiers below the Premier League, roughly following UEFA's
 * country coefficients (a judgement call, not an official figure).
 */
export const LEAGUE_TIERS: Partial<Record<CompetitionCode, number>> = {
  PL: 0,
  PD: 0.25,
  BL1: 0.35,
  SA: 0.35,
  FL1: 0.6,
  PPL: 0.9,
  DED: 1,
  ELC: 1.4,
  SD: 1.5,
  BL2: 1.5,
  SB: 1.6,
  FL2: 1.8,
  DJL: 2.4,
  // Only meets other leagues in the Libertadores, where scores are relative to
  // the competition: Brazil's clubs start a little above the rest.
  BSA: 0.9,
  BSB: 2.1,
};

/** Shared by the ratings model and the scheduled publication selection. */
export function continentalFeeders(league: LeagueConfig) {
  const continent = continentOf(league.country);
  return LEAGUES.filter(l => LEAGUE_TIERS[l.code] !== undefined && continentOf(l.country) === continent);
}
