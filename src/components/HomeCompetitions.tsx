import { getTranslations } from "next-intl/server";
import { COMPETITIONS, isCup } from "../config/competitions.ts";
import type { SiteLocale } from "../config/leagues.ts";
import { searchExtra } from "../lib/competitionSearch.ts";
import { flagSpriteUrl } from "../lib/flagSprite.tsx";
import { COMPETITIONS_ANCHOR } from "../lib/homeAnchors.ts";
import { competitionRegions } from "../lib/homeHub.ts";
import { CompetitionBrowser, type RegionData } from "./CompetitionBrowser.tsx";

/**
 * "All 50 competitions": every competition with a simulator page, by region
 * (the continents' leagues, then the cups and continental competitions), each
 * a card with its flag, name and number of clubs (a cup: its country), linking
 * to its simulator. The cards go to CompetitionBrowser as a compact list,
 * which draws, arranges and filters them.
 */
export async function HomeCompetitions({ locale }: { locale: SiteLocale }) {
  const [t, continents, countries] = await Promise.all([getTranslations("Home"), getTranslations("Continents"), getTranslations("Countries")]);
  const regions: RegionData[] = competitionRegions().map(({ region, competitions }) => ({
    key: region === "cups" ? "cups" : region.toLowerCase().replace(/\s+/g, "-"),
    label: region === "cups" ? t("regionCups") : continents(region),
    count: competitions.length,
    // A league's number of clubs; a cup's country (or federation).
    cards: competitions.map((c) => [c.slug, c.name, c.flag, isCup(c) ? countries(c.country) : t("teams", { count: c.teams }), c.simulatorName[locale], searchExtra(c, locale)] as const),
  }));
  return (
    <section id={COMPETITIONS_ANCHOR} aria-labelledby="competitions-title" className="directory scroll-mt-20" data-testid="home-competitions">
      <div className="directory-title">
        <h2 id="competitions-title" className="hub-h2 hub-head">
          {t("compsTitle", { count: COMPETITIONS.length })}
        </h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-zinc-400">{t("compsSub")}</p>
      </div>
      <CompetitionBrowser
        names={Object.fromEntries(COMPETITIONS.map(c => [c.flag, countries(c.country)]))}
        regions={regions}
        sprite={flagSpriteUrl()}
        labels={{ regions: t("regionsLabel"), filter: t("filterLabel"), none: t("filterNone", { query: "{query}" }), showOthers: t("showOthers", { count: "{count}" }) }}
      />
    </section>
  );
}
