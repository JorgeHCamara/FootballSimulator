import { createRng } from "../../engine/rng.ts";
import { countryLeagues, type CareerData } from "./data.ts";
import { hashSeed, simulateSeason, type TableRow } from "./engine.ts";
import type { CareerState, SeasonRecord } from "./game.ts";

export type Rosters = Record<string, number[]>;

/** Static club.league remains the reference for strengthIn. Only membership changes. */
export function divisionOf(data: CareerData, state: CareerState, id: number) {
  const base = data.club.get(id)!.league;
  return state.rosters ? data.leagues.find(l => state.rosters![l.code]?.includes(id))?.code ?? base : base;
}

/** Old saves only tracked the player's divisions. Honour both loan and parent before rolling forward. */
export function initialRosters(data: CareerData, state: CareerState): Rosters {
  const rosters: Rosters = Object.fromEntries(data.leagues.map(l => [l.code, [...l.clubs]]));
  for (const [id, code] of [[state.club, state.league], [state.parent, state.parentLeague]] as const) {
    if (id === null || !code || rosters[code]!.includes(id)) continue;
    const from = Object.values(rosters).find(ids => ids.includes(id))!;
    const to = rosters[code]!;
    let index = to.length - 1;
    while (index > 0 && (to[index] === state.club || to[index] === state.parent)) index--;
    from[from.indexOf(id)] = to[index]!;
    to[index] = id;
  }
  return rosters;
}

export function seasonData(data: CareerData, state: CareerState): CareerData {
  const rosters = state.rosters!;
  const leagues = data.leagues.map(l => ({ ...l, clubs: rosters[l.code]! }));
  return { ...data, leagues, league: new Map(leagues.map(l => [l.code, l])) };
}

/** Resolve all boundaries from the same season. Incoming clubs cannot move twice. */
export function advanceDivisions(data: CareerData, state: CareerState, played: SeasonRecord) {
  const next: Rosters = {};
  for (const league of data.leagues) {
    let table: TableRow[];
    if (league.code === played.league) table = played.table;
    else if (league.up || league.down) {
      // No player contribution in other divisions. Their draws never advance the player's RNG.
      const rng = createRng(hashSeed(state.setup.seed, "league", league.code, played.age));
      table = simulateSeason(data, { league: league.code, club: league.clubs[0]!, minutes: 0, position: "ST", ovr: 50 }, rng).table;
    } else {
      next[league.code] = league.clubs;
      continue;
    }
    next[league.code] = table.map(row => row[0]);
  }
  for (const country of data.countries) {
    const ladder = countryLeagues(data, country);
    for (let i = 1; i < ladder.length; i++) {
      const upper = next[ladder[i - 1]!.code]!;
      const lower = next[ladder[i]!.code]!;
      const places = ladder[i]!.up;
      const promoted = lower.slice(0, places);
      const relegated = upper.splice(upper.length - places, places, ...promoted);
      lower.splice(0, places, ...relegated);
    }
  }
  for (const ids of Object.values(next)) ids.sort((a, b) => data.club.get(b)!.c - data.club.get(a)!.c || a - b);
  state.rosters = next;
  state.league = divisionOf(data, state, state.club!);
  if (state.parent !== null) state.parentLeague = divisionOf(data, state, state.parent);
}
