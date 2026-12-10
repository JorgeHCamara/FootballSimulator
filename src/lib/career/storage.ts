import type { CareerData } from "./data.ts";
import { structuralDecision, type CareerState } from "./game.ts";

/*
 * FootSimu Career: a save made with another data file, carried over to this one (the save itself: save.ts).
 */

/** The club in the data most like one that's gone: the nearest level in its league, else anywhere. */
export function similarClub(data: CareerData, league: string | null, q: number): number {
  const pool = (league && data.league.get(league)?.clubs) || [...data.club.keys()];
  return pool.reduce((best, id) => (Math.abs(data.club.get(id)!.q - q) < Math.abs(data.club.get(best)!.q - q) ? id : best), pool[0]!);
}

/**
 * A career saved with another data file, made playable with this one: a club that's gone is replaced by a similar one,
 * a league that's gone by the club's own, and the pending decision is drawn again from the new data. Past seasons are
 * left as they were played.
 */
export function reconcile(data: CareerData, saved: CareerState): CareerState {
  if (saved.data === data.version) return saved;
  const state = structuredClone(saved);
  const q = state.blocks.at(-1)?.q ?? 60;
  const fix = (id: number | null, league: string | null) => (id === null || data.club.has(id) ? id : similarClub(data, league, q));
  state.club = fix(state.club, state.league);
  state.parent = fix(state.parent, state.parentLeague);
  if (state.league && !data.league.has(state.league)) state.league = state.club === null ? null : data.club.get(state.club)!.league;
  if (state.parentLeague && !data.league.has(state.parentLeague)) state.parentLeague = state.parent === null ? null : data.club.get(state.parent)!.league;
  if (state.club !== null && state.league === null) state.league = data.club.get(state.club)!.league;
  if (state.setup.country && !data.countries.includes(state.setup.country)) state.setup.country = data.countries[0]!;
  if (!state.retired) state.decision = structuralDecision(data, state);
  state.data = data.version;
  return state;
}
