"use client";

import { useFormatter, useTranslations } from "next-intl";
import { zoneForPosition, type ZoneKind } from "../config/leagues.ts";
import type { ClientLeague } from "../lib/clientConfig.ts";
import { probabilityInRange, zoneChance, type MonteCarloInput } from "../engine/montecarlo.ts";
import { berthRules } from "../lib/berthHolders.ts";
import type { StandingRow, Team, TeamId } from "../engine/types.ts";
import { TeamBadge } from "./TeamBadge.tsx";
import { ITERATIONS, useMonteCarlo } from "./useMonteCarlo.ts";
import { ZONE_STYLES } from "./zones.ts";
import { Icon } from "./Icon.tsx";
import { IntentLink } from "./IntentLink.tsx";
import { useState, type ReactNode } from "react";

export { ITERATIONS };

/** A measure the chart shows and the table can be sorted by (issue #257). */
type Metric = "first" | "relegation" | "points";
/** How many clubs the chart shows. */
const CHART_TOP = 8;

/**
 * What the table links to besides the clubs (src/components/ChanceRaces.tsx, from the shared outlook): which title the
 * league's is, the table's or a play-off's (the MLS Cup), and where its races start on the page. The clubs' chance pages are
 * no longer linked from here (#225: they are noindex), the club names go to the club pages.
 */
export interface GridChanceLinks {
  title?: "table" | "playoff";
  /** The first race's place in the page's Chances view ("#chances-title"): the one in-page link under the table (#225). */
  races?: string;
}

/** The table's links (issue #173): each club's page, and the league's latest odds report. */
export interface GridLinks extends Partial<GridChanceLinks> {
  /** The latest odds report (/{league}/odds), for the average points. */
  odds?: string;
}

interface Props {
  league: ClientLeague;
  input: MonteCarloInput | null;
  rows: StandingRow[];
  teams: Map<TeamId, Team>;
  links?: GridLinks;
}

export function ProbabilityGrid({ league, input, rows, teams, links }: Props) {
  const t = useTranslations("Simulator");
  const tz = useTranslations("Zones");
  const passDown = input?.passDown ? new Set(input.passDown) : undefined;
  const format = useFormatter();
  const result = useMonteCarlo(input);
  const relegation = league.zones.find((z) => z.kind === "relegation");
  // South American leagues: the Copa Libertadores and Sudamericana places
  // (positions among clubs not already qualified, when some pass down).
  const libertadores = league.zones.find((z) => z.kind === "libertadores");
  // Asian leagues: the AFC Champions League Elite places.
  const aclElite = league.zones.find((z) => z.kind === "aclElite");
  // Groups with their own places (Ecuador's split): 1st only matters in the title group.
  const groupZones = league.groups?.some((g) => g.zones) ?? false;
  const titleZone = league.zones.some((z) => z.kind === "title");
  const showFirst = !groupZones || titleZone;
  const sudamericana = league.zones.find((z) => z.kind === "sudamericana");
  // Places that move with the season's berths (the Brasileirão's, issue #195): each run's own, so the qualifying
  // round gets its column too (7th can be a qualifying place in one run and not in another).
  const perRun = Boolean(input?.berths);
  const qualifying = berthRules(league) ? league.zones.find((z) => z.kind === "libertadoresQualifying") : undefined;
  const inZone = (id: TeamId, zone: { kind: ZoneKind; from: number; to: number }) => (!result ? 0 : perRun ? zoneChance(result, id, zone.kind) : probabilityInRange(result, id, zone.from, zone.to, true));
  // MLS: the chance of any playoff place, wild card included.
  const playoffZones = league.zones.filter((z) => z.kind === "playoffs" || z.kind === "playoffWildCard" || z.kind === "titlePlayoffs");
  // A title won in an earlier round than the last (Primera Nacional's final): champion, and promoted by either route.
  const titleRound = league.playoff?.titleRound !== undefined;
  // Its promotion play-off (the Reducido) places.
  const reducido = titleRound ? league.zones.find((z) => z.kind === "promotionPlayoff") : undefined;
  const playoffs = playoffZones.length
    ? { from: Math.min(...playoffZones.map((z) => z.from)), to: Math.max(...playoffZones.map((z) => z.to)) }
    : undefined;
  // Continental competitions (UEFA): straight to the round of 16, into the knockout phase at all, and the knockout rounds.
  const top8 = league.zones.find((z) => z.kind === "knockoutRoundOf16");
  const knockout = league.zones.find((z) => z.kind === "knockoutPlayoff");
  const continental = Boolean(league.continental && top8);
  const positions = Array.from({ length: rows.length }, (_, i) => i + 1);
  const pct = (p: number) => (p === 0 ? "–" : p < 0.001 ? "<0.1%" : format.number(p, { style: "percent", maximumFractionDigits: p < 0.1 ? 1 : 0 }));
  // The chart's measure and the table's order (issue #257): picked by the visitor, from the numbers below.
  const [metric, setMetric] = useState<Metric>("first");
  const [sort, setSort] = useState<Metric | "table">("table");

  const linked = (content: ReactNode, href: string | undefined, label: string) =>
    href ? (
      <IntentLink href={href} className="grid-link" aria-label={label}>
        {content}
      </IntentLink>
    ) : (
      content
    );
  if (!result) {
    return (
      <div className="chances-table flex h-64 items-center justify-center rounded-xl border border-zinc-200 bg-white text-sm text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900">
        <span className="animate-pulse">{t("calculating")}</span>
      </div>
    );
  }

  // In a league of separate tables, or with a title play-off, 1st place isn't the title (nor a link to its page).
  const firstIsPlace = Boolean((league.groups && !titleZone) || result.playoffWins);
  const firstHeader = firstIsPlace ? t("firstPlaceChance") : t("titleChance");
  // The table's number columns (Avg pts and the chances). Five or more (the Brasileirão's Title, Libertadores,
  // Sudamericana and Relegation) don't fit beside the final-position strip in a narrow card (1024–1179px wide, the
  // fixtures rail beside it): there the strip shows only when the card has room for it, 43rem (a container query on
  // the card), and the club names give way instead of the table spilling out (issue #175).
  const numberColumns =
    1 +
    (continental ? 3 + (knockout ? 1 : 0) : showFirst ? 1 : 0) +
    [playoffs, reducido, libertadores, qualifying, aclElite, sudamericana, relegation].filter(Boolean).length +
    (!continental && result.playoffWins ? (titleRound ? 2 : 1) : 0);
  const wide = numberColumns >= 5;
  // Six or more (the Brasileirão's, with its qualifying round, issue #195): the number columns' padding is halved
  // (src/app/globals.css: [data-crowded]), so the table keeps room to spare in its card at every desktop width.
  const crowded = numberColumns >= 6;
  // Six or more: the strip only in a card of 46rem (not beside the fixtures rail, 702px at most), the club names down to
  // 5rem; with room to spare for fonts drawn up to 8% wider than expected (issue #195's review measured that much).
  // The measures a chart and a sort can use: the first number column (the title, 1st place or, in a continental
  // competition, winning it), relegation where there is one, and the average points.
  const firstOf = (id: TeamId) => (continental ? (result.playoffWins?.[id] ?? 0) / result.iterations : probabilityInRange(result, id, 1, 1));
  const measures: { key: Metric; label: string; value: (id: TeamId) => number; text: (v: number) => string }[] = [
    ...(continental || showFirst ? [{ key: "first" as const, label: continental ? t("winChance") : firstHeader, value: firstOf, text: pct }] : []),
    ...(relegation ? [{ key: "relegation" as const, label: t("relegationChance"), value: (id: TeamId) => probabilityInRange(result, id, relegation.from, relegation.to), text: pct }] : []),
    { key: "points" as const, label: t("averagePoints"), value: (id: TeamId) => result.averagePoints[id] ?? 0, text: (v: number) => v.toFixed(1) },
  ];
  const measure = measures.find((m) => m.key === metric) ?? measures[0]!;
  const sortBy = sort === "table" ? undefined : measures.find((m) => m.key === sort);
  const sorted = sortBy ? [...rows].sort((a, b) => sortBy.value(b.teamId) - sortBy.value(a.teamId)) : rows;
  const top = [...rows].sort((a, b) => measure.value(b.teamId) - measure.value(a.teamId)).slice(0, CHART_TOP);
  const topMax = Math.max(...top.map((r) => measure.value(r.teamId)), measure.key === "points" ? 1 : 0.0001);
  const barColor = measure.key === "relegation" ? "bg-red-500" : measure.key === "first" ? "bg-amber-400" : "bg-pitch-600";

  const stripClass = crowded ? "hidden @min-[46rem]:table-cell" : wide ? "hidden @min-[43rem]:table-cell" : "hidden md:table-cell";
  const teamClass = crowded ? "@max-[46rem]:w-full @max-[46rem]:max-w-0 @max-[46rem]:min-w-20" : wide ? "@max-[43rem]:w-full @max-[43rem]:max-w-0 @max-[43rem]:min-w-24" : "";

  return (
    <>
    {/* The highest eight by a measure the visitor picks (issue #257): bars drawn with CSS, no chart library. */}
    <section className="chances-chart rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900" data-testid="chances-chart">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-base font-bold">{t("chancesChart")}</h3>
          <p className="text-xs text-zinc-500">{t("chancesChartNote", { count: CHART_TOP })}</p>
        </div>
        {measures.length > 1 && (
          <div className="seg seg-sm" role="group" aria-label={t("chartMetric")}>
            {measures.map((m) => (
              <button key={m.key} type="button" aria-pressed={measure.key === m.key} onClick={() => setMetric(m.key)} data-testid="chances-metric">
                {m.label}
              </button>
            ))}
          </div>
        )}
      </div>
      <ol className="mt-3 space-y-1.5 text-sm">
        {top.map((row) => {
          const v = measure.value(row.teamId);
          const team = teams.get(row.teamId)!;
          return (
            <li key={row.teamId} className="grid grid-cols-[7.5rem_minmax(0,1fr)_3.5rem] items-center gap-2" data-testid="chances-bar">
              <span className="flex min-w-0 items-center gap-1.5">
                <TeamBadge team={team} size={16} />
                <span className="truncate text-xs font-medium">{team.shortName}</span>
              </span>
              <span className="h-3.5 rounded-sm bg-zinc-100 dark:bg-zinc-800">
                <span className={`block h-full rounded-sm ${barColor}`} style={{ width: `${Math.max(v > 0 ? 1 : 0, (v / topMax) * 100).toFixed(1)}%` }} />
              </span>
              <span className="text-right text-xs font-semibold tabular-nums">{measure.text(v)}</span>
            </li>
          );
        })}
      </ol>
    </section>
    <section className="chances-table @container rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900" data-testid="chances" data-wide={wide || undefined} data-crowded={crowded || undefined}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-100 px-3 py-2 dark:border-zinc-800">
        <p className="min-w-0 text-xs text-zinc-500">
          {t("basedOn", { count: format.number(result.iterations) })}
          {/* Domestic leagues rate clubs from this season's form and last season's results. */}
          {!league.continental && (
            <span className="block pt-0.5" data-testid="chances-note">
              {t("chancesEarlyNote")}
            </span>
          )}
        </p>
        <label className="flex shrink-0 items-center gap-1.5 text-xs text-zinc-500">
          {t("sortBy")}
          <select value={sort} onChange={(e) => setSort(e.target.value as Metric | "table")} className="h-8 rounded-lg border border-zinc-300 bg-white px-2 text-xs font-semibold text-zinc-800 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100" data-testid="chances-sort">
            <option value="table">{t("sortTable")}</option>
            {measures.map((m) => (
              <option key={m.key} value={m.key}>
                {m.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      {/* No scroll box of its own (issue #175): the table fits its width, every row at full height (src/app/globals.css: .grid-wrap). */}
      <div className="grid-wrap">
        <table className="w-full text-sm">
          <thead className="text-xs text-zinc-500">
            <tr>
              <th className="grid-team py-2 pl-3 text-left">{t("team")}</th>
              <th className="px-2 text-right">{t("averagePoints")}</th>
              {/* In a league of separate tables, or with a title play-off, 1st place isn't the title. */}
              {continental ? (
                <>
                  <th className="px-2 text-right">{t("topChance", { count: top8!.to })}</th>
                  {knockout && <th className="px-2 text-right">{t("topChance", { count: knockout.to })}</th>}
                  <th className="px-2 text-right">{t("finalChance")}</th>
                  <th className="px-2 text-right">{t("winChance")}</th>
                </>
              ) : showFirst ? (
                <th className="px-2 text-right">{firstHeader}</th>
              ) : null}
              {playoffs && <th className="px-2 text-right">{t("playoffChance")}</th>}
              {reducido && <th className="px-2 text-right">{t("reducidoChance")}</th>}
              {libertadores && <th className="px-2 text-right">{tz("libertadores")}</th>}
              {/* Short (the Brasileirão's table has six number columns), its full name on hover. */}
              {qualifying && (
                <th className="px-2 text-right" title={tz("libertadoresQualifying")}>
                  {t("qualifyingChance")}
                </th>
              )}
              {aclElite && <th className="px-2 text-right">{t("aclEliteChance")}</th>}
              {sudamericana && <th className="px-2 text-right">{tz("sudamericana")}</th>}
              {relegation && <th className="px-2 text-right">{t("relegationChance")}</th>}
              {/* A title play-off simulated with the table (Argentina): the chance of winning it. */}
              {!continental && result.playoffWins && titleRound ? (
                <>
                  <th className="px-2 text-right">{t("championChance")}</th>
                  <th className="px-2 text-right">{t("promotedChance")}</th>
                </>
              ) : (
                !continental && result.playoffWins && <th className="px-2 text-right">{t("winChance")}</th>
              )}
              <th className={`${stripClass} w-full pr-3 pl-4 text-left`}>{t("positionHeatmap")}</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((row) => {
              const team = teams.get(row.teamId)!;
              const counts = result.positionCounts[row.teamId] ?? [];
              return (
                <tr key={row.teamId} className="border-t border-zinc-100 dark:border-zinc-800">
                  {/* Phones: the club's name takes the room the numbers leave, cut short if it must (never under 6rem with its badge). */}
                  <td className={`grid-team py-1.5 pl-3 max-md:w-full max-md:max-w-0 max-md:min-w-24 ${teamClass}`}>
                    <span className="flex min-w-0 items-center gap-2">
                      <TeamBadge team={team} />
                      {team.page ? (
                        <IntentLink href={team.page} className="grid-club" title={team.name}>
                          {team.shortName}
                        </IntentLink>
                      ) : (
                        <span className="truncate font-medium">{team.shortName}</span>
                      )}
                    </span>
                  </td>
                  <td className="px-2 text-right tabular-nums" data-testid="avg-points">
                    {linked(result.averagePoints[row.teamId]!.toFixed(1), links?.odds, t("gridOddsLink", { club: team.name, points: result.averagePoints[row.teamId]!.toFixed(1) }))}
                  </td>
                  {continental ? (
                    <>
                      <td className="px-2 text-right tabular-nums text-blue-700 dark:text-blue-300" data-testid="top8-chance">
                        {pct(probabilityInRange(result, row.teamId, top8!.from, top8!.to))}
                      </td>
                      {knockout && (
                        <td className="px-2 text-right tabular-nums" data-testid="top24-chance">
                          {pct(probabilityInRange(result, row.teamId, top8!.from, knockout.to))}
                        </td>
                      )}
                      <td className="px-2 text-right tabular-nums" data-testid="final-chance">
                        {pct((result.playoffReached?.[row.teamId]?.at(-1) ?? 0) / result.iterations)}
                      </td>
                      <td className="px-2 text-right font-semibold tabular-nums" data-testid="win-chance">
                        {pct((result.playoffWins?.[row.teamId] ?? 0) / result.iterations)}
                      </td>
                    </>
                  ) : showFirst ? (
                    <td className="px-2 text-right font-semibold tabular-nums" data-testid="title-chance">
                      {pct(probabilityInRange(result, row.teamId, 1, 1))}
                    </td>
                  ) : null}
                  {playoffs && (
                    <td className="px-2 text-right tabular-nums text-blue-700 dark:text-blue-300" data-testid="playoff-chance">
                      {pct(probabilityInRange(result, row.teamId, playoffs.from, playoffs.to))}
                    </td>
                  )}
                  {reducido && (
                    <td className="px-2 text-right tabular-nums text-sky-700 dark:text-sky-300" data-testid="reducido-chance">
                      {pct(probabilityInRange(result, row.teamId, reducido.from, reducido.to))}
                    </td>
                  )}
                  {libertadores && (
                    <td className="px-2 text-right tabular-nums text-blue-700 dark:text-blue-300" data-testid="libertadores-chance">
                      {passDown?.has(row.teamId) ? <Icon name="check" size={14} strokeWidth={3} className="ml-auto" /> : pct(inZone(row.teamId, libertadores))}
                    </td>
                  )}
                  {qualifying && (
                    <td className="px-2 text-right tabular-nums text-sky-700 dark:text-sky-300" data-testid="qualifying-chance">
                      {pct(inZone(row.teamId, qualifying))}
                    </td>
                  )}
                  {aclElite && (
                    <td className="px-2 text-right tabular-nums text-blue-700 dark:text-blue-300" data-testid="acl-chance">
                      {pct(probabilityInRange(result, row.teamId, aclElite.from, aclElite.to))}
                    </td>
                  )}
                  {sudamericana && (
                    <td className="px-2 text-right tabular-nums text-emerald-700 dark:text-emerald-300">
                      {passDown?.has(row.teamId) ? "–" : pct(inZone(row.teamId, sudamericana))}
                    </td>
                  )}
                  {relegation && (
                    <td className="px-2 text-right tabular-nums text-red-600 dark:text-red-400" data-testid="relegation-chance">
                      {pct(probabilityInRange(result, row.teamId, relegation.from, relegation.to))}
                    </td>
                  )}
                  {!continental && result.playoffWins && titleRound ? (
                    <>
                      <td className="px-2 text-right font-semibold tabular-nums" data-testid="champion-chance">
                        {pct((result.playoffTitles?.[row.teamId] ?? 0) / result.iterations)}
                      </td>
                      {/* The champion and the Reducido's winner both go up (never the same club). */}
                      <td className="px-2 text-right font-semibold tabular-nums text-emerald-700 dark:text-emerald-300" data-testid="promoted-chance">
                        {pct(((result.playoffTitles?.[row.teamId] ?? 0) + (result.playoffWins[row.teamId] ?? 0)) / result.iterations)}
                      </td>
                    </>
                  ) : (
                    !continental &&
                    result.playoffWins && (
                      <td className="px-2 text-right font-semibold tabular-nums" data-testid="win-chance">
                        {/* A title won in a play-off (the MLS Cup): the club's title chance page is about winning it. */}
                        {pct((result.playoffWins[row.teamId] ?? 0) / result.iterations)}
                      </td>
                    )
                  )}
                  <td className={`${stripClass} py-1.5 pr-3 pl-4`}>
                    {/* Each place's cell shrinks to fit the table's width (never past it), up to its own 16px (10px past 24 clubs). */}
                    <span className="flex gap-px">
                      {positions.map((p) => {
                        const share = (counts[p - 1] ?? 0) / result.iterations;
                        const zone = zoneForPosition(league, p);
                        return (
                          <span
                            key={p}
                            title={`${p}: ${pct(share)}`}
                            className={`h-5 min-w-0 flex-1 ${rows.length > 24 ? "max-w-2.5" : "max-w-4"} rounded-[2px] ${zone ? ZONE_STYLES[zone.kind].dot : "bg-zinc-500"}`}
                            style={{ opacity: share === 0 ? 0.06 : 0.15 + 0.85 * Math.sqrt(share) }}
                          />
                        );
                      })}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {/* The one in-page link to the races below (#225): each club's own chance pages are noindex, so they aren't linked here. */}
      {links?.races && (
        <p className="px-3 pb-3 pt-1 text-sm">
          <a href={links.races} className="font-semibold text-pitch-700 underline-offset-2 hover:underline dark:text-pitch-100" data-testid="grid-races-link">
            {t("gridRacesLink")}
          </a>
        </p>
      )}
    </section>
    </>
  );
}
