import { continentalFeeders } from "../config/continentalFeeders.ts";
import { CUPS } from "../config/cups.ts";
import { LEAGUES } from "../config/leagues.ts";
export { isCup, type CompetitionConfig as Competition } from "../config/competitions.ts";
import cups from "../data/registry/cups2026.json" with { type: "json" };
import states from "../data/registry/fixtures2027.json" with { type: "json" };
import continental from "../data/registry/continental2026.json" with { type: "json" };
import layouts from "../data/registry/domestic2026.json" with { type: "json" };

// Shared by the Actions importer and the server. A single published blob
// prevents a CDN from mixing a new import with yesterday's corrections.
export const SEASON_BRANCH = "season-data";
export const SEASON_BRANCH_URL = "https://raw.githubusercontent.com/JorgeHCamara/FootballSimulator/" + SEASON_BRANCH;
type DrawChanges = {
  reviewedAdditions?: number[];
  /** Allow the reverse feed order only for this fixture and canonical club pair. */
  espnReversals?: Record<number, number[]>;
};
type LeagueLayout = DrawChanges & {
  games?: (string | number)[][];
  finalId?: number;
  teamIds?: number[];
  firstPhaseIds?: number[];
  excludedEspnIds?: number[];
  playoffs?: Record<string, number[][]>;
  tournamentGroups?: Record<string, { id: string; teamIds: number[] }[]>;
};
type CupLayout = DrawChanges & {
  teamIds: number[];
  roundDates: Record<string, string>;
  rounds: Record<string, number[][]>;
  /** Reviewed draw links from a fixture to the single-leg game deciding its host. */
  homeWinnerOf?: Record<number, number>;
};
export const cupLayouts: Record<string, CupLayout> = cups;
export const leagueLayouts: Record<string, LeagueLayout> = { ...layouts, ...continental, ...states };
export const domesticKeys = Object.keys(layouts);
const continentalKeys = Object.keys(continental);
const cupKeys = Object.keys(cups);
const keys2026 = [...domesticKeys, ...continentalKeys, ...cupKeys];
export const stateKeys = Object.keys(states);
export const storedKeys = [...keys2026, ...stateKeys];
export const isStoredKey = (key: string) => Object.hasOwn(leagueLayouts, key) || Object.hasOwn(cupLayouts, key);

export function selectedSeasons(selection: string) {
  const keys = new Set(selection.split(",").flatMap(item => {
    switch (item.trim()) {
      case "domestic:2026": return domesticKeys;
      case "continental:2026": return continentalKeys;
      case "cups:2026": return cupKeys;
      case "all:2026": return keys2026;
      case "estaduais:2027":
      case "domestic:2027":
      case "all:2027": return stateKeys;
      default: return [item.trim()];
    }
  }));
  // Cups build their ratings and later entrants from these league seasons.
  // Publisher and site must select the same dependencies.
  for (const cup of CUPS) if (keys.has(cup.code + ":2026")) {
    for (const code of cup.feederLeagues) keys.add(code + ":2026");
  }
  for (const league of LEAGUES) if (league.continental && keys.has(league.code + ":2026")) {
    for (const feeder of continentalFeeders(league)) keys.add(feeder.code + ":2026");
    const external = league.playoff?.seedFromGroups?.external;
    if (external) keys.add(external.league + ":2026");
  }
  return [...keys];
}

export function seasonPath(code: string, year: number) {
  if (!isStoredKey(code + ":" + year)) throw new Error("Unsupported season " + code + ":" + year);
  return "published/seasons/" + code + "/" + year + ".json";
}

export function unpackSeason(text: string): { season: unknown; overrides: unknown } {
  const pair = JSON.parse(text);
  if (!pair?.season || !pair?.overrides) throw new Error("Incomplete season publication");
  return { season: pair.season, overrides: pair.overrides };
}
