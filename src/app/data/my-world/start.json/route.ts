import { worldStartPack } from "../../../../lib/myWorldStart.ts";

/**
 * The live data a new world starts from (issue #179: no longer in the My World page's HTML), read by the browser when
 * a world is started or resumed. Served from the CDN's copy and refreshed as the league pages are: every six hours at
 * most while /api/revalidate/leagues brings new results in (the leagues' data and each cup's start, keptStartCup, are
 * kept that long), hourly without it. The page used to do this refresh; it's static now.
 */
export const revalidate = 21600;
/** Room for the four leagues' data on a cold server. */
export const maxDuration = 60;

export async function GET() {
  return Response.json(await worldStartPack());
}
