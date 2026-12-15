import { createRng } from "../../engine/rng.ts";
import { countryLeagues, type CareerData } from "./data.ts";
import { TIER_FACTOR } from "./constants.ts";
import { clamp, hashSeed, simulateSeason, type LeagueFixture, type TableRow } from "./engine.ts";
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

/** Estimate each club's recent level on the same log scale as its base rating.
 * Use the division actually played, so winning a lower league does not confer
 * top-flight title strength. Missing archives contribute no evidence. */
export function clubForm(data: CareerData, history: SeasonRecord[]) {
  const form = new Map<number, number>();
  // Blend the opening squad with institutional strength. No bonus for a
  // club already stronger than its history implies. Keep the original Q
  // for transfer pricing and use the adjustment only in matches and cups.
  for (const country of data.countries) {
    const ladder = countryLeagues(data, country);
    const top = ladder[0]!.tier * Math.log(TIER_FACTOR);
    for (const league of ladder) {
      for (const id of league.clubs) {
        const club = data.club.get(id)!;
        if (!club.heritage) continue;
        const target = top - 0.16 + 0.37 * club.heritage;
        const lift = Math.min(0.34, Math.max(0, target - club.c) * club.heritage);
        if (lift) form.set(id, lift);
      }
    }
  }
  const baseline = new Map(form);
  const weights = [0.42, 0.1, 0.06, 0.04, 0.02];
  for (const [offset, weight] of weights.entries()) {
    const year = history.at(-1 - offset);
    if (!year) break;
    for (const league of data.leagues) {
      const table = year.league === league.code ? year.table : year.leagues?.[league.code]?.table;
      if (!table || table.length < 2) continue;
      const level = league.tier * Math.log(TIER_FACTOR);
      for (const [index, row] of table.entries()) {
        const [id, games, , , , gf, ga] = row;
        const club = data.club.get(id);
        if (!club || !games) continue;
        const finish = 1 - 2 * index / (table.length - 1);
        const margin = clamp((gf - ga) / games, -1.5, 1.5);
        const observed = level + 0.18 * finish + 0.08 * margin;
        const reference = club.c + (baseline.get(id) ?? 0);
        // A bad year costs form, but a single drop cannot erase the squad
        // advantage. Sustained poor finishes still accumulate over five years.
        const loss = 0.32 - 0.15 * club.heritage;
        form.set(id, (form.get(id) ?? 0) + weight * Math.max(-loss, observed - reference));
      }
    }
  }
  return form;
}

export function seasonData(data: CareerData, state: CareerState): CareerData {
  const rosters = state.rosters!;
  const leagues = data.leagues.map(l => ({ ...l, clubs: rosters[l.code]! }));
  const recentForm = clubForm(data, state.blocks.flatMap(b => b.seasons));
  return { ...data, recentForm, leagues, league: new Map(leagues.map(l => [l.code, l])) };
}

/** Keep the full career under localStorage quotas. Each game uses three
 * printable characters: day, two table indexes and two scores (base 64). */
export interface LeagueArchive { table: TableRow[]; results: string }

function archive(table: TableRow[], fixtures: LeagueFixture[]): LeagueArchive {
  const index = new Map(table.map(([id], i) => [id, i]));
  let results = "";
  for (const [day, home, away, h, a] of fixtures)
    results += String.fromCharCode(256 + day, 256 + index.get(home)! * 64 + index.get(away)!, 256 + h * 64 + a);
  return { table, results };
}

export function leagueFixtures({ table, results }: LeagueArchive): LeagueFixture[] {
  const games: LeagueFixture[] = [];
  for (let i = 0; i < results.length; i += 3) {
    const teams = results.charCodeAt(i + 1) - 256;
    const score = results.charCodeAt(i + 2) - 256;
    games.push([results.charCodeAt(i) - 256, table[teams >> 6]![0], table[teams % 64]![0], score >> 6, score % 64]);
  }
  return games;
}

/** Resolve all boundaries from the same season. Incoming clubs cannot move twice. */
export function advanceDivisions(data: CareerData, state: CareerState, played: SeasonRecord) {
  const next: Rosters = {};
  played.leagues = {};
  for (const league of data.leagues) {
    let table: TableRow[];
    if (league.code === played.league) table = played.table;
    else {
      // No player contribution in other divisions. Their draws never advance the player's RNG.
      const rng = createRng(hashSeed(state.setup.seed, "league", league.code, played.age));
      const fixtures: LeagueFixture[] = [];
      table = simulateSeason(data, { league: league.code, club: league.clubs[0]!, minutes: 0, position: "ST", ovr: 50 }, rng, undefined, fixtures).table;
      played.leagues[league.code] = archive(table, fixtures);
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
