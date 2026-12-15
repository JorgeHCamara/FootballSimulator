"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { undrawnRound, type ClientCup } from "../config/cups.ts";
import type { CompetitionCode } from "../config/leagues.ts";
import type { CupMonteCarloInput, CupMonteCarloResult } from "../engine/cupMontecarlo.ts";
import type { Team, TeamId } from "../engine/types.ts";
import { divisionTier, useDivisionTag } from "./CupRounds.tsx";
import { Tag } from "./FixtureList.tsx";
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
  const tp = useTranslations("CupPage");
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

  // The table's order (Jorge's mockup): by the chance of winning, or of reaching a round, from the menu or a column's header.
  const [sortBy, setSortBy] = useState<number | "win">("win");
  const sortKey = sortBy !== "win" && !columns.some(({ r }) => r === sortBy) ? "win" : sortBy;
  const sortValue = (id: TeamId) => (sortKey === "win" ? win(id) : reach(id, sortKey));
  const sorted = result ? [...rows].sort((a, b) => sortValue(b) - sortValue(a) || win(b) - win(a)) : rows;
  const listed = showAll ? sorted : sorted.slice(0, SHOWN);
  const roundLabel = (r: number, key: string) => (r === last ? t("roundShort.final") : t(`roundShort.${key}`));
  const sortOptions: { value: number | "win"; label: string }[] = [{ value: "win", label: t("win") }, ...[...columns].reverse().map(({ r, round }) => ({ value: r, label: roundLabel(r, round.key) }))];
  const maxWin = Math.max(...rows.map(win), 0.0001);
  // A chance in its cell, over a bar as long as the chance (the win column's bar against the favourite's).
  const cell = (p: number, isWin: boolean) => (
    <span className="relative block overflow-hidden rounded-md px-2 py-1 text-center tabular-nums">
      {result && <span className={`absolute inset-y-0 left-0 ${isWin ? "bg-amber-400/25" : "bg-blue-500/15"}`} style={{ width: `${Math.min(100, ((isWin ? p / maxWin : p) * 100)).toFixed(0)}%` }} />}
      <span className={`relative ${isWin ? "font-extrabold text-zinc-900 dark:text-white" : "font-semibold text-zinc-700 dark:text-zinc-200"}`}>{result ? pct(p) : "…"}</span>
    </span>
  );
  const header = (value: number | "win", label: string, title: string, className: string) => (
    <th key={value} className={className} title={title} aria-sort={result && sortKey === value ? "descending" : undefined}>
      <button type="button" className={`uppercase tracking-wider hover:text-zinc-700 dark:hover:text-zinc-200 ${sortKey === value ? "text-zinc-700 dark:text-zinc-200" : ""}`} onClick={() => setSortBy(value)}>
        {label}
      </button>
    </th>
  );

  const table = (
    <section className="lp-card min-w-0 lg:col-span-7" data-testid={result ? "cup-chances" : "cup-chances-pending"}>
      <div className="lp-card-head">
        <div>
          <h2 className="lp-h2">{tp("chancesTitle")}</h2>
          <p className="lp-sub">{tp("sortHint")}</p>
        </div>
        <select className="lp-select" aria-label={tp("sortLabel")} value={String(sortKey)} onChange={(e) => setSortBy(e.target.value === "win" ? "win" : Number(e.target.value))} data-testid="cup-chances-sort">
          {sortOptions.map((o) => (
            <option key={String(o.value)} value={String(o.value)}>
              {tp("sortBy", { column: o.label })}
            </option>
          ))}
        </select>
      </div>
      {/* A round per column: on a phone it may slide sideways, without a scrollbar and never up and down (issue #175). */}
      <div className="no-scrollbar overflow-x-auto overflow-y-hidden">
        <table className="lp-table">
          <thead>
            <tr>
              <th className="py-2 pl-4 pr-2 text-left">{ts("team")}</th>
              {columns.map(({ r, round }) => header(r, roundLabel(r, round.key), t("reach", { round: t(`round.${round.key}`) }), "px-1.5 py-2 text-center"))}
              {header("win", t("win"), t("win"), "py-2 pl-1.5 pr-4 text-right font-bold")}
            </tr>
          </thead>
          <tbody>
            {listed.map((id) => {
              const team = teams.get(id);
              if (!team) return null;
              return (
                <tr key={id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40" {...(result ? { "data-testid": "cup-chance-row" } : {})}>
                  <td className="py-1.5 pl-4 pr-2">
                    <span className="flex items-center gap-2">
                      <TeamBadge team={team} />
                      <span className="truncate font-bold text-zinc-900 dark:text-white">{team.shortName}</span>
                      {tag(id) && <Tag label={tag(id)!} tier={divisionTier(cup, divisions, id)} />}
                    </span>
                  </td>
                  {columns.map(({ r, round }) => (
                    <td key={round.key} className="min-w-[3.75rem] px-1.5 py-1.5">
                      {cell(reach(id, r), false)}
                    </td>
                  ))}
                  <td className="min-w-[3.75rem] py-1.5 pl-1.5 pr-4" {...(result ? { "data-testid": "cup-win-chance" } : {})}>
                    {cell(win(id), true)}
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

  // The chart's axis: five steps of a round number (1, 2, 2.5 or 5 times a power of ten), up to the top bar or past it.
  const step = (() => {
    const raw = max / 4;
    const power = 10 ** Math.floor(Math.log10(raw));
    return ([1, 2, 2.5, 5, 10].find((m) => m * power >= raw) ?? 10) * power;
  })();
  const ticks = Array.from({ length: Math.ceil(max / step - 1e-9) + 1 }, (_, i) => i * step);
  const top100 = ticks.at(-1) || 1;
  const tick = (v: number) => format.number(v, { style: "percent", maximumFractionDigits: step < 0.01 ? 1 : 0 });
  // The favourite amber, the second blue, the rest green (the mockup's colours).
  const tone = (i: number) => (i === 0 ? "bg-amber-500" : i === 1 ? "bg-blue-500" : "bg-emerald-500");

  return (
    <div className="grid gap-4 lg:grid-cols-12 lg:items-start">
      {/* The top contenders as CSS bars (no chart library), by the chance picked in the switch, beside the table. */}
      <section className="lp-card p-4 sm:p-5 lg:col-span-5" data-testid="cup-contenders">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="lp-h2">{t("contenders")}</h2>
            <p className="lp-sub">{t(`contendersBy.${chosen.metric}`)}</p>
          </div>
          {metrics.length > 1 && (
            <div className="lp-seg" role="group" aria-label={t("contendersMetric")}>
              {metrics.map((m) => (
                <button key={m.metric} type="button" aria-pressed={chosen.metric === m.metric} className="lp-seg-btn px-2" onClick={() => setMetric(m.metric)}>
                  {m.label}
                </button>
              ))}
            </div>
          )}
        </div>
        {result ? (
          <div className="mt-4">
            <ol className="space-y-1.5 text-[11px]">
              {top.map((id, i) => {
                const team = teams.get(id);
                return (
                  <li key={id} className="cup-bar-row" title={`${team?.shortName ?? ""}: ${pct(value(id))}`}>
                    <span className="flex min-w-0 items-center justify-end gap-1.5 text-zinc-600 dark:text-zinc-400">
                      <span className="truncate">{team?.shortName ?? ""}</span>
                      {team && <TeamBadge team={team} size={16} />}
                    </span>
                    <span className="cup-chart-track">
                      <span className={`block h-full rounded ${tone(i)}`} style={{ width: `${((value(id) / top100) * 100).toFixed(1)}%` }} />
                    </span>
                    <span className="text-right font-semibold tabular-nums text-zinc-700 dark:text-zinc-200">{pct(value(id))}</span>
                  </li>
                );
              })}
            </ol>
            {/* The axis under the bars: a tick each step, aligned with the bars' track. */}
            <div className="cup-bar-row mt-1 text-[10px] text-zinc-400" aria-hidden>
              <span />
              <span className="relative h-4">
                {ticks.map((v) => (
                  <span key={v} className="absolute top-0 -translate-x-1/2 tabular-nums" style={{ left: `${((v / top100) * 100).toFixed(2)}%` }}>
                    {tick(v)}
                  </span>
                ))}
              </span>
              <span />
            </div>
          </div>
        ) : (
          <p className="mt-3 flex h-28 items-center justify-center text-sm text-zinc-500">
            <span className="animate-pulse">{ts("calculating")}</span>
          </p>
        )}
        <p className="mt-3 text-[11px] leading-relaxed text-zinc-400" data-testid="cup-chances-note">
          {result ? (
            <>
              {t("basedOn", { count: format.number(result.iterations) })} {t(cup.rounds.slice(fromRound + 1).every(undrawnRound) ? "chancesNoteBracket" : "chancesNote")}
            </>
          ) : (
            t(cup.rounds.slice(fromRound + 1).every(undrawnRound) ? "chancesNoteBracket" : "chancesNote")
          )}
        </p>
      </section>
      {table}
    </div>
  );
}
