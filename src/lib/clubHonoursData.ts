/**
 * A club's whole honours block (issue #244): the league rows from the Past Winners files (honoursFor, winnersData.ts),
 * then its domestic cup and continental titles from src/data/honours. Kept apart from winnersData.ts, which many pages
 * import, so that only the club page (traced with the "honours" group, src/config/fileTracing.ts) carries the cup file.
 */

import { registryId } from "./clubRegistry.ts";
import type { LeagueConfig } from "../config/leagues.ts";
import type { ClubHonours } from "./clubHonours.ts";
import { cupHonourRows, mergeCupHonours } from "./cupHonours.ts";
import { cupHonoursData } from "./cupHonoursData.ts";
import { honoursFor as leagueHonoursFor } from "./winnersData.ts";

/**
 * The league rows, then the cup and continental rows; undefined for a club with none of them (a country without a
 * history file, such as Portugal or the USA, can still have cup and continental titles). Static build data.
 */
export function clubHonoursFor(league: Pick<LeagueConfig, "country" | "code">, team: { id: number; name: string }): ClubHonours | undefined {
  const key = { ...team, id: registryId(league.code, team.id) };
  return mergeCupHonours(leagueHonoursFor(league, key), cupHonourRows(cupHonoursData(), key, league.country));
}
