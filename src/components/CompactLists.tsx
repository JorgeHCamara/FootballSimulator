"use client";

import { TeamBadge } from "./TeamBadge.tsx";

/*
 * Small lists of the home page drawn from compact data: a server component's
 * markup is sent twice (as HTML and again as RSC data, every element with its
 * classes), a client component's only once, plus its data.
 */

/** A biggest-movers row: [club id, short name, code, crest or "", "Champions League 28% → 47%", "+19", good news?, the chip's title]. */
export type MoverRowData = readonly [id: number, name: string, tla: string, crest: string, line: string, delta: string, good: boolean, title: string];

export function MoverList({ rows }: { rows: readonly MoverRowData[] }) {
  return (
    <ul>
      {rows.map(([id, name, tla, crest, line, delta, good, title]) => (
        <li key={id} className="mover" data-testid="mover-row">
          <TeamBadge team={{ id, name, shortName: name, tla, ...(crest ? { crest } : {}) }} size={22} />
          <span className="min-w-0 flex-1">
            <b>{name}</b>
            <span>{line}</span>
          </span>
          <span className={good ? "mover-chip mover-up" : "mover-chip mover-down"} title={title} data-good={good}>
            {delta}
          </span>
        </li>
      ))}
    </ul>
  );
}
