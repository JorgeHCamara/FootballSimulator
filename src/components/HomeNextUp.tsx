import { getTranslations } from "next-intl/server";
import type { SiteLocale } from "../config/leagues.ts";
import type { Team } from "../engine/types.ts";
import { leagueTimeZone } from "../config/timezones.ts";
import { percent } from "../lib/clubText.ts";
import type { NextUp } from "../lib/homeHub.ts";
import { compactKickoffText } from "../lib/kickoffText.ts";
import { dateLocale } from "../lib/oddsText.ts";
import { Icon } from "./Icon.tsx";
import { IntentLink } from "./IntentLink.tsx";
import { NextUpList, type NextUpClub, type NextUpGame } from "./NextUpList.tsx";

/**
 * "Next up": the featured league's next games (or the next league's with
 * games to come), each with its kick-off in the visitor's time, both clubs,
 * the dice and its home, draw and away chances (the match page's model), and
 * a link to its match page: drawn by NextUpList from a compact list.
 */
export async function HomeNextUp({ next, locale }: { next: NextUp; locale: SiteLocale }) {
  const [t, match, odds] = await Promise.all([getTranslations("Home"), getTranslations("Match"), getTranslations("Odds")]);
  const { league } = next;
  const round = odds("round", { n: next.round });
  const leaguePage = `/${league.slug}`;
  const timeZone = leagueTimeZone(league.code);
  return (
    <section aria-labelledby="next-up-title" className="min-w-0" data-testid="home-next-up">
      <div className="sec-head">
        <div>
          <h2 id="next-up-title" className="hub-h2 sec-title">
            {t("nextUpTitle", { league: league.name, round })}
          </h2>
          <p className="sec-sub">{t("nextUpSub")}</p>
        </div>
        <IntentLink href={`${leaguePage}#fixtures`} className="sec-more">
          {t("allPreviews")}
          <Icon name="arrow-right" size={16} />
        </IntentLink>
      </div>
      <div className="overflow-hidden rounded-[14px] border border-slate-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
        <NextUpList
          rho={next.rho}
          locale={dateLocale(locale)}
          timeZone={timeZone}
          labels={{ home: t("oddsHome"), draw: t("oddsDraw"), away: t("oddsAway"), dice: { button: match("diceButton"), again: match("diceAgain"), result: match("diceResult", { score: "{score}" }) }, yourTime: match("yourTime") }}
          games={next.games.map((game): NextUpGame => {
            const pct = [percent(game.odds.home, locale), percent(game.odds.draw, locale), percent(game.odds.away, locale)] as const;
            const width = (x: number) => Math.round(x * 1000) / 10;
            return [
              game.id,
              game.href ?? "",
              game.kickoff,
              compactKickoffText(game.kickoff, dateLocale(locale), timeZone),
              club(game.home),
              club(game.away),
              [game.xg.home, game.xg.away],
              pct,
              [width(game.odds.home), width(game.odds.draw), width(game.odds.away)],
              `${t("matchPreviewOf", { home: game.home.name, away: game.away.name })}: ${t("oddsAria", { home: pct[0], draw: pct[1], away: pct[2] })}`,
            ];
          })}
        />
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

/** What the list draws of a club (no slug or page: only the fields it renders travel to the browser). */
const club = (t: Team): NextUpClub => [t.id, t.name, t.tla, t.crest ?? ""];
