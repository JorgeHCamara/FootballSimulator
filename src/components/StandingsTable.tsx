"use client";

import { useTranslations } from "next-intl";
import { zoneForPosition, type Zone } from "../config/leagues.ts";
import type { ClientLeague } from "../lib/clientConfig.ts";
import type { FormResult, StandingRow, Team, TeamId } from "../engine/types.ts";
import { IntentLink } from "./IntentLink.tsx";
import { TeamBadge } from "./TeamBadge.tsx";
import { ZONE_STYLES, zoneHex } from "./zones.ts";
import { Icon } from "./Icon.tsx";
import { useLayoutEffect, useRef, useState } from "react";
import type { Tiebreaker } from "../engine/types.ts";

const FORM_STYLES: Record<FormResult, string> = {
  W: "bg-pitch-500",
  D: "bg-zinc-400",
  L: "bg-red-500",
};

const RELEGATION = new Set(["relegation", "relegationPlayoff"]);

interface Props {
  comparison?: { rows: StandingRow[]; active: boolean; toggle: (real: boolean) => void };
  jump?: () => void;
  league: ClientLeague;
  rows: StandingRow[];
  teams: Map<TeamId, Team>;
  /**
   * Leagues with reserve sides: the position each club's zone is based on
   * (its rank among first teams), or null for a reserve side, which has none.
   */
  zonePositions?: Map<TeamId, number | null>;
  /** Clubs already in the first zone's competition by another route: shown in that zone, their places passed down. */
  qualified?: ReadonlySet<TeamId>;
  /** Note explaining `qualified` (replaces the reserve-side note). */
  qualifiedNote?: string;
  /** Points deducted by the league, by club (already taken off the points). */
  deductions?: Readonly<Record<TeamId, number>>;
  /** A split's group: the points each club carried over (already in the points), shown in their own column. */
  carried?: Readonly<Record<TeamId, number>>;
  /** A line under the table. */
  note?: string;
  /** Each club's zone, in place of its position's (a split's first phase: the group each club went into). */
  zoneByTeam?: ReadonlyMap<TeamId, Zone>;
  /** A league page's card (issue #257): a zone filter and a club search over the table, its zones as a stripe on
   * the left, the legend and the tiebreakers under it, no form column. */
  compact?: boolean;
}

/** A club's zone: relegation by its real place, the others by its rank among first teams (or its group, or a berth). */
function zoneOf(
  league: ClientLeague,
  row: StandingRow,
  { zonePositions, qualified, zoneByTeam }: Pick<Props, "zonePositions" | "qualified" | "zoneByTeam">,
): { zone: Zone | undefined; reserve: boolean; isQualified: boolean } {
  const real = zoneForPosition(league, row.position);
  const zonePosition = zonePositions ? zonePositions.get(row.teamId) : row.position;
  const isQualified = qualified?.has(row.teamId) ?? false;
  const reserve = zonePositions !== undefined && zonePosition === null && !isQualified;
  const zone = zoneByTeam
    ? zoneByTeam.get(row.teamId)
    : real && RELEGATION.has(real.kind)
      ? real
      : isQualified
        ? league.zones[0]
        : zonePosition != null
          ? [zoneForPosition(league, zonePosition)].find((z) => z && !RELEGATION.has(z.kind))
          : undefined;
  return { zone, reserve, isQualified };
}

const UEFA = new Set(["championsLeague", "championsLeagueQualifying", "europaLeague", "conferenceLeague", "conferenceLeaguePlayoff"]);
const CONTINENTAL = new Set(["libertadores", "libertadoresQualifying", "sudamericana", "aclElite", "aclEliteQualifying", "aclTwo", "gulfClub"]);
const PROMOTION = new Set(["promotion", "promotionPlayoff", "promotionFinal", "promotionContention"]);
const TIEBREAK_KEYS: Partial<Record<Tiebreaker, "points" | "goalDifference" | "goalsFor" | "won" | "headToHead">> = {
  points: "points",
  goalDifference: "goalDifference",
  goalsFor: "goalsFor",
  wins: "won",
  headToHeadPoints: "headToHead",
  headToHeadGoalDifference: "headToHead",
  headToHeadGoalsFor: "headToHead",
  headToHeadAwayGoalsFor: "headToHead",
};
/** Letters and digits only, without accents ("Atlético" finds "atletico"). */
const fold = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function StandingsTable(props: Props) {
  if (props.compact) return <CompactStandings {...props} />;
  const { league, rows, teams, zonePositions, qualified, qualifiedNote, deductions, carried, note, zoneByTeam } = props;
  const t = useTranslations("Simulator");
  const tz = useTranslations("Zones");
  const cell = "standings-cell";
  const optional = "standings-opt";

  return (
    <div>
      <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
        <table className="w-full text-sm" data-testid="standings">
          <thead className="bg-zinc-100 text-xs text-zinc-600 dark:bg-zinc-800/60 dark:text-zinc-300">
            <tr>
              <th className="w-11 py-2 pl-3 text-left">{t("position")}</th>
              <th className="py-2 text-left">{t("team")}</th>
              <th className={cell}>{t("played")}</th>
              <th className={optional}>{t("won")}</th>
              <th className={optional}>{t("drawn")}</th>
              <th className={optional}>{t("lost")}</th>
              <th className={`${optional} md:table-cell`}>{t("goalsFor")}</th>
              <th className={`${optional} md:table-cell`}>{t("goalsAgainst")}</th>
              <th className={cell}>{t("goalDifference")}</th>
              {carried && (
                <th className={optional} title={t("carriedTitle")}>
                  {t("carried")}
                </th>
              )}
              <th className={`${cell} pr-2 font-semibold`}>{t("points")}</th>
              <th className="hidden py-2 pr-3 text-left lg:table-cell">{t("form")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const team = teams.get(row.teamId)!;
              // Relegation follows the real position (reserve sides go down too);
              // promotion places follow the rank among first teams.
              const real = zoneForPosition(league, row.position);
              const zonePosition = zonePositions ? zonePositions.get(row.teamId) : row.position;
              const isQualified = qualified?.has(row.teamId) ?? false;
              const reserve = zonePositions !== undefined && zonePosition === null && !isQualified;
              const zone = zoneByTeam
                ? zoneByTeam.get(row.teamId)
                : real && RELEGATION.has(real.kind)
                  ? real
                  : isQualified
                    ? league.zones[0]
                    : zonePosition != null
                      ? [zoneForPosition(league, zonePosition)].find((z) => z && !RELEGATION.has(z.kind))
                      : undefined;
              return (
                <tr
                  key={row.teamId}
                  data-testid="standings-row"
                  data-zone={zone?.kind ?? ""}
                  title={zone ? tz(zone.kind) : undefined}
                  className={`row-line ${zone ? ZONE_STYLES[zone.kind].row : ""}`}
                >
                  <td className="standings-place">{row.position}</td>
                  <td className="py-2">
                    <span className="flex min-w-0 items-center gap-2">
                      <TeamBadge team={team} />
                      {team.page ? (
                        // The club's own page (chances, fixtures and odds).
                        <IntentLink href={team.page} className="standings-club" data-testid="club-link">
                          <span className="sm:hidden">{team.shortName}</span>
                          <span className="hidden sm:inline">{team.name}</span>
                        </IntentLink>
                      ) : (
                        <>
                          <span className="truncate font-medium sm:hidden">{team.shortName}</span>
                          <span className="hidden truncate font-medium sm:inline">{team.name}</span>
                        </>
                      )}
                      {reserve && (
                        <span className="shrink-0 rounded bg-zinc-200 px-1 text-[10px] font-semibold uppercase text-zinc-600 dark:bg-zinc-700 dark:text-zinc-300" title={t("reserveTeam")} data-testid="reserve-tag">
                          {t("reserveTag")}
                        </span>
                      )}
                      {isQualified && (
                        <span className="shrink-0 text-yellow-500" title={qualifiedNote} aria-label={qualifiedNote} data-testid="qualified-tag">
                          <Icon name="trophy" size={14} />
                        </span>
                      )}
                    </span>
                  </td>
                  <td className={cell}>{row.played}</td>
                  <td className={optional}>{row.won}</td>
                  <td className={optional}>{row.drawn}</td>
                  <td className={optional}>{row.lost}</td>
                  <td className={`${optional} md:table-cell`}>{row.goalsFor}</td>
                  <td className={`${optional} md:table-cell`}>{row.goalsAgainst}</td>
                  <td className={cell}>{row.goalDifference > 0 ? `+${row.goalDifference}` : row.goalDifference}</td>
                  {carried && (
                    <td className={`${optional} text-zinc-500`} data-testid="carried">
                      {carried[row.teamId] ?? 0}
                    </td>
                  )}
                  <td className={`${cell} pr-2 font-bold`} data-testid="points">
                    {row.points}
                    {deductions?.[row.teamId] ? (
                      <span className="ml-1 text-[10px] font-semibold text-red-600 dark:text-red-400" title={t("pointsDeducted", { points: deductions[row.teamId]! })} data-testid="deduction">
                        −{deductions[row.teamId]}
                      </span>
                    ) : null}
                  </td>
                  <td className="hidden py-2 pr-3 lg:table-cell">
                    <span className="flex gap-1">
                      {row.form.map((f, i) => (
                        <span key={i} title={f} className={`form-dot ${FORM_STYLES[f]}`} />
                      ))}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <ul data-testid="zone-legend" className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-600 dark:text-zinc-400">
        {league.zones.map((z) => (
          <li key={z.kind} className="flex items-center gap-1.5">
            <span className={`h-3 w-3 rounded-sm ring-1 ring-zinc-300 dark:ring-zinc-600 ${ZONE_STYLES[z.kind].row}`} />
            {tz(z.kind)}
          </li>
        ))}
      </ul>
      {note && (
        <p className="mt-1 text-xs text-zinc-500" data-testid="table-note">
          {note}
        </p>
      )}
      {qualifiedNote ? (
        <p className="mt-1 text-xs text-zinc-500" data-testid="qualified-note">
          {qualifiedNote}
        </p>
      ) : (
        zonePositions && <p className="mt-1 text-xs text-zinc-500">{t("reserveNote")}</p>
      )}
    </div>
  );
}

/** The league page's standings card (issue #257): a zone filter and a club search, then the table and its legend. */
function CompactStandings({ comparison, jump, league, rows, teams, zonePositions, qualified, qualifiedNote, deductions, carried, note, zoneByTeam }: Props) {
  const t = useTranslations("Simulator");
  const tz = useTranslations("Zones");
  const [filter, setFilter] = useState<"all" | "top" | "bottom">("all");
  const [query, setQuery] = useState("");
  const size = rows.length;
  // The top places' filter: the zones from first place down (Europe, the continent, promotion), as one range.
  const upper = league.zones
    .filter((z) => !RELEGATION.has(z.kind) && !["splitRelegation", "relegationPlayouts", "qualificationGroup", "eliminated"].includes(z.kind))
    .sort((x, y) => x.from - y.from);
  const topTo = upper.reduce((max, z) => (z.from <= max + 1 ? Math.max(max, z.to) : max), 0);
  const topLabel =
    topTo > 0 && topTo < size
      ? upper.every((z) => UEFA.has(z.kind))
        ? t("filterEurope", { to: topTo })
        : upper.every((z) => CONTINENTAL.has(z.kind))
          ? t("filterContinental", { to: topTo })
          : upper.every((z) => PROMOTION.has(z.kind))
            ? t("filterPromotion", { to: topTo })
            : t("filterTop", { to: topTo })
      : null;
  const bottomCount = size >= 12 ? 6 : Math.ceil(size / 3);
  const q = fold(query.trim());
  const shown = rows.filter((row) => {
    if (filter === "top" && row.position > topTo) return false;
    if (filter === "bottom" && row.position <= size - bottomCount) return false;
    if (q) {
      const team = teams.get(row.teamId)!;
      if (!fold(team.name).includes(q) && !fold(team.shortName).includes(q)) return false;
    }
    return true;
  });
  const tiebreaks = [...new Set(league.tiebreakers.map((x) => TIEBREAK_KEYS[x]).filter((x) => x !== undefined))].slice(0, 3);
  const filters = [
    { id: "all" as const, label: t("filterAll", { count: size }) },
    ...(topLabel ? [{ id: "top" as const, label: topLabel }] : []),
    { id: "bottom" as const, label: t("filterBottom", { count: bottomCount }) },
  ];
  const num = "desk-num";
  const baseline = new Map(comparison?.rows.map(r => [r.teamId, r]));
  const body = useRef<HTMLTableSectionElement>(null);
  const previous = useRef(new Map<TeamId, number>());
  useLayoutEffect(() => {
    const animate = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    shown.forEach((row, i) => {
      const old = previous.current.get(row.teamId);
      if (animate && old !== undefined && old !== i) {
        body.current?.rows[i]?.animate([{ transform: `translateY(${(old - i) * 100}%)`, opacity: 0.4 }, { transform: "none", opacity: 1 }], { duration: 420, easing: "ease-out" });
      }
    });
    previous.current = new Map(shown.map((row, i) => [row.teamId, i]));
  }, [rows, filter, query]);
  const [expanded, setExpanded] = useState<TeamId>();
  return (
    <div className="lp-card" data-testid="standings-card" data-filtered={shown.length !== rows.length || undefined}>
      <div className="desk-table-head">
        <h2>{t("standingsHeading")}</h2>
        {comparison && <div className="lp-seg" data-testid="table-comparison">
          <button type="button" aria-pressed={comparison.active} onClick={() => comparison.toggle(true)}>{t("actualTable")}</button>
          <button type="button" aria-pressed={!comparison.active} onClick={() => comparison.toggle(false)}>{t("mySimulation")}</button>
        </div>}
        {jump && <button type="button" className="desk-jump" onClick={jump}>{t("jumpFixtures")} ↓</button>}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 px-4 py-2.5 dark:border-zinc-800">
        <div className="lp-seg" role="group" aria-label={t("filterTable")} data-testid="zone-filter">
          {filters.map((f) => (
            <button key={f.id} type="button" aria-pressed={filter === f.id} className="lp-seg-btn" onClick={() => setFilter(f.id)}>
              {f.label}
            </button>
          ))}
        </div>
        <label className="relative w-full sm:w-44">
          <span className="sr-only">{t("filterClub")}</span>
          <Icon name="search" size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("filterClubPlaceholder")}
            className="lp-input w-full pl-8"
            data-testid="club-filter"
          />
        </label>
      </div>
      <div className="overflow-x-auto">
        <table className="lp-table" data-testid="standings">
          <thead>
            <tr>
              <th className="w-10 py-1.5 pl-3 pr-1.5 text-left">{t("position")}</th>
              <th className="px-2 py-1.5 text-left">{t("club")}</th>
              <th className={num}>{t("played")}</th>
              <th className={`${num} max-sm:hidden`}>{t("won")}</th>
              <th className={`${num} max-sm:hidden`}>{t("drawn")}</th>
              <th className={`${num} max-sm:hidden`}>{t("lost")}</th>
              <th className={`${num} max-sm:hidden`}>{t("goalsFor")}</th>
              <th className={`${num} max-sm:hidden`}>{t("goalsAgainst")}</th>
              <th className={num}>{t("goalDifference")}</th>
              {carried && (
                <th className={num} title={t("carriedTitle")}>
                  {t("carried")}
                </th>
              )}
              <th className="px-2 py-1.5 text-center font-bold text-zinc-700 dark:text-zinc-200">{t("points")}</th>
            </tr>
          </thead>
          <tbody ref={body}>
            {shown.map((row) => {
              const team = teams.get(row.teamId)!;
              const { zone, reserve, isQualified } = zoneOf(league, row, { zonePositions, qualified, zoneByTeam });
              const gd = row.goalDifference;
              const places = (baseline.get(row.teamId)?.position ?? row.position) - row.position;
              return (
                <tr
                  key={row.teamId}
                  data-testid="standings-row"
                  data-zone={zone?.kind ?? ""}
                  title={zone ? tz(zone.kind) : undefined}
                  className="lp-row"
                  data-change={places ? Math.sign(places) : undefined}
                  {...(zone ? { style: { borderLeftColor: zoneHex(zone.kind) } } : {})}
                >
                  <td className="desk-rank">{row.position}
                    {!!places && <small className="desk-move">{places > 0 ? "↑" : "↓"}{Math.abs(places)}</small>}
                  </td>
                  <td className="max-w-0 px-2 py-1.5 sm:max-w-none">
                    <span className="flex min-w-0 items-center gap-2">
                      <TeamBadge team={team} size={22} />
                      {team.page ? (
                        <IntentLink href={team.page} className="truncate font-semibold text-zinc-900 hover:underline dark:text-white" data-testid="club-link">
                          <span className="sm:hidden">{team.shortName}</span>
                          <span className="hidden sm:inline">{team.name}</span>
                        </IntentLink>
                      ) : (
                        <span className="truncate font-semibold text-zinc-900 dark:text-white">
                          <span className="sm:hidden">{team.shortName}</span>
                          <span className="hidden sm:inline">{team.name}</span>
                        </span>
                      )}
                      {reserve && (
                        <span className="shrink-0 rounded bg-zinc-200 px-1 text-[10px] font-semibold uppercase text-zinc-600 dark:bg-zinc-700 dark:text-zinc-300" title={t("reserveTeam")} data-testid="reserve-tag">
                          {t("reserveTag")}
                        </span>
                      )}
                      {isQualified && (
                        <span className="shrink-0 text-yellow-500" title={qualifiedNote} aria-label={qualifiedNote} data-testid="qualified-tag">
                          <Icon name="trophy" size={12} />
                        </span>
                      )}
                      <button type="button" className="desk-expand sm:hidden" aria-label={team.name} aria-expanded={expanded === row.teamId} onClick={() => setExpanded(expanded === row.teamId ? undefined : row.teamId)}>
                        <Icon name="chevron-down" size={14} />
                      </button>
                    </span>
                    {expanded === row.teamId && <span className="desk-stats sm:hidden">
                      {t("won")} {row.won} · {t("drawn")} {row.drawn} · {t("lost")} {row.lost} · {t("goalsFor")} {row.goalsFor} · {t("goalsAgainst")} {row.goalsAgainst}
                    </span>}
                  </td>
                  <td className="desk-num desk-muted">{row.played}</td>
                  <td className="desk-num desk-detail">{row.won}</td>
                  <td className="desk-num desk-detail">{row.drawn}</td>
                  <td className="desk-num desk-detail">{row.lost}</td>
                  <td className="desk-num desk-detail desk-muted">{row.goalsFor}</td>
                  <td className="desk-num desk-detail desk-muted">{row.goalsAgainst}</td>
                  <td className={`${num} font-medium ${gd > 0 ? "text-pitch-600 dark:text-pitch-500" : gd < 0 ? "text-red-500 dark:text-red-400" : "text-zinc-400"}`}>{gd > 0 ? `+${gd}` : gd}</td>
                  {carried && (
                    <td className={`${num} text-zinc-500`} data-testid="carried">
                      {carried[row.teamId] ?? 0}
                    </td>
                  )}
                  <td className="desk-points">
                    <span data-testid="points">{row.points}</span>
                    {deductions?.[row.teamId] ? (
                      <span className="ml-1 text-[10px] font-semibold text-red-600 dark:text-red-400" title={t("pointsDeducted", { points: deductions[row.teamId]! })} data-testid="deduction">
                        −{deductions[row.teamId]}
                      </span>
                    ) : null}
                  </td>
                </tr>
              );
            })}
            {shown.length === 0 && (
              <tr>
                <td colSpan={carried ? 11 : 10} className="py-6 text-center text-xs text-zinc-400" data-testid="no-clubs-match">
                  {t("noClubsMatch")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="space-y-1 border-t border-zinc-100 bg-zinc-50/60 px-4 py-2 text-[11px] text-zinc-500 dark:border-zinc-800 dark:bg-zinc-800/30 dark:text-zinc-400">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <ul data-testid="zone-legend" className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {league.zones.map((z) => (
              <li key={z.kind} className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: zoneHex(z.kind) }} />
                {tz(z.kind)}
              </li>
            ))}
          </ul>
          {tiebreaks.length > 1 && (
            <span className="text-[10px]" title={t("tiebreakersTitle")} data-testid="tiebreakers">
              {tiebreaks.map((k) => t(k)).join(" → ")}
            </span>
          )}
        </div>
        {note && <p data-testid="table-note">{note}</p>}
        {qualifiedNote ? <p data-testid="qualified-note">{qualifiedNote}</p> : zonePositions && <p>{t("reserveNote")}</p>}
      </div>
    </div>
  );
}
