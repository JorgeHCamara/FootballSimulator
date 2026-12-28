import { useTranslations } from "next-intl";
import type { Fixture, ResultMap } from "../engine/types.ts";

/** Incomplete split fixtures can already have slots before we know which teams play. */
export function seasonProgress(fixtures: readonly Fixture[], slots: readonly Fixture[], results: ResultMap) {
  let done = 0;
  const rounds = new Map<number, { played: number; total: number }>();
  for (const fixture of [...fixtures, ...slots]) {
    const round = rounds.get(fixture.matchday) ?? { played: 0, total: 0 };
    round.total++;
    if (results[fixture.id]) {
      done++;
      round.played++;
    }
    rounds.set(fixture.matchday, round);
  }
  const matchdays: Record<number, number> = {};
  for (const [day, { played, total }] of rounds) matchdays[day] = played / total;
  return { done, total: fixtures.length + slots.length, matchdays };
}

export function SeasonProgress({ label, done, total, knockout }: {
  label: string;
  done: number;
  total: number;
  knockout?: boolean;
}) {
  const t = useTranslations("Simulator");
  if (!total) return null;
  const percent = Math.floor(100 * done / total);
  return (
    <div className="season-meter" data-testid="season-progress">
      <span>{label}</span>
      <strong>{percent}<small>%</small></strong>
      <div className="season-track" aria-hidden="true">
        <div style={{ transform: `scaleX(${done / total})` }} />
      </div>
      <span aria-live="polite" aria-atomic="true">{t(knockout ? "completedTies" : "scoredGames", { done, total })}</span>
    </div>
  );
}
