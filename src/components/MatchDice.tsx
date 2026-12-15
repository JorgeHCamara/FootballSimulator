"use client";

import { useState } from "react";
import { sampleLikelyScore, type ExpectedGoals } from "../engine/match.ts";
import { createRng, randomSeed } from "../engine/rng.ts";
import type { Score } from "../engine/types.ts";
import { Icon } from "./Icon.tsx";

interface Props {
  xg: ExpectedGoals;
  rho: number;
  home: string;
  away: string;
  labels: { button: string; again: string; result: string; title: string; note: string; reset: string };
}

/**
 * The simulator's dice for one game: a likely roll (one of the likeliest
 * scores, the likeliest most often); rolling again gives another one.
 */
export function MatchDice({ xg, rho, home, away, labels }: Props) {
  const [score, setScore] = useState<Score | null>(null);
  const [rolls, setRolls] = useState(0);
  const roll = () => {
    setScore((current) => sampleLikelyScore(xg, createRng(randomSeed()), rho, current ?? undefined));
    setRolls((n) => n + 1);
  };
  const outcome = score && (score.home === score.away ? "draw" : score.home > score.away ? "home" : "away");
  return (
    <div className="match-roll" data-roll={outcome ?? undefined}>
      <div aria-live="polite" data-testid="match-dice-result" data-rolls={rolls}>
        {score && (
          <span key={rolls}>
            <small>{labels.title}</small>
            <strong aria-label={labels.result.replace("{score}", `${home} ${score.home}–${score.away} ${away}`)}>
              {score.home}–{score.away}
            </strong>
          </span>
        )}
      </div>
      <div className="roll-actions">
        <button type="button" className="football-cta" onClick={roll} title={labels.note} data-testid="match-dice">
          <Icon name="dices" size={18} />
          {score ? labels.again : labels.button}
        </button>
        {score && (
          <button type="button" onClick={() => setScore(null)} aria-label={labels.reset} title={labels.reset}>
            <Icon name="rotate-ccw" size={16} />
          </button>
        )}
      </div>
    </div>
  );
}
