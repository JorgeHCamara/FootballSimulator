import { sampleDixonColes } from "../../engine/match.ts";
import { createRng, type Rng } from "../../engine/rng.ts";
import { AVG_HOME_GOALS, AVG_AWAY_GOALS, CLEAN_SHEET_RATE, DEV_AGE, FULL_SHARE, PROFILE, PROFILES, type Position } from "./constants.ts";
import type { CareerData } from "./data.ts";
import { clamp, hashSeed, marketValue, seasonForm, seasonOvr, trajectory, type SeasonInput } from "./engine.ts";
import type { CareerState, SeasonRecord } from "./game.ts";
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
const slots: Record<string, number[]> = {
  PL: [4,2,1], PD: [4,2,1], BL1: [4,2,1], SA: [4,2,1], FL1: [3,2,1],
  PPL: [2,1,2], DED: [2,1,2], BPL: [2,1,2], SPFL: [1,1,2],
  TSL: [1,1,2], GSL: [1,1,2], ABL: [1,1,2],
  BSA: [5,6], ARG: [6,6], CHI: [4,4], COL: [4,4], ECU: [4,4],
  URU: [4,4], PAR: [4,4], PER: [4,4],
};

/** A top flight's continental places as table zones (1-based, inclusive), in competition order, toned as on league pages (Sudamericana green): none elsewhere. */
export function continentalZones(code: string) {
  const sizes = slots[code];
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
  for (const [code, sizes] of Object.entries(slots)) {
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

export interface Cup extends PlayerLine {
  name: string;
  winner: number;
  games: { opponent: number; gf: number; ga: number; won: boolean; round: number }[];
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

function knockout(data: CareerData, state: CareerState, s: SeasonRecord, name: string, entrants: number[]): Cup {
  const rng = createRng(hashSeed(state.setup.seed, s.age, name));
  const profile = PROFILES[PROFILE[state.setup.position]];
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
      const gap = clamp((data.club.get(a)!.q - data.club.get(b)!.q) / 32 + recentGap, -1, 1);
      const { home, away } = sampleDixonColes({ home: 1.4 * Math.exp(gap), away: 1.25 * Math.exp(-gap) }, 0, rng);
      const winner = home === away ? (rng() < 0.5 ? a : b) : home > away ? a : b;
      next.push(winner);
      scores.set(a, (scores.get(a) ?? 0) + home);
      scores.set(b, (scores.get(b) ?? 0) + away);
      if (a !== s.club && b !== s.club) continue;
      const [opponent, gf, ga] = a === s.club ? [b, home, away] : [a, away, home];
      cup.games.push({ opponent, gf, ga, won: winner === s.club, round });
      if (rng() >= s.minutes / FULL_SHARE) continue;
      cup.apps++;
      if (profile.cleanSheets && !ga) cup.cleanSheets++;
      for (let g = 0; g < gf; g++) {
        const draw = rng();
        if (draw < profile.goals) cup.goals++;
        else if (draw < profile.goals + profile.assists) cup.assists++;
      }
    }
    field = next;
  }
  cup.winner = field[0]!;
  cup.topScorer = leads(cup.goals, s.club, scores, rng);
  return cup;
}

/** Require both league and overall production so a short cup run or a medal
 * alone cannot turn a fringe player into a late developer. */
function sustainedOutput(position: Position, season: SeasonRecord) {
  const league = season.leagueStats;
  if (!league || league.apps < 14 || season.apps < 20) return 0;
  const profile = PROFILES[PROFILE[position]];
  const expected = (profile.goals + profile.assists) * (AVG_HOME_GOALS + AVG_AWAY_GOALS) / (2 * FULL_SHARE);
  function output(line: PlayerLine) {
    const attack = (line.goals + line.assists) / line.apps - expected;
    if (!profile.cleanSheets) return attack;
    return line.cleanSheets / line.apps - CLEAN_SHEET_RATE + attack * 0.5;
  }
  const excess = Math.min(output(league), output(season));
  return clamp((excess - 0.1) / 0.26, 0, 1);
}

export function finishRating(data: CareerData, state: CareerState, s: SeasonRecord, input: SeasonInput, previous?: SeasonRecord) {
  const path = trajectory(state.setup.seed, input.position, state.traits);
  const retained = (state.lateDevelopment ?? 0) * (s.age > 30 ? 0.8 : 1);
  // Late breakthroughs and rising potential may describe the same improvement.
  // Keep the stronger signal instead of adding both to the target.
  const forecast = retained ? Math.max(state.dynamicPotential, state.potential + retained) : state.dynamicPotential;
  // Training and the dynamic forecast overlap most for strong regulars.
  const training = state.dev > 0 ? state.dev * 0.65 : state.dev;
  const projected = seasonOvr(path, forecast, training, s.age, input, s, state.initialOvr);
  const output = sustainedOutput(input.position, s);
  const league = data.league.get(s.league)!;
  const maturity = clamp((34 - s.age) / 4, 0, 1);
  let earned = 0;
  if (s.age > DEV_AGE && maturity && output) {
    const prior = previous && previous.age === s.age - 1 ? sustainedOutput(input.position, previous) : 0;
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
  // Credit the better estimate once. Keep the earned improvement in the
  // trajectory so the old potential does not immediately undo it.
  s.ovr = earned ? Math.max(projected, input.ovr + earned) : projected;
  // Form still affects selection and bids immediately. Before physical decline
  // require sustained struggles for a lasting loss of ability.
  if (s.age < path.decline && s.ovr < input.ovr) {
    const struggling = (y: SeasonRecord) => y.minutes < 0.2 || seasonForm(input.position, y.minutes, y) < -0.25;
    const loss = previous && struggling(previous) && struggling(s) ? 2 : 0;
    s.ovr = Math.max(s.ovr, input.ovr - loss);
  }
  if (retained || earned) state.lateDevelopment = retained + Math.min(earned, s.ovr - projected);
  s.value = Math.round(marketValue(s.ovr, s.age));
}

export function completeSeason(data: CareerData, state: CareerState, s: SeasonRecord, previous?: SeasonRecord, input?: SeasonInput) {
  const country = data.league.get(s.league)!.country;
  const clubs = data.leagues.filter(l => l.country === country).flatMap(l => l.clubs);
  const fields = qualifiers(previous);
  for (const name of domestic[country] ?? []) fields.set(name, clubs);
  const awards: Award[] = [];
  const rng = createRng(hashSeed(state.setup.seed, s.age, "awards"));
  const form = seasonForm(state.setup.position, s.minutes, s);
  const { apps, goals, assists, cleanSheets } = s;
  s.leagueStats = { apps, goals, assists, cleanSheets };
  if (leads(goals, s.club, new Map(s.table.map(r => [r[0], r[5]])), rng))
    awards.push({ kind: "scorer", competition: s.league, goals });
  s.cups = [];
  let prestige = s.title ? 2 : 0;
  for (const [name, ids] of fields) {
    const entrants = ids.filter(id => data.club.has(id));
    if (entrants.length < 2 || !entrants.includes(s.club)) continue;
    const cup = knockout(data, state, s, name, entrants);
    s.cups.push(cup);
    s.apps += cup.apps;
    s.goals += cup.goals;
    s.assists += cup.assists;
    s.cleanSheets += cup.cleanSheets;
    if (cup.winner === s.club) prestige += name === europe[0] || name === america[0] ? 4 : 1;
    if (cup.topScorer) awards.push({ kind: "scorer", competition: name, goals: cup.goals });
  }
  // Finish the player rating once all club appearances and scoring races are known.
  s.awards = awards;
  if (input) finishRating(data, state, s, input, previous);
  // Independent international voting benchmarks. Role-relative form includes keepers.
  if (!data.league.get(s.league)!.up && s.minutes >= 0.7 && form > 0) {
    const quality = s.ovr + Math.min(0, data.club.get(s.club)!.q - 75) * 0.4;
    if (quality + form * 10 + prestige > 93 + rng() * 6) awards.push({ kind: "ballon" });
    if (quality + form * 13 + prestige / 2 > 92 + rng() * 7) awards.push({ kind: "fifa" });
  }
}
