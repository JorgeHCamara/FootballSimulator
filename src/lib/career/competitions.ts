import { sampleDixonColes } from "../../engine/match.ts";
import { createRng, type Rng } from "../../engine/rng.ts";
import { FULL_SHARE, PROFILE, PROFILES } from "./constants.ts";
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
  BSA: [6,6], ARG: [6,6], CHI: [4,4], COL: [4,4], ECU: [4,4],
  URU: [4,4], PAR: [4,4], PER: [4,4],
};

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
  if (input) {
    const path = trajectory(state.setup.seed, input.position);
    s.ovr = seasonOvr(path, state.potential, state.dev, s.age, input, s, state.initialOvr);
    s.value = Math.round(marketValue(s.ovr, s.age));
  }
  // Independent international voting benchmarks. Role-relative form includes keepers.
  if (!data.league.get(s.league)!.up && s.minutes >= 0.7 && form > 0) {
    const quality = s.ovr + Math.min(0, data.club.get(s.club)!.q - 75) * 0.4;
    if (quality + form * 10 + prestige > 93 + rng() * 6) awards.push({ kind: "ballon" });
    if (quality + form * 13 + prestige / 2 > 92 + rng() * 7) awards.push({ kind: "fifa" });
  }
}
