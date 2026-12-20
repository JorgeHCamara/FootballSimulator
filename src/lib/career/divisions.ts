import { squadQuality } from "./evolution.ts";
import { historicalLift } from "../clubStrength.ts";
import { createRng } from "../../engine/rng.ts";
import { promotionPlaces, countryLeagues, type CareerData } from "./data.ts";
import { TIER_FACTOR } from "./constants.ts";
import { clamp, hashSeed, simulateSeason, type LeagueFixture, type TableRow } from "./engine.ts";
import type { CareerState, SeasonRecord } from "./game.ts";

export type Rosters = Record<string, number[]>;

/** Static club.league remains the reference for strengthIn. Only membership changes. */
export function divisionOf(data: CareerData, state: CareerState, id: number) {
  if (!state.rosters) {
    if (state.club === id && state.league) return state.league;
    if (state.parent === id && state.parentLeague) return state.parentLeague;
  }
  const base = data.club.get(id)!.league;
  return state.rosters ? data.leagues.find(l => state.rosters![l.code]?.includes(id))?.code ?? base : base;
}

// On the player scale a league tier is roughly seven OVR. Lower divisions
// allow a wider range of starters, especially at newly promoted clubs.
const leagueStandard = (tier: number) => 77 - 7 * tier;

/** Selection follows the live division immediately. The squad itself changes
 * more slowly. Discard the best and worst of five finishes, using the opening
 * squad for missing years, so one exceptional season cannot reset a club. */
export function squadLevel(data: CareerData, state: CareerState, id: number, history = state.blocks.flatMap(b => b.seasons)) {
  const club = data.club.get(id)!;
  const league = data.league.get(divisionOf(data, state, id))!;
  const ladder = countryLeagues(data, league.country);
  const baseline = state.evolution?.clubs[id] ? squadQuality(state.evolution, id, true) : club.q;
  const changes = [0, 0, 0, 0, 0];
  for (const [i, year] of history.slice(-changes.length).entries()) {
    for (const played of ladder) {
      const table = year.league === played.code ? year.table : year.leagues?.[played.code]?.table;
      if (!table || table.length < 2) continue;
      if (table.length !== played.clubs.length) {
        // A complete lower division can omit reserves whose parents went down.
        const absent = played.clubs.filter(id => table.some(row => row[0] === data.club.get(id)?.reserveOf));
        if (table.length + absent.length !== played.clubs.length) continue;
      }
      const index = table.findIndex(row => row[0] === id);
      if (index < 0 || !table[index]![1]) continue;
      // A champion sits ten points above the league standard, last place two below.
      const level = leagueStandard(played.tier) + 10 - 12 * index / (table.length - 1);
      // At the foot of the playable pyramid there is no relegation. A
      // struggling side should not upgrade simply for staying in the league.
      // Phase in positive changes between the bottom fifth and mid-table.
      const progress = 1 - index / (table.length - 1);
      const gain = played.down ? 1 : clamp((progress - 0.2) / 0.3, 0, 1);
      changes[i] = level > baseline ? (level - baseline) * gain : Math.max(-6, level - baseline);
      break;
    }
  }
  changes.sort((a, b) => a - b);
  const q = baseline + Math.round((changes[1]! + changes[2]! + changes[3]!) / 3);
  // Excellent form can bridge two points of squad quality, subject to the division.
  const minimum = Math.round(Math.max(q - 2, leagueStandard(league.tier) - (league.up ? 5 : 0)));
  // Thin squads in the lowest available division can give prospects a
  // chance. Re-evaluate after promotion and as stronger finishes accumulate.
  const opportunity = league.down ? 0 : clamp((leagueStandard(league.tier) - q) / 5, 0, 1);
  return { q, minimum, tier: league.tier, opportunity };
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
  applyReserveRules(data, rosters);
  return rosters;
}

/** Apply to a newly allocated roster. The Spanish and Dutch pyramids end
 * in division two. A reserve drops out while its parent plays at that level
 * and can rejoin when the senior side goes back up. */
export function applyReserveRules(data: CareerData, rosters: Rosters, last?: SeasonRecord) {
  const reserves = [...data.club.values()].filter(c => c.reserveOf !== undefined && rosters[c.league]);
  for (const club of reserves) {
    const lower = rosters[club.league]!;
    const country = data.league.get(club.league)!.country;
    const upper = rosters[countryLeagues(data, country)[0]!.code]!;
    if (upper === lower) continue;
    const index = upper.indexOf(club.id);
    if (index >= 0) {
      // Pass a saved illegal promotion to the best remaining finisher.
      // Older saves without a table fall back to the saved squad order.
      const table = last?.league === club.league ? last.table : last?.leagues?.[club.league]?.table;
      const remaining = table?.map(row => row[0]).filter(id => lower.includes(id)) ?? [];
      const [replacement] = promotionPlaces(data, [...remaining, ...lower], 1);
      if (replacement === undefined) continue;
      upper[index] = replacement;
      lower[lower.indexOf(replacement)] = club.id;
    }
  }
  // Only check parents after every senior replacement has been promoted.
  for (const club of reserves) {
    const lower = rosters[club.league]!;
    const slot = lower.indexOf(club.id);
    const blocked = lower.includes(club.reserveOf!);
    if (blocked && slot >= 0) lower.splice(slot, 1);
    if (!blocked && slot < 0) lower.push(club.id);
  }
}

export function inactiveReserve(data: CareerData, state: CareerState, id: number | null) {
  const club = id === null ? undefined : data.club.get(id);
  return club?.reserveOf !== undefined && !!state.rosters?.[club.league]?.includes(club.reserveOf);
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
        const lift = historicalLift(club.heritage, club.c - top);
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
  const leagues = data.leagues.map(l => {
    const clubs = rosters[l.code]!;
    // Preserve home and away fixtures when a reserve drops below the playable pyramid.
    const games = clubs.length !== l.clubs.length && l.games === 2 * (l.clubs.length - 1)
      ? 2 * (clubs.length - 1) : l.games;
    return { ...l, clubs, games };
  });
  const recentForm = data.evolution ? undefined : clubForm(data, state.blocks.flatMap(b => b.seasons));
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
  played.continentalFormat = 2;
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
      const promoted = promotionPlaces(data, lower, places);
      const relegated = upper.splice(upper.length - promoted.length, promoted.length, ...promoted);
      promoted.forEach((id, index) => { lower[lower.indexOf(id)] = relegated[index]!; });
    }
  }
  applyReserveRules(data, next);
  for (const ids of Object.values(next)) ids.sort((a, b) => data.club.get(b)!.c - data.club.get(a)!.c || a - b);
  state.rosters = next;
  state.league = divisionOf(data, state, state.club!);
  if (state.parent !== null) state.parentLeague = divisionOf(data, state, state.parent);
}
