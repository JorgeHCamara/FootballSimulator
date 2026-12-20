// Shared by the Actions importer and the server. A single published blob
// prevents a CDN from mixing a new import with yesterday's corrections.
export const SEASON_BRANCH_URL = "https://raw.githubusercontent.com/JorgeHCamara/FootballSimulator/data";
export const pilotKeys = ["PL:2026", "BSA:2026"] as const;
export type PilotKey = typeof pilotKeys[number];
export const isPilot = (key: string): key is PilotKey => pilotKeys.some(k => k === key);

export function seasonPath(code: string, year: number) {
  if (!isPilot(code + ":" + year)) throw new Error("Unsupported season " + code + ":" + year);
  return "published/seasons/" + code + "/" + year + ".json";
}

export function unpackSeason(text: string): { season: unknown; overrides: unknown } {
  const pair = JSON.parse(text);
  if (!pair?.season || !pair?.overrides) throw new Error("Incomplete season publication");
  return { season: pair.season, overrides: pair.overrides };
}
