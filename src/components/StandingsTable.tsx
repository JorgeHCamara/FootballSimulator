"use client";

import { useTranslations } from "next-intl";
import { zoneForPosition, type Zone } from "../config/leagues.ts";
import type { ClientLeague } from "../lib/clientConfig.ts";
import type { FormResult, StandingRow, Team, TeamId } from "../engine/types.ts";
import { IntentLink } from "./IntentLink.tsx";
import { TeamBadge } from "./TeamBadge.tsx";
import { ZONE_STYLES, zoneHex } from "./zones.ts";
import { Icon } from "./Icon.tsx";
import { useState } from "react";
import { useStandings } from "./useStandings.tsx";
import type { Tiebreaker } from "../engine/types.ts";
import "./standings-board.css";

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
  /** Live standings with filters, rank movements and expandable details on narrow screens. */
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

const TIEBREAK_KEYS: Partial<Record<Tiebreaker, "points" | "goalDifference" | "goalsFor" | "won" | "headToHead">> = {
  points: "points",
  goalDifference: "goalDifference",
  goalsFor: "goalsFor",
  wins: "won",
  headToHeadTwoTeams: "headToHead",
  headToHeadPoints: "headToHead",
  headToHeadGoalDifference: "headToHead",
  headToHeadGoalsFor: "headToHead",
  headToHeadAwayGoalsFor: "headToHead",
};
export function StandingsTable(props: Props) {
  if (props.compact) return <CompactStandings {...props} />;
  return <SharedStandings {...props} />;
}

function SharedStandings({ league, rows, teams, zonePositions, qualified, qualifiedNote, deductions, carried, note, zoneByTeam }: Props) {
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
              const { zone, reserve, isQualified } = zoneOf(league, row, { zonePositions, qualified, zoneByTeam });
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

/** Results are already in kick-off order, most recent on the right. */
export function FormStrip({ form }: { form: readonly FormResult[] }) {
  const t = useTranslations("Simulator");
  const letters = { W: t("won"), D: t("drawn"), L: t("lost") };
  if (!form.length) return <>–</>;
  return (
    <span className="board-form" role="img" aria-label={`${t("form")} · ${form.map((f) => letters[f]).join(", ")}`}>
      {form.map((f, i) => <span key={i} data-result={f}>{letters[f]}</span>)}
    </span>
  );
}

function CompactStandings({ comparison, jump, league, rows, teams, zonePositions, qualified, qualifiedNote, deductions, carried, note, zoneByTeam }: Props) {
  const t = useTranslations("Simulator");
  const tz = useTranslations("Zones");
  const { shown, body, controls } = useStandings(rows, league.zones, (row) => teams.get(row.teamId)!, comparison, jump);
  const [expanded, setExpanded] = useState<TeamId>();
  const tiebreaks = [...new Set(league.tiebreakers.map((x) => TIEBREAK_KEYS[x]).filter((x) => x !== undefined))].slice(0, 3);
  const details = ["won", "drawn", "lost", "goalsFor", "goalsAgainst"] as const;
  const hasForm = rows.some((row) => row.form.length);
  // Compare with the real standings, never the last rendered row order (which also changes on filtering).
  const actual = new Map(comparison?.rows.map((row) => [row.teamId, row.position]));
  const hasMoves = rows.some((row) => actual.has(row.teamId) && actual.get(row.teamId) !== row.position);
  // A city alone can identify more than one club. Keep their full names on small screens.
  const shortNames = new Map<string, number>();
  for (const row of rows) {
    const short = teams.get(row.teamId)!.shortName;
    shortNames.set(short, (shortNames.get(short) ?? 0) + 1);
  }
  return (
    <div className="lp-card standings-board" data-testid="standings-card" data-filtered={shown.length !== rows.length || undefined}>
      {controls}
      <div className="overflow-x-auto">
        <table className="board-grid" data-testid="standings" aria-label={t("standingsHeading")} data-moves={hasMoves || undefined}>
          <thead>
            <tr>
              <th scope="col" className="board-place">{t("position")}</th>
              <th scope="col" className="board-club">{t("club")}</th>
              <th scope="col">{t("played")}</th>
              {details.map((stat) => <th scope="col" key={stat} className="board-detail">{t(stat)}</th>)}
              <th scope="col" className="board-diff">{t("goalDifference")}</th>
              {carried && <th scope="col" className="board-carry" title={t("carriedTitle")}>{t("carried")}</th>}
              {hasForm && <th scope="col" className="board-recent">{t("form")}</th>}
              <th scope="col" className="board-total">{t("points")}</th>
            </tr>
          </thead>
          <tbody ref={body}>
            {shown.map((row) => {
              const team = teams.get(row.teamId)!;
              const { zone, reserve, isQualified } = zoneOf(league, row, { zonePositions, qualified, zoneByTeam });
              const gd = row.goalDifference;
              const original = actual.get(row.teamId) ?? row.position;
              const delta = original - row.position;
              const movement = `${t("actualTable")} #${original} → ${t("mySimulation")} #${row.position}`;
              const open = expanded === row.teamId;
              const compactName = shortNames.get(team.shortName) === 1 ? team.shortName : team.name;
              const name = (
                <>
                  <TeamBadge team={team} size={26} textless />
                  <span className="board-name">{team.name.length > 18 ? compactName : team.name}</span>
                  <span className="board-short">{compactName}</span>
                </>
              );
              return (
                <tr
                  key={row.teamId}
                  data-testid="standings-row"
                  data-zone={zone?.kind ?? ""}
                  data-first={row.position === 1 || undefined}
                  title={zone ? tz(zone.kind) : undefined}
                >
                  <td className="board-place">
                    <span className="board-rank" role={zone ? "img" : undefined} aria-label={zone ? `${row.position} · ${tz(zone.kind)}` : undefined}
                      style={zone ? { backgroundColor: `color-mix(in srgb, ${zoneHex(zone.kind)} 33%, var(--fs-panel))` } : undefined}>
                      {row.position}
                    </span>
                    {delta !== 0 && (
                      <span role="img" className="board-move" data-direction={delta > 0 ? "up" : "down"} aria-label={movement} title={movement}>
                        <Icon name={delta > 0 ? "arrow-up" : "arrow-down"} size={12} />
                        {Math.abs(delta)}
                      </span>
                    )}
                  </td>
                  <td className="board-club">
                    <div className="board-team">
                      {team.page ? (
                        <IntentLink href={team.page} aria-label={team.name} title={team.name} data-testid="club-link">{name}</IntentLink>
                      ) : (
                        <span title={team.name}>{name}</span>
                      )}
                      {reserve && (
                        <span className="board-reserve" title={t("reserveTeam")} data-testid="reserve-tag">{t("reserveTag")}</span>
                      )}
                      {isQualified && (
                        <span className="shrink-0 text-yellow-500" title={qualifiedNote} aria-label={qualifiedNote} data-testid="qualified-tag">
                          <Icon name="trophy" size={14} />
                        </span>
                      )}
                      <button type="button" className="desk-expand" aria-label={team.name} aria-expanded={open} onClick={() => setExpanded(open ? undefined : row.teamId)}>
                        <Icon name="chevron-down" size={16} />
                      </button>
                    </div>
                    {open && (
                      <div className="desk-stats">
                        <strong>{team.name}</strong>
                        {zone && <span>{tz(zone.kind)}</span>}
                        {delta !== 0 && <span>{movement}</span>}
                        <dl>
                          {details.map((stat) => <div key={stat}><dt>{t(stat)}</dt><dd>{row[stat]}</dd></div>)}
                          {carried && <div title={t("carriedTitle")}><dt>{t("carried")}</dt><dd>{carried[row.teamId] ?? 0}</dd></div>}
                          {hasForm && <div><dt>{t("form")}</dt><dd><FormStrip form={row.form} /></dd></div>}
                        </dl>
                      </div>
                    )}
                  </td>
                  <td>{row.played}</td>
                  {details.map((stat) => <td key={stat} className="board-detail">{row[stat]}</td>)}
                  <td className="board-diff" data-sign={Math.sign(gd)}>{gd > 0 ? `+${gd}` : gd}</td>
                  {carried && <td className="board-carry" data-testid="carried">{carried[row.teamId] ?? 0}</td>}
                  {hasForm && <td className="board-recent"><FormStrip form={row.form} /></td>}
                  <td className="board-total">
                    <span data-testid="points">{row.points}</span>
                    {deductions?.[row.teamId] ? (
                      <span title={t("pointsDeducted", { points: deductions[row.teamId]! })} data-testid="deduction">−{deductions[row.teamId]}</span>
                    ) : null}
                  </td>
                </tr>
              );
            })}
            {!shown.length && (
              <tr>
                <td colSpan={10 + Number(!!carried) + Number(hasForm)} data-testid="no-clubs-match">
                  {t("noClubsMatch")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="board-notes">
        <ul data-testid="zone-legend">
          {[...new Set(league.zones.map((z) => z.kind))].map((kind) => (
            <li key={kind}>
              <span style={{ backgroundColor: zoneHex(kind) }} />
              {tz(kind)}
            </li>
          ))}
        </ul>
        {tiebreaks.length > 1 && (
          <span title={t("tiebreakersTitle")} data-testid="tiebreakers">{tiebreaks.map((k) => t(k)).join(" → ")}</span>
        )}
        {note && <p data-testid="table-note">{note}</p>}
        {qualifiedNote ? <p data-testid="qualified-note">{qualifiedNote}</p> : zonePositions && <p>{t("reserveNote")}</p>}
      </div>
    </div>
  );
}
