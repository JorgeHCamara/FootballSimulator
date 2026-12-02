"use client";

import { useFormatter, useTranslations } from "next-intl";
import { zoneForPosition, type LeagueConfig, type ZoneKind } from "../config/leagues.ts";
import { probabilityInRange, zoneChance, type MonteCarloInput } from "../engine/montecarlo.ts";
import { berthRules } from "../lib/berthHolders.ts";
import type { StandingRow, Team, TeamId } from "../engine/types.ts";
import { TeamBadge } from "./TeamBadge.tsx";
import { ITERATIONS, useMonteCarlo } from "./useMonteCarlo.ts";
import { ZONE_STYLES } from "./zones.ts";
import { Icon } from "./Icon.tsx";
import { IntentLink } from "./IntentLink.tsx";
import { clubChancePath, type Outcome } from "../lib/chancePages.ts";
import type { ReactNode } from "react";

export { ITERATIONS };

/**
 * Which of each club's chance pages exist (src/components/ChanceRaces.tsx, from the shared outlook): by club id, the
 * outcomes it has a page for; and which title the league's is, the table's or a play-off's (the MLS Cup).
 */
export interface GridChanceLinks {
  clubs: Record<number, Outcome[]>;
  title?: "table" | "playoff";
}

/** The table's links (issue #173): each club's page and chance pages, and the league's latest odds report. */
export interface GridLinks extends Partial<GridChanceLinks> {
  /** The latest odds report (/{league}/odds), for the average points. */
  odds?: string;
}

interface Props {
  league: LeagueConfig;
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

  // A cell's link, when its page exists: a club's chance page only for the outcomes it has one for.
  const chanceHref = (team: Team, outcome: Outcome) => (team.page && links?.clubs?.[team.id]?.includes(outcome) ? clubChancePath(team.page, outcome) : undefined);
  const linked = (content: ReactNode, href: string | undefined, label: string) =>
    href ? (
      <IntentLink href={href} className="grid-link" aria-label={label}>
        {content}
      </IntentLink>
    ) : (
      content
    );
  const chanceCell = (team: Team, outcome: Outcome | undefined, column: string, value: string) =>
    linked(value, outcome && value !== "–" ? chanceHref(team, outcome) : undefined, t("gridChanceLink", { club: team.name, column, pct: value }));

  if (!result) {
    return (
      <div className="flex h-64 items-center justify-center rounded-xl border border-zinc-200 bg-white text-sm text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900">
        <span className="animate-pulse">{t("calculating")}</span>
      </div>
    );
  }

  // In a league of separate tables, or with a title play-off, 1st place isn't the title (nor a link to its page).
  const firstIsPlace = Boolean((league.groups && !titleZone) || result.playoffWins);
  const firstHeader = firstIsPlace ? t("firstPlaceChance") : t("titleChance");
  const firstIsTitle = !firstIsPlace && links?.title === "table";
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
  const stripClass = crowded ? "hidden @min-[46rem]:table-cell" : wide ? "hidden @min-[43rem]:table-cell" : "hidden md:table-cell";
  const teamClass = crowded ? "@max-[46rem]:w-full @max-[46rem]:max-w-0 @max-[46rem]:min-w-20" : wide ? "@max-[43rem]:w-full @max-[43rem]:max-w-0 @max-[43rem]:min-w-24" : "";

  return (
    <section className="@container rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900" data-testid="chances" data-wide={wide || undefined} data-crowded={crowded || undefined}>
      <p className="border-b border-zinc-100 px-3 py-2 text-xs text-zinc-500 dark:border-zinc-800">
        {t("basedOn", { count: format.number(result.iterations) })}
        {/* Domestic leagues rate clubs from this season's form and last season's results. */}
        {!league.continental && (
          <span className="block pt-0.5" data-testid="chances-note">
            {t("chancesEarlyNote")}
          </span>
        )}
      </p>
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
            {rows.map((row) => {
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
                      {chanceCell(team, firstIsTitle ? "title" : undefined, firstHeader, pct(probabilityInRange(result, row.teamId, 1, 1)))}
                    </td>
                  ) : null}
                  {playoffs && (
                    <td className="px-2 text-right tabular-nums text-blue-700 dark:text-blue-300" data-testid="playoff-chance">
                      {chanceCell(team, "playoffs", t("playoffChance"), pct(probabilityInRange(result, row.teamId, playoffs.from, playoffs.to)))}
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
                      {chanceCell(team, "relegation", t("relegationChance"), pct(probabilityInRange(result, row.teamId, relegation.from, relegation.to)))}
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
                        {chanceCell(team, links?.title === "playoff" ? "title" : undefined, t("winChance"), pct((result.playoffWins[row.teamId] ?? 0) / result.iterations))}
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
    </section>
  );
}
