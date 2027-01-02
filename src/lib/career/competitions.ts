import type { Runs } from "./evolution.ts";
import { qualificationSlots } from "./continental.ts";
import { continentOf } from "../../config/continents.ts";
import { sampleDixonColes } from "../../engine/match.ts";
import { createRng, type Rng } from "../../engine/rng.ts";
import { EARLY_CAREER_END, FULL_SHARE, PROFILE, PROFILES, ROTATION, STARTER, TIER_FACTOR, type Position } from "./constants.ts";
import type { CareerData } from "./data.ts";
import { clamp, developmentRate, hashSeed, marketValue, outputAboveRole, seasonForm, seasonOvr, sustainedOutput, trajectory, type SeasonInput } from "./engine.ts";
import { internationalSeason } from "./national.ts";
import { tournament, tournamentStage, type TournamentRecord } from "./tournaments.ts";
import type { CareerSetup, CareerState, SeasonRecord } from "./game.ts";
import type { PlayerLine } from "./progress.ts";

const domestic: Record<string, string[]> = {
  England: ["FA Cup", "EFL Cup"], Germany: ["DFB-Pokal"], Brazil: ["Copa do Brasil"],
  France: ["Coupe de France"], Spain: ["Copa del Rey"], Italy: ["Coppa Italia"],
  Portugal: ["Taça de Portugal"], Netherlands: ["KNVB Beker"], Belgium: ["Croky Cup"],
  Austria: ["ÖFB-Cup"], Turkey: ["Türkiye Kupası"], Greece: ["Greek Cup"],
  Scotland: ["Scottish Cup", "Scottish League Cup"], Japan: ["Emperor’s Cup"],
  USA: ["US Open Cup"], "Saudi Arabia": ["King’s Cup"], Argentina: ["Copa Argentina"],
  Chile: ["Copa Chile"], Colombia: ["Copa Colombia"], Paraguay: ["Copa Paraguay"],
  Uruguay: ["Copa AUF Uruguay"], Peru: ["Copa Bicentenario"], Ecuador: ["Copa Ecuador"],
};
const europe = ["Champions League", "Europa League", "Conference League"];
const america = ["Libertadores", "Sudamericana"];
// Exclusive places in the previous top-flight table, in competition order.
/** A top flight's continental places as table zones (1-based, inclusive), in competition order, toned as on league pages (Sudamericana green): none elsewhere. */
export function continentalZones(code: string, legacy = false) {
  const sizes = qualificationSlots(legacy)[code];
  if (!sizes) return [];
  const names = sizes.length === 3 ? europe : america;
  let start = 0;
  return sizes.map((count, i) => {
    const zone = { name: names[i]!, tone: names === america && i === 1 ? 2 : i, from: start + 1, to: start + count };
    start += count;
    return zone;
  });
}

/** The recap shows titles and changes of division separately. */
export function leagueFinish(code: string, place: number, teams: number, down: number) {
  const zone = continentalZones(code).find(z => place >= z.from && place <= z.to);
  if (zone) return { kind: "qualified", competition: zone.name } as const;
  const lastSafe = teams - down;
  if (down > 0 && place <= lastSafe && place > lastSafe - 4) return { kind: "stayed" } as const;
  if (place <= teams / 4 || place > teams * 0.75) return { kind: "position" } as const;
  return { kind: "midTable" } as const;
}

export function qualifiers(previous?: SeasonRecord) {
  const fields = new Map<string, number[]>();
  if (!previous) return fields;
  for (const [code, sizes] of Object.entries(qualificationSlots(!previous.continentalFormat))) {
    const table = previous.league === code ? previous.table : previous.leagues?.[code]?.table;
    if (!table) continue;
    let start = 0;
    const names = sizes.length === 3 ? europe : america;
    for (const [i, count] of sizes.entries()) {
      const name = names[i]!;
      fields.set(name, [...fields.get(name) ?? [], ...table.slice(start, start + count).map(r => r[0])]);
      start += count;
    }
  }
  return fields;
}

interface CupGame {
  opponent: number;
  gf: number;
  ga: number;
  /** Single games include the shootout. For a leg this is the match result only. */
  won: boolean;
  round: number;
  leg?: 1 | 2;
  appeared?: boolean;
  /** Recorded once, on the return leg, from the player's club's perspective. */
  aggregate?: { gf: number; ga: number; advanced: boolean };
}

export interface Cup extends PlayerLine {
  name: string;
  winner: number;
  games: CupGame[];
  topScorer: boolean;
}
export type Award = { kind: "scorer"; competition: string; goals: number } | { kind: "ballon" | "fifa" };

// Distribute the actual remaining goals among anonymous squad members.
// Equal leaders share the award. Shootout goals never enter this count.
function leads(goals: number, club: number, scores: Map<number, number>, rng: Rng) {
  if (!goals) return false;
  for (const [id, total] of scores) {
    const squad = Array<number>(12).fill(0);
    for (let i = id === club ? goals : 0; i < total; i++) {
      const scorer = Math.floor(12 * rng() ** 1.9);
      if (++squad[scorer]! > goals) return false;
    }
  }
  return true;
}

/** Only the Libertadores match calculation compresses large strength gaps.
 * Keep recent form, club development and preseason comparisons on their own scales. */
export function cupGap(name: string, difference: number) {
  if (name !== "Libertadores" || Math.abs(difference) <= 8) return difference;
  return Math.sign(difference) * (8 + (Math.abs(difference) - 8) / 2);
}

function cupScore(gap: number, rng: Rng) {
  return sampleDixonColes({ home: 1.4 * Math.exp(gap), away: 1.25 * Math.exp(-gap) }, 0, rng);
}

export function knockout(data: CareerData, state: CareerState, s: SeasonRecord, name: string, entrants: number[], runs?: Runs): Cup {
  const rng = createRng(hashSeed(state.setup.seed, s.age, name));
  const stats = runs || name === "Champions League" ? createRng(hashSeed(state.setup.seed, s.age, name, "appearances")) : rng;
  const profile = PROFILES[PROFILE[s.role ?? state.setup.position]];
  const cup: Cup = { name, winner: 0, games: [], apps: 0, goals: 0, assists: 0, cleanSheets: 0, topScorer: false };
  const scores = new Map<number, number>();
  let field = entrants.slice();
  while (field.length > 1) {
    for (let i = field.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [field[i], field[j]] = [field[j]!, field[i]!];
    }
    const round = 2 ** Math.ceil(Math.log2(field.length));
    const byes = round - field.length;
    const next = field.slice(0, byes);
    for (let i = byes; i < field.length; i += 2) {
      const a = field[i]!, b = field[i + 1]!;
      const recentGap = (data.recentForm?.get(a) ?? 0) - (data.recentForm?.get(b) ?? 0);
      const quality = (id: number) => data.evolution?.clubs[id]?.[0] ?? data.club.get(id)!.q;
      const gap = clamp(cupGap(name, quality(a) - quality(b)) / 32 + recentGap, -1, 1);
      const first = cupScore(gap, rng);
      const second = name === "Champions League" && round >= 4 && round <= 16
        ? cupScore(-gap, createRng(hashSeed(state.setup.seed, s.age, name, "return", round, a, b)))
        : undefined;
      // Reverse the venues. Only a tied aggregate goes to penalties, with no away-goals rule.
      const totalA = first.home + (second?.away ?? 0);
      const totalB = first.away + (second?.home ?? 0);
      const winner = totalA === totalB ? (rng() < 0.5 ? a : b) : totalA > totalB ? a : b;
      next.push(winner);
      runs?.set(winner === a ? b : a, { name, round });
      scores.set(a, (scores.get(a) ?? 0) + totalA);
      scores.set(b, (scores.get(b) ?? 0) + totalB);
      if (a !== s.club && b !== s.club) continue;
      const ownFirst = a === s.club;
      const opponent = ownFirst ? b : a;
      const advanced = winner === s.club;
      const game = (goalsA: number, goalsB: number, leg?: 1 | 2) => {
        const gf = ownFirst ? goalsA : goalsB;
        const ga = ownFirst ? goalsB : goalsA;
        const appeared = stats() < s.minutes / FULL_SHARE;
        const match: CupGame = { opponent, gf, ga, won: leg ? gf > ga : advanced, round };
        if (leg) {
          match.leg = leg;
          match.appeared = appeared;
          if (leg === 2) match.aggregate = {
            gf: ownFirst ? totalA : totalB, ga: ownFirst ? totalB : totalA, advanced,
          };
        }
        cup.games.push(match);
        if (!appeared) return;
        cup.apps++;
        if (profile.cleanSheets && !ga) cup.cleanSheets++;
        for (let g = 0; g < gf; g++) {
          const draw = stats();
          if (draw < profile.goals) cup.goals++;
          else if (draw < profile.goals + profile.assists) cup.assists++;
        }
      };
      game(first.home, first.away, second ? 1 : undefined);
      if (second) game(second.away, second.home, 2);
    }
    field = next;
  }
  cup.winner = field[0]!;
  runs?.set(cup.winner, { name, round: 1 });
  cup.topScorer = leads(cup.goals, s.club, scores, stats);
  return cup;
}

const lateForm = (output: number) => clamp((output - 0.1) / 0.26, 0, 1);

export function finishRating(data: CareerData, state: CareerState, s: SeasonRecord, input: SeasonInput, previous?: SeasonRecord) {
  const path = trajectory(state.setup.seed, state.setup.position, state.traits);
  const forecast = state.dynamicPotential;
  // A player who has already surpassed the original projection has proved
  // that its fulfilment estimate was too low. Keep their timing and wear.
  if (input.ovr > state.potential) path.fulfilment = 1;
  // Training and upward revisions often describe the same progress.
  const revision = Math.max(0, forecast - state.potential);
  const training = state.dev > 0 ? Math.max(0, state.dev * 0.65 - revision) : state.dev;
  // Event development is independent of both training and forecast revisions.
  let projected = seasonOvr(path, forecast, training + (state.eventDev ?? 0), s.age, input, s, state.initialOvr);
  const excess = sustainedOutput(input.position, s);
  const output = lateForm(excess);
  const league = data.league.get(s.league)!;
  const maturity = clamp((34 - s.age) / 4, 0, 1);
  let earned = 0;
  // First-team exposure makes training productive even before a youngster
  // earns rotation minutes. Credit it once, alongside the other estimates.
  if (s.age <= 20 && s.apps > 0 && s.minutes < ROTATION && input.ovr < data.club.get(s.club)!.q) {
    const exposure = Math.min(1, s.apps / 15, s.minutes / 0.25);
    const dedication = (state.traits.professionalism - 1) / 19;
    const room = clamp((forecast + 2 * dedication - input.ovr) / 5, 0, 1);
    const progress = exposure * (0.85 + 1.45 * dedication) * room;
    earned = Math.round(progress);
  }
  if (s.age > EARLY_CAREER_END && maturity && output) {
    const prior = previous && previous.age === s.age - 1 ? lateForm(sustainedOutput(input.position, previous)) : 0;
    // A second strong year needs less spectacular per-game numbers.
    const breakout = clamp((output - 0.75) * 4, 0, 1);
    const repeat = clamp((prior - 0.75) * 4, 0, 1) * Math.sqrt(output);
    const recognised = s.title || s.awards?.some(a => a.kind === "scorer" && a.competition === s.league);
    const proof = Math.max(breakout, repeat * 1.5) * (recognised ? 1 : 0.5);
    const level = 87 - 6 * league.tier;
    // Diminishing returns prevent a low opening rating from magnifying a single year.
    const gap = Math.max(0, level - input.ovr);
    const progress = 4 * Math.asinh(gap / 8);
    earned = Math.round(progress * proof * maturity * Math.exp(-league.tier));
  }
  // An exceptional full season can reveal ability even when the age curve
  // is flat. Require sustained production as well as role-adjusted form.
  // Compare with the existing estimates so the same season never pays twice.
  if (output && s.age < path.decline) {
    const form = seasonForm(input.position, s.minutes, s);
    const surprise = Math.max(0, form - 0.6 - league.tier * 0.05);
    const headroom = clamp((99 - input.ovr) / 14, 0, 1);
    earned = Math.max(earned, Math.round(12 * surprise * output * headroom));
  }
  // Normal form saturates long before a record season. Use the actual margin
  // above the role here, with less room at high ratings and in weaker leagues.
  if (s.apps >= 24 && s.minutes >= ROTATION && output) {
    const advantage = Math.max(0, input.ovr - data.club.get(s.club)!.q - 9);
    const adjusted = excess - advantage * 0.025;
    // Sustained form can offset age-related losses before it earns an increase.
    if (s.age >= path.decline && projected < input.ovr) {
      const protection = lateForm(adjusted - 0.04 * league.tier);
      projected += Math.round((input.ovr - projected) * protection);
    }
    const margin = Math.max(0, adjusted - 0.4);
    const room = 1 / (1 + (Math.max(0, input.ovr - 70) / 9) ** 2);
    // A veteran can show ability beyond the forecast even when training gains
    // have slowed. Phase in that evidence only for sustained, exceptional output.
    // The margin keeps scaling after the recognition weight reaches full strength.
    const recognition = 0.4 * clamp(margin / 0.3, 0, 1) / (1 + 0.3 * league.tier);
    const weight = Math.max(developmentRate(s.age), recognition);
    // A full season of exceptional league production can establish a higher
    // playing level even when age and OVR leave little natural growth.
    // As natural growth slows, weigh top-flight performances against the
    // strength of the opposition. Lower divisions retain the squad adjustment.
    const sample = clamp(((s.leagueStats?.apps ?? 0) - 20) / 10, 0, 1);
    const headroom = 1 / (1 + (Math.max(0, input.ovr - 82) / 9) ** 2);
    // Bridge the early thirties before the usual late-career decline takes over.
    const maturityWeight = clamp(Math.min(s.age - 27, 37 - s.age) / 4, 0, 1);
    const exceptional = Math.max(0, (league.up ? adjusted : excess) - 0.5);
    const proven = 2 * Math.asinh(16 * exceptional) * sample * headroom * maturityWeight / (1 + 0.4 * league.tier ** 2);
    const gain = 20 * margin * weight * room / (1 + 0.08 * league.tier);
    earned = Math.max(earned, Math.round(gain), Math.round(proven));
  }
  // Credit the better estimate once. The forecast is updated after voting.
  s.ovr = Math.min(99, earned ? Math.max(projected, input.ovr + earned) : projected);
  // Form still affects selection and bids immediately. Before physical decline
  // require sustained struggles for a lasting loss of ability.
  if (s.age < path.decline && s.ovr < input.ovr) {
    const struggling = (y: SeasonRecord) => y.minutes < 0.2 || seasonForm(input.position, y.minutes, y) < -0.25;
    const loss = previous && struggling(previous) && struggling(s) ? 2 : 0;
    s.ovr = Math.max(s.ovr, input.ovr - loss);
  }
  s.value = Math.round(marketValue(s.ovr, s.age));
}

// Knockout rounds are recorded as the number of teams left in the draw.
// Only a winner can earn the full World Cup performance bonus.
const worldCupExitWeight: Record<number, number> = { 32: 0.1, 16: 0.25, 8: 0.4, 4: 0.6, 2: 0.8 };

/** Estimate expectations before the season. Never carry a lower division's
 * title odds into the top flight or use this year's finish to predict it. */
function worldBallot(data: CareerData, s: SeasonRecord, continentalExpectation?: number) {
  const club = data.club.get(s.club)!;
  const league = data.league.get(s.league)!;
  // A quarter of the title market or a 0.3 log-strength advantage marks
  // a favourite. Recent form tracks the preceding five seasons on that scale.
  const strength = (club.c - league.tier * Math.log(TIER_FACTOR)) / 0.3;
  const opening = club.league === s.league && club.odds !== undefined
    ? Math.sqrt(Math.min(1, club.odds / 25)) : strength;
  const form = data.recentForm?.get(s.club) ?? 0;
  const expectation = clamp((2 * opening + strength) / 3 + form / 0.3, 0, 1);
  // Use the opening field of qualifiers for a major continental win. Retain
  // the old estimate for standalone season records without a preseason field.
  const reputation = 0.3 * club.heritage + 0.7 * expectation;
  return {
    country: league.country, tier: league.tier, up: !!league.up,
    continentalWeight: 0.95 * (1 - (continentalExpectation ?? expectation)) ** 2,
    domesticWeight: s.title ? 0.65 * (1 - expectation) ** 2 : 0.65 * reputation - 0.51,
  };
}

// Club strength and divisions can change while a tournament is pending.
// Keep the opening expectations for the vote, without saving the whole field.
type WorldBallot = ReturnType<typeof worldBallot>;
export type PendingTournament = Pick<TournamentRecord, "cup" | "year"> & {
  played: number;
  ballot: WorldBallot;
};

/** A decisive knockout run can carry a scoring champion or treble winner.
 * Use the same form and output scales as the regular ballot. A weak league
 * season, ordinary club totals or a short run reduce the available credit. */
function scoringCampaign(position: Position, s: SeasonRecord, cup: Cup, benchmark: number, domesticScorer: boolean) {
  if (!s.leagueStats || s.leagueStats.apps < 14 || s.apps < 20) return 0;
  const league = outputAboveRole(position, s.leagueStats) / benchmark;
  const season = outputAboveRole(position, s) / benchmark;
  const continental = clamp(outputAboveRole(position, cup) / benchmark, 0, 1.5);
  // Full weight needs five appearances, at least normal league production
  // and above-average returns across the whole season.
  const support = clamp(Math.min((cup.apps - 2) / 3, 1 + 5 * league, season / 0.35, continental), 0, 1);
  const output = (Math.min(1.8, season) + continental) / 2;
  const scoringTitles = (cup.topScorer ? 1 : 0) + (domesticScorer ? 1 : 0);
  return support * (4 + 5 * output + scoringTitles);
}

/** World voting uses the completed season. */
export function worldAwardChances(data: CareerData, position: Position, s: SeasonRecord, continentalExpectation?: number) {
  return ballotChances(worldBallot(data, s, continentalExpectation), position, s);
}

function ballotChances(league: WorldBallot, position: Position, s: SeasonRecord) {
  if (league.up || s.minutes < STARTER) return { ballon: 0, fifa: 0 };
  const form = seasonForm(position, s.minutes, s);
  const profile = PROFILES[PROFILE[position]];
  // Clean sheets are shared with the whole defence. Require more than a
  // strong team record, especially for full-backs with attacking returns.
  const attack = profile.goals + profile.assists;
  const benchmark = profile.cleanSheets ? 0.4 + 0.5 * attack : 0.3 + 0.7 * attack;
  const output = sustainedOutput(position, s) / benchmark;
  const qualifies = form >= 0.4 && output >= 0.5;
  if (!qualifies && !s.title) return { ballon: 0, fifa: 0 };

  // Only credit this year's medals and cups the player helped win.
  let honours = s.title ? 3 : 0;
  let continentalCup: Cup | undefined;
  let domesticChampion = false;
  let domesticScorer = false;
  for (const cup of s.cups ?? []) {
    if (cup.winner !== s.club || cup.apps < 3) continue;
    if (cup.name === europe[0] || cup.name === america[0]) {
      continentalCup = cup;
      honours += 4;
    } else {
      if (domestic[league.country]?.includes(cup.name)) {
        domesticChampion = true;
        domesticScorer ||= cup.topScorer;
      }
      honours++;
    }
  }
  // Take the stronger case once. A cup run cannot stack with an already
  // exceptional league season or unlock the high-output dominance bonus.
  const continentalChampion = !!continentalCup;
  const campaign = s.title && continentalCup && (continentalCup.topScorer || domesticChampion)
    ? scoringCampaign(position, s, continentalCup, benchmark, domesticScorer) : 0;
  if (!qualifies && !campaign) return { ballon: 0, fifa: 0 };
  const finals = s.tournament;
  if (finals?.won && finals.apps >= 3) honours += finals.cup === "world" ? 5 : 2;

  // The team's last game determines progress even if the player missed a match.
  // Appearances and output determine how much of that credit the player earns.
  let impact = 0;
  if (finals?.cup === "world" && finals.apps >= 4) {
    const round = finals.games.at(-1)?.round ?? 0;
    const progress = finals.won ? 1 : worldCupExitWeight[round] ?? 0;
    const performance = outputAboveRole(position, finals) / benchmark;
    impact = progress * clamp(2 * performance - 1, 0, 1) * Math.min(1, finals.apps / 6);
  }

  // Continuous recognition across the rating bands: 80–84 good, 85–86 very
  // good, 87–89 top level and 90+ legendary. OVR alone has diminishing returns.
  const rating = s.ovr <= 88 ? s.ovr : 88 + Math.log1p(s.ovr - 88) / 3;
  const recognition = 1 / (1 + Math.exp(1.15 * (87 - rating)));
  const individual = Math.max(campaign, qualifies ? 4 * form + 5 * Math.min(1.8, output) : 0);
  const score = (rating - 85) / 3 + individual + honours + 2 * impact - 4 * league.tier;

  // For strikers the bonus builds from 1.18 to 1.51 contributions per
  // appearance. Both league and overall production must support it.
  const dominance = qualifies ? clamp((output - 1.1) / 0.6, 0, 1) * form : 0;
  const double = s.title && continentalChampion;
  const clubWeight = double ? 0 : continentalChampion ? league.continentalWeight : league.domesticWeight;
  const legendary = clamp((s.ovr - 89) / 10, 0, 1) * dominance ** 2;
  // Exceptional 90+ doubles can reach half of European visibility on club
  // results alone. A standout World Cup can close the remaining gap.
  const clubVisibility = double ? 0.4 + 0.1 * legendary : 0.4;
  const visibility = continentOf(league.country) === "Europe" ? 1 : clubVisibility + (1 - clubVisibility) * impact;
  // Keep the double's advantage. From 89 OVR, outstanding players can also
  // earn extra votes with one major title or even in a trophyless season.
  const stature = 1 - Math.exp(-Math.max(0, s.ovr - 88) / 2.5);
  const weight = double ? 3 * recognition ** 2
    : stature * (continentalChampion ? 1.1 : s.title ? 0.85 : 0.75);
  // Soften the cutoff for exceptional 90+ seasons. Below the transition the
  // margin decays exponentially, matching the ordinary curve in value and slope.
  const transition = 2.25 * Math.sqrt(legendary);
  const chance = (threshold: number, exponent: number) => {
    const margin = score - threshold;
    const adjusted = transition > 0 && margin < transition
      ? transition * Math.exp(margin / transition - 1) : margin;
    // Keep both endpoints fixed. Club standing cannot qualify a player on
    // its own or push a single title beyond the double's voting ceiling.
    const share = clamp(adjusted / 9, 0, 1);
    const base = recognition * (share + clubWeight * share * (1 - share)) ** exponent;
    if (!dominance || !weight) return visibility * base;
    return visibility * (1 - (1 - base) ** (1 + dominance * weight));
  };
  return { ballon: chance(11, 2), fifa: chance(10.5, 1.6) };
}

export function worldAwards(data: CareerData, setup: CareerSetup, s: SeasonRecord, continentalExpectation?: number): Award[] {
  return vote(worldBallot(data, s, continentalExpectation), setup, s);
}

function vote(ballot: WorldBallot, setup: CareerSetup, s: SeasonRecord): Award[] {
  const chances = ballotChances(ballot, s.role ?? setup.position, s);
  const rng = createRng(hashSeed(setup.seed, s.age, "world-awards"));
  const awards: Award[] = [];
  if (rng() < chances.ballon) awards.push({ kind: "ballon" });
  if (rng() < chances.fifa) awards.push({ kind: "fifa" });
  return awards;
}

export function completeSeason(data: CareerData, state: CareerState, s: SeasonRecord,
  history: readonly SeasonRecord[] = [], input?: SeasonInput,
  { runs, continentalExpectation, interactive }: { runs?: Runs; continentalExpectation?: number; interactive?: boolean } = {}): PendingTournament | undefined {
  const previous = history.at(-1);
  const country = data.league.get(s.league)!.country;
  const clubs = data.leagues.filter(l => l.country === country).flatMap(l => l.clubs);
  const fields = qualifiers(previous);
  for (const name of domestic[country] ?? []) fields.set(name, clubs);
  const awards: Award[] = [];
  const rng = createRng(hashSeed(state.setup.seed, s.age, "awards"));
  const { apps, goals, assists, cleanSheets } = s;
  s.leagueStats = { apps, goals, assists, cleanSheets };
  if (leads(goals, s.club, new Map(s.table.map(r => [r[0], r[5]])), rng))
    awards.push({ kind: "scorer", competition: s.league, goals });
  s.cups = [];
  for (const [name, ids] of fields) {
    const entrants = [...new Set(ids.filter(id => data.club.has(id)))];
    const continental = europe.includes(name) || america.includes(name);
    const field = continental ? runs : undefined;
    const involved = entrants.includes(s.club);
    if (entrants.length < 2 || (!involved && !field)) continue;
    const cup = knockout(data, state, s, name, entrants, field);
    if (field) (s.continentalWinners ??= {})[name] = cup.winner;
    if (!involved) continue;
    s.cups.push(cup);
    s.apps += cup.apps;
    s.goals += cup.goals;
    s.assists += cup.assists;
    s.cleanSheets += cup.cleanSheets;
    if (cup.topScorer) awards.push({ kind: "scorer", competition: name, goals: cup.goals });
  }
  // Finish the player rating once all club appearances and scoring races are known.
  s.awards = awards;
  if (input) finishRating(data, state, s, input, previous);

  const international = internationalSeason(data, state.setup, s, history);
  if (international) s.international = international;
  const ballot = worldBallot(data, s, continentalExpectation);
  if (interactive && international) {
    const stage = tournamentStage(state.setup, s.age, s.ovr, 0);
    if (stage) return { played: 0, cup: stage.record.cup, year: stage.record.year, ballot };
  }
  finishInternational(ballot, state.setup, s, tournament(state.setup, s.age, s.ovr, !!international));
}

export function finishInternational(ballot: WorldBallot, setup: CareerSetup, s: SeasonRecord, finals?: TournamentRecord) {
  if (finals) {
    s.tournament = finals;
    if (s.international) {
      s.international.apps += finals.apps;
      s.international.goals += finals.goals;
      s.international.assists += finals.assists;
      s.international.cleanSheets += finals.cleanSheets;
    }
  }
  s.awards!.push(...vote(ballot, setup, s));
}
