import { careerDataForSave, developClubs, migrateClubs, seasonExpectations, type CareerEvolution, type Runs } from "./evolution.ts";
import type { NewsPreferences } from "./newsPreferences.ts";
import { rivalry } from "./rivalries.ts";
import { youthAppearances, youthCareer, youthMinutes, youthTrust, type YouthSeason } from "./youth.ts";
import { clubLegacy, loyaltyChoice, loyaltyOffer, canOfferCaptaincy, relationshipBids, type LoyaltyChoice } from "./supporters.ts";
import { adaptation, managerMessage, nextPotential, type ManagerMessage } from "./development.ts";
import { continentOf } from "../../config/continents.ts";
import { resumeTournament, type TournamentRecord } from "./tournaments.ts";
import { completeSeason, finishInternational, type PendingTournament, qualifiers, type Cup, type Award } from "./competitions.ts";
import { academyCountry, canadianClubs } from "./origins.ts";
import { advanceDivisions, divisionOf, inactiveReserve, initialRosters, seasonData, squadLevel, type LeagueArchive, type Rosters } from "./divisions.ts";
import { createRng, type Rng } from "../../engine/rng.ts";
import * as K from "./constants.ts";
import { countryLeagues, type CareerData, type CareerLeague } from "./data.ts";
import { breakthroughForm, clamp, develop, drawPotential, hashSeed, minutesShare, outputAboveRole, playerTraits, type PlayerTraits, seasonForm, simulateSeason, sustainedOutput, type LeagueFixture, type MatchResult, type TableRow } from "./engine.ts";

/*
 * FootSimu Career's game (issue #267): a player from 16, a decision at a time, one season per block.
 * Everything random comes from the career's seed S: league L at age A from hash(S, "league", L, A), a decision's
 * offers and events from hash(S, "offers"|"event", step), so the same seed and the same choices give the same career
 * and the same tables. The state is plain data, saved as it is (storage.ts).
 */

export interface CareerSetup {
  /** His last name (shown as typed; empty for "Your player"). */
  name: string;
  /** Shirt number, 1-99, and preferred foot: cosmetic. */
  number: number;
  foot: K.Foot;
  /** Player nationality, independent of the academy country. */
  country: string;
  position: K.Position;
  speed: "intense";
  seed: number;
}

export type EventKind = "nutrition" | "mentor" | "pain" | "captain" | "trainer" | "position";
export type DecisionKind = "free" | "renew" | "sale" | "academy" | "loan" | "return" | "transfer" | "relegation" | "continue" | "event";

export type Option =
  | { kind: "club"; club: number; loan?: boolean }
  | { kind: "stay" }
  | { kind: "retire" }
  | { kind: "accept" }
  | { kind: "decline" };

export interface Decision {
  kind: DecisionKind;
  event?: EventKind;
  /**
   * Why: a contract's end or a forced sale; "bench" or "form", a loan after a season with hardly any minutes or a poor
   * one; "settling", no bids in a long deal's first season.
   */
  reason?: "expired" | "released" | "renew" | "finance" | "youth" | "bench" | "form" | "settling" | "prospect";
  options: Option[];
}

export interface SeasonRecord {
  /** Absence marks tables completed under the original continental allocation. */
  continentalFormat?: 2;
  continentalWinners?: Record<string, number>;
  tournament?: TournamentRecord;
  international?: import("./progress.ts").PlayerLine;
  leagueStats?: import("./progress.ts").PlayerLine;
  cups?: Cup[];
  awards?: Award[];
  age: number;
  club: number;
  league: string;
  ovr: number;
  /** Share of the minutes, two decimals. */
  minutes: number;
  apps: number;
  goals: number;
  assists: number;
  cleanSheets: number;
  /** Opening league rank by squad strength. Earlier seasons may predate this field. */
  expectedPlace?: number;
  place: number;
  title: boolean;
  promoted: boolean;
  relegated: boolean;
  loan: boolean;
  captain: boolean;
  mentored?: boolean;
  role?: K.Position;
  /** Market value at the season's end, €. */
  value: number;
  /** The league's final table: club ids with played, won, drawn, lost, goals for, goals against. */
  table: TableRow[];
  /** Earlier saves stored only the final standings. */
  fixtures?: LeagueFixture[];
  leagues?: Record<string, LeagueArchive>;
  performance?: number;
  manager?: ManagerMessage;
  loyalty?: LoyaltyChoice;
}

export interface BlockRecord {
  club: number;
  league: string;
  /** The club's level (Q) when the block started: a club gone from a later data file is replaced by one like it. */
  q: number;
  loan: boolean;
  seasons: SeasonRecord[];
}

export interface Effects {
  mentor?: boolean;
  role?: K.Position;
  boost: number;
  minutes: number;
  rest: boolean;
  captain: boolean;
}

export interface EventResult {
  kind: EventKind;
  accepted: boolean;
  outcome?: "good" | "bad";
}

export interface CareerState {
  evolution?: CareerEvolution;
  news?: NewsPreferences;
  /** Exclusive end ages. The parent deal keeps running on loan. */
  until?: number;
  /** The age the current permanent deal (a signing or a renewal) started at. */
  signed?: number;
  loanUntil?: number;
  rosters?: Rosters;
  v: number;
  /** The data file's version the career was played with. */
  data: string;
  setup: CareerSetup;
  initialOvr?: number;
  youth?: YouthSeason[];
  /** Older saves kept late breakthroughs separate from dynamic potential. */
  lateDevelopment?: number;
  /** Immutable natural talent and the evolving forecast, both private to the simulation. */
  potential: number;
  dynamicPotential: number;
  traits: PlayerTraits;
  dev: number;
  /** Lasting event gains and setbacks, separate from the training curve. */
  eventDev?: number;
  /** The next season's age. */
  age: number;
  club: number | null;
  league: string | null;
  /** On loan: the club he belongs to, and its league. */
  parent: number | null;
  parentLeague: string | null;
  /** The player has taken a loan. */
  loaned: boolean;
  blocks: BlockRecord[];
  decision: Decision | null;
  pendingTournament?: PendingTournament;
  /** Decisions taken (offers' and events' seeds). */
  step: number;
  effects: Effects;
  /** Offers in this spell, including refusals. Older saves may list other clubs. */
  captainOffers?: number[];
  lastEvent: EventResult | null;
  retired: boolean;
}

const NO_EFFECTS: Effects = { boost: 0, minutes: 1, rest: false, captain: false };

export const seasons = (state: CareerState) => state.blocks.flatMap((b) => b.seasons);
const lastSeason = (state: CareerState) => seasons(state).at(-1);

/** The published rating drives both contract projections and actual playing time. */
export const expectedOvr = (state: CareerState) => lastSeason(state)?.ovr ?? state.initialOvr ?? K.LEGACY_START_OVR;

/** Form carries across divisions, with less weight when stepping up in level. */
function selectionCredit(data: CareerData, position: K.Position, destinationTier: number, year?: SeasonRecord) {
  if (!year || year.apps < 12) return 0;
  position = year.role ?? position;
  const league = data.league.get(year.league);
  const stats = year.leagueStats ?? year;
  if (!league || stats.apps < 8) return 0;
  // A cup run alone should not earn a bigger league role.
  const output = Math.min(outputAboveRole(position, stats), outputAboveRole(position, year));
  const form = seasonForm(position, year.minutes, year);
  const performance = clamp(Math.max(output / 0.15, form / 0.3), 0, 1);
  const exposure = Math.min(1, year.apps / 18, year.minutes / K.ROTATION);
  const stepUp = Math.max(0, league.tier - destinationTier);
  return performance * exposure / (1 + stepUp);
}

/** Captaincy carries across renewals and division changes. Only consecutive
 * seasons as captain below starter minutes or in poor form end the role. */
function keepsArmband(state: CareerState, history: SeasonRecord[]) {
  const last = history.at(-1);
  if (!last?.captain || last.club !== state.club || last.loan || state.parent !== null) return false;
  const prior = history.at(-2);
  if (!prior?.captain || prior.club !== last.club || prior.loan) return true;
  const poor = (s: SeasonRecord) => seasonForm(state.setup.position, s.minutes, s) < -0.35;
  return !(last.minutes < K.STARTER && prior.minutes < K.STARTER) && !(poor(last) && poor(prior));
}

/** The share of minutes he'd expect at a club this season. */
export function expectedMinutes(data: CareerData, state: CareerState, club: number, loan = state.decision?.kind === "loan" && club !== state.club) {
  const history = seasons(state);
  const last = history.at(-1);
  // A productive debut earns the same first-team consideration at home
  // as a development loan. Squad strength still determines the role.
  const established = state.age < K.YOUTH_AGE && last?.club === club && last.apps >= 8 &&
    outputAboveRole(last.role ?? state.setup.position, last) >= 0;
  const placement = loan || (state.parent !== null && club === state.club);
  const age = placement || established ? Math.max(state.age, K.YOUTH_AGE) : state.age;
  const { q, minimum, tier, opportunity } = squadLevel(data, state, club, history);
  const ovr = last?.ovr ?? expectedOvr(state);
  const gap = minimum - ovr;

  // Compare each season with the destination's live division, including promotions.
  const recent = selectionCredit(data, state.setup.position, tier, last);
  const prior = selectionCredit(data, state.setup.position, tier, history.at(-2));
  // Strong form can settle a close decision. A large gap in squad quality
  // still matters, even for a regular starter moving within the same league.
  const fit = 1 / (1 + Math.max(0, q - ovr - 3) / K.MINUTES_SCALE);
  const selection = ovr + fit * recent * (1 + prior);
  // Allow a young player close to a thin squad's level to compete for
  // rotation. Phase out the opportunity as they mature. A poor season can
  // cost them that place, even if the club still needs cover.
  const ordinary = minutesShare(selection, q, age);
  const form = last?.club === club ? seasonForm(state.setup.position, last.minutes, last) : 0;
  const backing = opportunity * clamp((K.EARLY_CAREER_END + 1 - state.age) / 3, 0, 1) *
    clamp((11 - gap) / 4, 0, 1) * clamp(1 + 2 * form, 0, 1);
  // A four-point deficit is roughly the limit for rotation at full backing.
  const trial = Math.min(age < K.YOUTH_AGE ? 0.42 : 0.5, minutesShare(ovr + 2.4, q, K.YOUTH_AGE));
  const base = Math.max(ordinary + backing * Math.max(0, trial - ordinary),
    youthMinutes(state.setup, state.age, ovr, club, q, last));
  // Even a thin squad cannot guarantee starts well below the division's level.
  const available = gap > 0 ? Math.min(base, Math.max(0.3, K.STARTER - 0.02 * gap)) : base;
  if (last?.club !== club) return available;
  const captain = gap <= 0 && (state.effects.captain || keepsArmband(state, history)) ? K.STARTER : 0;

  // Reward form at this club progressively on both sides of the starting line.
  const earned = clamp(K.STARTER - (gap > 0 ? 0.054 : 0.048) * gap, 0.3, K.MINUTES_MAX);
  const trust = Math.min(last.minutes + 0.4, 0.9) * breakthroughForm(state.setup.position, last);
  return Math.max(available, captain, Math.min(earned, K.MINUTES_MAX * fit) * recent, gap > 0 ? Math.min(trust, earned) : trust);
}

export function newCareer(data: CareerData, setup: CareerSetup): CareerState {
  const rng = createRng(hashSeed(setup.seed, "player"));
  const traits = playerTraits(setup.seed);
  const talent = Math.round(drawPotential(rng) * 10) / 10;
  const { youth, initialOvr } = youthCareer(setup, traits, talent);
  const potential = Math.max(talent, initialOvr);
  const state: CareerState = {
    v: K.CAREER_SAVE_VERSION,
    data: data.version,
    setup,
    youth, initialOvr,
    potential,
    dev: 0,
    traits,
    dynamicPotential: potential,
    age: K.START_AGE,
    club: null,
    league: null,
    parent: null,
    parentLeague: null,
    loaned: false,
    blocks: [],
    decision: null,
    step: 0,
    effects: { ...NO_EFFECTS },
    lastEvent: null,
    retired: false,
  };
  state.evolution = migrateClubs(data, state);
  state.decision = academyDecision(data, state);
  return state;
}

const pick = <T>(items: readonly T[], rng: Rng): T => items[Math.floor(rng() * items.length)]!;

/** Three academies in the starting league system: a top quarter club, a mid-table one and a small one. */
function academyDecision(data: CareerData, state: CareerState): Decision {
  const rng = createRng(hashSeed(state.setup.seed, "offers", state.step));
  const clubs = countryLeagues(data, academyCountry(state.setup.country))
    .flatMap((l) => l.clubs)
    .sort((a, b) => data.club.get(b)!.q - data.club.get(a)!.q);
  const n = clubs.length;
  // The opening rating summarises the three youth seasons. Tilt the top
  // offer toward the strongest academies while keeping every club possible.
  const rating = expectedOvr(state);
  const elite = clubs.slice(0, Math.ceil(n / 4));
  const bias = clamp((rating - 62) * 0.6, -4, 4);
  const weights = elite.map((_, i) => Math.exp(-bias * i / Math.max(1, elite.length - 1)));
  let draw = rng() * weights.reduce((sum, w) => sum + w, 0);
  const top = elite.find((_, i) => (draw -= weights[i]!) <= 0) ?? elite[0]!;
  // A strong prospect can also attract a better second offer. Keep a small
  // club in the mix for players who want a quicker path to regular games.
  const middle = 0.5 - clamp((rating - 60) / 8, 0, 1) * 0.12;
  const slices = [clubs.slice(Math.floor(n * (middle - 0.125)), Math.ceil(n * (middle + 0.125))), clubs.slice(Math.floor(3 * n / 4))];
  const chosen: number[] = [top];
  for (const [i, slice] of slices.entries()) {
    const left = slice.filter((id) => !chosen.includes(id));
    // Keep the ambitious and middle choices. Prefer a viable path to
    // regular minutes for the final academy when one exists.
    const rotation = i === 1 ? left.filter(id => expectedMinutes(data, state, id) >= K.ROTATION) : [];
    if (left.length) chosen.push(pick(rotation.length ? rotation : left, rng));
  }
  if (state.setup.country === "Canada") {
    const canadian = clubs.filter(id => canadianClubs.has(id));
    if (canadian.length && !chosen.some(id => canadian.includes(id))) {
      const local = pick(canadian, rng);
      const distance = (id: number) => Math.abs(data.club.get(id)!.q - data.club.get(local)!.q);
      const nearest = chosen.reduce((a, b) => distance(a) <= distance(b) ? a : b);
      chosen[chosen.indexOf(nearest)] = local;
    }
  }
  return { kind: "academy", options: chosen.map((club) => ({ kind: "club", club })) };
}

const ELITE_QUALITY = 82;

function marketLevel(data: CareerData, id: number) {
  const club = data.club.get(id)!;
  return club.recruitment?.level ?? club.q;
}

/** Screen the live divisions before sampling. Never widen into an implausible division
 * just to fill the window. League tier measures strength, not domestic division number. */
export function offerPool(data: CareerData, state: CareerState, ovr = expectedOvr(state)): number[] {
  return transferMarket(data, state, ovr).pool;
}

/** Compare past form with today's competition. A stronger league makes
 * good results more impressive and poor results more forgivable. */
function scoutingForm(form: number, playedTier: number, currentTier: number) {
  return form * Math.pow(K.TIER_FACTOR, Math.sign(form) * (playedTier - currentTier));
}

/** One European scouting decision per season, independent of the number of clubs
 * in the market. A strong year counts more when backed by regular playing time. */
function europeanInterest(data: CareerData, state: CareerState, history: SeasonRecord[], ovr: number,
  tier: number, depth: number, form: number) {
  const k = K.EUROPE_SCOUTING;
  const last = history.at(-1)!;
  const exposure = (s: SeasonRecord) => Math.min(1, s.apps / k.sampleApps, s.minutes / K.STARTER);
  const previous = history.slice(-3, -1);
  const trackRecord = previous.reduce((sum, s) => {
    const past = seasonForm(state.setup.position, s.minutes, s);
    return sum + exposure(s) * scoutingForm(past, data.league.get(s.league)?.tier ?? tier, tier);
  }, 0) / Math.max(1, previous.length);
  return scoutedByEurope(state, ovr, tier, depth, form, trackRecord, exposure(last));
}

function scoutedByEurope(state: CareerState, ovr: number, tier: number, depth: number,
  form: number, trackRecord: number, exposure: number) {
  const k = K.EUROPE_SCOUTING;
  const age = clamp((27 - state.age) * k.age, -k.maxAgeEffect, k.maxAgeEffect);
  // International visibility drops below the top flight, even in strong leagues.
  const logOdds = k.base + age + (ovr - 75) * k.rating + (1 - tier) * k.tier - depth * k.division +
    form * k.form + trackRecord * k.pastForm;
  const current = exposure / (1 + Math.exp(-logOdds));
  // At the top of the scale very few clubs outside Europe can afford a move.
  // Gradually give established quality more weight than a single quiet year.
  const reputation = clamp((ovr - K.TOP_FLIGHT_OVR) / (k.worldClass - K.TOP_FLIGHT_OVR), 0, 1);
  const chance = current + (1 - current) * reputation;
  return createRng(hashSeed(state.setup.seed, "europe", state.age))() < chance;
}

/** One foreign bid at most. Draw the market separately so the number of
 * clubs in the five strongest leagues doesn't crowd out other destinations. */
function europeanProspectBid(data: CareerData, state: CareerState, ovr: number, source: CareerLeague,
  depth: number, current: number, previous: number[]) {
  // Use observed production relative to the position. A season at twice
  // the normal rate is worth 0.25 form, with two seasons of scouting history.
  const signal = (rate: number) => clamp(rate - 1, 0, 1.5) / 4;
  const history = previous.slice(-2).reduce((sum, rate) => sum + signal(rate), 0) / 2;
  if (!scoutedByEurope(state, ovr, source.tier, depth, signal(current), history, 1)) return;

  const rng = createRng(hashSeed(state.setup.seed, "europe-buyer", state.age));
  const elite: number[] = [], major: number[] = [], other: number[] = [];
  for (const league of data.leagues) {
    if (league.country === source.country || continentOf(league.country) !== "Europe") continue;
    // No jump from a third or fourth division into a foreign top flight.
    if ((depth >= 2) !== (league.up > 0)) continue;
    for (const id of state.rosters?.[league.code] ?? league.clubs) {
      if (id === state.club || id === state.parent) continue;
      const q = marketLevel(data, id);
      const contender = q >= ELITE_QUALITY;
      if ((data.club.get(id)!.recruitment?.pull ?? q) < ovr - K.PROVEN_GAP || q > ovr + (contender ? 7 : 4)) continue;
      if (expectedMinutes(data, state, id, false) < (contender ? 0.15 : K.LOAN_BENCH)) continue;
      if (contender) elite.push(id);
      else if (league.tier <= 0.6) major.push(id);
      else other.push(id);
    }
  }
  if (elite.length && history > 0 && rng() < clamp((ovr - 75) * 0.02, 0, 0.2)) return pick(elite, rng);
  const majorShare = clamp(0.35 + (ovr - 76) * 0.04, 0.15, 0.85);
  if (major.length && (!other.length || rng() < majorShare)) return pick(major, rng);
  if (other.length) return pick(other, rng);
}

/** Rate the season just played, but find buyers in next season's divisions. */
export function prospectBids(data: CareerData, state: CareerState, ovr = expectedOvr(state)) {
  const history = seasons(state);
  const last = history.at(-1);
  if (!last || last.age > 22) return [];
  const source = data.league.get(last.league);
  if (!source) return [];
  const ladder = countryLeagues(data, source.country);
  const depth = ladder.indexOf(source);
  const early = state.age < K.TRANSFER_AGE;
  const abroad = state.age >= K.ABROAD_AGE && ovr >= K.ABROAD_OVR;
  if (depth === 0 && !early) return [];
  if (depth === 1 && !early && !abroad) return [];

  // Compare output to the position's usual rate. Both league and overall
  // production must hold up, so a short cup run cannot open a window.
  const production = (year: SeasonRecord) => {
    const played = data.league.get(year.league);
    if (!played) return 0;
    const league = year.leagueStats ?? year;
    // Academy minutes are halved at 16. Scale samples down for short schedules.
    const minutes = year.age === K.START_AGE ? 0.3 : 0.6;
    if (year.minutes < minutes || year.apps < Math.min(24, played.games * 0.8) ||
        league.apps < Math.min(20, played.games * 0.7)) return 0;
    const position = year.role ?? state.setup.position;
    const profile = K.PROFILES[K.PROFILE[position]];
    const baseline = profile.cleanSheets ? K.CLEAN_SHEET_RATE :
      (K.AVG_HOME_GOALS + K.AVG_AWAY_GOALS) * (profile.goals + profile.assists) / (2 * K.FULL_SHARE);
    const excess = Math.min(outputAboveRole(position, league), outputAboveRole(position, year)) / baseline;
    return 1 + scoutingForm(excess, played.tier, source.tier);
  };
  const current = production(last);
  const debut = last.age === K.START_AGE;
  const standout = current >= (debut ? 1.8 : 1.45);
  const previous = history.slice(-4, -1).map(production);
  const proven = previous.some(rate => rate >= 1.45);
  // Scouts keep watching a breakout if the next season is still above the
  // positional baseline, even when the player's overall hasn't increased.
  const followUp = proven && current >= (early ? 1.1 : 0.85);
  if (!standout && !followUp && (early || current < 1.1)) return [];

  // Keep sustained second-tier prospects on scouts' radar when standard
  // windows open. The normal market already handles first-division adults.
  const continuing = depth === 1 && proven && standout;
  if (!early && depth === 1 && !continuing) return [];
  const overseas = abroad && (early || continuing)
    ? europeanProspectBid(data, state, ovr, source, depth, current, previous) : undefined;
  if (!early && depth === 1 && overseas === undefined) return [];

  // One step is normal. Two require exceptional production or a proven
  // regular already at second-tier level. Never skip into the top flight or jump twice on debut.
  const jump = !debut && depth >= 3 && (standout && ovr >= 65 || proven && current >= 0.95 && ovr >= 70);
  const targets = ladder.slice(Math.max(0, depth - (jump ? 2 : 1)), depth);
  // A stronger squad in the same division is also a step up. Prefer higher
  // divisions where available and never send a promoted player back down.
  if (early && !last.promoted && !last.relegated) targets.push(source);
  const groups: number[][] = [];
  for (const league of targets) {
    const same = league === source;
    if (same && groups.flat().length >= (overseas === undefined ? 2 : 1)) break;
    const currentQ = same ? squadLevel(data, state, last.club, history).q : 0;
    const rotation: number[] = [], prospects: number[] = [];
    for (const id of state.rosters?.[league.code] ?? league.clubs) {
      if (id === state.club || id === state.parent) continue;
      const q = same ? squadLevel(data, state, id, history).q : marketLevel(data, id);
      if (same && q <= currentQ) continue;
      const pull = same ? q : data.club.get(id)!.recruitment?.pull ?? q;
      if (pull < ovr - K.OFFER_BELOW || q > ovr + 4) continue;
      // A top-flight regular can already be close to an elite domestic squad.
      if (q >= ELITE_QUALITY && (!same || ovr < q - 3)) continue;
      const minutes = expectedMinutes(data, state, id, false);
      // Before 18, allow clubs to recruit for development at the youth
      // minute share, but prioritise an immediate rotation place if available.
      if (minutes >= K.ROTATION) rotation.push(id);
      else if (debut && minutes >= K.ROTATION / 2) prospects.push(id);
    }
    if (rotation.length) groups.push(rotation);
    if (prospects.length) groups.push(prospects);
  }
  // Keep the first domestic step, using the second slot for Europe.
  if (overseas !== undefined) groups.splice(1, 0, [overseas]);
  return groups;
}

function transferMarket(data: CareerData, state: CareerState, ovr = expectedOvr(state)) {
  const last = lastSeason(state);
  const form = last ? seasonForm(state.setup.position, last.minutes, last) : 0;
  const regular = last && last.minutes >= K.STARTER;

  // Measure the jump from the division actually played, even after promotion.
  // Overlapping club ratings alone must not take a third-tier player to the top.
  const source = last && data.league.get(last.league);
  const depth = source ? countryLeagues(data, source.country).indexOf(source) : 0;
  const history = seasons(state);
  // A proven top-flight player retains a market even when the selling club
  // collapses. Include cup output when league form understates his season.
  const profile = K.PROFILES[K.PROFILE[last?.role ?? state.setup.position]];
  const expected = (K.AVG_HOME_GOALS + K.AVG_AWAY_GOALS) / 2 * (profile.goals + profile.assists);
  const productive = last && !profile.cleanSheets && last.goals + last.assists >= last.apps * expected;
  const pedigree = last && source && depth === 0 && ovr >= ELITE_QUALITY &&
    last.apps >= 24 && last.minutes >= K.ROTATION && (form >= 0 || productive) &&
    (last.title || history.slice(-3, -1).some(s => s.ovr >= 80 && s.apps >= 20 &&
      data.league.has(s.league) && !data.league.get(s.league)!.up));

  const prior = history.at(-2);
  const previous = prior?.ovr ?? state.initialOvr ?? K.LEGACY_START_OVR;
  // A record season can attract scouts before the usual age/OVR thresholds.
  // If a long deal blocked the first window, keep that evidence for one more
  // year at the same club as long as the player is still a regular.
  const exceptional = (s: SeasonRecord) => s.apps >= 24 && s.minutes >= K.STARTER &&
    sustainedOutput(state.setup.position, s) >= (K.PROFILES[K.PROFILE[s.role ?? state.setup.position]].cleanSheets ? 0.35 : 0.65);
  const delayed = prior && last && prior.club === last.club && prior.league === last.league &&
    !prior.loan && !prior.relegated && served(state) === 2 &&
    (state.until ?? 0) - prior.age >= K.LONG_DEAL && exceptional(prior);
  const discovered = last && depth === 1 && regular && (exceptional(last) || delayed);
  const homeOnly = state.age < K.ABROAD_AGE || (ovr < K.ABROAD_OVR && !discovered);
  // Exceptional second-tier seasons can earn a first top-flight move. Require
  // sustained output as well as progression, even for a promoted champion.
  const prospectBreakout = last && depth === 1 && regular && ovr >= 78 && last.apps >= 24 &&
    ovr > previous && (last.promoted || ovr - previous >= 3) &&
    (form >= 0.45 || breakthroughForm(state.setup.position, last) >= 0.5);
  const breakout = prospectBreakout || discovered;
  // Offers arrive after the birthday. A player promoted at 22 still earned
  // this window in the second division at 22, even if the new roster says otherwise.
  const inSouthAmerica = source && continentOf(source.country) === "South America";
  const southLower = inSouthAmerica && depth > 0;
  const exportProspect = southLower && (discovered || (prospectBreakout && last.age <= 22 && ovr >= 81));
  const highOutput = last && !profile.cleanSheets && last.apps >= 24 &&
    last.goals + last.assists >= last.apps * expected * 1.35;
  const regionalStep = southLower && depth === 1 && regular && (breakout || form > 0.12 || highOutput);
  const proven = breakout || pedigree || (regular && form >= 0);
  const earnedStep = breakout || last && last.minutes >= K.ROTATION && form > 0.12 && (ovr > previous || form > 0.35);
  const highest = Math.max(0, depth - (earnedStep ? 1 : 0));
  const topOnly = ovr >= K.TOP_FLIGHT_OVR || (regular && !data.league.get(last.league)?.up);
  const level = state.club === null ? ovr : marketLevel(data, state.club);
  // Above the strongest clubs on the scale, compare against the elite club ceiling.
  const market = Math.min(ovr, K.Q_MIN + K.Q_RANGE);
  const floor = proven ? Math.max(market, level) - K.PROVEN_GAP : market - K.OFFER_BELOW;
  // A division step and a move to a title contender need different evidence.
  // Judge the player's actual role in the division played before any promotions.
  const prospect = state.age <= 22;
  const established = history.slice(-3, -1).some(s =>
    s.minutes >= K.STARTER && data.league.has(s.league) && !data.league.get(s.league)!.up &&
    seasonForm(state.setup.position, s.minutes, s) >= 0);
  const standout = proven && form >= 0.35;
  const credentials = breakout || pedigree || depth === 0 && proven && (established || standout || (prospect && earnedStep));
  const reach = !last || (earnedStep && (regular || prospect)) ? K.OFFER_ABOVE : form < 0 ? 1 : 4;
  const ceiling = breakout ? ovr : pedigree ? ovr + 2 : last && !regular && !prospect
    ? Math.min(ovr + 1, level + (earnedStep ? 2 : 0))
    : Math.min(ovr + reach, last && !earnedStep ? level + 4 : Infinity);
  const pool: number[] = [];
  const domestic: number[] = [], regional: number[] = [], abroad: number[] = [];
  // One draw for the whole region, shared by loans, transfers and resumed saves.
  // Drawing per club would make approaches common simply because there are many buyers.
  const home = academyCountry(state.setup.country);
  const limitSouthAmerica = !homeOnly && !inSouthAmerica && continentOf(home) === "Europe" &&
    createRng(hashSeed(state.setup.seed, "south-america", state.age))() >= K.SOUTH_AMERICA_SCOUTING_CHANCE;
  // Keep earned second-tier breakouts on the international market. A top-flight
  // prospect can be scouted below 72 without unlocking other overseas markets.
  const scoutEurope = inSouthAmerica && continentOf(home) === "South America" && !exportProspect;
  const interested = scoutEurope && state.age >= K.ABROAD_AGE && (!homeOnly || depth === 0) &&
    europeanInterest(data, state, history, ovr, source.tier, depth, form);
  const preferRegion = scoutEurope && !interested && depth === 0;
  for (const country of data.countries) {
    const region = continentOf(country);
    if (homeOnly && country !== home && !(interested && region === "Europe")) continue;
    if (limitSouthAmerica && region === "South America") continue;
    if (scoutEurope && !interested && region === "Europe") continue;
    const ladder = countryLeagues(data, country);
    const restrictEurope = southLower && region === "Europe" && !exportProspect;
    const nearby = regionalStep && region === "South America";
    const divisions = topOnly ? 1 : ovr >= K.ABROAD_OVR ? 2 : ladder.length;
    const start = nearby ? 0 : highest;
    for (const league of ladder.slice(start, Math.max(start + 1, divisions))) {
      if (restrictEurope && !league.up) continue;
      const regionalTop = nearby && !league.up;
      const maxQuality = regionalTop && !exportProspect ? Math.max(ceiling, ovr + 2) : ceiling;
      const roster = state.rosters?.[league.code] ?? league.clubs;
      for (const [index, id] of roster.entries()) {
        if (id === state.club || id === state.parent) continue;
        const candidate = data.club.get(id)!;
        const q = candidate.recruitment?.level ?? candidate.q;
        const local = country === source?.country;
        // A relegated European powerhouse is still a major club.
        if (restrictEurope && (q >= 78 || (candidate.league === ladder[0]!.code && candidate.rank <= 4))) continue;
        // Domestic contenders can sit just below the international price band.
        const minimum = breakout && local ? market - K.PROVEN_GAP - 2 : floor;
        if ((candidate.recruitment?.pull ?? q) < minimum) continue;
        // A proven top-flight player can bridge the final point up to the
        // elite three-point limit if the buyer already projects him to start.
        if (q > maxQuality && !(pedigree && q <= ovr + 3 &&
          expectedMinutes(data, state, id, false) >= K.STARTER)) continue;
        // Domestic leaders can have modest Q in a weaker league. An overseas
        // move there still requires a track record, even on a free transfer.
        const foreignLeader = !league.up && country !== source?.country &&
          (index < 4 || (candidate.league === league.code && candidate.rank <= 4));
        const elite = q >= ELITE_QUALITY;
        if (discovered && !prospectBreakout && (elite || (foreignLeader && !regionalTop))) continue;
        const regionalFit = regionalTop && !elite && q <= ovr + 2;
        if (last && (foreignLeader || elite) && !credentials && !regionalFit) continue;
        if (elite && (ovr < q - 3 || (!breakout && !pedigree && form < 0.12))) continue;
        if (regionalTop && !exportProspect) {
          if (q > level) (local ? domestic : regional).push(id);
        } else if (preferRegion && region === "South America") {
          regional.push(id);
        } else if (breakout && !league.up) {
          if (local) domestic.push(id);
          else if (league.tier <= 1) abroad.push(id);
        }
        pool.push(id);
      }
    }
  }
  // Poor form can put every club above the bid ceiling. At the bottom of
  // the domestic ladder, allow a nearby squad to offer real rotation minutes.
  if (!pool.length && last && prospect && homeOnly && source?.country === home && !topOnly) {
    const bottom = countryLeagues(data, home).at(-1)!;
    for (const id of state.rosters?.[bottom.code] ?? bottom.clubs) {
      const q = marketLevel(data, id);
      if (id === state.club || id === state.parent || q < floor || q > ovr + 4 || q >= ELITE_QUALITY) continue;
      if (expectedMinutes(data, state, id, false) >= K.ROTATION) pool.push(id);
    }
  }
  // Prefer a domestic step and a regional alternative. When only one market
  // has stronger clubs, draw both bids there before widening the search.
  const preferred = regionalStep && !exportProspect
    ? [domestic, regional, [...domestic, ...regional]]
    : breakout ? [domestic, abroad] : [];
  if (!preferred.length) {
    const familiar = relationshipBids(data, state, pool, ovr);
    if (familiar.length) preferred.push(familiar);
    if (preferRegion) preferred.push(regional);
  }
  const steps = prospectBids(data, state, ovr);
  for (const group of steps) for (const id of group) if (!pool.includes(id)) pool.push(id);
  return { pool, preferred: [...steps, ...preferred] };
}

/** Draw in priority order, with an ambitious and a lower-rated buyer when available. */
function pickOffers(data: CareerData, pool: number[], n: number, ovr: number, rng: Rng, preferred: number[][] = []): number[] {
  const chosen: number[] = [];
  // At the top of the rating scale there may be no stronger club left.
  // Still draw the ambitious bid from the strongest eligible buyers.
  const ambitious = pool.filter(id => marketLevel(data, id) > ovr);
  if (!ambitious.length && ovr >= ELITE_QUALITY) {
    const best = Math.max(...pool.map(id => marketLevel(data, id)));
    ambitious.push(...pool.filter(id => marketLevel(data, id) >= best - 2));
  }
  const groups = [...preferred, ambitious, pool.filter((id) => marketLevel(data, id) <= ovr), pool];
  for (let i = 0; chosen.length < n && i < groups.length + n; i++) {
    const left = groups[Math.min(i, groups.length - 1)]!.filter((id) => !chosen.includes(id));
    if (left.length) chosen.push(pick(left, rng));
  }
  return chosen;
}

function pickTransfers(data: CareerData, state: CareerState, pool: number[], ovr: number, rng: Rng,
  preferred: number[][], fixedClub?: number) {
  const chosen = pickOffers(data, pool, fixedClub === undefined ? 2 : 1, ovr, rng, preferred);
  if (fixedClub !== undefined) chosen.unshift(fixedClub);
  // Preserve the ambitious bid, a reunion or the option to sign after a loan.
  // If both bids mean Bench, look for real minutes within the eligible market.
  const plays = (id: number) => expectedMinutes(data, state, id, false) >= K.ROTATION;
  if (chosen.length === 2 && !chosen.some(plays)) {
    // Protect separately scouted markets (e.g. a domestic step and a European offer).
    const group = preferred.find(ids => ids.includes(chosen[1]!));
    const alternatives = (group ?? pool).filter(plays);
    if (alternatives.length) chosen[1] = pick(alternatives, rng);
  }
  if (fixedClub !== undefined) return chosen;
  return chosen.sort((a, b) => marketLevel(data, b) - marketLevel(data, a));
}

/**
 * Offer loans only where the player projects to get more minutes. When no club near his level fits, a youngster's club
 * places him further down its country's ladder, at the clubs where he would play most.
 */
function loanOffers(data: CareerData, state: CareerState, rng: Rng): number[] {
  const current = expectedMinutes(data, state, state.club!);
  if (current >= K.STARTER) return [];
  const minutes = (id: number) => expectedMinutes(data, state, id, true);
  // Compare both squads on first-team terms. Waiving the youth penalty
  // on loan cannot by itself justify a move to an equally strong squad.
  const threshold = state.age < K.YOUTH_AGE ? minutes(state.club!) + K.YOUTH_LOAN_GAIN : current;
  // Both the normal pool and domestic fallback exclude the lender's rivals.
  const eligible = (id: number) => !rivalry(state.club!, id) && minutes(id) > threshold;
  let options = offerPool(data, state).filter(eligible);
  if (!options.length && state.age <= K.LOAN_LAST) {
    const league = data.league.get(state.league!)!;
    const ladder = countryLeagues(data, league.country);
    const q = marketLevel(data, state.club!);
    options = ladder.slice(ladder.indexOf(league)).flatMap(l => state.rosters?.[l.code] ?? l.clubs)
      .filter(id => id !== state.club && marketLevel(data, id) < q && eligible(id))
      .sort((a, b) => minutes(b) - minutes(a)).slice(0, 6);
  }
  const rotation = options.filter(id => minutes(id) >= K.ROTATION);
  return pickOffers(data, rotation.length ? rotation : options, 3, expectedOvr(state), rng)
    .sort((a, b) => marketLevel(data, b) - marketLevel(data, a));
}

/**
 * Loans: a youngster who didn't get much time, from his first season on (or once from 18, to play more); later
 * (senior), a player who hardly played for his club or played badly, even one season into a long deal.
 */
function loanDecision(data: CareerData, state: CareerState, rng: Rng, senior: boolean): Decision | null {
  const last = lastSeason(state);
  if (!last || (state.until ?? Infinity) <= state.age + 1) return null;
  let reason: Decision["reason"];
  if (senior) {
    if (state.age <= K.LOAN_LAST || state.age > K.LOAN_SENIOR_LAST || last.club !== state.club || last.loan) return null;
    if (last.minutes < K.LOAN_BENCH) reason = "bench";
    else if (seasonForm(state.setup.position, last.minutes, last) <= K.LOAN_FORM) reason = "form";
    else return null;
  } else {
    if (state.age < K.LOAN_AGE || state.age > K.LOAN_LAST || last.minutes >= K.ROTATION) return null;
    const trust = youthTrust(state.setup.position, last);
    if (last.club === state.club && (trust >= 0.65 || expectedMinutes(data, state, state.club!) >= K.ROTATION)) return null;
    const prior = seasons(state).at(-2);
    if (prior?.club === last.club && last.minutes < 0.2 && prior.minutes < 0.2 && trust < 0.2) reason = "bench";
    else if (trust >= 0.2) reason = "prospect";
  }
  const loans = loanOffers(data, state, rng);
  if (!loans.length) return null;
  return { kind: "loan", ...(reason ? { reason } : {}), options: [...loans.map((club): Option => ({ kind: "club", club, loan: true })), { kind: "stay" }] };
}

/**
 * Seasons played under the current permanent deal, its loans included. A save from before `signed` counts back through
 * the seasons at the club.
 */
export function served(state: CareerState): number {
  if (state.signed !== undefined) return state.age - state.signed;
  const club = state.parent ?? state.club;
  let n = 0;
  for (const s of seasons(state).reverse()) {
    if (!s.loan && s.club !== club) break;
    n++;
  }
  return n;
}

/**
 * Protect the first season of a long signing or renewal. The initial academy
 * deal is different: a standout can earn domestic bids after his debut.
 */
export function settling(state: CareerState): boolean {
  if (state.age === K.START_AGE + 1 || state.club === null || state.parent !== null || state.until === undefined) return false;
  const n = served(state);
  return n <= 1 && n + state.until - state.age >= K.LONG_DEAL;
}

/** Terms are stable while browsing, including across an intervening event. */
export function contractTerm(state: CareerState, club: number, loan = false): number {
  if (state.decision?.kind === "academy") return 5;
  const draw = createRng(hashSeed(state.setup.seed, "term", state.age, club))();
  if (loan) return Math.min(1 + Math.floor(draw * 2), Math.max(1, (state.until ?? state.age + 3) - state.age - 1));
  const max = state.age >= 35 ? 2 : state.age >= 31 ? 3 : 5;
  return Math.min(K.LAST_AGE + 1 - state.age, 1 + Math.floor(draw * max));
}

function contractDecision(data: CareerData, state: CareerState): Decision | null {
  const last = lastSeason(state);
  const displaced = inactiveReserve(data, state, state.parent ?? state.club);
  if (!last || (state.parent !== null && !displaced)) return null;
  const club = state.club ?? last.club;
  const expired = state.age >= (state.until ?? Infinity);
  const rng = createRng(hashSeed(state.setup.seed, "contract", state.age, club));
  const recent = seasons(state).slice(-3).reverse();
  const struggling = (s: SeasonRecord) => s.club === club && !s.loan &&
    ((s.minutes < 0.15 && youthTrust(state.setup.position, s) < 0.65) || seasonForm(state.setup.position, s.minutes, s) < -0.35);
  const slump = recent.findIndex(s => !struggling(s));
  const streak = slump < 0 ? recent.length : slump;
  const surplus = state.age >= 35 && last.minutes < K.STARTER;
  // A popular regular gets time to recover, but sustained poor form and
  // losing a place in the team can still end a contract.
  const backed = (clubLegacy(state).clubs.get(club)?.affinity ?? 0) >= 45;
  const release = state.age >= 20 && (streak >= 3 || (streak === 2 && rng() < (backed ? 0.15 : 0.45)));
  const reason = displaced ? "released" : state.club === null ? state.decision?.reason :
    expired ? release || last.minutes < 0.2 || (surplus && rng() < (backed ? 0.35 : 0.65)) ? "expired" : "renew" :
    release ? "released" : surplus && !settling(state) && rng() < (backed ? 0.2 : 0.45) ? "youth" :
    state.age >= 20 && rng() < 0.035 ? "finance" : undefined;
  if (!reason) return null;
  const free = reason === "expired" || reason === "released";
  const market = { ...state, club };
  const { pool, preferred } = transferMarket(data, market);
  if ((free || reason === "renew") && !pool.length) {
    // Out-of-contract players can approach the closest available clubs
    // in the division just played. Never jump a division to fill the list.
    const league = data.league.get(last.league) ?? data.league.get(state.league ?? "");
    const candidates = league && (state.rosters?.[league.code] ?? league.clubs);
    const distance = (id: number) => Math.abs(marketLevel(data, id) - last.ovr);
    pool.push(...(candidates ?? last.table.map(r => r[0])).filter(id => id !== club && data.club.has(id) && marketLevel(data, id) < ELITE_QUALITY)
      .sort((a,b) => distance(a) - distance(b)).slice(0, 3));
  }
  if (!pool.length && reason !== "renew") return null;
  const options: Option[] = pickTransfers(data, market, pool, last.ovr, rng, preferred).map(id => ({ kind: "club", club: id }));
  if (reason === "renew") options.push({ kind: "stay" });
  if (state.age >= K.RETIRE_AGE) options.push({ kind: "retire" });
  return { kind: free ? "free" : reason === "renew" ? "renew" : "sale", reason, options };
}

/** The decision after a block (no event). */
export function structuralDecision(data: CareerData, state: CareerState): Decision {
  const rng = createRng(hashSeed(state.setup.seed, "offers", state.step));
  const ovr = expectedOvr(state);
  const clubs = (ids: number[]): Option[] => ids.map((club) => ({ kind: "club", club }));
  const contract = contractDecision(data, state);
  if (contract) return contract;
  if (state.parent !== null && !inactiveReserve(data, state, state.club) && state.age < (state.loanUntil ?? 0))
    return { kind: "continue", options: [{ kind: "stay" }] };
  if (!state.club) return academyDecision(data, state);
  if (state.parent !== null) {
    const loanClub = state.club;
    const { pool, preferred } = transferMarket(data, state, ovr);
    const bids = pickTransfers(data, state, pool, ovr, rng, preferred, loanClub === state.parent || inactiveReserve(data, state, loanClub) ? undefined : loanClub);
    return { kind: "return", options: [...clubs(bids), { kind: "stay" }] };
  }
  // A youngster who barely played goes out on loan even when his club went down. An older player gets offers first.
  const youth = loanDecision(data, state, rng, false);
  if (youth) return youth;
  const bids = () => {
    const { pool, preferred } = transferMarket(data, state, ovr);
    return clubs(pickTransfers(data, state, pool, ovr, rng, preferred));
  };
  if (lastSeason(state)?.relegated)
    return { kind: "relegation", options: [...bids(), { kind: "stay" }] };
  const senior = loanDecision(data, state, rng, true);
  if (senior) return senior;
  if (state.age < K.TRANSFER_AGE && !settling(state)) {
    const steps = prospectBids(data, state, ovr);
    if (steps.length) {
      const early = pickTransfers(data, state, steps.flat(), ovr, rng, steps);
      return { kind: "transfer", options: [...clubs(early), { kind: "stay" }] };
    }
  }
  const retire = state.age >= K.RETIRE_AGE ? [{ kind: "retire" } as const] : [];
  if (state.age >= K.TRANSFER_AGE && settling(state)) return { kind: "continue", reason: "settling", options: [{ kind: "stay" }, ...retire] };
  if (state.age >= K.TRANSFER_AGE)
    return {
      kind: "transfer",
      options: [...bids(), { kind: "stay" }, ...retire],
    };
  return { kind: "continue", options: [{ kind: "stay" }] };
}

/** The events that can come now. */
function eligibleEvents(data: CareerData, state: CareerState): EventKind[] {
  const last = lastSeason(state);
  const events: EventKind[] = ["nutrition", "pain", "trainer"];
  if (K.NEW_ROLE[state.setup.position] && state.club !== null && expectedMinutes(data, state, state.club) < K.MINUTES_MAX)
    events.push("position");
  if (state.age >= 25) events.push("mentor");
  if (state.age >= K.CAPTAIN_AGE && last && last.minutes >= K.STARTER && !last.loan &&
    last.ovr >= squadLevel(data, state, last.club).minimum && canOfferCaptaincy(state, last.club)) {
    events.push("captain");
    if ((clubLegacy(state).clubs.get(last.club)?.affinity ?? 0) >= 45) events.push("captain");
  }
  return events;
}

/** The next decision: sometimes an event first. */
function nextDecision(data: CareerData, state: CareerState): Decision {
  if (state.parent !== null && inactiveReserve(data, state, state.club)) return structuralDecision(data, state);
  const contract = contractDecision(data, state);
  if (contract) {
    if (contract.kind === "free") {
      delete state.loanUntil;
      state.parent = null;
      state.parentLeague = null;
      delete state.until;
      delete state.signed;
      state.club = null;
      state.league = null;
    }
    return contract;
  }
  const rng = createRng(hashSeed(state.setup.seed, "event", state.step));
  if (rng() < K.EVENT_CHANCE) return { kind: "event", event: pick(eligibleEvents(data, state), rng), options: [{ kind: "accept" }, { kind: "decline" }] };
  return structuralDecision(data, state);
}

/** Plays one season at his club. */
function playSeason(data: CareerData, state: CareerState, block: BlockRecord, index: number, matches?: MatchResult[], interactive = false): SeasonRecord {
  const rng = createRng(hashSeed(state.setup.seed, "league", state.league!, state.age));
  const position = state.effects.role ?? state.setup.position;
  const club = data.club.get(state.club!)!;
  const opening = expectedOvr(state);
  let minutes = expectedMinutes(data, state, club.id, block.loan) * state.effects.minutes;
  if (state.effects.rest && index === 0) minutes *= K.REST_MINUTES;
  minutes = clamp(minutes, K.MINUTES_MIN / 2, K.MINUTES_MAX);
  const world = seasonData(data, state);
  const runs: Runs = new Map();
  const history = seasons(state);
  const previous = history.at(-1);
  const baseline = seasonExpectations(world, qualifiers(previous));
  const adjustment = adaptation(data, history, club.id, state.league!, state.traits.adaptability, state.setup.seed, position);
  // A newly accepted offer already includes the boost for its first season.
  const retained = !state.effects.captain && keepsArmband(state, history);
  const boost = state.effects.boost + (retained ? K.CAPTAIN_CLUB : 0);
  const input = { league: state.league!, club: club.id, ovr: opening, minutes, position, boost,
    consistency: state.traits.consistency, adaptation: adjustment,
    playerSeed: hashSeed(state.setup.seed, state.blocks.length - 1, index) };
  const fixtures: LeagueFixture[] = [];
  // Use the same league stream as advanceDivisions, wherever the player signs.
  const out = simulateSeason(world, input, rng, matches, fixtures);
  out.apps = youthAppearances(state.setup, state.age, minutes, world.league.get(state.league!)!.games);
  const trained = develop(state.dev, minutes, club.q, state.age, state.traits.professionalism);
  // Learning a role takes training time. Never discount a loss or past gains.
  state.dev = state.effects.role && trained > state.dev
    ? state.dev + (trained - state.dev) * K.POSITION_TRAINING : trained;
  const record: SeasonRecord = {
    age: state.age,
    club: club.id,
    league: state.league!,
    ovr: opening,
    minutes: Math.round(minutes * 100) / 100,
    apps: out.apps,
    goals: out.goals,
    assists: out.assists,
    cleanSheets: out.cleanSheets,
    expectedPlace: baseline.get(club.id)?.position,
    place: out.place,
    title: out.title,
    promoted: out.promoted,
    relegated: out.relegated,
    loan: block.loan,
    captain: state.effects.captain || retained,
    ...(state.effects.mentor && { mentored: true }),
    ...(state.effects.role && { role: state.effects.role }),
    value: K.VALUE_BASE,
    table: out.table,
    fixtures,
    performance: out.performance,
  };
  const pending = completeSeason(world, state, record, history, input, {
    interactive, runs, continentalExpectation: baseline.get(club.id)?.continental,
  });
  if (pending) state.pendingTournament = pending;
  else state.dynamicPotential = nextPotential(state, record, previous, world.league.get(record.league)!.tier);
  const message = managerMessage(state, history, record, adjustment);
  if (message) record.manager = message;
  advanceDivisions(world, state, record);
  developClubs(world, state, record, history, baseline, runs, data.clubEventMode, record.age >= K.LAST_AGE);
  state.age++;
  return record;
}

/** One season per block. Existing multi-season blocks stay intact. */
function playBlock(data: CareerData, state: CareerState, loyalty?: LoyaltyChoice, highlights?: MatchResult[][], interactive = false) {
  const block: BlockRecord = { club: state.club!, league: state.league!, q: Math.round(data.club.get(state.club!)!.q * 10) / 10, loan: state.parent !== null, seasons: [] };
  state.blocks.push(block);
  const games: MatchResult[] = [];
  const year = playSeason(data, state, block, 0, highlights ? games : undefined, interactive);
  if (loyalty) year.loyalty = loyalty;
  block.seasons.push(year);
  highlights?.push(games);
  state.effects = { ...NO_EFFECTS };
}

/** Applies an event's choice. */
function applyEvent(state: CareerState, event: EventKind, accepted: boolean) {
  const rng = createRng(hashSeed(state.setup.seed, "outcome", state.step));
  const result: EventResult = { kind: event, accepted };
  let development = 0;
  if ((event === "nutrition" || event === "trainer") && accepted) {
    const plan = K.DEVELOPMENT_PLANS[event];
    const good = rng() < plan.chance;
    development = good ? plan.gain : plan.setback;
    result.outcome = good ? "good" : "bad";
  }
  if (event === "position" && accepted) {
    state.effects.role = K.NEW_ROLE[state.setup.position];
    if (state.effects.role) state.effects.minutes *= K.POSITION_MINUTES;
  }
  if (event === "mentor" && accepted) {
    state.effects.mentor = true;
    state.effects.boost += K.MENTOR_CLUB;
    state.effects.minutes *= K.MENTOR_MINUTES;
  }
  if (event === "pain") {
    if (accepted) {
      const hurt = rng() < K.PAIN_RISK;
      if (hurt) development = K.PAIN_COST;
      result.outcome = hurt ? "bad" : "good";
    } else {
      state.effects.rest = true;
      development = K.REST_UP;
    }
  }
  if (event === "captain" && accepted) {
    state.effects.boost += K.CAPTAIN_CLUB;
    state.effects.captain = true;
  }
  if (development) state.eventDev = (state.eventDev ?? 0) + development;
  state.lastEvent = result;
}

/** Takes option `index` of the current decision: the new state (the given one is left as it was). */
export function choose(data: CareerData, current: CareerState, index: number, highlights?: MatchResult[][],
  tournamentMode: "instant" | "interactive" = "instant"): CareerState {
  if (current.pendingTournament) return current;
  // Completed blocks are immutable. Share their archives instead of copying every league on each decision.
  const state: CareerState = structuredClone({ ...current, blocks: [], evolution: undefined });
  state.blocks = current.blocks.slice();
  state.evolution = current.evolution ?? migrateClubs(data, current);
  data = careerDataForSave(data, state);
  const decision = state.decision;
  const option = decision?.options[index];
  if (!decision || !option || state.retired) return state;
  // A stale loan card must never send a player to a rival.
  if (option.kind === "club" && option.loan && state.club !== null && rivalry(state.club, option.club))
    return { ...state, decision: structuralDecision(data, state) };
  if (state.club !== null) state.until ??= state.age + 3;
  if (decision.kind === "academy") delete state.youth;
  // Record the offering club before a transfer can change it. Both the
  // manager event and a promise to stay count, whatever the answer.
  const offer = loyaltyOffer(data, current);
  if (state.club !== null && (decision.event === "captain" || offer?.kind === "armband")) {
    (state.captainOffers ??= []).push(state.club);
  }
  state.step++;
  if (decision.kind === "event") {
    applyEvent(state, decision.event!, option.kind === "accept");
    state.decision = structuralDecision(data, state);
    return state;
  }
  state.lastEvent = null;
  if (option.kind === "club" && option.loan) state.loaned = true;
  if (option.kind === "retire") {
    state.retired = true;
    state.decision = null;
    return state;
  }
  if (!state.rosters) {
    state.rosters = initialRosters(data, state);
    if (state.club !== null) state.league = divisionOf(data, state, state.club);
    if (state.parent !== null) state.parentLeague = divisionOf(data, state, state.parent);
  }
  if (option.kind === "club") {
    // A transfer or loan starts a new spell, including a later return.
    delete state.captainOffers;
    // The armband stays at the club that offered it.
    if (state.effects.captain) {
      state.effects.captain = false;
      state.effects.boost -= K.CAPTAIN_CLUB;
    }
    if (option.loan) {
      state.loanUntil = state.age + contractTerm(state, option.club, true);
      state.parent = state.club;
      state.parentLeague = state.league;
    } else {
      state.until = state.age + contractTerm(state, option.club);
      state.signed = state.age;
      delete state.loanUntil;
      state.parent = null;
      state.parentLeague = null;
    }
    state.club = option.club;
    state.league = divisionOf(data, state, option.club);
  } else if (option.kind === "stay" && decision.kind === "return") {
    delete state.loanUntil;
    state.club = state.parent;
    state.league = state.parentLeague;
    state.parent = null;
    state.parentLeague = null;
  }
  if (decision.kind === "renew" && option.kind === "stay") {
    state.until = state.age + contractTerm(state, state.club!);
    state.signed = state.age;
  }
  if (option.kind === "stay" && offer?.kind === "armband") {
    state.effects.captain = true;
    state.effects.boost += K.CAPTAIN_CLUB;
  }
  playBlock(data, state, loyaltyChoice(current, option, offer), highlights, tournamentMode === "interactive");
  return finishBlock(data, state);
}

/** Rebuild the visible draw from the seed and cursor. No future results in the save. */
export function currentTournament(state: CareerState) {
  const pending = state.pendingTournament;
  if (!pending) return;
  const year = lastSeason(state);
  if (year) return resumeTournament(state.setup, year.age, year.ovr, pending.played);
}

export function advanceTournament(state: CareerState, action: "next" | "skip" = "next"): CareerState {
  const pending = state.pendingTournament;
  const stage = currentTournament(state);
  if (!pending || !stage || stage.done) return state;
  const year = lastSeason(state)!;
  const played = action === "skip" ? resumeTournament(state.setup, year.age, year.ovr, Infinity)!.record.games.length : pending.played + 1;
  return { ...state, pendingTournament: { ...pending, played } };
}

/** Commit the final record exactly once, before potential, retirement or transfer decisions. */
export function finishTournament(data: CareerData, current: CareerState): CareerState {
  const pending = current.pendingTournament;
  const stage = currentTournament(current);
  if (!pending || !stage?.done) return current;
  const blocks = current.blocks.slice();
  blocks[blocks.length - 1] = structuredClone(blocks.at(-1)!);
  const state = { ...current, blocks };
  delete state.pendingTournament;
  const year = lastSeason(state)!;
  finishInternational(pending.ballot, state.setup, year, stage.record);
  state.dynamicPotential = nextPotential(state, year, seasons(state).at(-2), pending.ballot.tier);
  return finishBlock(data, state);
}

function finishBlock(data: CareerData, state: CareerState) {
  if (state.pendingTournament) state.decision = null;
  else if (state.age > K.LAST_AGE) {
    state.retired = true;
    state.decision = null;
  } else state.decision = nextDecision(careerDataForSave(data, state), state);
  return state;
}

/** League codes and cup names use the same keys as the trophy cabinet. */
export function seasonTitles(year: SeasonRecord) {
  const cups = (year.cups ?? []).filter(c => c.winner === year.club).map(c => c.name);
  if (year.tournament?.won) cups.push(year.tournament.cup);
  return year.title ? [year.league, ...cups] : cups;
}

/** The career's totals for the end card. */
export function summary(state: CareerState) {
  const all = seasons(state);
  const titles: { age: number; club: number; league: string; nation?: string }[] = [];
  const clubs = new Map<number, { club: number; seasons: number; apps: number; goals: number; assists: number; titles: number; loan: boolean }>();
  for (const s of all) {
    const entry = clubs.get(s.club) ?? { club: s.club, seasons: 0, apps: 0, goals: 0, assists: 0, titles: 0, loan: true };
    entry.seasons++;
    entry.apps += s.apps;
    entry.goals += s.goals;
    entry.assists += s.assists;
    for (const league of seasonTitles(s)) {
      if (s.tournament?.cup === league) {
        titles.push({ age: s.age, club: s.club, league, nation: state.setup.country });
        continue;
      }
      entry.titles++;
      titles.push({ age: s.age, club: s.club, league });
    }
    entry.loan &&= s.loan;
    clubs.set(s.club, entry);
  }
  const sum = (key: "apps" | "goals" | "assists" | "cleanSheets") => all.reduce((n, s) => n + s[key], 0);
  return {
    peakOvr: Math.max(0, ...all.map((s) => s.ovr)),
    peakValue: Math.max(0, ...all.map((s) => s.value)),
    seasons: all.length,
    apps: sum("apps"),
    goals: sum("goals"),
    assists: sum("assists"),
    cleanSheets: sum("cleanSheets"),
    titles,
    awards: all.flatMap(s => (s.awards ?? []).map(award => ({ award, age: s.age, club: s.club }))),
    clubs: [...clubs.values()],
  };
}
