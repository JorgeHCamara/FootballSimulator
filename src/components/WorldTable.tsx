"use client";

import { useState } from "react";
import { useStandings } from "./useStandings.tsx";
import { useTranslations } from "next-intl";
import type { Zone } from "../config/leagues.ts";
import { buildForm, byKickoff } from "../engine/standings.ts";
import type { Fixture, FormResult, ResultMap, StandingRow, TeamId } from "../engine/types.ts";
import { divisionConfig, divisionCountry, LOWER_LEAGUE, neighbours, tableRows, type DivisionCode, type RowNote, type TableRow, type WorldClub } from "../lib/myWorld.ts";
import { Icon, type IconName } from "./Icon.tsx";
import { FormStrip } from "./StandingsTable.tsx";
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

/** The world engine skips form in bulk simulations. Only compute it for the table on screen. */
export function rowsWithForm(rows: StandingRow[], fixtures: readonly Fixture[], results: ResultMap) {
  const ordered = byKickoff(fixtures);
  return tableRows(rows).map((row) => ({ ...row, form: buildForm(row.clubId, ordered, results) }));
}

/** Live standings include form. Saved seasons carry outcomes instead. */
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
  rows: (TableRow & { form?: FormResult[] })[];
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
  const hasForm = rows.some((row) => row.form?.length);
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
  const details = ["won", "drawn", "lost", "goalsFor", "goalsAgainst"] as const;
  const shortNames = new Map<string, number>();
  for (const row of rows) {
    const { shortName } = clubs[row.clubId]!;
    shortNames.set(shortName, (shortNames.get(shortName) ?? 0) + 1);
  }
  return (
    <div className="lp-card standings-board world-standings" data-testid="standings-card" data-filtered={shown.length !== rows.length || undefined}>
      {title && <h3 className="world-table-title" data-testid="world-table-title">{title}</h3>}
      {main && controls}
      <div className="overflow-x-auto" data-testid="standings">
        <table className="board-grid" data-testid={testId} data-league={code} aria-label={title ?? sim("standingsHeading")}>
          <thead>
            <tr>
              <th scope="col" className="board-place">{t("columns.position")}</th>
              <th scope="col" className="board-club">{t("columns.club")}</th>
              <th scope="col">{t("columns.played")}</th>
              {details.map((stat) => <th scope="col" key={stat} className="board-detail">{sim(stat)}</th>)}
              <th scope="col" className="board-diff">{t("columns.goalDifference")}</th>
              {hasForm && <th scope="col" className="board-recent">{sim("form")}</th>}
              <th scope="col" className="board-total">{t("columns.points")}</th>
              {final && <th scope="col" className="world-outcome" aria-label={t("columns.note")} />}
            </tr>
          </thead>
          <tbody ref={body}>
            {!shown.length && <tr><td colSpan={10 + Number(final) + Number(hasForm)} data-testid="no-clubs-match">{sim("noClubsMatch")}</td></tr>}
            {shown.map((row) => {
              const club = clubs[row.clubId]!;
              const zone = zoneOf(row);
              const isQualified = qualified?.has(row.clubId) ?? false;
              const own = row.clubId === highlight;
              const note = final ? row.note : "";
              const icon = note ? NOTE_ICONS[note] : undefined;
              const gd = row.goalDifference;
              const compactName = shortNames.get(club.shortName) === 1 ? club.shortName : club.name;
              const open = expanded === row.clubId;
              return (
                <tr
                  key={row.clubId}
                  data-first={row.position === 1 || undefined}
                  data-testid="world-row"
                  data-club={row.clubId}
                  data-zone={zone ?? ""}
                  {...(zone ? { title: tz(zone) } : {})}
                  {...(own ? { "aria-current": "true" as const } : {})}
                  {...(note ? { "data-note": note } : {})}
                >
                  <td className="board-place">
                    <span
                      className="board-rank"
                      role={zone ? "img" : undefined}
                      aria-label={zone ? `${row.position} · ${tz(zone)}` : undefined}
                      style={zone ? { backgroundColor: `color-mix(in srgb, ${zoneHex(zone)} 33%, var(--fs-panel))` } : undefined}
                    >
                      {row.position}
                    </span>
                  </td>
                  <td className="board-club">
                    <div className="board-team">
                      <span title={club.name}>
                        <TeamBadge team={club} size={26} textless />
                        <span className="board-name">{club.name.length > 18 ? compactName : club.name}</span>
                        <span className="board-short">{compactName}</span>
                      </span>
                      {own && <span className="world-you" data-testid="world-you">{t("you")}</span>}
                      {isQualified && (
                        <span className="shrink-0 text-yellow-500" title={qualifiedNote} aria-label={qualifiedNote} data-testid="world-qualified-tag">
                          <Icon name="trophy" size={14} />
                        </span>
                      )}
                      {club.origin === "new" && (
                        <span className="board-reserve" title={t("newClubHint")}>
                          {t("newClub")}
                        </span>
                      )}
                      <button type="button" className="desk-expand" aria-label={club.name} aria-expanded={open} onClick={() => setExpanded(open ? undefined : row.clubId)}>
                        <Icon name="chevron-down" size={16} />
                      </button>
                    </div>
                    {open && (
                      <div className="desk-stats">
                        <strong>{club.name}</strong>
                        {zone && <span>{tz(zone)}</span>}
                        {note && <span>{noteLabel(note)}</span>}
                        <dl>
                          {details.map((stat) => <div key={stat}><dt>{sim(stat)}</dt><dd>{row[stat]}</dd></div>)}
                            {hasForm && <div><dt>{sim("form")}</dt><dd><FormStrip form={row.form ?? []} /></dd></div>}
                        </dl>
                      </div>
                    )}
                  </td>
                  <td>{row.played}</td>
                  {details.map((stat) => <td key={stat} className="board-detail">{row[stat]}</td>)}
                  <td className="board-diff" data-sign={Math.sign(gd)}>{gd > 0 ? `+${gd}` : gd}</td>
                  {hasForm && <td className="board-recent"><FormStrip form={row.form ?? []} /></td>}
                  <td className="board-total">{row.points}</td>
                  {final && (
                    <td className="world-outcome">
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
        <div className="board-notes">
          {legend.length > 0 && (
            <ul data-testid="world-zone-legend">
              {legend.map((kind) => (
                <li key={kind} className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: zoneHex(kind) }} />
                  {tz(kind)}
                </li>
              ))}
            </ul>
          )}
          {final && used.length > 0 && (
            <ul className="world-outcomes" aria-hidden>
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
  );
}
