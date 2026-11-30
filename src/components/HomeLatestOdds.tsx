import { getTranslations } from "next-intl/server";
import type { SiteLocale } from "../config/leagues.ts";
import { percent } from "../lib/clubText.ts";
import type { OddsCard } from "../lib/homeHub.ts";
import { latestReportPath } from "../lib/oddsReports.ts";
import { dateLocale } from "../lib/oddsText.ts";
import { flagSpriteUrl } from "../lib/flagSprite.tsx";
import { Icon } from "./Icon.tsx";
import { IntentLink } from "./IntentLink.tsx";
import { OddsCardList, type OddsCardData } from "./OddsCardList.tsx";

/**
 * "Latest odds across the world": eight leagues' latest reports (the home
 * page's leagues first), each with its round and day, and the leader of the
 * race it follows (as the odds hub shows it) with a bar of their chance.
 * The cards go to OddsCardList as a compact list (drawn near the screen).
 */
export async function HomeLatestOdds({ cards, total, locale }: { cards: OddsCard[]; total: number; locale: SiteLocale }) {
  const [t, odds, zones] = await Promise.all([getTranslations("Home"), getTranslations("Odds"), getTranslations("Zones")]);
  const day = (date: string) => new Intl.DateTimeFormat(dateLocale(locale), { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`)).replace(".", "");
  return (
    <section aria-labelledby="latest-odds-title" data-testid="home-latest-odds">
      <div className="sec-head">
        <div>
          <h2 id="latest-odds-title" className="hub-h2 sec-title">
            {t("oddsTitle")}
          </h2>
          <p className="sec-sub">{t("oddsSub")}</p>
        </div>
        <IntentLink href="/odds" className="sec-more" data-testid="all-reports">
          {t("allReports", { count: total })}
          <Icon name="arrow-right" size={16} />
        </IntentLink>
      </div>
      <OddsCardList
        sprite={flagSpriteUrl()}
        cards={cards.map((card): OddsCardData => {
          const race = card.category.kind === "continental" ? zones(card.category.zone) : odds(`category.${card.category.kind}`);
          const leader = card.team ? ([card.team.id, card.team.shortName, card.team.tla, card.team.crest ?? ""] as const) : null;
          return [latestReportPath(card.league), card.league.name, card.league.flag, `${odds("round", { n: card.round })} · ${day(card.date)}`, leader, race, percent(card.chance, locale), Math.max(2, Math.round(card.chance * 100))];
        })}
      />
    </section>
  );
}
