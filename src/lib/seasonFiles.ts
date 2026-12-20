import layouts from "../data/registry/domestic2026.json" with { type: "json" };

// Shared by the Actions importer and the server. A single published blob
// prevents a CDN from mixing a new import with yesterday's corrections.
export const SEASON_BRANCH_URL = "https://raw.githubusercontent.com/JorgeHCamara/FootballSimulator/data";
type DomesticLayout = {
  teamIds?: number[];
  firstPhaseIds?: number[];
  excludedEspnIds?: number[];
  playoffs?: Record<string, number[][]>;
  tournamentGroups?: Record<string, { id: string; teamIds: number[] }[]>;
};
export const domesticLayouts: Record<string, DomesticLayout> = layouts;
export const storedKeys = Object.keys(domesticLayouts);
export const isStoredKey = (key: string) => Object.hasOwn(domesticLayouts, key);

export function selectedSeasons(selection: string) {
  return selection.split(",").flatMap(item => item.trim() === "domestic:2026" ? storedKeys : [item.trim()]);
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
