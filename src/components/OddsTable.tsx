"use client";

import { useState } from "react";
import { Icon } from "./Icon.tsx";
import { TeamBadge } from "./TeamBadge.tsx";
import { IntentLink } from "./IntentLink.tsx";
import type { Team } from "../engine/types.ts";

/** A lower risk of relegation counts as a positive change. Missing comparisons stay blank. */
export function OddsChange({ change, text, relegation }: { change: number; text: string | null; relegation: boolean }) {
  if (!text) return null;
  if (!change) return <span className="odds-even">{text}</span>;
  const good = relegation ? change < 0 : change > 0;
  return (
    <span className={good ? "odds-good" : "odds-bad"}>
      <Icon name={change > 0 ? "trending-up" : "trending-down"} size={12} />
      {text}
    </span>
  );
}

/** Sort by the unrounded probabilities, retaining the report's actual league positions. */
export function OddsTable({ labels, categories, rows }: {
  labels: { position: string; club: string; points: string };
  categories: { name: string; short: string; color: string; relegation: boolean }[];
  rows: {
    position: number;
    points: number;
    team: Team | undefined;
    values: { now: number; label: string; change: number; text: string | null }[];
  }[];
}) {
  const [sort, setSort] = useState({ column: -1, ascending: true });
  const value = (row: typeof rows[number]) => row.values[sort.column]?.now ?? row.position;
  const sorted = [...rows].sort((a, b) => (value(a) - value(b)) * (sort.ascending ? 1 : -1));
  const header = (column: number, name: string, short?: string) => {
    const active = column === sort.column;
    return (
      <th key={column} scope="col" aria-sort={active ? sort.ascending ? "ascending" : "descending" : "none"}>
        <button type="button" onClick={() => setSort({ column, ascending: active ? !sort.ascending : column === -1 })}>
          {short ? (
            <span data-testid="odds-column" title={name}>
              <span className="sm:hidden">{short}</span>
              <span className="hidden sm:inline">{name}</span>
            </span>
          ) : name}
          <Icon name="chevron-down" className={active && sort.ascending ? "rotate-180" : ""} size={13} />
        </button>
      </th>
    );
  };
  return (
    <table className="report-table">
      <thead>
        <tr>
          {header(-1, labels.position)}
          <th scope="col">{labels.club}</th>
          <th scope="col" className="odds-points">{labels.points}</th>
          {categories.map((c, i) => header(i, c.name, c.short))}
        </tr>
      </thead>
      <tbody>
        {sorted.map(({ team, position, points, values }) => {
          const name = <><span className="sm:hidden">{team?.shortName}</span><span className="hidden sm:inline">{team?.name}</span></>;
          return (
            <tr key={position} className="row-line" data-testid="odds-row">
              <td className="standings-place">{position}</td>
              <td className="py-2 pl-1">
                <span className="flex min-w-0 items-center gap-2">
                  {team && <TeamBadge team={team} size={22} />}
                  <span className="truncate font-medium">
                    {team?.page ? <IntentLink href={team.page} className="hover:underline">{name}</IntentLink> : name}
                  </span>
                </span>
              </td>
              <td className="odds-points">{points}</td>
              {values.map((v, i) => (
                <td key={i} className="odds-cell">
                  <span className="report-track" aria-hidden><i style={{ width: `${v.now * 100}%`, background: categories[i]!.color }} /></span>
                  <span className="odds-now">{v.label}</span>
                  <OddsChange change={v.change} text={v.text} relegation={categories[i]!.relegation} />
                </td>
              ))}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
