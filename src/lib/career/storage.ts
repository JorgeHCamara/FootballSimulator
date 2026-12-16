import { careerDataForSave, migrateClubs } from "./evolution.ts";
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

/**
 * A career saved with another data file, made playable with this one: a club that's gone is replaced by a similar one,
 * a league that's gone by the club's own, and the pending decision is drawn again from the new data. Past seasons are
 * left as they were played.
 */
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
  data = careerDataForSave(data, saved);
  // The original roster had 19 Série C clubs. Preserve the user's actual
  // divisions (including promoted clubs) and pending window across this update.
  const maranhao = 9303;
  const bsc = data.league.get("BSC")?.clubs;
  if (saved.data !== data.version && bsc?.includes(maranhao)) {
    const brazil = saved.rosters?.BSC;
    if (brazil && brazil.length + 1 === bsc.length && !Object.values(saved.rosters!).some(ids => ids.includes(maranhao))) {
      saved = { ...saved, rosters: { ...saved.rosters, BSC: [...brazil, maranhao] } };
    }
    // The badge-only refresh changed the packed file hash but no squad or rating.
    if (["1e1ea45fee", "aaf30de0cd"].includes(saved.data) && data.version === "d0cb19d03c" && saved.decision?.kind !== "loan") return { ...saved, data: data.version };
  }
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
  // A ratings refresh should not undo promotions. Rebuild only if the new
  // club list no longer fits the saved divisions.
  const rosters = state.rosters;
  if (rosters) {
    const ids = new Set<number>();
    for (const league of data.leagues) {
      const clubs = rosters[league.code];
      if (!clubs || clubs.length !== league.clubs.length || clubs.some(id => !data.club.has(id))) {
        delete state.rosters;
        break;
      }
      for (const id of clubs) ids.add(id);
      // Preserve fixture order as well as membership across data refreshes.
    }
    if (ids.size !== data.club.size) delete state.rosters;
  }
  const q = state.blocks.at(-1)?.q ?? 60;
  const fix = (id: number | null, league: string | null) => (id === null || data.club.has(id) ? id : similarClub(data, league, q));
  state.club = fix(state.club, state.league);
  state.parent = fix(state.parent, state.parentLeague);
  if (state.league && !data.league.has(state.league)) state.league = state.club === null ? null : data.club.get(state.club)!.league;
  if (state.parentLeague && !data.league.has(state.parentLeague)) state.parentLeague = state.parent === null ? null : data.club.get(state.parent)!.league;
  if (state.club !== null && state.league === null) state.league = data.club.get(state.club)!.league;
  if (state.setup.country && !data.countries.includes(academyCountry(state.setup.country))) state.setup.country = data.countries[0]!;
  const missingBid = state.decision?.options.some(o => o.kind === "club" && !data.club.has(o.club));
  if (!state.retired && (missingBid || state.club !== saved.club || state.parent !== saved.parent ||
      (rosters && !state.rosters) || state.decision?.kind === "loan"))
    state.decision = structuralDecision(data, state);
  state.data = data.version;
  return state;
}
