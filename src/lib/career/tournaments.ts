import { samplePoisson } from "../../engine/match.ts";
import { createRng } from "../../engine/rng.ts";
import { PROFILE, PROFILES, START_AGE } from "./constants.ts";
import { clamp, hashSeed } from "./engine.ts";
import type { CareerSetup } from "./game.ts";
import type { PlayerLine } from "./progress.ts";

// Strength order for seeded draws. England and Scotland have separate teams.
const regions = {
  euro: "ES FR EN PT DE NL IT BE HR CH DK AT TR NO SE RS PL UA CZ HU GR SC RO SK SI IE WA AL GE FI IS LU",
  copa: "AR BR UY CO EC PY CL PE VE BO",
  gold: "MX US CA PA CR JM HN GT SV TT CW HT SR NI DO GP MQ BZ CU GD",
  africa: "MA SN NG EG CI DZ CM TN ML GH ZA CD BF CV GA AO ZM GN UG BJ GQ SD MZ KM KE TZ MG NA ZW GM",
  asia: "JP IR KR AU SA QA UZ IQ AE JO OM BH CN SY TH PS VN LB IN ID KG TJ MY KP KW PH HK YE",
  oceania: "NZ NC PF FJ SB VU PG WS TO CK",
};
type Region = keyof typeof regions;
export type Tournament = Region | "world";
const teams = (Object.keys(regions) as Region[]).flatMap(region =>
  regions[region].split(" ").map((code, i) => ({
    code, region, strength: ({ euro: 90, copa: 90, gold: 78, africa: 82, asia: 80, oceania: 68 })[region]
      - 1.05 * i - (region === "oceania" && i ? 12 : 0),
  })));
type Team = typeof teams[number];
export const nationalCodes: Record<string, string> = {
  Brazil:"BR", Argentina:"AR", England:"EN", France:"FR", Spain:"ES", Germany:"DE", Portugal:"PT",
  Italy:"IT", Netherlands:"NL", Belgium:"BE", Uruguay:"UY", Colombia:"CO", Switzerland:"CH",
  Denmark:"DK", Japan:"JP", Turkey:"TR", Austria:"AT", Ecuador:"EC", Mexico:"MX", USA:"US",
  Poland:"PL", Czechia:"CZ", Scotland:"SC", Chile:"CL", Paraguay:"PY", Greece:"GR", Hungary:"HU",
  Canada:"CA", Peru:"PE", "Saudi Arabia":"SA", Bolivia:"BO", Luxembourg:"LU", Morocco:"MA",
  Nigeria:"NG", Senegal:"SN", Ghana:"GH", "New Zealand":"NZ",
};
const teamsByCode = new Map(teams.map(team => [team.code, team]));

/** Rating used by the tournament draw before the player's own contribution. */
export function nationalStrength(country: string) {
  return teamsByCode.get(nationalCodes[country]!)?.strength;
}

export function nationalRegion(country: string) {
  return teamsByCode.get(nationalCodes[country]!)?.region;
}

export function calendar(country: string, age: number) {
  const team = teamsByCode.get(nationalCodes[country]!);
  if (!team) return;
  const year = 2026 + age - START_AGE;
  const region = team.region;
  const period = region === "gold" || region === "africa" ? 2 : 4;
  const first = region === "asia" || period === 2 ? 2027 : 2028;
  const cup: Tournament | undefined = year % 4 === 2 ? "world" : (year - first) % period === 0 ? region : undefined;
  if (cup) return { team, year, cup };
}

type Game = { opponent: string; round: number; gf: number; ga: number; pens?: boolean };
export type TournamentRecord = PlayerLine & {
  cup: Tournament; year: number; games: Game[]; winner: string; won: boolean;
};

/** A transient view rebuilt from the career seed. Only completed matches have
 * scores. The season archive continues to store just the compact record. */
export interface TournamentStage {
  team: string;
  group: string;
  table: { code: string; played: number; pts: number; gd: number; goals: number }[];
  fixtures: { opponent: string; round: number; gf?: number; ga?: number; pens?: boolean; player?: PlayerLine }[];
  bracket: { round: number; home: string; away: string; x?: number; y?: number; winner?: string }[];
  record: TournamentRecord;
  done: boolean;
}

export function tournament(setup: CareerSetup, age: number, ovr: number, selected: boolean): TournamentRecord | undefined {
  return simulate(setup, age, ovr, selected, Infinity)?.record;
}

/** At zero show the draw. Thereafter stop before the next national-team
 * fixture. Once eliminated, the rest of the field can finish in one go. */
export function tournamentStage(setup: CareerSetup, age: number, ovr: number, played: number): TournamentStage | undefined {
  if (!Number.isSafeInteger(played) || played < 0) return;
  const stage = simulate(setup, age, ovr, true, played);
  return stage?.group ? stage : undefined;
}

function simulate(setup: CareerSetup, age: number, ovr: number, selected: boolean, played: number): TournamentStage | undefined {
  const event = calendar(setup.country, age);
  if (!event) return;
  const { team, cup, year } = event;
  const rng = createRng(hashSeed(setup.seed, cup, year));
  const rank = (list: Team[], spread: number) => list.map(t => ({ t, score: t.strength + spread * rng() }))
    .sort((a,b) => b.score - a.score).map(x => x.t);
  const qualify = (region: Region, count: number) => rank(teams.filter(t => t.region === region), 18).slice(0, count);
  // Approximate qualifying with regional places, including playoff berths.
  const field = cup === "world" ? [...qualify("euro",16), ...qualify("copa",7), ...qualify("gold",6),
    ...qualify("africa",10), ...qualify("asia",8), ...qualify("oceania",1)] :
    cup === "copa" ? [...qualify("copa",10), ...qualify("gold",6)] :
    qualify(cup, cup === "gold" ? 16 : cup === "oceania" ? 8 : 24);
  const result: TournamentRecord = { cup, year, games: [], winner: "", won: false, apps: 0, goals: 0, assists: 0, cleanSheets: 0 };
  const stage: TournamentStage = { team: team.code, group: "", table: [], fixtures: [], bracket: [], record: result, done: false };
  if (!field.includes(team)) return stage;
  const interactive = Number.isFinite(played);
  const player = createRng(hashSeed(setup.seed, "international-player", year));
  const profile = PROFILES[PROFILE[setup.position]];
  const level = (t: Team) => t.strength + (selected && t === team ? clamp((ovr - t.strength + 5) / 5, 0, 4) : 0);
  function score(a: Team, b: Team) {
    const edge = clamp((level(a) - level(b)) / 35, -1, 1);
    const x = samplePoisson(1.23 * Math.exp(edge), rng);
    const y = samplePoisson(1.23 * Math.exp(-edge), rng);
    return { x, y };
  }
  function match(a: Team, b: Team, round: number) {
    const { x, y } = score(a, b);
    const winner = x === y ? (round ? (rng() < 0.5 ? a : b) : undefined) : x > y ? a : b;
    if (a === team || b === team) {
      const [gf, ga] = a === team ? [x,y] : [y,x];
      const game = { opponent: (a === team ? b : a).code, gf, ga, round,
        ...(gf === ga && winner ? { pens: winner === team } : {}) };
      result.games.push(game);
      const line = { apps: 0, goals: 0, assists: 0, cleanSheets: 0 };
      if (selected && player() < clamp(0.8 + (ovr - team.strength) / 45, 0.55, 0.98)) {
        line.apps++;
        if (!ga && profile.cleanSheets) line.cleanSheets++;
        for (let i = 0; i < gf; i++) {
          const roll = player();
          if (roll < profile.goals) line.goals++;
          else if (roll < profile.goals + profile.assists) line.assists++;
        }
      }
      result.apps += line.apps;
      result.goals += line.goals;
      result.assists += line.assists;
      result.cleanSheets += line.cleanSheets;
      if (interactive) stage.fixtures.push({ ...game, player: line });
    }
    return { x, y, winner };
  }

  // Four pots, one team from each per group. Best thirds fill 24/48-team brackets.
  const count = field.length / 4;
  const seeded = rank(field, 4);
  const pots = Array.from({length:4}, (_,i) => rank(seeded.slice(i*count,(i+1)*count), 1000));
  const group = pots.find(pot => pot.includes(team))!.indexOf(team);
  const members = pots.map(pot => pot[group]!);
  const opponents = members.filter(t => t !== team);
  stage.group = String.fromCharCode(65 + group);
  if (!played) {
    stage.table = members.map(({ code }) => ({ code, played: 0, pts: 0, gd: 0, goals: 0 }));
    stage.fixtures = opponents.map(t => ({ opponent: t.code, round: 0 }));
    return stage;
  }
  const table = (t: Team) => ({ t, pts: 0, gd: 0, goals: 0, lot: rng() });
  type Row = ReturnType<typeof table>;
  const order = (a: Row,b: Row) => b.pts-a.pts || b.gd-a.gd || b.goals-a.goals || b.lot-a.lot;
  const thirds: Row[] = [];
  let bracket: Team[] = [];
  for (let i = 0; i < count; i++) {
    const rows = pots.map(p => table(p[i]!));
    for (const [j,a] of rows.entries()) for (const b of rows.slice(j+1)) {
      if (played < 3) {
        // Preserve the original pair-by-pair RNG order. Every matchday pairs
        // our opponent with us and the remaining two teams with each other.
        const opponent = a.t === team ? b.t : b.t === team ? a.t : opponents.find(t => t !== a.t && t !== b.t)!;
        if (i !== group || opponents.indexOf(opponent) >= played) {
          score(a.t, b.t); // advance the shared draws only, never the player or table
          continue;
        }
      }
      const {x,y} = match(a.t,b.t,0);
      a.pts += x === y ? 1 : x > y ? 3 : 0;
      b.pts += x === y ? 1 : y > x ? 3 : 0;
      a.gd += x-y; b.gd += y-x;
      a.goals += x; b.goals += y;
    }
    rows.sort(order);
    if (interactive && i === group) {
      stage.table = rows.map(({ t, pts, gd, goals }) => ({ code: t.code, played: Math.min(played, 3), pts, gd, goals }));
      if (played < 3) {
        for (const t of opponents.slice(played)) stage.fixtures.push({ opponent: t.code, round: 0 });
        return stage;
      }
    }
    bracket.push(rows[0]!.t,rows[1]!.t);
    thirds.push(rows[2]!);
  }
  if (count % 3 === 0) bracket.push(...thirds.sort(order).slice(0, count*2/3).map(r => r.t));
  // Rotate the runners-up so group opponents cannot meet immediately.
  const runners = bracket.filter((_,i) => i%2);
  for (let i=0; i<runners.length; i++) bracket[2*i+1] = runners[(i+1)%runners.length]!;
  while (bracket.length > 1) {
    const next: Team[] = [];
    const pending = result.games.length === played && bracket.includes(team);
    const round = bracket.length;
    for (let i = 0; i < round; i += 2) {
      const a = bracket[i]!, b = bracket[i + 1]!;
      if (pending) {
        stage.bracket.push({ round, home: a.code, away: b.code });
        if (a === team || b === team) stage.fixtures.push({ round, opponent: a === team ? b.code : a.code });
        continue;
      }
      const { x, y, winner } = match(a, b, round);
      next.push(winner!);
      if (interactive) stage.bracket.push({ round, home: a.code, away: b.code, x, y, winner: winner!.code });
    }
    if (pending) return stage;
    bracket = next;
  }
  result.winner = bracket[0]!.code;
  result.won = selected && bracket[0] === team;
  stage.done = true;
  return stage;
}
