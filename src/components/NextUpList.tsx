"use client";

import { IntentLink } from "./IntentLink.tsx";
import { LocalKickoff } from "./LocalKickoff.tsx";
import { MatchDiceCompact } from "./MatchDiceCompact.tsx";

/** A club as the list carries it: [id, name, code, crest address or ""]. */
export type NextUpClub = readonly [id: number, name: string, tla: string, crest: string];

/**
 * A game, compact: [id, its match page or "", kick-off (ISO), the server's day and time,
 * home, away, expected goals (home, away), the three chances shown, their bars' widths, the link's label].
 */
export type NextUpGame = readonly [
  id: number,
  href: string,
  iso: string,
  initial: { day: string; time: string },
  home: NextUpClub,
  away: NextUpClub,
  xg: readonly [number, number],
  pct: readonly [string, string, string],
  widths: readonly [number, number, number],
  aria: string,
];

export interface NextUpLabels {
  home: string;
  draw: string;
  away: string;
  dice: { button: string; again: string; result: string };
  yourTime: string;
}

/** Phones show the first three games (then "All match previews"); wider screens all five. */
const PHONE_GAMES = 3;

const team = ([id, name, tla, crest]: NextUpClub) => ({ id, name, shortName: name, tla, ...(crest ? { crest } : {}) });

/**
 * "Next up"'s games, drawn from a compact list (a server component's rows are
 * sent twice, as HTML and as RSC data): each with its kick-off, both clubs and
 * the dice (MatchDiceCompact), and its home, draw and away chances, linked to
 * its match page.
 */
export function NextUpList({ games, rho, locale, timeZone, labels }: { games: readonly NextUpGame[]; rho: number; locale: string; timeZone: string; labels: NextUpLabels }) {
  return (
    <ol>
      {games.map(([id, href, iso, initial, home, away, xg, pct, widths, aria], i) => {
        const bar = (
          <span className="block" data-testid="next-up-odds">
            <span className="nu-odds-labels">
              <span>
                {labels.home} <b>{pct[0]}</b>
              </span>
              <span>
                {labels.draw} <b>{pct[1]}</b>
              </span>
              <span>
                {labels.away} <b>{pct[2]}</b>
              </span>
            </span>
            <span className="nu-bar" aria-hidden>
              <span style={{ width: `${widths[0]}%` }} />
              <span style={{ width: `${widths[1]}%` }} />
              <span style={{ width: `${widths[2]}%` }} />
            </span>
          </span>
        );
        return (
          <li key={id} className={i >= PHONE_GAMES ? "nu-row max-md:hidden" : "nu-row"} data-testid="next-up-game">
            <div className="nu-when">
              <LocalKickoff iso={iso} locale={locale} timeZone={timeZone} yourTime={labels.yourTime} compact initial={initial} />
            </div>
            <MatchDiceCompact xg={{ home: xg[0], away: xg[1] }} rho={rho} home={team(home)} away={team(away)} labels={labels.dice} />
            <div className="nu-odds">
              {href ? (
                <IntentLink href={href} className="block rounded-md" aria-label={aria}>
                  {bar}
                </IntentLink>
              ) : (
                bar
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
