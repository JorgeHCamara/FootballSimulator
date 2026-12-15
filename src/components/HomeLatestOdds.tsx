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
 * race it follows (as the odds hub shows it) with a ring showing their chance.
 * The cards are drawn from a compact list (src/components/HomeLists.tsx).
 */
export async function HomeLatestOdds({ cards, total, locale }: { cards: OddsCard[]; total: number; locale: SiteLocale }) {
  const [t, odds, zones] = await Promise.all([getTranslations("Home"), getTranslations("Odds"), getTranslations("Zones")]);
  const day = (date: string) => new Intl.DateTimeFormat(dateLocale(locale), { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`)).replace(".", "");
  return (
    <section aria-labelledby="latest-odds-title" data-testid="home-latest-odds">
      <div className="world-banner">
        <div className="min-w-0 md:flex-1">
          <h2 id="latest-odds-title" className="font-display text-xl md:text-3xl font-extrabold tracking-tight">
            {t("oddsTitle")}
          </h2>
          <p className="mt-1 text-xs md:text-sm text-emerald-50/85">{t("oddsSub")}</p>
        </div>
        <IntentLink href="/odds" className="world-link" data-testid="all-reports">
          {t("allReports", { count: total })}
          <Icon name="arrow-right" size={16} />
        </IntentLink>
      </div>
      <ul className="world-board">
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
            Math.round(card.chance * 100),
          ])}
        />
      </ul>
    </section>
  );
}
