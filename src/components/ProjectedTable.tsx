"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { ZoneKind } from "../config/leagues.ts";
import type { Team } from "../engine/types.ts";
import { IntentLink } from "./IntentLink.tsx";
import type { ProjectedHistory } from "../lib/projected.ts";
import { reallocateZones } from "../engine/berths.ts";
import { Icon } from "./Icon.tsx";
import { TeamBadge } from "./TeamBadge.tsx";
import { unpackHistory, type PackedHistory } from "../lib/projectedPack.ts";
import { biggestMoves } from "../lib/projectedMoves.ts";
import { ZONE_STYLES } from "./zones.ts";

export interface ProjectedLabels {
  previous: string;
  next: string;
  /** The round picker's name. */
  pick: string;
  place: string;
  club: string;
  table: string;
  tableTitle: string;
  points: string;
  pointsTitle: string;
  chance: string;
  chanceTitle: string;
  change: string;
  changeTitle: string;
  /** "Up {n}", "Down {n}". */
  up: string;
  down: string;
  same: string;
  historyTitle: string;
  historyNote: string;
  /** A round worked out with a new model: under the picker, and in the round-by-round grid's note. */
  modelChange: string;
  modelChangeNote: string;
  /** The points chart beside the table (issue #257): its title and note; the biggest climber's and faller's cards. */
  chartTitle: string;
  chartNote: string;
  climber: string;
  faller: string;
  sinceBefore: string;
  /** Each table's name (conferences), by table id. */
  tableNames: Record<string, string>;
  zones: Partial<Record<ZoneKind, string>>;
}

interface Props {
  /** As objects, or packed by the server (src/lib/projectedPack.ts: a page carries far fewer bytes). */
  history: ProjectedHistory | PackedHistory;
  /** The clubs it names: id, names, code, crest and page are enough. */
  teams: Team[];
  /** Each entry's name in full ("Round 11 · 2 Nov") and in the round-by-round grid's header ("11", "Now"). */
  entryNames: { full: string; short: string }[];
  labels: ProjectedLabels;
  locale: string;
}

/**
 * The projected final table after a chosen round (the latest first), each
 * club's move since the round before, and every club's projected place round
 * by round (tap a round to see its table).
 */
/** A grid's size changes (shown after being hidden): ResizeObserver, where the browser has one. */
const Observer =
  typeof ResizeObserver === "undefined"
    ? class {
        observe() {}
        disconnect() {}
      }
    : ResizeObserver;

export function ProjectedTable({ history: given, teams, entryNames, labels, locale }: Props) {
  // The same objects whichever way they came (unpacked once).
  const history = useMemo(() => unpackHistory(given), [given]);
  const { entries, tables, zones } = history;
  const [index, setIndex] = useState(entries.length - 1);
  const byId = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);
  const pct = useMemo(() => new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 0 }), [locale]);
  const grids = useRef<(HTMLDivElement | null)[]>([]);
  // The grids open on the latest rounds (phones scroll them sideways): at once, and again each time a hidden grid
  // (the league simulator's Round by round view, closed) is shown, as a hidden one has no width to scroll.
  // The round-by-round grid is drawn in the browser, from the packed history already in the page: a place per club
  // per round, a column more every round, and none of the page's indexable text (its heading and note are server HTML).
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  useEffect(() => {
    const seen = new Observer((items) => {
      for (const { target } of items) if (target.clientWidth > 0 && target.scrollLeft === 0) target.scrollLeft = target.scrollWidth;
    });
    for (const el of grids.current) if (el) seen.observe(el);
    return () => seen.disconnect();
  }, [mounted]);
  const entry = entries[index]!;
  const before = index > 0 ? entries[index - 1] : undefined;
  const zoneOf = (place: number) => zones.find((z) => place >= z.from && place <= z.to)?.kind;
  // The season's berths (issue #195): each projected table's places after them, so a finalist lifted into the
  // Libertadores is blue wherever it's projected to finish (and a relegated one stays red).
  const { berths } = history;
  const moved = useMemo(
    () =>
      berths
        ? entries.map((e) =>
            reallocateZones(
              Object.keys(e.teams)
                .map(Number)
                .sort((a, b) => e.teams[a]!.place - e.teams[b]!.place || a - b),
              berths.zones,
              berths.berths,
              berths.rules,
            ),
          )
        : undefined,
    [berths, entries],
  );
  const zoneAt = (i: number, id: number, place: number) => (moved ? moved[i]!.zoneOf.get(id) : zoneOf(place));
  const legend = [...new Set(zones.map((z) => z.kind))];
  // Beside the table (issue #257, one table only): each club's projected points as a bar in its place's colour, and
  // the clubs that moved most since the round before (none after a new model: its moves aren't the results').
  const single = tables.length === 1 ? tables[0]! : undefined;
  const ranked = single ? [...single.teamIds].sort((a, b) => (entry.teams[a]?.place ?? Infinity) - (entry.teams[b]?.place ?? Infinity) || a - b).filter((id) => entry.teams[id]) : [];
  const maxPoints = Math.max(1, ...ranked.map((id) => entry.teams[id]!.averagePoints));
  const { climber, faller } = biggestMoves(entry, before, ranked);
  const moveCard = (m: { id: number; d: number } | undefined, kind: "climber" | "faller") => {
    const team = m && byId.get(m.id);
    if (!m || !team) return null;
    return (
      <div className="min-w-0 rounded-xl border border-zinc-200 bg-white px-3 py-2.5 dark:border-zinc-800 dark:bg-zinc-900" data-testid={`projected-${kind}`}>
        <p className={`text-[11px] font-bold uppercase tracking-wide ${kind === "climber" ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400"}`}>{labels[kind]}</p>
        <p className="mt-1 flex min-w-0 items-center gap-2 text-sm font-semibold">
          <TeamBadge team={team} size={18} />
          <span className="truncate">{name(m.id)}</span>
        </p>
        <p className="text-xs text-zinc-500">
          {(m.d > 0 ? labels.up : labels.down).replace("{n}", String(Math.abs(m.d)))} · {labels.sinceBefore}
        </p>
      </div>
    );
  };
  const order = (teamIds: readonly number[], e = entry) =>
    [...teamIds].sort((a, b) => (e.teams[a]?.place ?? Infinity) - (e.teams[b]?.place ?? Infinity) || a - b);
  const name = (id: number, short = false) => {
    const team = byId.get(id);
    const text = (short ? team?.shortName : team?.name) ?? "";
    return team?.page ? (
      <IntentLink href={team.page} className="hover:underline">
        {text}
      </IntentLink>
    ) : (
      text
    );
  };
  const move = (id: number) => {
    const now = entry.teams[id]?.place;
    const then = before?.teams[id]?.place;
    // A new model since the round before: its moves aren't the results'.
    if (now === undefined || then === undefined || entry.modelChange) return <span className="text-zinc-400">–</span>;
    const d = then - now;
    if (!d)
      return (
        <span className="inline-flex text-zinc-400" title={labels.same}>
          <Icon name="minus" size={14} title={labels.same} />
        </span>
      );
    const text = (d > 0 ? labels.up : labels.down).replace("{n}", String(Math.abs(d)));
    return (
      <span className={`inline-flex items-center gap-0.5 font-semibold ${d > 0 ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400"}`} title={text}>
        <Icon name={d > 0 ? "arrow-up" : "arrow-down"} size={13} />
        <span aria-hidden>{Math.abs(d)}</span>
        <span className="sr-only">{text}</span>
      </span>
    );
  };

  return (
    <div className="space-y-4">
      {/* The table (data-part: the league simulator's Projected view), then the grid (its Round by round view). */}
      <div className="space-y-4" data-part="table">
      {/* The round shown: back, the picker, forward. */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setIndex((i) => Math.max(0, i - 1))}
          disabled={index === 0}
          aria-label={labels.previous}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-zinc-300 hover:bg-zinc-100 disabled:opacity-40 dark:border-zinc-700 dark:hover:bg-zinc-800"
          data-testid="projected-previous"
        >
          <Icon name="chevron-left" size={18} />
        </button>
        <select
          value={index}
          onChange={(e) => setIndex(Number(e.target.value))}
          aria-label={labels.pick}
          className="h-10 min-w-0 flex-1 rounded-lg border border-zinc-300 bg-white px-3 text-sm font-semibold sm:flex-none dark:border-zinc-700 dark:bg-zinc-900"
          data-testid="projected-round"
        >
          {entries.map((_, i) => (
            <option key={i} value={i}>
              {entryNames[i]!.full}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => setIndex((i) => Math.min(entries.length - 1, i + 1))}
          disabled={index === entries.length - 1}
          aria-label={labels.next}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-zinc-300 hover:bg-zinc-100 disabled:opacity-40 dark:border-zinc-700 dark:hover:bg-zinc-800"
          data-testid="projected-next"
        >
          <Icon name="chevron-right" size={18} />
        </button>
      </div>

      {entry.modelChange && before && (
        <p className="flex items-start gap-2 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400" data-testid="projected-model-change">
          <Icon name="info" size={16} className="mt-px shrink-0 text-pitch-700 dark:text-pitch-300" />
          {labels.modelChange}
        </p>
      )}

      <div className={single ? "grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:items-start" : "space-y-4"}>
      <div className="min-w-0 space-y-4">
      <div className={`grid gap-4 ${tables.length > 1 ? "lg:grid-cols-2" : ""}`}>
        {tables.map((table) => (
          <div key={table.id} className="overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
            {labels.tableNames[table.id] && <h3 className="border-b border-zinc-200 px-3 py-2 text-sm font-bold dark:border-zinc-800">{labels.tableNames[table.id]}</h3>}
            <table className="w-full table-fixed text-sm tabular-nums" data-testid="projected-table">
              <thead>
                <tr className="text-left text-xs text-zinc-500">
                  <th className="w-10 py-2 pl-3 font-semibold">{labels.place}</th>
                  <th className="py-2 pr-2 font-semibold">{labels.club}</th>
                  <th className="w-14 py-2 pr-2 text-right font-semibold" title={labels.tableTitle}>
                    {labels.table}
                  </th>
                  <th className="w-11 py-2 pr-2 text-right font-semibold" title={labels.pointsTitle}>
                    {labels.points}
                  </th>
                  <th className="hidden w-16 py-2 pr-2 text-right font-semibold sm:table-cell" title={labels.chanceTitle}>
                    {labels.chance}
                  </th>
                  <th className="w-14 py-2 pr-3 text-right font-semibold" title={labels.changeTitle}>
                    {labels.change}
                  </th>
                </tr>
              </thead>
              <tbody>
                {order(table.teamIds).map((id) => {
                  const club = entry.teams[id];
                  const team = byId.get(id);
                  if (!club || !team) return null;
                  const zone = zoneAt(index, id, club.place);
                  return (
                    <tr key={id} className={`row-line ${zone ? ZONE_STYLES[zone].row : ""}`} data-testid="projected-row">
                      <td className="py-2 pl-3 font-bold">{club.place}</td>
                      <td className="overflow-hidden py-2 pr-2">
                        <span className="flex min-w-0 items-center gap-2">
                          <TeamBadge team={team} size={18} />
                          <span className="min-w-0 truncate font-medium">{name(id)}</span>
                        </span>
                      </td>
                      <td className="projected-num">{club.position}</td>
                      <td className="py-2 pr-2 text-right font-semibold">{Math.round(club.averagePoints)}</td>
                      <td className="projected-chance">{club.chance !== undefined ? pct.format(club.chance) : "–"}</td>
                      <td className="py-2 pr-3 text-right text-xs">{move(id)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ))}
      </div>

      {legend.length > 0 && (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-600 dark:text-zinc-400">
          {legend.map((kind) => (
            <li key={kind} className="flex items-center gap-1.5">
              <span className={`h-3 w-3 rounded-sm ring-1 ring-zinc-300 dark:ring-zinc-600 ${ZONE_STYLES[kind].row}`} />
              {labels.zones[kind] ?? kind}
            </li>
          ))}
        </ul>
      )}
      </div>
      {single && (
        <div className="min-w-0 space-y-3" data-testid="projected-side">
          <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900" data-testid="projected-chart">
            <h3 className="text-base font-bold">{labels.chartTitle}</h3>
            <p className="text-xs text-zinc-500">{labels.chartNote}</p>
            <ol className="mt-3 space-y-1 text-xs tabular-nums">
              {ranked.map((id) => {
                const club = entry.teams[id]!;
                const zone = zoneAt(index, id, club.place);
                return (
                  // One short class a part (src/app/globals.css: .pj-bar*), as the table's cells: twenty bars a page.
                  <li key={id} className="pj-bar-row">
                    <span className="pj-bar-name">{`${club.place}. ${byId.get(id)?.shortName ?? ""}`}</span>
                    <span className="pj-bar-track">
                      <span className={`pj-bar ${zone ? ZONE_STYLES[zone].dot : "bg-zinc-400 dark:bg-zinc-500"}`} style={{ width: `${((club.averagePoints / maxPoints) * 100).toFixed(1)}%` }} />
                    </span>
                    <span className="text-right font-semibold">{Math.round(club.averagePoints)}</span>
                  </li>
                );
              })}
            </ol>
          </div>
          {(climber || faller) && (
            <div className="grid grid-cols-2 gap-3">
              {moveCard(climber, "climber")}
              {moveCard(faller, "faller")}
            </div>
          )}
        </div>
      )}
      </div>
      </div>

      {entries.length > 1 && (
        <div className="space-y-2" data-part="history" data-testid="projected-history">
          <h3 className="text-base font-bold">{labels.historyTitle}</h3>
          <p className="text-xs text-zinc-600 dark:text-zinc-400">
            {labels.historyNote}
            {entries.some((e) => e.modelChange) ? ` ${labels.modelChangeNote}` : ""}
          </p>
          {tables.map((table, t) => (
            <div key={table.id} className="space-y-1">
              {tables.length > 1 && labels.tableNames[table.id] && <p className="text-xs font-semibold text-zinc-500">{labels.tableNames[table.id]}</p>}
              {/* Until then, a box its size (25px a club, 38px the header), so the page doesn't move. */}
              {!mounted ? (
                <div aria-hidden className="rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900" style={{ height: table.teamIds.length * 25 + 38 }} />
              ) : (
              <div
                ref={(el) => {
                  grids.current[t] = el;
                }}
                className="overflow-x-auto rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
                <table className="border-separate border-spacing-0 text-xs tabular-nums" data-testid="projected-grid">
                  <thead>
                    <tr>
                      <th className="sticky left-0 z-10 min-w-32 border-r border-zinc-200 bg-white px-2 py-1.5 text-left font-semibold text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900">{labels.club}</th>
                      {entries.map((e, i) => (
                        <th key={i} className={`p-0.5 font-semibold ${e.modelChange ? "border-l-2 border-l-zinc-400 dark:border-l-zinc-500" : ""}`}>
                          <button
                            type="button"
                            onClick={() => {
                              setIndex(i);
                              // Its table: the league simulator shows the Projected view.
                              window.dispatchEvent(new CustomEvent("projected-round"));
                            }}
                            aria-pressed={i === index}
                            aria-label={entryNames[i]!.full}
                            className={`h-8 min-w-8 rounded-md px-1 ${i === index ? "bg-pitch-600 text-white" : "text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"}`}
                          >
                            {entryNames[i]!.short}
                          </button>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {order(table.teamIds).map((id) => {
                      const team = byId.get(id);
                      if (!team) return null;
                      return (
                        <tr key={id}>
                          <th scope="row" className="projected-row-head">
                            <span className="flex min-w-0 items-center gap-1.5">
                              <TeamBadge team={team} size={16} />
                              <span className="truncate">{name(id, true)}</span>
                            </span>
                          </th>
                          {entries.map((e, i) => {
                            const place = e.teams[id]?.place;
                            const zone = place === undefined ? undefined : zoneAt(i, id, place);
                            return (
                              <td
                                key={i}
                                className={`projected-cell ${e.modelChange ? "border-l-2 border-l-zinc-400 dark:border-l-zinc-500" : ""} ${zone ? ZONE_STYLES[zone].row : ""} ${i === index ? "font-extrabold outline outline-1 -outline-offset-1 outline-pitch-600" : ""}`}
                              >
                                {place ?? "–"}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
