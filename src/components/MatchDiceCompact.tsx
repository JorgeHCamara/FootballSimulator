"use client";

import { useState } from "react";
import type { ExpectedGoals } from "../engine/match.ts";
import type { Score, Team } from "../engine/types.ts";
import { Icon } from "./Icon.tsx";
import { TeamBadge } from "./TeamBadge.tsx";

type Club = Pick<Team, "id" | "name" | "shortName" | "tla" | "crest">;

interface Props {
  xg: ExpectedGoals;
  rho: number;
  home: Club;
  away: Club;
  labels: { button: string; again: string; result: string };
}

/**
 * A game's two clubs with the simulator's dice beside them, in a row of the
 * home page's "Next up": a roll shows one likely score next to the clubs (one
 * of the likeliest, the likeliest most often, as MatchDice and the league
 * page's dice pick it), never a percentage. The engine loads on the first
 * roll. Two grid cells (the clubs, the button): the row places them.
 */
export function MatchDiceCompact({ xg, rho, home, away, labels }: Props) {
  const [score, setScore] = useState<Score | null>(null);
  const [busy, setBusy] = useState(false);
  const roll = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const [{ sampleLikelyScore }, { createRng, randomSeed }] = await Promise.all([import("../engine/match.ts"), import("../engine/rng.ts")]);
      setScore((current) => sampleLikelyScore(xg, createRng(randomSeed()), rho, current ?? undefined));
    } finally {
      setBusy(false);
    }
  };
  const scoreText = score ? `${score.home}–${score.away}` : "";
  return (
    <>
      <div className="min-w-0 space-y-1 [grid-area:teams]">
        {[home, away].map((club, i) => (
          <p key={club.id} className="flex min-w-0 items-center gap-2.5 font-semibold text-slate-900 dark:text-zinc-100">
            <TeamBadge team={club} size={22} />
            <span className="min-w-0 truncate">{club.name}</span>
            <span className="ml-auto min-w-5 text-center text-base font-extrabold tabular-nums text-pitch-600 dark:text-green-400" aria-hidden data-testid="dice-score">
              {score ? (i === 0 ? score.home : score.away) : ""}
            </span>
          </p>
        ))}
        <p className="sr-only" aria-live="polite">
          {score ? labels.result.replace("{score}", scoreText) : ""}
        </p>
      </div>
      <button
        type="button"
        onClick={roll}
        className="flex h-10 items-center justify-center gap-2 self-center whitespace-nowrap rounded-[10px] border border-slate-300 bg-white px-3 text-[13px] font-bold text-slate-900 transition hover:border-pitch-500 hover:text-pitch-800 [grid-area:dice] md:text-[13.5px] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:border-pitch-500"
        data-testid="match-dice"
        data-score={scoreText || undefined}
      >
        <Icon name="dices" size={18} />
        {score ? labels.again : labels.button}
      </button>
    </>
  );
}
