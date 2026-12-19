// Treat both the published season and editorial corrections as untrusted input.
import { seasonsOf, type LeagueConfig } from "../config/leagues.ts";
import type { Fixture, Score } from "../engine/types.ts";
import { rosterTeams } from "./clubRegistry.ts";
import { publishedSchedule, seasonKeyFor } from "./fixtureRegistry.ts";
import type { LeagueData } from "./leagueData.ts";

export interface StoredSeason {
  data: LeagueData;
  // Preserve the engine's contract. A live or suspended match has no final score.
  states: Record<number, "live" | "off">;
}

type Row = Record<string, unknown>;
function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error("Invalid stored season: " + message);
}

function object(value: unknown, label: string, fields?: string[]): Row {
  check(value && typeof value === "object" && !Array.isArray(value), label);
  if (fields) for (const key of Object.keys(value)) check(fields.includes(key), label + " unknown field " + key);
  return value as Row;
}

function document(value: unknown, code: string, year: number, label: string) {
  const row = object(value, label, ["version", "code", "year", "fixtures", "deductions", "groups"]);
  check(row.version === 1 && row.code === code && row.year === year, label + " identity " + code + " " + year);
  check(Array.isArray(row.fixtures), label + " fixtures");
  const games = new Map<number, Row>();
  for (const item of row.fixtures) {
    const game = object(item, label + " fixture", ["id", "utcDate", "status", "score", "venue"]);
    const id = game.id;
    check(typeof id === "number" && Number.isSafeInteger(id) && id > 0 && !games.has(id), label + " duplicate or invalid ID " + id);
    check(Object.keys(game).length > 1, label + " empty fixture " + id);
    games.set(id, game);
  }
  return { games, deductions: object(row.deductions, label + " deductions"), groups: row.groups };
}

function goals(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= 99;
}

function readGame(row: Row, year: number, split: boolean) {
  const { id, utcDate, status, venue } = row;
  check(typeof utcDate === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{3})?)?Z$/.test(utcDate)
    && Number.isFinite(Date.parse(utcDate)) && new Date(utcDate).toISOString().startsWith(utcDate.slice(0, -1)), "UTC kickoff " + id);
  const start = Date.UTC(year, split ? 5 : 0, 1);
  check(Date.parse(utcDate) >= start && Date.parse(utcDate) < Date.UTC(year + 1, split ? 7 : 2, 1), "kickoff outside season " + id);
  check(venue === undefined || (typeof venue === "string" && venue.trim() && venue.length <= 250), "venue " + id);
  check(status === "finished" || status === "awarded" || status === "scheduled" || status === "live" ||
    status === "postponed" || status === "suspended", "status " + id);
  let result: Score | null = null;
  if (status === "finished" || status === "awarded") {
    const score = object(row.score, "missing score " + id, ["home", "away"]);
    check(goals(score.home) && goals(score.away), "invalid score " + id);
    result = { home: score.home, away: score.away };
  } else check(row.score === undefined, "unfinished fixture with a score " + id);
  return { utcDate, status, venue, result };
}

function groupsOf(league: LeagueConfig, value: unknown, clubs: Set<number>): LeagueData["groups"] {
  if (value === undefined && (!league.groups || league.groupsOptional)) return;
  check(league.groups && Array.isArray(value) && value.length === league.groups.length, "group count");
  const assigned = new Set<number>();
  const groups = league.groups.map(({ id }, i) => {
    const group = object(value[i], "group", ["id", "teamIds"]);
    check(group.id === id && Array.isArray(group.teamIds) && group.teamIds.length > 0, "group " + id);
    const teamIds = group.teamIds.map((team: unknown) => {
      check(typeof team === "number" && clubs.has(team) && !assigned.has(team), "group membership " + team);
      assigned.add(team);
      return team;
    });
    return { id, teamIds };
  });
  check(assigned.size === clubs.size, "incomplete groups");
  return groups;
}

export function parseStoredSeason(league: LeagueConfig, year: number, raw: unknown, overrides: unknown): StoredSeason {
  const { code } = league;
  const seasonKey = seasonKeyFor(code, year, league.espnOnly);
  const schedule = publishedSchedule(seasonKey);
  check(schedule, "unregistered schedule " + seasonKey);
  const roster = rosterTeams(code, year);
  const clubs = new Map(roster.map(t => [t.id, t]));
  const teams = schedule.teamIds?.map(id => {
    const team = clubs.get(id);
    check(team, "unregistered club " + id);
    return team;
  }) ?? roster;
  check(teams.length === league.teams && teams.length === clubs.size, "inconsistent roster");
  const base = document(raw, code, year, "season");
  const patches = document(overrides, code, year, "overrides");
  for (const file of [base, patches]) {
    for (const id of file.games.keys()) check(schedule.byId.has(id), "unregistered fixture " + id);
  }
  check(base.games.size === schedule.byId.size, "incomplete schedule " + seasonKey);

  const deductions: Record<number, number> = {};
  for (const file of [base, patches]) {
    for (const [id, points] of Object.entries(file.deductions)) {
      check(String(Number(id)) === id && clubs.has(Number(id)) && typeof points === "number" &&
        Number.isSafeInteger(points) && points >= 0, "deduction for " + id);
      if (points === 0) delete deductions[Number(id)];
      else deductions[Number(id)] = points;
    }
  }
  const ids = new Set(clubs.keys());
  let groups = groupsOf(league, base.groups, ids);
  if (patches.groups !== undefined) groups = groupsOf(league, patches.groups, ids);

  const fixtures: Fixture[] = [];
  const venues: Record<number, string> = {};
  const states: StoredSeason["states"] = {};
  const split = seasonsOf(league) === "split";
  for (const { id, matchday, homeId, awayId } of schedule.byId.values()) {
    check(clubs.has(homeId) && clubs.has(awayId) && homeId !== awayId, "participants " + id);
    const original = base.games.get(id)!;
    let game = readGame(original, year, split);
    const patch = patches.games.get(id);
    if (patch) {
      const merged = { ...original, ...patch };
      // Reopening a game invalidates the imported final score on every read.
      if (patch.status && patch.status !== "finished" && patch.status !== "awarded" && !("score" in patch))
        delete merged.score;
      game = readGame(merged, year, split);
    }
    if (game.venue) venues[id] = game.venue;
    if (game.status === "live") states[id] = "live";
    if (game.status === "postponed" || game.status === "suspended") states[id] = "off";
    fixtures.push({ id, matchday, homeId, awayId, utcDate: game.utcDate, result: game.result });
  }
  fixtures.sort((a, b) => Date.parse(a.utcDate) - Date.parse(b.utcDate) || a.id - b.id);
  const data: LeagueData = {
    teams, fixtures, venues, seasonKey, seasonYear: year, source: "live", provider: "first-party",
    season: split ? year + "/" + String(year + 1).slice(2) : String(year),
    ...(groups ? { groups } : {}),
    ...(Object.keys(deductions).length ? { deductions } : {}),
  };
  return { data, states };
}
