"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import type { Team } from "../engine/types.ts";
import type { FixtureOpponent } from "./ClubFixtureRows.tsx";
import { IntentLink } from "./IntentLink.tsx";
import { TeamBadge } from "./TeamBadge.tsx";

/**
 * A key game: [game id, date, its preview page or "" (the next game only), the preview link's rel or "", home 1 /
 * away 0, opponent's index in `opponents`, win, draw and loss (as shown), their bars' widths, the odds' spoken label,
 * the opponent's place ("5th in the table")].
 */
export type KeyGameRow = readonly [number, string, string, string, 0 | 1, number, string, string, string, string, string, string, string, string];

/**
 * The overview's key games (issue #254): Next up, Toughest and Must-win behind a row of pressed buttons, a row per
 * game drawn here from its text and numbers (as ClubFixtureRows does: the RSC data carries no markup). Every list is
 * in the HTML, the others hidden by a class; without JavaScript the page's <noscript> rule shows them all.
 */
export function ClubKeyGames({ label, groups, opponents }: { label: string; groups: readonly { label: string; note: string; testId: string; rows: readonly KeyGameRow[] }[]; opponents: readonly FixtureOpponent[] }) {
  const t = useTranslations("ClubUi");
  const [on, setOn] = useState(0);
  return (
    <>
      <div className="seg" role="group" aria-label={label}>
        {groups.map((g, i) => (
          <button key={g.testId} type="button" aria-pressed={on === i} onClick={() => setOn(i)}>
            {g.label}
          </button>
        ))}
      </div>
      {groups.map((g, i) => (
        <section key={g.testId} data-testid={g.testId} aria-label={g.label} className={on === i ? "mt-2" : "mt-2 ctab-off"}>
          <p className="sub">{g.note}</p>
          <ul className="kg">
            {g.rows.map(([id, date, href, rel, home, opponentIndex, win, draw, loss, winWidth, drawWidth, lossWidth, oddsLabel, place]) => {
              const other = opponents[opponentIndex];
              const name = other && (
                <>
                  <TeamBadge team={other as Team} size={20} />
                  <span className="truncate font-medium">{other.shortName}</span>
                </>
              );
              return (
                <li key={id}>
                  <span className={home ? "venue-home" : "venue-away"} title={home ? t("home") : t("away")}>
                    <span aria-hidden>{home ? t("homeShort") : t("awayShort")}</span>
                    <span className="sr-only">{home ? t("home") : t("away")}</span>
                  </span>
                  <div className="min-w-0 flex-1">
                    {other?.page ? (
                      <IntentLink href={other.page} className="opp-link">
                        {name}
                      </IntentLink>
                    ) : (
                      <span className="flex min-w-0 items-center gap-2">{name}</span>
                    )}
                    <p className="sub">
                      {date} · {place}
                      {href && (
                        <>
                          {" · "}
                          <IntentLink href={href} rel={rel || undefined} className="pv lnk">
                            {t("preview")}
                          </IntentLink>
                        </>
                      )}
                    </p>
                  </div>
                  <div className="fx-odds" role="img" aria-label={oddsLabel}>
                    <div className="fx-nums">
                      <span className="fx-win">{win}</span>
                      <span className="fx-d">{draw}</span>
                      <span className="fx-loss">{loss}</span>
                    </div>
                    <div className="odds-track">
                      <span className="bg-pitch-600" style={{ width: winWidth }} />
                      <span className="bg-zinc-400" style={{ width: drawWidth }} />
                      <span className="bg-red-500" style={{ width: lossWidth }} />
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </>
  );
}
