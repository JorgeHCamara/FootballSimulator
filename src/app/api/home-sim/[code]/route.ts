import { HERO_LEAGUES, loadLeague, simPack } from "../../../../lib/homeHub.ts";
import { untracked } from "../../../../lib/untrackedRead.ts";

/*
 * What the home page's "Simulate rest of season" plays for one of its hero
 * leagues (src/lib/homeSim.ts's SimPack: the outlook's model, the table now
 * and the games left), fetched by the hero card on the first press
 * (src/components/HeroSimulator.tsx) instead of being written into the home
 * page, in three languages, on every rebuild. One small JSON entry per league,
 * read and kept as the home page is: untracked, rebuilt every 30 minutes.
 */
export const revalidate = 1800;
export const dynamicParams = false;

export function generateStaticParams() {
  return HERO_LEAGUES.map((code) => ({ code }));
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ code: string }> },
) {
  const { code } = await params;
  const load = await untracked(() =>
    loadLeague(code as (typeof HERO_LEAGUES)[number]),
  );
  const pack =
    load.data && load.outlook
      ? simPack(load.league, load.data, load.outlook)
      : undefined;
  // None: the season is over, or the league page has to play it (the card then shows no button).
  return Response.json(pack ?? null);
}
