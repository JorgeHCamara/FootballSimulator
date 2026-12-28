"use client";

import { useTranslations } from "next-intl";
import { bracketColumns, cupWinner, tieWinner, type CupRound } from "../engine/cup.ts";
import { Icon } from "./Icon.tsx";
import { PendingRound, TieCard, type CupViewProps } from "./CupRounds.tsx";

interface Props extends CupViewProps {
  /** The last rounds (quarter-finals, semi-finals, final). */
  rounds: CupRound[];
  /** Index (within `rounds`) of the round picked in the round bar. */
  highlight: number;
  /** Every round of the cup (for the "draw after …" note of a pending round). */
  fullRounds: CupRound[];
}

/**
 * The closing rounds as a bracket: one column per round, ties spread out so
 * each pair of quarter-finals sits beside the semi-final it fed (the FA Cup
 * draws every round, so the order follows the draw). On phones a cup page shows the selected column.
 */
export function CupBracket(props: Props) {
  const { rounds, highlight, cup, fullRounds, predictions } = props;
  const t = useTranslations("Cup");
  const columns = bracketColumns(rounds, predictions);
  const champion = cupWinner(fullRounds, predictions);
  // Only connect confirmed pairings. A fresh draw can send either winner anywhere.
  const links = columns.map((ties, i) => {
    const next = columns[i + 1];
    return props.page && next && ties.length === 2 * next.length && next.every((tie, j) => {
      const pair = [tieWinner(ties[j * 2]!, predictions), tieWinner(ties[j * 2 + 1]!, predictions)];
      return pair.includes(tie.homeId) && pair.includes(tie.awayId);
    });
  });
  return (
    <div className={`grid gap-4 ${rounds.length === 4 ? "lg:grid-cols-4" : "lg:grid-cols-3"}`} data-testid="cup-bracket">
      {rounds.map((round, column) => {
        const final = column === rounds.length - 1;
        return (
          <section key={round.config.key} className={`flex flex-col ${highlight === column ? "" : "lg:opacity-90"}`} data-testid="bracket-round"
            data-selected={column === highlight}
            data-final={final || undefined}
            data-outgoing={links[column] || undefined}
            data-incoming={links[column - 1] || undefined}>
            <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-zinc-600 dark:text-zinc-300">
              {props.page && final && <Icon name="trophy" size={20} />}
              {t(`round.${round.config.key}`)}
              {round.config.venue && <span className="ml-1 font-medium normal-case text-zinc-500"> · {round.config.venue}</span>}
            </h3>
            <div className="flex grow flex-col justify-around gap-3">
              {round.ties.length === 0 ? (
                <PendingRound cup={cup} round={round} rounds={fullRounds} predictions={predictions} teams={props.teams} />
              ) : (
                columns[column]!.map((tie) => (
                  <div key={tie.game.id} data-testid="bracket-tie" data-path={champion !== null && tieWinner(tie, predictions) === champion ? true : undefined}>
                    <TieCard tie={tie} {...props} compact />
                  </div>
                ))
              )}
              {/* Fixed ties still waiting for a winner, under the ones the feed lists. */}
              {round.ties.length > 0 && round.drawn === "pending" && round.config.fixedTies && (
                <PendingRound cup={cup} round={round} rounds={fullRounds} predictions={predictions} teams={props.teams} />
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}
