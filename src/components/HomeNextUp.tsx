import { getTranslations } from "next-intl/server";
import type { SiteLocale } from "../config/leagues.ts";
import { leagueTimeZone } from "../config/timezones.ts";
import { percent } from "../lib/clubText.ts";
import { clubTuple, type NextUp } from "../lib/homeHub.ts";
import { compactKickoffText } from "../lib/kickoffText.ts";
import { dateLocale } from "../lib/oddsText.ts";
import { HomeNextGames, type NextGameTuple } from "./HomeLists.tsx";
import { Icon } from "./Icon.tsx";
import { IntentLink } from "./IntentLink.tsx";

/** Phones show the first three games (then "All match previews"); wider screens all five. */
const PHONE_GAMES = 3;

/**
 * "Next up": the featured league's next games (or the next league's with
 * games to come), each with its kick-off in the visitor's time, both clubs,
 * the dice and its home, draw and away chances (the match page's model), and
 * a link to its match page. The games are drawn from a compact list
 * (src/components/HomeLists.tsx).
 */
export async function HomeNextUp({ next, locale }: { next: NextUp; locale: SiteLocale }) {
  const [t, match, odds] = await Promise.all([getTranslations("Home"), getTranslations("Match"), getTranslations("Odds")]);
  const { league } = next;
  const round = odds("round", { n: next.round });
  const leaguePage = `/${league.slug}`;
  const timeZone = leagueTimeZone(league.code);
  return (
    <section aria-labelledby="next-up-title" className="min-w-0" data-testid="home-next-up">
      <div className="mb-4 flex flex-wrap items-end gap-x-3.5 gap-y-1 md:flex-nowrap">
        <div className="min-w-0 md:flex-1">
          <h2 id="next-up-title" className="hub-h2 hub-head">
            {t("nextUpTitle", { league: league.name, round })}
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-zinc-400">{t("nextUpSub")}</p>
        </div>
        <IntentLink href={`${leaguePage}#fixtures`} className="hub-more">
          {t("allPreviews")}
          <Icon name="arrow-right" size={16} />
        </IntentLink>
      </div>
      <div className="overflow-hidden rounded-[14px] border border-slate-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
        <ol>
          <HomeNextGames
            phone={PHONE_GAMES}
            rho={next.rho}
            labels={{
              locale: dateLocale(locale),
              timeZone,
              yourTime: match("yourTime"),
              dice: { button: match("diceButton"), again: match("diceAgain"), result: match("diceResult", { score: "{score}" }) },
              home: t("oddsHome"),
              draw: t("oddsDraw"),
              away: t("oddsAway"),
              aria: `${t("matchPreviewOf", { home: "{home}", away: "{away}" })}: ${t("oddsAria", { home: "{homePct}", draw: "{drawPct}", away: "{awayPct}" })}`,
            }}
            games={next.games.map((game): NextGameTuple => {
              const { day, time } = compactKickoffText(game.kickoff, dateLocale(locale), timeZone);
              // Each bar's width to a hundredth of a percent: the same bars, without sixteen digits each.
              const width = (share: number) => Math.round(share * 10_000) / 100;
              return [
                game.id,
                game.kickoff,
                [day, time],
                [...clubTuple(game.home), game.home.name],
                [...clubTuple(game.away), game.away.name],
                [game.xg.home, game.xg.away],
                [percent(game.odds.home, locale), percent(game.odds.draw, locale), percent(game.odds.away, locale)],
                [width(game.odds.home), width(game.odds.draw), width(game.odds.away)],
                game.href ?? "",
              ];
            })}
          />
        </ol>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-slate-200 bg-[#fafcfb] px-3.5 py-3 text-[13.5px] text-slate-700 md:px-[18px] dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-300">
          <span className="max-md:hidden">{t("typeOwn", { league: league.name })}</span>
          <IntentLink href={`${leaguePage}#fixtures`} className="flex items-center gap-1.5 font-bold text-pitch-600 hover:underline md:hidden dark:text-green-400" data-testid="next-up-all-phone">
            {t("allPreviews")}
            <Icon name="arrow-right" size={16} />
          </IntentLink>
          <IntentLink href={leaguePage} className="flex items-center gap-1.5 font-bold text-pitch-600 hover:underline dark:text-green-400" data-testid="next-up-predict">
            {t("predictRound", { round })}
            <Icon name="arrow-right" size={16} />
          </IntentLink>
        </div>
      </div>
    </section>
  );
}
