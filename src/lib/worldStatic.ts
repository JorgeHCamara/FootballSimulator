import { createHash } from "node:crypto";
import type { RealWinners } from "../components/PastWinnersProvider.tsx";
import { CUPS } from "../config/cups.ts";
import { divisionConfig, WORLD_LEAGUES } from "./myWorld.ts";
import { cupWinnersKey, WORLD_CUPS } from "./worldCountries.ts";
import { leagueWinners } from "./winnersData.ts";

/**
 * Each My World league's and cup's real Past Winners (src/data/history), for the world's own seasons to go on top of:
 * a league's by its division, a cup's by "cup:" and its code (the Copa do Brasil's, issue #270). One without a file is absent.
 */
export function realWorldWinners(): RealWinners {
  return Object.fromEntries([
    ...WORLD_LEAGUES.flatMap((code) => {
      const rows = leagueWinners(divisionConfig(code).slug);
      return rows ? [[code, rows]] : [];
    }),
    ...WORLD_CUPS.flatMap((code) => {
      const rows = leagueWinners(CUPS.find((c) => c.code === code)!.slug);
      return rows ? [[cupWinnersKey(code), rows]] : [];
    }),
  ]);
}

/**
 * Where the browser reads them (issue #179: no longer in the page's HTML): a static file made at build time
 * (src/app/data/my-world/winners.json), its address carrying a hash of its content, so a new history is a new address.
 */
export function worldWinnersUrl(): string {
  const hash = createHash("sha256").update(JSON.stringify(realWorldWinners())).digest("hex").slice(0, 12);
  return `${WORLD_WINNERS_PATH}?v=${hash}`;
}

export const WORLD_WINNERS_PATH = "/data/my-world/winners.json";
/** The live data a new world starts from (src/app/data/my-world/start.json): refreshed as the league pages are. */
export const WORLD_START_PATH = "/data/my-world/start.json";
