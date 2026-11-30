import { getTranslations } from "next-intl/server";
import type { SiteLocale } from "../config/leagues.ts";
import { percent } from "../lib/clubText.ts";
import { flagSpriteUrl } from "../lib/flagSprite.tsx";
import { clubTuple, type OddsCard } from "../lib/homeHub.ts";
import { latestReportPath } from "../lib/oddsReports.ts";
import { dateLocale } from "../lib/oddsText.ts";
import { HomeOddsCards, type OddsCardTuple } from "./HomeLists.tsx";
import { Icon } from "./Icon.tsx";
import { IntentLink } from "./IntentLink.tsx";

/** Phones show four cards (two by two), then "All reports". */
const PHONE_CARDS = 4;

/**
 * "Latest odds across the world": eight leagues' latest reports (the home
 * page's leagues first), each with its round and day, and the leader of the
 * race it follows (as the odds hub shows it) with a bar of their chance.
 * The cards are drawn from a compact list (src/components/HomeLists.tsx).
 */
export async function HomeLatestOdds({ cards, total, locale }: { cards: OddsCard[]; total: number; locale: SiteLocale }) {
  const [t, odds, zones] = await Promise.all([getTranslations("Home"), getTranslations("Odds"), getTranslations("Zones")]);
  const day = (date: string) => new Intl.DateTimeFormat(dateLocale(locale), { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`)).replace(".", "");
  return (
    <section aria-labelledby="latest-odds-title" data-testid="home-latest-odds">
      <div className="mb-4 flex flex-wrap items-end gap-x-3.5 gap-y-1 md:flex-nowrap">
        <div className="min-w-0 md:flex-1">
          <h2 id="latest-odds-title" className="hub-h2 hub-head">
            {t("oddsTitle")}
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-zinc-400">{t("oddsSub")}</p>
        </div>
        <IntentLink href="/odds" className="hub-more" data-testid="all-reports">
          {t("allReports", { count: total })}
          <Icon name="arrow-right" size={16} />
        </IntentLink>
      </div>
      <ul className="grid grid-cols-2 gap-2.5 md:gap-3.5 lg:grid-cols-4">
        <HomeOddsCards
          sprite={flagSpriteUrl()}
          phone={PHONE_CARDS}
          cards={cards.map((card): OddsCardTuple => [
            card.league.code,
            latestReportPath(card.league),
            card.league.flag,
            card.league.name,
            `${odds("round", { n: card.round })} · ${day(card.date)}`,
            card.team ? clubTuple(card.team) : null,
            card.category.kind === "continental" ? zones(card.category.zone) : odds(`category.${card.category.kind}`),
            percent(card.chance, locale),
            Math.max(2, Math.round(card.chance * 100)),
          ])}
        />
      </ul>
    </section>
  );
}
