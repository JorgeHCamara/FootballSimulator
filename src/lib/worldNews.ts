import { catalogue, lastSeason, type ClubEvent } from "../engine/clubEvents.ts";
import { clubCountry, seasonMoves, worldComplete, type World, type WorldCountry } from "./myWorld.ts";

type Followup = "promoted" | "relegated" | "podium" | "last" | "ongoing";
type Project = { kind: ClubEvent; revival: boolean; year: number; total: number };
export type WorldStory = { club: number; country: WorldCountry; mine: boolean } & (
  { type: "breakthrough" } |
  (Project & ({ type: "start" } | { type: "followup"; reason: Followup }))
);

/** Rebuild a finished season's news from its table and the event journal.
 * Event dates are season numbers (starting at one), not calendar years. */
export function worldNews(world: World, index: number): WorldStory[] {
  const record = world.history[index];
  const events = world.evolution?.events;
  if (!record || !events || world.newsCountries?.length === 0) return [];

  function subject(club: number) {
    const team = world.clubs[club];
    if (!team) return;
    const country = clubCountry(team);
    if (world.newsCountries && !world.newsCountries.includes(country)) return;
    return { club, country, mine: club === world.userClub };
  }

  const stories: WorldStory[] = [];
  const completed = index + 1;
  const next = completed + 1;
  if (!worldComplete(world) || completed < world.history.length) {
    const moves = seasonMoves(world, record);
    for (const entry of events.starts) {
      const [club, start, kind, revival] = entry;
      if (start > next || lastSeason(entry) < next) continue;
      const team = subject(club);
      if (!team) continue;
      const project = { ...team, kind, revival: !!revival, year: next - start + 1, total: catalogue[kind].overall.length };
      if (start === next) {
        stories.push({ ...project, type: "start" });
        continue;
      }
      let reason: Followup | undefined;
      if (moves.some(m => m.up.includes(club))) reason = "promoted";
      else if (moves.some(m => m.down.includes(club))) reason = "relegated";
      else if (record.divisions.some(d => d.rows.slice(0, 3).some(r => r[0] === club))) reason = "podium";
      else if (lastSeason(entry) === next) reason = "last";
      else if (team.mine) reason = "ongoing";
      if (reason) stories.push({ ...project, type: "followup", reason });
    }
  }
  for (const [club, season] of events.breakthroughs ?? []) {
    if (season !== completed) continue;
    const team = subject(club);
    if (team) stories.push({ ...team, type: "breakthrough" });
  }

  const home = clubCountry(world.clubs[world.userClub]!);
  const priority = { start: 3, breakthrough: 2, followup: 1 };
  return stories.sort((a, b) => Number(b.mine) - Number(a.mine) ||
    Number(b.country === home) - Number(a.country === home) ||
    priority[b.type] - priority[a.type] || a.club - b.club);
}
