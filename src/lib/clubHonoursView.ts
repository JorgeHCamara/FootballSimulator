import type { SiteLocale } from "../config/leagues.ts";
import type { ClubHonours } from "./clubHonours.ts";
import { listOf } from "./clubText.ts";
import { pastWinnersArticle } from "./winners.ts";
import { pastWinnersPath } from "./winnersData.ts";

/** The Club namespace's translator, as the page and the tests have it. */
type ClubT = (key: string, values?: Record<string, string | number>) => string;

export interface HonoursView {
  /** The one factual sentence ("Arsenal have won the Premier League 13 times, most recently in 2003/04."). */
  lead: string;
  rows: { slug: string; name: string; href: string; titles: number; runnerUps: number; thirds: number; last: string | null; includes: string | null }[];
}

/** What the club page's Honours block shows: the lead sentence and, per competition, its counts and a link to that competition's Past Winners page. */
export function honoursView(honours: ClubHonours, club: string, locale: string, t: ClubT): HonoursView {
  const { lead } = honours;
  const { tiered } = lead;
  return {
    // Seasons of a predecessor competition are worded by the tier and country ("English top-flight champions"), never by the league's current name.
    lead: tiered
      ? t(`honours.leadTier.${lead.kind}`, { club, count: lead.count, nation: t(`honours.nation.${tiered.country}`), tier: t(`honours.tier.${tiered.tier}`), tierNoun: t(`honours.tierNoun.${tiered.tier}`), season: lead.season ?? "" })
      : t(`honours.lead.${lead.kind}`, { club, count: lead.count, league: lead.name, article: pastWinnersArticle(lead.name, locale), season: lead.season ?? "" }),
    rows: honours.rows.map((r) => ({
      slug: r.slug,
      name: r.name,
      href: pastWinnersPath({ slug: r.slug }),
      titles: r.titles,
      runnerUps: r.runnerUps,
      thirds: r.thirds,
      last: r.lastTitle ? t("honours.lastTitle", { season: r.lastTitle }) : null,
      includes: r.predecessors.length > 0 ? t("honours.includes", { names: listOf(r.predecessors, locale as SiteLocale) }) : null,
    })),
  };
}
