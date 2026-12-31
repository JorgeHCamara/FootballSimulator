// Server and maintenance scripts only. Never ship the schedule to the browser.
import states from "../data/registry/fixtures2027.json" with { type: "json" };
import continental from "../data/registry/continental2026.json" with { type: "json" };
import schedules from "../data/registry/fixtures2026.json" with { type: "json" };
import type { Fixture } from "../engine/types.ts";

type Schedule = { teamIds?: number[]; games: (string | number)[][] };
const seasons: Record<string, Schedule> = { ...schedules, ...continental, ...states };

export interface PublishedGame {
  id: number;
  homeId: number;
  awayId: number;
  matchday: number;
  date: string; // league-local day in the published URL, never a kickoff estimate
}

export function seasonKeyFor(code: string, year: number, espnOnly?: boolean) {
  // Keep the original storage namespace even when the source changes.
  return espnOnly || Object.hasOwn(states, code + ":" + year) ? code + ":" + year : code + ":espn:" + year;
}

export function schedulesFor(code: string) {
  return Object.entries(seasons).filter(([key]) => key.startsWith(code + ":"));
}

const indexes = new Map<string, ReturnType<typeof indexSchedule>>();
export const pairing = (home: number, away: number) => home + "/" + away;

function indexSchedule({ games, teamIds }: Schedule) {
  const byId = new Map<number, PublishedGame>();
  const byPair = new Map<string, PublishedGame>();
  for (const row of games) {
    const [id, homeId, awayId, matchday, date] = row as [number, number, number, number, string];
    const game = { id, homeId, awayId, matchday, date };
    if (byId.has(id)) throw new Error("Duplicate fixture " + id);
    byId.set(id, game);
    // Only reviewed complete double round robins have a pairing index.
    // E.g. a split league can play the same home leg more than once.
    if (teamIds) {
      const key = pairing(homeId, awayId);
      if (byPair.has(key)) throw new Error("Ambiguous pairing " + key);
      byPair.set(key, game);
    }
  }
  return { byId, byPair, teamIds };
}

export function publishedSchedule(key: string) {
  const schedule = seasons[key];
  if (!schedule) return;
  if (!indexes.has(key)) indexes.set(key, indexSchedule(schedule));
  return indexes.get(key)!;
}

/** A reschedule must not renumber neighbouring games or change their odds reports. */
export function restoreMatchdays(key: string, fixtures: Fixture[]): Fixture[] {
  const schedule = publishedSchedule(key);
  if (!schedule) return fixtures;
  const seen = new Set<number>();
  for (const game of fixtures) {
    const known = schedule.byId.get(game.id);
    if (seen.has(game.id) || (known && (known.homeId !== game.homeId || known.awayId !== game.awayId)))
      throw new Error(key + ": conflicting fixture " + game.id);
    seen.add(game.id);
    if (known) game.matchday = known.matchday;
    else if (schedule.teamIds) throw new Error(key + ": review new ESPN event " + game.id);
  }
  if (schedule.teamIds && seen.size !== schedule.byId.size) throw new Error(key + ": incomplete regular season");
  return fixtures;
}
