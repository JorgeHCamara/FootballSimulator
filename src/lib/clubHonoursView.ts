import type { SiteLocale } from "../config/leagues.ts";
import type { ClubHonours, HonourGroup } from "./clubHonours.ts";
import { listOf } from "./clubText.ts";
import { pastWinnersArticle } from "./winners.ts";
import { pastWinnersPath } from "./winnersData.ts";

/** The Club namespace's translator, as the page and the tests have it. */
type ClubT = (key: string, values?: Record<string, string | number>) => string;

export interface HonoursView {
  /** The one factual sentence ("Arsenal have won the Premier League 13 times, most recently in 2003/04."). */
  lead: string;
  rows: {
    slug: string;
    name: string;
    group: HonourGroup;
    /** The label that opens the row's group ("Domestic cup"), only on the first row of a group and only when the block has more than one group. */
    groupLabel: string | null;
    /** The competition's Past Winners page for a league; null for a cup or continental competition (its Past Winners page has no data). */
    href: string | null;
    titles: number;
    /** null for a cup or continental row (no runner-up or third count): the cell shows a hyphen. */
    runnerUps: number | null;
    thirds: number | null;
    last: string | null;
    /** The season of its last title ("2025/26"), or null. */
    lastSeason: string | null;
    includes: string | null;
  }[];
}

type Lang = "en" | "pt" | "es";

/** What the club page's Honours block shows: the lead sentence and, per competition, its counts and a link to that competition's Past Winners page. */
export function honoursView(honours: ClubHonours, club: string, locale: string, t: ClubT): HonoursView {
  const { lead } = honours;
  const { tiered } = lead;
  const lang = locale as Lang;
  const groups = new Set(honours.rows.map((r) => r.group));
  let previous: HonourGroup | null = null;
  return {
    // Seasons of a predecessor competition are worded by the tier and country ("English top-flight champions"), never by the league's current name.
    // A club with no league honour has a lead from its best cup or continental title, as plain facts (no article or gender to get wrong in any language).
    lead: lead.group
      ? t("honours.leadCup", { club, competition: honours.rows.find((r) => r.slug === lead.slug)?.names?.[lang] ?? lead.name, count: lead.count, season: lead.season ?? "" })
      : tiered
      ? t(`honours.leadTier.${lead.kind}`, { club, count: lead.count, nation: t(`honours.nation.${tiered.country}`), tier: t(`honours.tier.${tiered.tier}`), tierNoun: t(`honours.tierNoun.${tiered.tier}`), season: lead.season ?? "" })
      : t(`honours.lead.${lead.kind}`, { club, count: lead.count, league: lead.name, article: pastWinnersArticle(lead.name, locale), season: lead.season ?? "" }),
    rows: honours.rows.map((r) => {
      const groupLabel = groups.size > 1 && r.group !== previous ? t(`honours.group.${r.group}`) : null;
      previous = r.group;
      return {
        slug: r.slug,
        name: r.names?.[lang] ?? r.name,
        group: r.group,
        groupLabel,
        href: r.group === "league" ? pastWinnersPath({ slug: r.slug }) : null,
        titles: r.titles,
        runnerUps: r.runnerUps,
        thirds: r.thirds,
        last: r.lastTitle ? t("honours.lastTitle", { season: r.lastTitle }) : null,
        lastSeason: r.lastTitle ?? null,
        includes: r.predecessors.length > 0 ? t("honours.includes", { names: listOf(r.predecessorNames ? [r.predecessorNames[lang]] : r.predecessors, locale as SiteLocale) }) : null,
      };
    }),
  };
}
