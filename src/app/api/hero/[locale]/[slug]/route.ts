import { getLeagueBySlug } from "../../../../../config/leagues.ts";
import { heroFormatter } from "../../../../../lib/heroView.ts";
import { heroTab, loadLeague } from "../../../../../lib/homeHub.ts";
import { untracked } from "../../../../../lib/untrackedRead.ts";

// Only requested when switching beyond the homepage's preloaded leagues.
// Return the same snapshot for the table and the playable fixtures.
export async function GET(_request: Request, { params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale, slug } = await params;
  const league = getLeagueBySlug(slug);
  if (!league || league.continental || (locale !== "en" && locale !== "pt" && locale !== "es")) return new Response(null, {status:404});
  const [format, load] = await Promise.all([heroFormatter(locale), untracked(() => loadLeague(league.code))]);
  const tab = heroTab(load);
  if (!tab.card) return new Response(null, {status:503, headers:{"Cache-Control":"no-store"}});
  return Response.json({ tab: format(tab), pack: tab.sim }, {
    headers: {"Cache-Control": tab.card.kind === "lastSeason" ? "public, s-maxage=60" : "public, s-maxage=1800, stale-while-revalidate=3600", "X-Robots-Tag":"noindex"},
  });
}
