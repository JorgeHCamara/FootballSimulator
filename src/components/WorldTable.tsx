"use client";

import { useState } from "react";
import { useStandings } from "./useStandings.tsx";
import { useTranslations } from "next-intl";
import type { Zone } from "../config/leagues.ts";
import type { TeamId } from "../engine/types.ts";
import { divisionConfig, divisionCountry, LOWER_LEAGUE, neighbours, type DivisionCode, type RowNote, type TableRow, type WorldClub } from "../lib/myWorld.ts";
import { Icon, type IconName } from "./Icon.tsx";
import { TeamBadge } from "./TeamBadge.tsx";
import { zoneHex } from "./zones.ts";

/** A saved row's note as an icon (its meaning in a label and the legend under the table). */
const NOTE_ICONS: Record<Exclude<RowNote, "">, { icon: IconName; className: string }> = {
  C: { icon: "trophy", className: "text-amber-500" },
  P: { icon: "arrow-up", className: "text-pitch-600" },
  W: { icon: "arrow-up", className: "text-pitch-600" },
  O: { icon: "target", className: "text-sky-600" },
  R: { icon: "arrow-down", className: "text-red-600" },
};

const RELEGATION = new Set(["relegation", "relegationPlayoff"]);

/**
 * A My World table: the season in progress (`final` false) or a saved final
 * table, with each club's outcome. Places are marked as on the league's own
 * page (a stripe on the row's left, the legend under the table); the
 * visitor's club is tinted, in bold, with a "You" chip; new clubs are labelled.
 */
export function WorldTable({
  rows,
  comparison,
  code,
  clubs,
  highlight,
  final,
  testId,
  zones: ownZones,
  title,
  qualified,
  qualifiedNote,
}: {
  rows: TableRow[];
  comparison?: { active: boolean; toggle: (real: boolean) => void };
  code: DivisionCode;
  clubs: Record<number, WorldClub>;
  highlight: TeamId;
  final: boolean;
  testId: string;
  /** The places' colours, when they aren't the league's (Série C's phases and final classification). */
  zones?: readonly Zone[];
  /** A heading above the table (Série C's "First stage", its groups). */
  title?: string;
  /** Clubs already in the first place's competition by another route (Argentina's tournament champions): shown there, their places passed down. */
  qualified?: ReadonlySet<TeamId>;
  /** The note under the table explaining `qualified`. */
  qualifiedNote?: string;
}) {
  const t = useTranslations("World");
  const tz = useTranslations("Zones");
  const sim = useTranslations("Simulator");
  const zones = ownZones ?? divisionConfig(code).zones;
  const [expanded, setExpanded] = useState<TeamId>();
  const main = testId === "world-table" || testId === "world-past-table";
  const { shown, body, controls } = useStandings(rows, zones, (row) => clubs[row.clubId]!, comparison);
  // The country's bottom division: relegation is out of the pyramid, into the league below.
  const bottom = !neighbours(code).below;
  const zoneAt = (position: number) => zones.find((z) => position >= z.from && position <= z.to)?.kind;
  // Clubs qualified by another route take the first place's colour; the others' places pass down past them (relegation keeps the real place).
  const passed = qualified?.size ? new Map(rows.filter((r) => !qualified.has(r.clubId)).map((r, i) => [r.clubId, i + 1])) : undefined;
  const zoneOf = (row: TableRow) => {
    const real = zoneAt(row.position);
    if (!passed || (real && RELEGATION.has(real))) return real;
    if (qualified!.has(row.clubId)) return zones[0]?.kind;
    return [zoneAt(passed.get(row.clubId)!)].find((z) => z && !RELEGATION.has(z));
  };
  const legend = [...new Set(zones.map((z) => z.kind))];
  const noteLabel = (note: RowNote) => (note === "R" && bottom ? t("notes.out", { league: t(`leagues.${LOWER_LEAGUE[divisionCountry(code)]}.the`) }) : note ? t(`notes.${note}`) : "");
  const used = final ? [...new Set(rows.map((r) => r.note).filter(Boolean))] : [];
  const cell = "px-1.5 py-1.5 text-center tabular-nums";
  return (
    <div className="space-y-2">
      {title && (
        <h3 className="px-1 text-xs font-bold text-zinc-700 dark:text-zinc-200" data-testid="world-table-title">
          {title}
        </h3>
      )}
      <div className="lp-card" data-testid="standings-card" data-filtered={shown.length !== rows.length || undefined}>
        {main && controls}
        <div className="overflow-x-auto" data-testid="standings">
          <table className="lp-table" data-testid={testId} data-league={code}>
            <thead>
              <tr>
                <th scope="col" className="w-9 py-2 pl-3 pr-1.5 text-left">
                  {t("columns.position")}
                </th>
                <th scope="col" className="px-2 py-2 text-left">
                  {t("columns.club")}
                </th>
                <th scope="col" className={`${cell} w-9`}>
                  {t("columns.played")}
                </th>
                <th scope="col" className={`${cell} w-9 max-sm:hidden`}>
                  {t("columns.won")}
                </th>
                <th scope="col" className={`${cell} w-9 max-sm:hidden`}>
                  {t("columns.drawn")}
                </th>
                <th scope="col" className={`${cell} w-9 max-sm:hidden`}>
                  {t("columns.lost")}
                </th>
                <th scope="col" className={`${cell} w-9 max-sm:hidden`}>{sim("goalsFor")}</th>
                <th scope="col" className={`${cell} w-9 max-sm:hidden`}>{sim("goalsAgainst")}</th>
                <th scope="col" className={`${cell} w-10`}>
                  {t("columns.goalDifference")}
                </th>
                <th scope="col" className="w-11 py-2 pl-1.5 pr-3 text-right">
                  {t("columns.points")}
                </th>
                {final && <th scope="col" className="w-8 pr-3" aria-label={t("columns.note")} />}
              </tr>
            </thead>
            <tbody ref={body}>
              {!shown.length && <tr><td colSpan={final ? 11 : 10} className="p-5 text-center">{sim("noClubsMatch")}</td></tr>}
              {shown.map((row) => {
                const club = clubs[row.clubId]!;
                const zone = zoneOf(row);
                const isQualified = qualified?.has(row.clubId) ?? false;
                const own = row.clubId === highlight;
                const note = final ? row.note : "";
                const icon = note ? NOTE_ICONS[note] : undefined;
                const gd = row.goalDifference;
                return (
                  <tr
                    key={row.clubId}
                    className={`lp-row ${own ? "bg-pitch-50/70 font-semibold dark:bg-pitch-900/30" : ""}`}
                    style={zone ? { borderLeftColor: zoneHex(zone) } : undefined}
                    data-testid="world-row"
                    data-club={row.clubId}
                    data-zone={zone ?? ""}
                    {...(zone ? { title: tz(zone) } : {})}
                    {...(own ? { "aria-current": "true" as const } : {})}
                    {...(note ? { "data-note": note } : {})}
                  >
                    <td className="py-1.5 pl-2.5 pr-1.5 font-bold tabular-nums text-zinc-500 dark:text-zinc-400">{row.position}</td>
                    <td className="max-w-0 px-2 py-1.5 sm:max-w-none">
                      <span className="flex min-w-0 items-center gap-2 text-zinc-900 dark:text-zinc-100">
                        <TeamBadge team={club} size={18} textless />
                        <span className="truncate">{club.name}</span>
                        {own && <span className="shrink-0 rounded bg-pitch-600 px-1.5 py-px text-[9px] font-bold uppercase text-white" data-testid="world-you">{t("you")}</span>}
                        {isQualified && (
                          <span className="shrink-0 text-yellow-500" title={qualifiedNote} aria-label={qualifiedNote} data-testid="world-qualified-tag">
                            <Icon name="trophy" size={14} />
                          </span>
                        )}
                        {club.origin === "new" && (
                          <span className="shrink-0 rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300" title={t("newClubHint")}>
                            {t("newClub")}
                          </span>
                        )}
                        <button type="button" className="desk-expand sm:hidden" aria-label={club.name} aria-expanded={expanded === row.clubId} onClick={() => setExpanded(expanded === row.clubId ? undefined : row.clubId)}>
                          <Icon name="chevron-down" size={14} />
                        </button>
                      </span>
                      {expanded === row.clubId && (
                        <span className="desk-stats sm:hidden">{sim("won")} {row.won} · {sim("drawn")} {row.drawn} · {sim("lost")} {row.lost} · {sim("goalsFor")} {row.goalsFor} · {sim("goalsAgainst")} {row.goalsAgainst}</span>
                      )}
                    </td>
                    <td className={`${cell} text-zinc-500 dark:text-zinc-400`}>{row.played}</td>
                    <td className={`${cell} text-zinc-600 max-sm:hidden dark:text-zinc-300`}>{row.won}</td>
                    <td className={`${cell} text-zinc-600 max-sm:hidden dark:text-zinc-300`}>{row.drawn}</td>
                    <td className={`${cell} text-zinc-600 max-sm:hidden dark:text-zinc-300`}>{row.lost}</td>
                    <td className={`${cell} text-zinc-600 max-sm:hidden dark:text-zinc-300`}>{row.goalsFor}</td>
                    <td className={`${cell} text-zinc-600 max-sm:hidden dark:text-zinc-300`}>{row.goalsAgainst}</td>
                    <td className={`${cell} font-medium ${gd > 0 ? "text-pitch-600 dark:text-pitch-500" : gd < 0 ? "text-red-500 dark:text-red-400" : "text-zinc-400"}`}>{gd > 0 ? `+${gd}` : gd}</td>
                    <td className="py-1.5 pl-1.5 pr-3 text-right font-extrabold tabular-nums text-zinc-900 dark:text-white">{row.points}</td>
                    {final && (
                      <td className="pr-3 text-right">
                        {icon && (
                          <span title={noteLabel(note)} className={`inline-flex ${icon.className}`}>
                            <Icon name={icon.icon} size={15} strokeWidth={2.5} />
                            <span className="sr-only">{noteLabel(note)}</span>
                          </span>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {(legend.length > 0 || qualifiedNote || (final && used.length > 0)) && (
          <div className="space-y-1 border-t border-zinc-100 bg-zinc-50/60 px-3.5 py-2 text-[10px] font-medium text-zinc-500 dark:border-zinc-800 dark:bg-zinc-800/30 dark:text-zinc-400">
            {legend.length > 0 && (
              <ul data-testid="world-zone-legend" className="flex flex-wrap items-center gap-x-3 gap-y-1">
                {legend.map((kind) => (
                  <li key={kind} className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: zoneHex(kind) }} />
                    {tz(kind)}
                  </li>
                ))}
              </ul>
            )}
            {final && used.length > 0 && (
              <ul className="flex flex-wrap items-center gap-x-3 gap-y-1" aria-hidden>
                {(["C", "P", "W", "O", "R"] as const)
                  .filter((n) => used.includes(n))
                  .map((n) => (
                    <li key={n} className="inline-flex items-center gap-1">
                      <span className={NOTE_ICONS[n].className}>
                        <Icon name={NOTE_ICONS[n].icon} size={12} strokeWidth={2.5} />
                      </span>
                      {noteLabel(n)}
                    </li>
                  ))}
              </ul>
            )}
            {qualifiedNote && <p data-testid="world-qualified-note">{qualifiedNote}</p>}
          </div>
        )}
      </div>
    </div>
  );
}
