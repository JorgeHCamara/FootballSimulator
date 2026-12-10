"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import type { ClientCup } from "../config/cups.ts";
import type { CompetitionCode } from "../config/leagues.ts";
import type { CupMonteCarloInput, CupMonteCarloResult } from "../engine/cupMontecarlo.ts";
import type { Team, TeamId } from "../engine/types.ts";
import { useDivisionTag } from "./CupRounds.tsx";
import { TeamBadge } from "./TeamBadge.tsx";
import { useMonteCarlo } from "./useMonteCarlo.ts";

const SHOWN = 24;
/** Clubs in the contenders' chart. */
const CHART = 10;

interface Props {
  cup: ClientCup;
  input: CupMonteCarloInput | null;
  teams: Map<TeamId, Team>;
  divisions: Record<TeamId, CompetitionCode>;
  /** Clubs not yet knocked out (before the chances are in: the order the waiting table lists them in). */
  alive: readonly TeamId[];
  /** First round still to be decided: columns start after it. */
  fromRound: number;
}

type Metric = "win" | "final" | "quarterFinals";

/**
 * Each club's chance of reaching every remaining round and of winning the cup: a chart of the top contenders (win,
 * final or quarter-finals) beside the round-by-round table. Until the runs are in (they start when the Chances view
 * opens), the same table with the clubs still in and no numbers, so the page's HTML has it (issue #258).
 */
export function CupChances({ cup, input, teams, divisions, alive, fromRound }: Props) {
  const t = useTranslations("Cup");
  const ts = useTranslations("Simulator");
  const format = useFormatter();
  const tag = useDivisionTag(divisions, cup);
  const result: CupMonteCarloResult | null = useMonteCarlo(input, "cup");
  const [showAll, setShowAll] = useState(false);
  const [metric, setMetric] = useState<Metric>("win");
  const pct = (p: number) => (p === 0 ? "–" : p < 0.001 ? "<0.1%" : format.number(p, { style: "percent", maximumFractionDigits: p < 0.1 ? 1 : 0 }));

  const last = cup.rounds.length - 1;
  const columns = cup.rounds.map((round, r) => ({ r, round })).filter(({ r }) => r > fromRound);
  const win = (id: TeamId) => (result ? (result.won[id] ?? 0) / result.iterations : 0);
  const reach = (id: TeamId, r: number) => (result ? (result.reached[id]?.[r] ?? 0) / result.iterations : 0);
  const rows = result ? [...alive].sort((a, b) => win(b) - win(a) || reach(b, last) - reach(a, last)) : [...alive];
  const shown = showAll ? rows : rows.slice(0, SHOWN);

  // The chart's switch: the final and the quarter-finals while they're still ahead.
  const quarterFinals = cup.rounds.findIndex((r) => r.key === "quarterFinals");
  const metrics: { metric: Metric; label: string; round?: number }[] = [
    { metric: "win", label: t("win") },
    ...(last > fromRound ? [{ metric: "final" as const, label: t("roundShort.final"), round: last }] : []),
    ...(quarterFinals > fromRound && quarterFinals < last ? [{ metric: "quarterFinals" as const, label: t("roundShort.quarterFinals"), round: quarterFinals }] : []),
  ];
  const chosen = metrics.find((m) => m.metric === metric) ?? metrics[0]!;
  const value = (id: TeamId) => (chosen.round === undefined ? win(id) : reach(id, chosen.round));
  const top = result ? [...alive].sort((a, b) => value(b) - value(a)).slice(0, CHART).filter((id) => value(id) > 0) : [];
  const max = Math.max(...top.map(value), 0.0001);

  const table = (
    <section className="min-w-0 rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900" data-testid={result ? "cup-chances" : "cup-chances-pending"}>
      <p className="border-b border-zinc-100 px-3 py-2 text-xs text-zinc-500 dark:border-zinc-800">
        {result ? (
          <>
            {t("basedOn", { count: format.number(result.iterations) })} {t(cup.rounds.slice(fromRound + 1).every((r) => r.bracket) ? "chancesNoteBracket" : "chancesNote")}
          </>
        ) : (
          <span className="animate-pulse">{ts("calculating")}</span>
        )}
      </p>
      {/* A round per column: on a phone it may slide sideways, without a scrollbar and never up and down (issue #175). */}
      <div className="no-scrollbar overflow-x-auto overflow-y-hidden">
        <table className="w-full text-sm">
          <thead className="text-xs text-zinc-500">
            <tr>
              <th className="py-2 pl-3 text-left">{ts("team")}</th>
              {columns.map(({ r, round }) => (
                <th key={round.key} className="px-2 text-right" title={t("reach", { round: t(`round.${round.key}`) })}>
                  {r === last ? t("roundShort.final") : t(`roundShort.${round.key}`)}
                </th>
              ))}
              <th className="px-2 pr-3 text-right">{t("win")}</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((id) => {
              const team = teams.get(id);
              if (!team) return null;
              return (
                <tr key={id} className="border-t border-zinc-100 dark:border-zinc-800" {...(result ? { "data-testid": "cup-chance-row" } : {})}>
                  <td className="py-1.5 pl-3">
                    <span className="flex items-center gap-2">
                      <TeamBadge team={team} />
                      <span className="truncate font-medium">{team.shortName}</span>
                      {tag(id) && <span className="shrink-0 rounded bg-zinc-200 px-1 text-[10px] font-semibold text-zinc-600 dark:bg-zinc-700 dark:text-zinc-300">{tag(id)}</span>}
                    </span>
                  </td>
                  {columns.map(({ r, round }) => {
                    const p = reach(id, r);
                    return (
                      <td key={round.key} className="px-2 text-right tabular-nums">
                        <span className="inline-block min-w-[3.5rem] rounded px-1" style={result ? { background: `rgb(37 99 235 / ${(0.05 + 0.5 * p).toFixed(2)})` } : undefined}>
                          {result ? pct(p) : "…"}
                        </span>
                      </td>
                    );
                  })}
                  <td className="px-2 pr-3 text-right font-semibold tabular-nums" {...(result ? { "data-testid": "cup-win-chance" } : {})}>
                    {result ? pct(win(id)) : "…"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {rows.length > SHOWN && (
        <button type="button" className="w-full border-t border-zinc-100 py-2 text-xs font-semibold text-pitch-700 hover:bg-pitch-50 dark:border-zinc-800 dark:text-pitch-100 dark:hover:bg-pitch-900/30" onClick={() => setShowAll(!showAll)}>
          {showAll ? t("showFewer") : t("showAll", { count: rows.length })}
        </button>
      )}
    </section>
  );

  return (
    <div className="space-y-4">
      {/* The top contenders as CSS bars (no chart library), by the chance picked in the switch: two columns of five
          from tablets up, over the whole width, so the round-by-round table below keeps all its columns. */}
      <section className="min-w-0 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900" data-testid="cup-contenders">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="font-bold">{t("contenders")}</h2>
            <p className="text-xs text-zinc-500">{t(`contendersBy.${chosen.metric}`)}</p>
          </div>
          {metrics.length > 1 && (
            <div className="flex rounded-lg bg-zinc-200/70 p-0.5 text-xs font-semibold dark:bg-zinc-800" role="group" aria-label={t("contendersMetric")}>
              {metrics.map((m) => (
                <button
                  key={m.metric}
                  type="button"
                  aria-pressed={chosen.metric === m.metric}
                  className={`rounded-md px-2.5 py-1 ${chosen.metric === m.metric ? "bg-white shadow-sm dark:bg-zinc-700" : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100"}`}
                  onClick={() => setMetric(m.metric)}
                >
                  {m.label}
                </button>
              ))}
            </div>
          )}
        </div>
        {result ? (
          <ol className="mt-3 grid gap-x-8 gap-y-1.5 text-sm md:grid-flow-col md:grid-cols-2 md:grid-rows-5">
            {top.map((id) => {
              const team = teams.get(id);
              return (
                <li key={id} className="cup-bar-row">
                  <span className="flex min-w-0 items-center gap-1.5">
                    {team && <TeamBadge team={team} size={16} />}
                    <span className="truncate">{team?.shortName ?? ""}</span>
                  </span>
                  <span className="pj-bar-track">
                    <span className="pj-bar bg-pitch-600 dark:bg-pitch-500" style={{ width: `${((value(id) / max) * 100).toFixed(1)}%` }} />
                  </span>
                  <span className="text-right font-semibold tabular-nums">{pct(value(id))}</span>
                </li>
              );
            })}
          </ol>
        ) : (
          <p className="mt-3 flex h-28 items-center justify-center text-sm text-zinc-500">
            <span className="animate-pulse">{ts("calculating")}</span>
          </p>
        )}
      </section>
      {table}
    </div>
  );
}
