import { getTranslations } from "next-intl/server";
import type { SiteLocale } from "../config/leagues.ts";
import { leagueTimeZone } from "../config/timezones.ts";
import { percent } from "../lib/clubText.ts";
import type { NextUp } from "../lib/homeHub.ts";
import { dateLocale } from "../lib/oddsText.ts";
import { Icon } from "./Icon.tsx";
import { IntentLink } from "./IntentLink.tsx";
import { LocalKickoff } from "./LocalKickoff.tsx";
import { MatchDiceCompact } from "./MatchDiceCompact.tsx";

/** Phones show the first three games (then "All match previews"); wider screens all five. */
const PHONE_GAMES = 3;

/**
 * "Next up": the featured league's next games (or the next league's with
 * games to come), each with its kick-off in the visitor's time, both clubs,
 * the dice and its home, draw and away chances (the match page's model), and
 * a link to its match page.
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
          <h2 id="next-up-title" className="hub-h2 font-display font-extrabold text-slate-900 dark:text-white">
            {t("nextUpTitle", { league: league.name, round })}
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-zinc-400">{t("nextUpSub")}</p>
        </div>
        <IntentLink href={`${leaguePage}#fixtures`} className="ml-auto flex items-center gap-1.5 whitespace-nowrap text-sm font-bold text-pitch-600 hover:underline dark:text-green-400">
          {t("allPreviews")}
          <Icon name="arrow-right" size={16} />
        </IntentLink>
      </div>
      <div className="overflow-hidden rounded-[14px] border border-slate-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
        <ol>
          {next.games.map((game, i) => {
            const pct = { home: percent(game.odds.home, locale), draw: percent(game.odds.draw, locale), away: percent(game.odds.away, locale) };
            return (
              <li
                key={game.id}
                className={`grid items-center gap-x-3 gap-y-2.5 border-t border-slate-200 p-3.5 [grid-template-areas:'when_when'_'teams_dice'_'odds_odds'] [grid-template-columns:minmax(0,1fr)_auto] first:border-t-0 md:gap-x-4 md:px-[18px] md:[grid-template-areas:'when_teams_odds_dice'] md:[grid-template-columns:86px_minmax(0,1fr)_minmax(0,230px)_132px] dark:border-zinc-800 ${i >= PHONE_GAMES ? "max-md:hidden" : ""}`}
                data-testid="next-up-game"
              >
                <div className="flex items-baseline gap-2 text-[12.5px] font-semibold leading-tight text-slate-600 [grid-area:when] md:block dark:text-zinc-400">
                  <LocalKickoff iso={game.kickoff} locale={dateLocale(locale)} timeZone={timeZone} yourTime={match("yourTime")} compact />
                </div>
                <MatchDiceCompact
                  xg={game.xg}
                  rho={next.rho}
                  home={game.home}
                  away={game.away}
                  labels={{ button: match("diceButton"), again: match("diceAgain"), result: match("diceResult", { score: "{score}" }) }}
                />
                <div className="[grid-area:odds]">
                  {game.href ? (
                    <IntentLink href={game.href} className="group block rounded-md" aria-label={`${t("matchPreviewOf", { home: game.home.name, away: game.away.name })}: ${t("oddsAria", pct)}`}>
                      <OddsBar labels={{ home: t("oddsHome"), draw: t("oddsDraw"), away: t("oddsAway") }} pct={pct} odds={game.odds} />
                    </IntentLink>
                  ) : (
                    <OddsBar labels={{ home: t("oddsHome"), draw: t("oddsDraw"), away: t("oddsAway") }} pct={pct} odds={game.odds} />
                  )}
                </div>
              </li>
            );
          })}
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

/** A game's home, draw and away chances: three labels and one bar (green, grey, ink). */
function OddsBar({ labels, pct, odds }: { labels: { home: string; draw: string; away: string }; pct: { home: string; draw: string; away: string }; odds: { home: number; draw: number; away: number } }) {
  return (
    <span className="block" data-testid="next-up-odds">
      <span className="mb-1.5 flex justify-between gap-2 text-xs font-semibold tabular-nums text-slate-600 dark:text-zinc-400">
        <span>
          {labels.home} <b className="text-slate-900 dark:text-white">{pct.home}</b>
        </span>
        <span>
          {labels.draw} <b className="text-slate-900 dark:text-white">{pct.draw}</b>
        </span>
        <span>
          {labels.away} <b className="text-slate-900 dark:text-white">{pct.away}</b>
        </span>
      </span>
      <span className="flex h-2 gap-0.5 overflow-hidden rounded-full" aria-hidden>
        <span className="bg-pitch-500" style={{ width: `${odds.home * 100}%` }} />
        <span className="bg-slate-300 dark:bg-zinc-600" style={{ width: `${odds.draw * 100}%` }} />
        <span className="bg-slate-900 dark:bg-zinc-200" style={{ width: `${odds.away * 100}%` }} />
      </span>
    </span>
  );
}
