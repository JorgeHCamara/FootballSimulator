import { getTranslations } from "next-intl/server";
import type { SiteLocale } from "../config/leagues.ts";
import { percent } from "../lib/clubText.ts";
import type { OddsCard } from "../lib/homeHub.ts";
import { latestReportPath } from "../lib/oddsReports.ts";
import { dateLocale } from "../lib/oddsText.ts";
import { Icon } from "./Icon.tsx";
import { IntentLink } from "./IntentLink.tsx";
import { SpriteFlag } from "./SpriteFlag.tsx";
import { TeamBadge } from "./TeamBadge.tsx";

/** Phones show four cards (two by two), then "All reports". */
const PHONE_CARDS = 4;

/**
 * "Latest odds across the world": eight leagues' latest reports (the home
 * page's leagues first), each with its round and day, and the leader of the
 * race it follows (as the odds hub shows it) with a bar of their chance.
 */
export async function HomeLatestOdds({ cards, total, locale }: { cards: OddsCard[]; total: number; locale: SiteLocale }) {
  const [t, odds, zones] = await Promise.all([getTranslations("Home"), getTranslations("Odds"), getTranslations("Zones")]);
  const day = (date: string) => new Intl.DateTimeFormat(dateLocale(locale), { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`)).replace(".", "");
  return (
    <section aria-labelledby="latest-odds-title" data-testid="home-latest-odds">
      <div className="mb-4 flex flex-wrap items-end gap-x-3.5 gap-y-1 md:flex-nowrap">
        <div className="min-w-0 md:flex-1">
          <h2 id="latest-odds-title" className="hub-h2 font-display font-extrabold text-slate-900 dark:text-white">
            {t("oddsTitle")}
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-zinc-400">{t("oddsSub")}</p>
        </div>
        <IntentLink href="/odds" className="ml-auto flex items-center gap-1.5 whitespace-nowrap text-sm font-bold text-pitch-600 hover:underline dark:text-green-400" data-testid="all-reports">
          {t("allReports", { count: total })}
          <Icon name="arrow-right" size={16} />
        </IntentLink>
      </div>
      <ul className="grid grid-cols-2 gap-2.5 md:gap-3.5 lg:grid-cols-4">
        {cards.map((card, i) => {
          const race = card.category.kind === "continental" ? zones(card.category.zone) : odds(`category.${card.category.kind}`);
          const width = Math.max(2, Math.round(card.chance * 100));
          return (
            <li key={card.league.code} className={`min-w-0 ${i >= PHONE_CARDS ? "max-md:hidden" : ""}`}>
              <IntentLink
                href={latestReportPath(card.league)}
                className="odds-card"
                data-testid="odds-card"
              >
                <span className="odds-card-league">
                  <SpriteFlag code={card.league.flag} width={20} height={14} />
                  <span className="truncate">{card.league.name}</span>
                </span>
                <span className="odds-card-round">
                  {odds("round", { n: card.round })} · {day(card.date)}
                </span>
                <span className="odds-card-leader">
                  {card.team && <TeamBadge team={card.team} size={26} />}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] leading-tight">{card.team?.shortName}</span>
                    <small>{race}</small>
                  </span>
                  <b className="odds-card-pct">{percent(card.chance, locale)}</b>
                </span>
                <span className="odds-card-track" aria-hidden>
                  <span className="block h-full rounded-full bg-pitch-500" style={{ width: `${width}%` }} />
                </span>
              </IntentLink>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
