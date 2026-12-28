import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import { tieOutcome, type PlayoffTie } from "../engine/playoffs.ts";
import type { ResultMap, Team, TeamId } from "../engine/types.ts";
import { Icon } from "./Icon.tsx";
import { TeamBadge } from "./TeamBadge.tsx";

interface Stage {
  key: string;
  total: number;
  played: number;
}

interface Props {
  opening: string;
  stages: Stage[];
  complete: boolean;
  current: number;
  select: (index: number) => void;
}

function useActiveRail(current: number) {
  const rail = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = rail.current;
    const button = row?.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
    if (!row || !button) return;
    // Pan only this row. Scrolling the document would move the user's score field.
    const reveal = () => {
      const left = button.offsetLeft;
      if (left < row.scrollLeft || left + button.offsetWidth > row.scrollLeft + row.clientWidth) {
        row.scrollLeft = left - (row.clientWidth - button.offsetWidth) / 2;
      }
    };
    const resize = new ResizeObserver(reveal);
    resize.observe(row);
    reveal();
    return () => resize.disconnect();
  }, [current]);
  return rail;
}

/** The league or group phase precedes the bracket, and remains editable throughout. */
export function TournamentStages({ opening, stages, complete, current, select }: Props) {
  const t = useTranslations("Simulator");
  const rail = useActiveRail(current);
  return (
    <div className="stage-track no-scrollbar" ref={rail} role="group" aria-label={t("tournamentStages")} data-testid="knockout-rounds">
      {[{ key: "opening", total: 1, played: Number(complete) }, ...stages].map(({ key, total, played }, i) => {
        const done = total > 0 && played === total;
        return (
          <button key={key} type="button" onClick={() => select(i - 1)} aria-pressed={current === i - 1}
            data-done={done || undefined} aria-label={i ? t("playoffRound", { round: key }) : opening}>
            <span>{done ? <Icon name="check" size={15} /> : i === stages.length ? <Icon name="trophy" size={16} /> : i + 1}</span>
            {i ? t("playoffRound", { round: key }) : opening}
          </button>
        );
      })}
    </div>
  );
}

/** Keep the selected round and the adjacent draws visible together. */
export function TournamentPath({ bracket, teams, results, active, select }: {
  bracket: PlayoffTie[][];
  teams: Map<TeamId, Team>;
  results: ResultMap;
  active: number;
  select: (index: number) => void;
}) {
  const t = useTranslations("Simulator");
  const rail = useActiveRail(active);
  const start = Math.max(0, Math.min(active, bracket.length - 3));
  return (
    <section className="path-board" data-testid="road-to-final">
      <h2><Icon name="trophy" size={23} />{t("pathToFinal")}</h2>
      <div className="path-grid" ref={rail}>
        {bracket.slice(start, start + 3).map((round, i) => {
          const roundName = t("playoffRound", { round: round[0]?.config.key ?? "" });
          return (
            <div key={i}>
              <button type="button" onClick={() => select(start + i)} aria-pressed={start + i === active}>{roundName}</button>
              {round.map((tie) => {
                const outcome = tieOutcome(tie, results);
                const pens = outcome?.onPenalties && tie.shootout
                  ? results[tie.shootout.id] ?? tie.shootout.result : null;
                return (
                  <div key={tie.index} className="path-tie">
                    {[tie.higher, tie.lower].map(({ teamId }, j) => {
                      const team = teamId !== null ? teams.get(teamId) : null;
                      return (
                        <div key={j} data-win={outcome?.winner === teamId || undefined}>
                          {team ? <TeamBadge team={team} size={20} textless /> : <Icon name="shield" size={19} />}
                          <span title={team?.name}>{team?.shortName ?? t("teamPending")}</span>
                          <b>
                            {outcome?.winner === teamId && <Icon name="check" size={13} />}
                            {outcome ? (j ? outcome.lowerGoals : outcome.higherGoals) : "–"}
                            {pens && <small title={t("penalties")}>({j ? pens.away : pens.home})</small>}
                          </b>
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </section>
  );
}
