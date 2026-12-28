// Treat both the published season and editorial corrections as untrusted input.
import type { LeagueConfig } from "../config/leagues.ts";
import type { Fixture, Score, Team } from "../engine/types.ts";
import type { ClientLeague } from "./clientConfig.ts";
import { buildBracket } from "../engine/playoffs.ts";
import { computeStandings } from "../engine/standings.ts";
import type { seasonLayout, DrawRegistration, Slot } from "./seasonLayout.ts";
import type { LeagueData, Tournament } from "./leagueData.ts";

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

export function splitDraw(raw: unknown, allowed = true) {
  const row = object(raw, "season");
  if ("draw" in row) check(allowed && Array.isArray(row.draw), "unexpected draw");
  return row as Row & { draw?: DrawRegistration[] };
}

function document(value: unknown, code: string, year: number, label: string) {
  const row = object(value, label, ["version", "code", "year", "fixtures", "deductions", "groups"]);
  check(row.version === 1 && row.code === code && row.year === year, label + " identity " + code + " " + year);
  check(Array.isArray(row.fixtures), label + " fixtures");
  const games = new Map<number, Row>();
  for (const item of row.fixtures) {
    const game = object(item, label + " fixture", ["id", "utcDate", "kickoffTbd", "status", "score", "penalties", "venue"]);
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

export function readGame(row: Row, year: number, split: boolean, playoff: boolean) {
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
  let penalties: Score | undefined;
  if (row.penalties !== undefined) {
    const shootout = object(row.penalties, "penalties " + id, ["home", "away"]);
    check(playoff && result && goals(shootout.home) && goals(shootout.away) &&
      shootout.home !== shootout.away, "invalid penalties " + id);
    penalties = { home: shootout.home, away: shootout.away };
  }
  check(row.kickoffTbd === undefined || (row.kickoffTbd === true && status === "scheduled"), "provisional kickoff " + id);
  return { utcDate, status, venue, result, penalties, kickoffTbd: row.kickoffTbd };
}

function groupsOf(league: Pick<LeagueConfig, "groups" | "groupsOptional">, value: unknown, clubs: Set<number>): LeagueData["groups"] {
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

export function reviewedFacts(code: string, year: number, raw: unknown, overrides: unknown, byId: ReadonlyMap<number, Slot>, split: boolean) {
  const base = document(raw, code, year, "season");
  const patches = document(overrides, code, year, "overrides");
  for (const file of [base, patches]) {
    for (const id of file.games.keys()) check(byId.has(id), "unregistered fixture " + id);
  }
  check(base.games.size === byId.size, "incomplete schedule " + code);

  function gameFor(id: number, playoff: boolean) {
    const original = base.games.get(id)!;
    let game = readGame(original, year, split, playoff);
    const patch = patches.games.get(id);
    if (patch) {
      const merged = { ...original, ...patch };
      if (patch.utcDate && !patch.kickoffTbd) delete merged.kickoffTbd;
      // Reopening a game invalidates the imported final score on every read.
      if (patch.status && patch.status !== "finished" && patch.status !== "awarded" && !("score" in patch))
        delete merged.score;
      if ((!merged.score && !("penalties" in patch)) || patch.penalties === null) delete merged.penalties;
      game = readGame(merged, year, split, playoff);
    }
    return game;
  }
  return { base, patches, gameFor };
}

// Both readers validate the same facts. Only the server needs the full fixture and club registries.
type Layout = ReturnType<typeof seasonLayout>;
type Table = Omit<Layout["tables"][number], "games"> & { games: Slot[] };

export function parseSeasonFacts(
  league: ClientLeague, year: number, facts: unknown, overrides: unknown, draw: DrawRegistration[],
  { meta, tables, byId }: Pick<Layout, "meta" | "byId"> & { tables: Table[] }, roster: Team[], split: boolean,
  validateOtherDraw?: (data: LeagueData) => void,
): StoredSeason {
  const { code } = league;
  const current = tables[0]!;
  const clubs = new Map(roster.map(t => [t.id, t]));
  const teams = (meta.teamIds ?? current.teamIds)?.map(id => {
    const team = clubs.get(id);
    check(team, "unregistered club " + id);
    return team;
  }) ?? roster;
  check(teams.length === clubs.size && new Set(teams.map(t => t.id)).size === clubs.size, "inconsistent roster");
  // Sudamericana knockout entrants from Libertadores have no group place.
  const tableIds = new Set(current.games.flatMap(g => [g.homeId, g.awayId]));
  const ids = league.continental ? tableIds : new Set(clubs.keys());
  check(ids.size === league.teams && teams.every(t => ids.has(t.id) ||
    current.playoffs.some(g => g.homeId === t.id || g.awayId === t.id)), "inconsistent table roster");
  const { base, patches, gameFor } = reviewedFacts(code, year, facts, overrides, byId, split);
  const deductions: Record<number, number> = {};
  for (const file of [base, patches]) {
    for (const [id, points] of Object.entries(file.deductions)) {
      check(String(Number(id)) === id && ids.has(Number(id)) && typeof points === "number" &&
        Number.isSafeInteger(points) && points >= 0, "deduction for " + id);
      if (points === 0) delete deductions[Number(id)];
      else deductions[Number(id)] = points;
    }
  }
  let groups = groupsOf(league, base.groups, ids);
  if (patches.groups !== undefined) groups = groupsOf(league, patches.groups, ids);

  const venues: Record<number, string> = {};
  const states: StoredSeason["states"] = {};
  const games = (slots: Slot[], playoff = false): Fixture[] => slots.map(({ id, matchday, homeId, awayId }) => {
    check(clubs.has(homeId) && clubs.has(awayId) && homeId !== awayId, "participants " + id);
    const game = gameFor(id, playoff);
    if (game.venue) venues[id] = game.venue;
    if (game.status === "live") states[id] = "live";
    if (game.status === "postponed" || game.status === "suspended") states[id] = "off";
    return { id, matchday, homeId, awayId, utcDate: game.utcDate, result: game.result,
      ...(game.kickoffTbd ? { kickoffTbd: true as const } : {}),
      ...(game.penalties ? { penalties: game.penalties } : {}) };
  }).sort((a, b) => Date.parse(a.utcDate) - Date.parse(b.utcDate) || a.id - b.id);

  const tournaments: Tournament[] = tables.map(({ stage, games: slots, playoffs, seasonKey, season }) => {
    const id = stage?.table ?? "";
    const ownGroups = groupsOf({ groups: stage?.groups }, meta.tournamentGroups?.[id], ids);
    return {
      id, name: stage?.name ?? id, seasonKey, season, fixtures: games(slots),
      ...(playoffs.length ? { postseason: games(playoffs, true) } : {}),
      ...(ownGroups ? { groups: ownGroups } : {}),
    };
  });
  const { fixtures, postseason, seasonKey, season } = tournaments[0]!;
  const data: LeagueData = {
    teams, fixtures, venues, seasonKey, seasonYear: year, source: "live", provider: "first-party", season,
    ...(postseason ? { postseason } : {}),
    ...(tournaments.length > 1 ? { tournaments } : {}),
    ...(meta.firstPhaseIds ? { firstPhaseIds: [...meta.firstPhaseIds] } : {}),
    ...(groups ? { groups } : {}),
    ...(Object.keys(deductions).length ? { deductions } : {}),
  };
  if (draw.length) {
    if (league.estadual) validateStateDraw(league, data, draw);
    else {
      check(validateOtherDraw, "unsupported draw");
      validateOtherDraw(data);
    }
  }
  return { data, states };
}

// A parallel trophy or relegation tie must never become a title fixture.
// Use exactly the same seeding and progression logic as the simulator.
function validateStateDraw(league: ClientLeague, data: LeagueData, draw: DrawRegistration[]) {
  check(data.fixtures.every(f => f.result), "unfinished state table");
  const config = league.playoff!;
  const results = Object.fromEntries(data.fixtures.map(f => [f.id, f.result!]));
  const rows = computeStandings(data.teams, data.fixtures, results,
    { tiebreakers: league.tiebreakers, deductions: data.deductions });
  const groups = data.groups?.map(group => rows.filter(row => group.teamIds.includes(row.teamId))
    .map((row, i) => ({ ...row, position: i + 1 })));
  const afterDate = data.fixtures.at(-1)!.utcDate;
  const rounds = buildBracket(rows, config, {}, {
    groups, real: data.postseason, seasonComplete: true, afterDate, afterMatchday: league.gamesPerTeam!,
  });
  const seen = new Set<string>();
  for (const game of draw) {
    const index = config.rounds.findIndex(r => r.key === game.round);
    const tie = rounds[index]?.find(t => t.legs.some(leg =>
      leg.homeId === game.homeId && leg.awayId === game.awayId));
    const leg = tie?.legs[game.matchday - 1];
    const key = [index, tie?.index, game.matchday].join("/");
    check(!seen.has(key) && leg && leg.homeId === game.homeId && leg.awayId === game.awayId &&
      Date.parse(leg.utcDate) > Date.parse(afterDate), "invalid state draw " + game.id);
    seen.add(key);
  }
  for (const [i, ties] of rounds.entries()) for (const tie of ties) {
    const count = tie.legs.filter((_, j) => seen.has([i, tie.index, j + 1].join("/"))).length;
    check(!count || count === tie.config.legs, "incomplete state tie");
  }
}
