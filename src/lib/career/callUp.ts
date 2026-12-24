import type { SeasonRecord } from "./game.ts";
import type { TournamentRecord } from "./tournaments.ts";

type Season = Pick<SeasonRecord, "age" | "international" | "tournament">;

/** Only milestones interrupt the recap. Routine caps still count towards the next return. */
export function callUp(years: readonly Season[], pending?: Pick<TournamentRecord, "cup" | "year">) {
  const current = years.at(-1);
  if (!current?.international?.apps) return;
  const previous = years.slice(0, -1);
  const last = previous.reverse().find(year => year.international?.apps);
  const missed = last ? current.age - last.age - 1 : 0;
  // A tournament record also exists when the country failed to qualify.
  const finals = pending ?? (current.tournament?.apps ? current.tournament : undefined);
  const returning = missed >= 2;
  if (last && !returning && !finals) return;
  const firstWorld = finals?.cup === "world" && !previous.some(year =>
    year.tournament?.cup === "world" && year.tournament.apps > 0);
  const kind = finals?.cup === "world" ? "world" : finals ? "continental"
    : returning ? "return" : "debut";
  return { kind, debut: !last, returning, missed, firstWorld, cup: finals?.cup, year: finals?.year };
}
