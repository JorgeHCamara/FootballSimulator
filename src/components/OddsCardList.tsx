"use client";

import { useRef } from "react";
import type { FlagCode } from "../config/leagues.ts";
import { IntentLink } from "./IntentLink.tsx";
import { TeamBadge } from "./TeamBadge.tsx";
import { useNear } from "./useNear.ts";

/** A card: [its report's address, league, flag, "Matchday 12 · 29 Nov", leader [id, name, code, crest] or null, race, chance shown, bar width]. */
export type OddsCardData = readonly [href: string, league: string, flag: FlagCode, round: string, leader: readonly [number, string, string, string] | null, race: string, pct: string, width: number];

/** Phones show four cards (two by two), then "All reports". */
const PHONE_CARDS = 4;

/**
 * "Latest odds across the world"'s cards, from a compact list, drawn once the
 * section is near the screen (its grid keeps their height until then).
 */
export function OddsCardList({ cards, sprite }: { cards: readonly OddsCardData[]; sprite: string }) {
  const ref = useRef<HTMLUListElement>(null);
  const near = useNear(ref);
  return (
    <ul ref={ref} className={near ? "odds-grid" : "odds-grid odds-grid-pending"}>
      {near &&
        cards.map(([href, league, flag, round, leader, race, pct, width], i) => (
          <li key={href} className={i >= PHONE_CARDS ? "max-md:hidden" : undefined}>
            <IntentLink href={href} className="odds-card" data-testid="odds-card">
              <span className="odds-card-league">
                <svg viewBox="0 0 30 20" width={20} height={14} preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false" className="sflag">
                  <use href={`${sprite}#${flag}`} />
                </svg>
                <span className="truncate">{league}</span>
              </span>
              <span className="odds-card-round">{round}</span>
              <span className="odds-card-leader">
                {leader && <TeamBadge team={{ id: leader[0], name: leader[1], shortName: leader[1], tla: leader[2], ...(leader[3] ? { crest: leader[3] } : {}) }} size={26} />}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] leading-tight">{leader?.[1]}</span>
                  <small>{race}</small>
                </span>
                <b className="odds-card-pct">{pct}</b>
              </span>
              <span className="odds-card-track" aria-hidden>
                <span style={{ width: `${width}%` }} />
              </span>
            </IntentLink>
          </li>
        ))}
    </ul>
  );
}
