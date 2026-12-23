import { careerDataForSave, migrateClubs } from "./evolution.ts";
import { applyReserveRules, divisionOf, inactiveReserve, type Rosters } from "./divisions.ts";
import { canOfferCaptaincy } from "./supporters.ts";
import { playerTraits } from "./engine.ts";
import { academyCountry } from "./origins.ts";
import type { CareerData } from "./data.ts";
import { prospectBids, offerPool, settling, structuralDecision, type CareerState } from "./game.ts";

/*
 * FootSimu Career: a save made with another data file, carried over to this one (the save itself: save.ts).
 */

/** The club in the data most like one that's gone: the nearest level in its league, else anywhere. */
export function similarClub(data: CareerData, league: string | null, q: number): number {
  const pool = (league && data.league.get(league)?.clubs) || [...data.club.keys()];
  return pool.reduce((best, id) => (Math.abs(data.club.get(id)!.q - q) < Math.abs(data.club.get(best)!.q - q) ? id : best), pool[0]!);
}

/** Reserve surviving clubs in their simulated divisions before assigning any
 * newcomers. Fill the actual vacancies in fixture order, even when a missing
 * club had been promoted. Handle resized or new divisions within each country. */
function repairRosters(data: CareerData, saved: Rosters, blocks: CareerState["blocks"]): Rosters {
  const available = new Set(data.club.keys());
  const slots = data.leagues.map(league => {
    const ids = (saved[league.code] ?? []).map(id => {
      const club = data.club.get(id);
      if (club && data.league.get(club.league)?.country === league.country && available.delete(id)) return id;
      return undefined;
    });
    const size = league.clubs.length;
    // A reduced division loses vacant slots first.
    while (ids.length > size && ids.includes(undefined)) ids.splice(ids.indexOf(undefined), 1);
    for (const id of ids.splice(size)) if (id !== undefined) available.add(id);
    while (ids.length < size) ids.push(undefined);
    return { league, ids };
  });
  // Reserve direct replacements first, then use the remaining national pool.
  for (const { league, ids } of slots) {
    for (const id of league.clubs) {
      const vacancy = ids.indexOf(undefined);
      if (vacancy < 0) break;
      if (available.delete(id)) ids[vacancy] = id;
    }
  }
  const rosters: Rosters = {};
  for (const { league, ids } of slots) {
    rosters[league.code] = ids.map(id => {
      if (id !== undefined) return id;
      const next = [...available].find(candidate => data.league.get(data.club.get(candidate)!.league)!.country === league.country)!;
      available.delete(next);
      return next;
    });
  }
  applyReserveRules(data, rosters, blocks.at(-1)?.seasons.at(-1));
  return rosters;
}

/** Carry a career over to a new file without replaying history or unaffected decisions. */
export function reconcile(data: CareerData, saved: CareerState): CareerState {
  // Upgrade in place in the existing save format, before any fast return.
  if (!saved.traits || saved.dynamicPotential === undefined) {
    saved = { ...saved, traits: saved.traits ?? playerTraits(saved.setup.seed),
      dynamicPotential: saved.dynamicPotential ?? saved.potential };
    Reflect.deleteProperty(saved, "scout");
  }
  // Older careers tracked late improvement separately. Preserve the higher
  // forecast once without applying both estimates to the same season.
  if (saved.lateDevelopment !== undefined) {
    const { lateDevelopment, ...rest } = saved;
    saved = { ...rest, dynamicPotential: Math.min(99, Math.max(saved.dynamicPotential, saved.potential + lateDevelopment)) };
  }
  // Preserve an older save's last answer before the next decision clears it.
  if (saved.club !== null && saved.lastEvent?.kind === "captain" && !saved.captainOffers?.includes(saved.club))
    saved = { ...saved, captainOffers: [...(saved.captainOffers ?? []), saved.club] };
  // Old saves withheld medals below 30% playing time. Trust the archived winner.
  const missed = (s: import("./game.ts").SeasonRecord) => !s.title && s.table[0]?.[0] === s.club;
  if (saved.blocks.some(b => b.seasons.some(missed))) {
    saved = { ...saved, blocks: saved.blocks.map(b => ({ ...b,
      seasons: b.seasons.map(s => missed(s) ? { ...s, title: true } : s),
    })) };
  }
  if (saved.setup.speed !== "intense") saved = { ...saved, setup: { ...saved.setup, speed: "intense" } };
  const evolution = migrateClubs(data, saved);
  if (evolution !== saved.evolution) saved = { ...saved, evolution };
  if (saved.data !== data.version && saved.rosters) saved = { ...saved, rosters: repairRosters(data, saved.rosters, saved.blocks) };
  data = careerDataForSave(data, saved);
  if (saved.data === data.version) {
    if (!saved.retired && saved.club !== null && saved.decision?.event === "captain" && !canOfferCaptaincy(saved, saved.club))
      return { ...saved, decision: structuralDecision(data, saved) };
    // Recheck pending loans against current rivalries without touching active loans.
    if (!saved.retired && saved.decision?.kind === "loan")
      return { ...saved, decision: structuralDecision(data, saved) };
    // A window saved before long deals settled a season: no bids in its first season.
    if (!saved.retired && saved.decision?.kind === "transfer" && settling(saved)) return { ...saved, decision: structuralDecision(data, saved) };
    // Older saves can be waiting on a continuation or same-division offers
    // despite a breakout. Preserve events, active loans and played seasons.
    if (!saved.retired && saved.parent === null && saved.decision &&
        ["continue", "transfer", "renew"].includes(saved.decision.kind) && prospectBids(data, saved).length)
      return { ...saved, decision: structuralDecision(data, saved) };
    // Refresh obsolete bids without redrawing events or changing completed seasons.
    if (!saved.retired && saved.decision && ["transfer", "renew", "sale", "free", "relegation"].includes(saved.decision.kind)) {
      const eligible = offerPool(data, saved);
      const bids = saved.decision.options.filter(o => o.kind === "club");
      if (bids.length < Math.min(2, eligible.length) || bids.some(o => !eligible.includes(o.club))) {
        return { ...saved, decision: structuralDecision(data, saved) };
      }
    }
    return saved;
  }
  const state = structuredClone(saved);
  const q = state.blocks.at(-1)?.q ?? 60;
  const fix = (id: number | null, league: string | null) => (id === null || data.club.has(id) ? id : similarClub(data, league, q));
  state.club = fix(state.club, state.league);
  state.parent = fix(state.parent, state.parentLeague);
  if (state.league && !data.league.has(state.league)) state.league = state.club === null ? null : data.club.get(state.club)!.league;
  if (state.parentLeague && !data.league.has(state.parentLeague)) state.parentLeague = state.parent === null ? null : data.club.get(state.parent)!.league;
  if (state.club !== null && state.league === null) state.league = data.club.get(state.club)!.league;
  if (state.rosters && state.club !== null) state.league = divisionOf(data, state, state.club);
  if (state.rosters && state.parent !== null) state.parentLeague = divisionOf(data, state, state.parent);
  if (!state.pendingTournament && state.setup.country && !data.countries.includes(academyCountry(state.setup.country))) state.setup.country = data.countries[0]!;
  const missingBid = state.decision?.options.some(o => o.kind === "club" && (!data.club.has(o.club) || inactiveReserve(data, state, o.club)));
  if (!state.pendingTournament && !state.retired && (missingBid || inactiveReserve(data, state, state.club) || inactiveReserve(data, state, state.parent) ||
      state.club !== saved.club || state.parent !== saved.parent || state.league !== saved.league || state.parentLeague !== saved.parentLeague || state.decision?.kind === "loan"))
    state.decision = structuralDecision(data, state);
  state.data = data.version;
  return state;
}
