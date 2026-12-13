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
  // The league page's race cards (issue #257 mockup): a line a club, its bar under it.
  if (compact)
    return (
      <ol className="space-y-2.5" data-testid="chance-race">
        {rows.map(([team, href, standing, width, chance, own]) => (
          <li key={team.id} data-testid="chance-row" data-team={team.slug} aria-current={own ? "true" : undefined}>
            <div className="mb-1 flex items-center justify-between gap-2 text-xs">
              <span className="flex min-w-0 items-center gap-1.5 font-bold text-zinc-900 dark:text-white">
                <TeamBadge team={team as Team} size={16} />
                <span className="min-w-0 truncate">
                  {href ? <IntentLink href={href} rel={rel} className="hover:underline">{team.name}</IntentLink> : team.name}{" "}
                  <span className="font-normal text-zinc-400">({standing})</span>
                </span>
              </span>
              <span className="shrink-0 font-extrabold tabular-nums">{chance}</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
              <div className="h-full rounded-full" style={{ width, background: color }} />
            </div>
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
