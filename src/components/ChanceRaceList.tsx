"use client";

import type { Team } from "../engine/types.ts";
import { IntentLink } from "./IntentLink.tsx";
import { TeamBadge } from "./TeamBadge.tsx";

/** A race's club, as its row needs it: [club, its chance page or "" (none, or the page's own club), "3rd · 24 pts", bar width, chance as shown, the page's own club 1 / else 0, its place in the race]. */
export type ChanceRaceRow = readonly [Pick<Team, "id" | "name" | "tla"> & { slug?: string; crest?: string }, string, string, string, string, 0 | 1, number];

/**
 * The rows of a chance page's race (ChanceRace), the same markup it drew as
 * server components, from each row's text alone: a server component's output
 * is sent twice (HTML, and RSC data element by element), a client component's
 * props only once more.
 */
export function ChanceRaceList({ rows, color, compact = false, rel }: { rows: readonly ChanceRaceRow[]; color: string; compact?: boolean; /** The rows' links' rel: "nofollow" for noindex chance pages. */ rel?: "nofollow" }) {
  if (compact)
    return (
      <ol className="race-podium" data-testid="chance-race">
        {rows.map(([team, href, standing, width, chance, own], i) => (
          <li key={team.id} data-testid="chance-row" data-team={team.slug} aria-current={own ? "true" : undefined}>
            <TeamBadge team={team as Team} size={i === 0 ? 44 : 24} />
            <div>
              {href ? <IntentLink href={href} rel={rel}>{team.name}</IntentLink> : team.name}
              <small>{standing}</small>
            </div>
            <span className="tabular-nums font-extrabold">
              {i === 0 && <i aria-hidden style={{ backgroundImage: `conic-gradient(var(--race) ${width}, var(--inset) 0)` }} />}
              {chance}
            </span>
          </li>
        ))}
      </ol>
    );
  return (
    // Short classes (src/app/globals.css: .race), the same look: this markup repeats for every club of every race.
    <ol className="race" data-testid="chance-race">
      {rows.map(([team, href, standing, width, chance, own, place]) => (
        <li key={team.id} data-testid="chance-row" data-team={team.slug} aria-current={own ? "true" : undefined}>
          <span className="race-n">{place}</span>
          <TeamBadge team={team as Team} size={24} />
          <span className="race-c">
            {href ? <IntentLink href={href} rel={rel}>{team.name}</IntentLink> : <span>{team.name}</span>}
            <span className="race-s">{standing}</span>
          </span>
          <span className="race-v">
            <span className="race-t">
              <span style={{ width, background: color }} />
            </span>
            <span className="w-full text-right text-base font-extrabold tabular-nums sm:w-14">{chance}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}
