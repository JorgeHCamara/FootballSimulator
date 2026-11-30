import { getLeagueByCode, type LeagueConfig } from "../config/leagues.ts";
import type { LeagueOutlook } from "./clubOutlook.ts";
import { HERO_LEAGUES, simPack } from "./homeHub.ts";
import type { LeagueData } from "./leagueData.ts";

/*
 * The answer of /api/home-sim/{code} (src/app/api/home-sim/[code]/route.ts):
 * what the home page's "Simulate rest of season" plays for a hero league.
 *
 * The route is kept 30 minutes (ISR), whatever it answers, so only a real
 * answer may be given: a pack, or null when there is none to play (the season
 * is over, or the league page has to play it: simPack). A read that failed
 * (ESPN, the data cache, the outlook) is never answered: at run time it's
 * thrown, so the cache keeps the last good answer (or, with none, the request
 * fails uncached and the next asks again); during the build, where a throw
 * would stop the deployment, it's a 503, which Next doesn't write (the route
 * is then worked out on its first request).
 */

export interface HomeSimReads {
  data: (league: LeagueConfig) => Promise<LeagueData>;
  outlook: (league: LeagueConfig, data: LeagueData) => Promise<LeagueOutlook | null>;
  /** Is this the build (NEXT_PHASE)? */
  building: boolean;
}

export async function homeSimResponse(code: string, reads: HomeSimReads): Promise<Response> {
  if (!(HERO_LEAGUES as readonly string[]).includes(code)) return new Response(null, { status: 404 });
  const league = getLeagueByCode(code)!;
  try {
    const data = await reads.data(league);
    const outlook = await reads.outlook(league, data);
    // None: the outlook can't run this season, it's over, or the league page has to play it (simPack).
    return Response.json(outlook ? (simPack(league, data, outlook) ?? null) : null);
  } catch (error) {
    if (reads.building) {
      console.warn(`${code}: no simulator pack at build time, worked out on its first request:`, error);
      return new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } });
    }
    throw error;
  }
}
