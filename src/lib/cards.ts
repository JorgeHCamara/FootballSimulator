import { getTranslations } from "next-intl/server";
import { getLeagueBySlug, type LeagueConfig, type SiteLocale } from "../config/leagues.ts";
import { firstCardThatRenders } from "./cardFallback.ts";
import { hasClubPages } from "./clubs.ts";
import { renderGenericShareCard } from "./shareCard.tsx";

/*
 * What every card route shares: its address checked first (an unknown
 * language or league is a cacheable 404: cardNotFound, before anything is read
 * or drawn), and the branded stand-in for a card with nothing cached to draw
 * from. The cards themselves: src/lib/clubCard.ts, src/lib/matchCard.ts,
 * src/lib/oddsCard.tsx, src/lib/shareScenarioCard.ts; each is drawn from a card
 * snapshot (src/lib/cardSnapshot.ts), never by fetching a feed or running a
 * season (src/lib/cacheOnly.ts).
 */

const LANGS: readonly SiteLocale[] = ["en", "pt", "es"];

/** A card address's language, or undefined (a 404: there's no such page). */
export const cardLang = (locale: string): SiteLocale | undefined => LANGS.find((l) => l === locale);

/** A card address's language and league, when the league has club, match and report pages; undefined is a 404. */
export function cardLeague(locale: string, leagueSlug: string): { lang: SiteLocale; league: LeagueConfig } | undefined {
  const lang = cardLang(locale);
  const league = getLeagueBySlug(leagueSlug);
  return lang && league && hasClubPages(league) ? { lang, league } : undefined;
}

/** The branded card standing in for one whose numbers aren't cached yet: kept briefly. */
export async function standInCard(lang: SiteLocale, league: LeagueConfig | undefined): Promise<Response> {
  const ts = await getTranslations({ locale: lang, namespace: "ShareCard" });
  return firstCardThatRenders([() => renderGenericShareCard({ title: league?.name ?? "FootSimu", subtitle: ts("genericSubtitle"), cta: ts("cta") }, "brief")]);
}

