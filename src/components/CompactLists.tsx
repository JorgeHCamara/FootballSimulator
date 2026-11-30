"use client";

import type { FlagCode } from "../config/leagues.ts";
import { IntentLink } from "./IntentLink.tsx";
import { TeamBadge } from "./TeamBadge.tsx";

/*
 * Small lists of the home page drawn from compact data: a server component's
 * markup is sent twice (as HTML and again as RSC data, every element with its
 * classes), a client component's only once, plus its data.
 */

/** The competition chips under the header: [slug, name, flag]. */
export function ChipList({ chips, sprite, all }: { chips: readonly (readonly [string, string, FlagCode])[]; sprite: string; all: { href: string; label: string } }) {
  return (
    <ul className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-3 pt-2.5" data-testid="home-chips">
      {chips.map(([slug, name, flag]) => (
        <li key={slug} className="shrink-0">
          <IntentLink href={`/${slug}`} className="chip">
            <svg viewBox="0 0 30 20" width={20} height={14} preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false" className="sflag">
              <use href={`${sprite}#${flag}`} />
            </svg>
            {name}
          </IntentLink>
        </li>
      ))}
      <li className="shrink-0">
        <a href={all.href} className="chip chip-all">
          {all.label}
        </a>
      </li>
    </ul>
  );
}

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
