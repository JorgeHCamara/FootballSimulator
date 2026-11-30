import { getTranslations } from "next-intl/server";
import { COMPETITIONS, isCup } from "../config/competitions.ts";
import type { SiteLocale } from "../config/leagues.ts";
import { searchText } from "../lib/competitionSearch.ts";
import { COMPETITIONS_ANCHOR } from "../lib/homeAnchors.ts";
import { competitionRegions } from "../lib/homeHub.ts";
import { CompetitionBrowser, type RegionData } from "./CompetitionBrowser.tsx";
import { Icon } from "./Icon.tsx";
import { IntentLink } from "./IntentLink.tsx";
import { SpriteFlag } from "./SpriteFlag.tsx";

/** A region's cards shown before "Show the other N": twelve on desktop, six on phones. */
const DESKTOP_CARDS = 12;
const PHONE_CARDS = 6;

/**
 * "All 49 competitions": every competition with a simulator page, by region
 * (the continents' leagues, then the cups and continental competitions), each
 * a card with its flag, name and number of clubs (a cup: its country), linking to its simulator.
 * The cards are drawn here; CompetitionBrowser only arranges and filters them.
 */
export async function HomeCompetitions({ locale }: { locale: SiteLocale }) {
  const [t, continents, countries] = await Promise.all([getTranslations("Home"), getTranslations("Continents"), getTranslations("Countries")]);
  const regions: RegionData[] = competitionRegions().map(({ region, competitions }) => ({
    key: region === "cups" ? "cups" : region.toLowerCase().replace(/\s+/g, "-"),
    label: region === "cups" ? t("regionCups") : continents(region),
    count: competitions.length,
    extra: Math.max(0, competitions.length - DESKTOP_CARDS),
    extraPhone: Math.max(0, competitions.length - PHONE_CARDS),
    panel: (
      <ul className="grid grid-cols-2 gap-2 lg:grid-cols-4 md:gap-2.5">
        {competitions.map((c, i) => (
          <li key={c.code} className={`min-w-0 ${i >= PHONE_CARDS ? "comp-extra-phone" : ""} ${i >= DESKTOP_CARDS ? "comp-extra" : ""}`} data-search={searchText(c, locale)}>
            <IntentLink
              href={`/${c.slug}`}
              title={c.simulatorName[locale]}
              className="flex h-full items-center gap-2.5 rounded-[14px] border border-slate-200 bg-white p-2.5 transition hover:border-pitch-500 md:gap-[11px] md:px-3.5 md:py-3 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-pitch-500"
              data-testid="competition-card"
            >
              <SpriteFlag code={c.flag} width={26} height={18} />
              <span className="min-w-0 flex-1">
                <b className="block truncate text-[13.5px] text-slate-900 md:text-[14.5px] dark:text-white">{c.name}</b>
                {/* A league's number of clubs; a cup's country (or federation). */}
                <small className="block truncate text-xs text-slate-600 dark:text-zinc-400">{isCup(c) ? countries(c.country) : t("teams", { count: c.teams })}</small>
              </span>
              <Icon name="chevron-right" size={18} className="hidden shrink-0 text-slate-400 md:block" />
            </IntentLink>
          </li>
        ))}
      </ul>
    ),
  }));
  return (
    <section id={COMPETITIONS_ANCHOR} aria-labelledby="competitions-title" className="scroll-mt-20" data-testid="home-competitions">
      <div className="mb-4">
        <h2 id="competitions-title" className="hub-h2 font-display font-extrabold text-slate-900 dark:text-white">
          {t("compsTitle", { count: COMPETITIONS.length })}
        </h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-zinc-400">{t("compsSub")}</p>
      </div>
      <CompetitionBrowser regions={regions} labels={{ regions: t("regionsLabel"), filter: t("filterLabel"), none: t("filterNone", { query: "{query}" }), showOthers: t("showOthers", { count: "{count}" }) }} />
    </section>
  );
}
