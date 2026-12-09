import { HERO_LEAGUES } from "../../../../lib/homeHub.ts";
import { homeSimResponse } from "../../../../lib/homeSimRoute.ts";
import { getLeagueData } from "../../../../lib/leagueData.ts";
import { sharedLeagueOutlook } from "../../../../lib/sharedOutlook.ts";
import { untracked } from "../../../../lib/untrackedRead.ts";

/*
 * What the home page's "Simulate rest of season" plays for one of its hero
 * leagues (src/lib/homeSim.ts's SimPack: the outlook's model, the table now
 * and the games left), fetched by the hero card on the first press
 * (src/components/HeroSimulator.tsx) instead of being written into the home
 * page, in three languages, on every rebuild. One small JSON entry per league,
 * read and kept as the home page is: untracked, rebuilt every hour (the same clock as the page). A
 * failed read is never kept (src/lib/homeSimRoute.ts).
 */
export const revalidate = 3600;
export const dynamicParams = false;

export function generateStaticParams() {
  return HERO_LEAGUES.map((code) => ({ code }));
}

export async function GET(_request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return untracked(() => homeSimResponse(code, { data: getLeagueData, outlook: sharedLeagueOutlook, building: process.env.NEXT_PHASE === "phase-production-build" }));
}
