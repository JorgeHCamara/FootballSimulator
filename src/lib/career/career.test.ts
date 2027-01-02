import { calendar, nationalCodes, nationalRegion, tournament } from "./tournaments.ts";
import { adaptation, managerMessage, nextPotential } from "./development.ts";
import { continentOf } from "../../config/continents.ts";
import { internationalSeason, nations } from "./national.ts";
import { completeSeason, continentalZones, finishRating, leagueFinish, qualifiers, worldAwardChances, worldAwards } from "./competitions.ts";
import { advanceDivisions, clubForm, divisionOf, initialRosters, leagueFixtures, seasonData, squadLevel } from "./divisions.ts";
import { careerDataForSave, seasonExpectations } from "./evolution.ts";
import { ORIGINS } from "./origins.ts";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, posix } from "node:path";
import { describe, it } from "node:test";
import { LEAGUES } from "../../config/leagues.ts";
import { createRng, hashSeed } from "../../engine/rng.ts";
import { clubLegacy } from "./supporters.ts";
import { LEAGUE_TIERS } from "../continental.ts";
import { careerClubId } from "../clubRegistry.ts";
import { leagueClubs } from "../siteSearchIndex.ts";
import { buildCareerData, careerDataName, careerDataVersion } from "./buildData.ts";
import * as K from "./constants.ts";
import { neighbourLeague, parseCareerData, type CareerData } from "./data.ts";
import { careerTarget, develop, playerTraits, trajectory, type MatchResult, minutesShare, playerImpact, points, roleOf, seasonGames, seasonOvr, simulateSeason } from "./engine.ts";
import { choose, contractTerm, expectedMinutes, expectedOvr, prospectBids, newCareer, offerPool, seasons, seasonTitles, served, settling, structuralDecision, summary, type CareerState, type EventKind, type SeasonRecord } from "./game.ts";
import { CAREER_TIERS } from "./leagueTiers.ts";
import { playerProgress } from "./progress.ts";
import { reconcile } from "./storage.ts";

const body = buildCareerData();
const data = parseCareerData(body, careerDataVersion(body));
const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const root = join(import.meta.dirname, "../../..");

/** A career played to its end, choosing with a policy. */
function play(seed: number, position: K.Position, policy: (s: CareerState) => number, d: CareerData = data): CareerState {
  let state = newCareer(d, { name: "", number: 9, foot: "right", country: "England", position, speed: "intense", seed });
  while (state.decision) state = choose(d, state, policy(state));
  return state;
}
/** Stays put: the middle academy, no loans, no moves, every event declined. */
const loyal = (s: CareerState) => {
  if (s.decision!.kind === "academy") return 1;
  const i = s.decision!.options.findIndex((o) => o.kind === "stay" || o.kind === "decline");
  return i >= 0 ? i : 0;
};
/** Always the strongest club on offer. */
const ambitious = (s: CareerState) => {
  const options = s.decision!.options;
  const q = (i: number) => (options[i]!.kind === "club" ? data.club.get((options[i] as { club: number }).club)!.q : -1);
  const best = options.reduce((b, _, i) => (q(i) > q(b) ? i : b), 0);
  return q(best) < 0 ? options.findIndex((o) => o.kind !== "retire") : best;
};

describe("Career event choices", () => {
  const start = newCareer(data, { name: "", number: 9, foot: "right", country: "England", position: "ST", speed: "intense", seed: 42 });
  const first = choose(data, start, 1);
  function answer(event: EventKind, accept = true, step = first.step) {
    return choose(data, { ...first, step, decision: { kind: "event", event, options: [{ kind: "accept" }, { kind: "decline" }] } }, accept ? 0 : 1);
  }
  const stay = (s: CareerState) => choose(data, s, s.decision!.options.findIndex(o => o.kind === "stay"));

  it("keeps the seeded odds and full development points separate from training", () => {
    const outcomes = new Set<string>();
    for (let step = 1; step <= 40; step++) {
      const roll = createRng(hashSeed(first.setup.seed, "outcome", step + 1))();
      for (const event of ["nutrition", "trainer", "pain"] as const) {
        const state = answer(event, true, step);
        const change = event === "pain" ? (roll < 0.3 ? -2 : 0)
          : event === "nutrition" ? (roll < 0.6 ? 4 : -2) : (roll < 0.85 ? 6 : -2);
        assert.equal(state.eventDev ?? 0, change);
        assert.equal(state.dev, first.dev);
        assert.equal(state.lastEvent?.outcome, change < 0 ? "bad" : "good");
        outcomes.add(event + change);
      }
    }
    assert.equal(outcomes.size, 6);
    for (const event of ["trainer", "nutrition", "mentor", "position"] as const) {
      const declined = answer(event, false);
      assert.equal(declined.eventDev, undefined);
      assert.deepEqual(declined.effects, first.effects);
    }
  });

  it("credits event development even when a higher forecast cancels all training credit", () => {
    const state = { ...first, dev: 6, dynamicPotential: first.potential + 5 };
    const year = { ...seasons(first)[0]!, age: 22, minutes: 0.5, apps: 15, goals: 0, assists: 0, performance: 0, leagueStats: undefined };
    const path = trajectory(state.setup.seed, "ST", state.traits);
    const ovr = Math.floor(careerTarget(path, state.dynamicPotential, year.age, state.initialOvr));
    const input = { ...year, ovr, position: state.setup.position };
    const expected = seasonOvr(path, state.dynamicPotential, 4, year.age, input, year, state.initialOvr);
    finishRating(data, { ...state, eventDev: 4 }, year, input);
    assert.equal(year.ovr, expected);
    assert.ok(expected > seasonOvr(path, state.dynamicPotential, 0, year.age, input, year, state.initialOvr));
  });

  it("rewards recovery and halves minutes for just the following season", () => {
    const rested = answer("pain", false);
    assert.equal(rested.eventDev, 1);
    const after = stay(rested);
    const normal = stay({ ...rested, effects: first.effects });
    assert.ok(Math.abs(seasons(after)[1]!.minutes - seasons(normal)[1]!.minutes / 2) <= 0.01);
    assert.equal(after.effects.rest, false);
    assert.equal(after.eventDev, 1);
  });

  it("remembers mentoring in the season and awards the fans' credit once after a reload", () => {
    const agreed = answer("mentor");
    assert.equal(agreed.effects.boost, K.MENTOR_CLUB);
    assert.equal(agreed.effects.minutes, K.MENTOR_MINUTES);
    const after = stay(reconcile(data, JSON.parse(JSON.stringify(agreed))));
    const year = seasons(after)[1]!;
    assert.ok(year.mentored);
    assert.deepEqual(after.effects, first.effects);
    const affinity = (s: CareerState) => clubLegacy(s).clubs.get(year.club)!.affinity;
    const without = structuredClone(after);
    delete seasons(without)[1]!.mentored;
    assert.equal(affinity(after) - affinity(without), 3);
  });

  it("uses a new role for one season, with extra minutes and half the positive training gain", () => {
    const agreed = answer("position");
    const normal = stay(answer("position", false));
    const after = stay(agreed);
    const year = seasons(after)[1]!;
    assert.equal(year.role, "CAM");
    assert.equal(after.setup.position, "ST");
    assert.ok(year.minutes > seasons(normal)[1]!.minutes);
    assert.deepEqual(after.effects, first.effects);
    const trained = stay({ ...agreed, effects: { ...agreed.effects, role: undefined } });
    assert.ok(trained.dev > first.dev);
    assert.equal(after.dev, first.dev + (trained.dev - first.dev) / 2);
  });
});

describe("FootSimu Career's data file", () => {
  const domestic = LEAGUES.filter((l) => !l.continental && !l.estadual);

  it("has all 36 leagues and every club of their committed copies, once", () => {
    assert.equal(data.leagues.length, 36);
    assert.deepEqual(data.leagues.map((l) => l.code), domestic.map((l) => l.code));
    const ids = new Set(domestic.flatMap((l) => leagueClubs(l, false).map((c) => careerClubId(l.code, c.id))));
    assert.equal(data.club.size, ids.size);
    for (const id of ids) assert.ok(data.club.has(id), `club ${id}`);
    assert.equal(data.countries.length, 24);
  });

  it("is the same on every build, named by its contents", () => {
    assert.equal(buildCareerData(), body);
    assert.match(careerDataName(body), /^career\.[0-9a-f]{10}\.txt$/);
    assert.notEqual(careerDataVersion(body), careerDataVersion(body + " "));
  });

  it("stays within its size budget (12-16 KB gzipped, issue #267)", async () => {
    const { gzipSync } = await import("node:zlib");
    assert.ok(gzipSync(body, { level: 9 }).length < 16_500, `${gzipSync(body).length} bytes gzipped`);
  });

  it("rates every league: the existing tiers are LEAGUE_TIERS', the others proposed", () => {
    for (const league of domestic) assert.ok(CAREER_TIERS[league.code], league.code);
    assert.equal(Object.keys(CAREER_TIERS).length, 36);
    for (const [code, { tier, source }] of Object.entries(CAREER_TIERS)) {
      if (source === "existing") assert.equal(tier, LEAGUE_TIERS[code as keyof typeof LEAGUE_TIERS], code);
      else assert.equal(LEAGUE_TIERS[code as keyof typeof LEAGUE_TIERS], undefined, `${code} has a tier in LEAGUE_TIERS: mark it existing`);
    }
  });

  it("puts the clubs on 48-88, and the clubs with no prior (Série C, Primera B) at their league's average", () => {
    const qs = [...data.club.values()].map((c) => c.q);
    assert.equal(Math.round(Math.min(...qs)), K.Q_MIN);
    assert.equal(Math.round(Math.max(...qs)), K.Q_MIN + K.Q_RANGE);
    for (const code of ["BSC", "COLB"]) {
      const levels = new Set(data.league.get(code)!.clubs.map((id) => data.club.get(id)!.q.toFixed(6)));
      assert.equal(levels.size, 1, code);
    }
  });

  it("keeps revised squad ratings aligned with match strength without rescaling other clubs", () => {
    const legacy = parseCareerData(body.split("\n").map(line =>
      line.startsWith("L|") ? line : line.split("|").slice(0, 8).join("|")
    ).join("\n"), "legacy");
    const clubs = [...data.club.values()];
    const min = Math.min(...clubs.map(c => c.c));
    const max = Math.max(...clubs.map(c => c.c));
    for (const club of clubs) {
      const strength = Math.log(club.attack / club.defence) / 2 + data.league.get(club.league)!.tier * Math.log(K.TIER_FACTOR);
      assert.ok(Math.abs(club.q - (K.Q_MIN + K.Q_RANGE * (strength - min) / (max - min))) < 1e-8, club.name);
    }
    const named = (name: string) => clubs.find(c => c.name === name)!;
    assert.equal(named("Como").q, 75);
    assert.ok(named("Liverpool").q > named("Dortmund").q);
    assert.ok(named("Mirassol").q < named("Tottenham").q);
    const arsenal = named("Arsenal");
    assert.equal(arsenal.q, legacy.club.get(arsenal.id)!.q);
  });

  it("ranks each league's clubs by level, with the opening title odds where the snapshot has them", () => {
    const pl = data.league.get("PL")!;
    assert.deepEqual(pl.clubs.map((id) => data.club.get(id)!.rank), pl.clubs.map((_, i) => i + 1));
    assert.ok(pl.clubs.some((id) => (data.club.get(id)!.odds ?? 0) > 10));
  });
});

describe("FootSimu Career's model", () => {
  it("allows breakthroughs, stalled development, different decline ages and sharp or steady losses", () => {
    // Compare equally talented players under the same playing conditions.
    const input = { league: "PL", club: data.league.get("PL")!.clubs[0]!, ovr: 50, minutes: 0.6, position: "ST" as const };
    const result = simulateSeason(data, input, createRng(42));
    const paths = Array.from({ length: 200 }, (_, seed) => {
      const path = trajectory(seed, "ST");
      assert.equal(careerTarget(path, 82, 16), 50);
      let ovr = 50;
      return Array.from({ length: 25 }, (_, i) => {
        const previous = ovr;
        ovr = seasonOvr(path, 82, 0, 16 + i, { ...input, ovr }, result);
        return { age: 16 + i, ovr, change: ovr - previous };
      });
    });
    assert.ok(paths.some(years => years.some(y => y.age < 22 && y.change > 4)));
    assert.ok(paths.some(years => years[5]!.ovr < 60 && years[12]!.ovr > 75));
    assert.ok(paths.some(years => years.every(y => y.ovr < 65)));
    assert.ok(paths.every(years => years.every(y => y.age >= 29 || y.change >= -1)));
    assert.ok(paths.some(years => years.some(y => y.age >= 32 && y.change < -2)));
    assert.ok(paths.some(years => years.every(y => y.age >= 31 || y.change >= 0) && years.at(-1)!.change < 0));
    assert.ok(paths.some(years => years.slice(-4).every(y => y.change === -1)));
  });

  it("paces player counters with the fixtures and finishes on the exact season totals", () => {
    const games = [
      { opponent: 1, gf: 0, ga: 1 },
      { opponent: 2, gf: 2, ga: 0 },
      { opponent: 3, gf: 0, ga: 0 },
      { opponent: 4, gf: 2, ga: 1 },
    ];
    const totals = { apps: 5, goals: 2, assists: 2, cleanSheets: 2 };
    assert.deepEqual(playerProgress(totals, games, 1), { apps: 1, goals: 0, assists: 0, cleanSheets: 0 });
    assert.deepEqual(playerProgress(totals, games, 2), { apps: 3, goals: 1, assists: 1, cleanSheets: 1 });
    assert.deepEqual(playerProgress(totals, games, 3), { apps: 4, goals: 1, assists: 1, cleanSheets: 2 });
    assert.deepEqual(playerProgress(totals, games, 4), totals);
    const empty = { apps: 0, goals: 0, assists: 0, cleanSheets: 0 };
    assert.deepEqual(playerProgress(empty, games.slice(0, 1), 1), empty);
  });

  it("animates the actual club results without changing a save or consuming extra randomness", () => {
    const start = newCareer(data, { name: "", number: 9, foot: "right", country: "Portugal", position: "ST", speed: "intense", seed: 4 });
    const matches: MatchResult[][] = [];
    const played = choose(data, start, 0, matches);
    assert.deepEqual(played, choose(data, start, 0));
    assert.equal(matches.length, 1);
    seasons(played).forEach((s, i) => {
      const games = matches[i]!;
      const row = s.table.find(r => r[0] === s.club)!;
      assert.equal(games.length, row[1]);
      const { apps, goals, assists, cleanSheets } = s.leagueStats ?? s;
      assert.deepEqual(playerProgress(s.leagueStats ?? s, games, games.length), { apps, goals, assists, cleanSheets });
      assert.equal(games.filter(m => m.gf > m.ga).length, row[2]);
      assert.equal(games.filter(m => m.gf === m.ga).length, row[3]);
      assert.equal(games.reduce((sum, m) => sum + m.gf, 0), row[5]);
    });
  });

  it("gives minutes by rating against the club's level, halved under 18", () => {
    assert.ok(Math.abs(minutesShare(70, 70, 20) - 0.5) < 1e-9);
    assert.equal(minutesShare(99, 50, 25), K.MINUTES_MAX);
    assert.equal(minutesShare(40, 88, 25), K.MINUTES_MIN);
    assert.equal(minutesShare(70, 70, 17), minutesShare(70, 70, 20) / 2);
    assert.equal(roleOf(0.7), "starter");
    assert.equal(roleOf(0.5), "rotation");
    assert.equal(roleOf(0.39), "bench");
  });

  it("balances every club and never schedules three consecutive home or away games", () => {
    for (const league of data.leagues) {
      const venues = new Map(league.clubs.map(id => [id, ""]));
      const booked = new Set<string>();
      for (const [home, away, day] of seasonGames(league.clubs, league.games)) {
        for (const id of [home, away]) {
          const key = day + "/" + id;
          assert.ok(!booked.has(key), league.code);
          booked.add(key);
          venues.set(id, venues.get(id)! + (id === home ? "H" : "A"));
        }
      }
      for (const run of venues.values()) {
        assert.equal(run.length, league.games, league.code);
        assert.equal(run.split("H").length - 1, league.games / 2, league.code);
        assert.doesNotMatch(run, /HHH|AAA/, league.code);
      }
    }
  });

  it("simulates a whole league: every club plays its games, the table sorted, the place and title its own", () => {
    for (const code of ["PL", "ARG", "MX", "BSC"]) {
      const league = data.league.get(code)!;
      const club = league.clubs[0]!;
      const out = simulateSeason(data, { league: code, club, ovr: 80, minutes: 0.9, position: "ST" }, createRng(7));
      assert.equal(out.table.length, league.clubs.length, code);
      for (const row of out.table) assert.ok(row[1] === league.games || (league.clubs.length % 2 === 1 && row[1] === league.games - 1), `${code}: games`);
      for (let i = 1; i < out.table.length; i++) assert.ok(points(out.table[i - 1]!) >= points(out.table[i]!), `${code}: sorted`);
      assert.equal(out.table[out.place - 1]![0], club);
      assert.equal(out.title, out.place === 1);
    }
  });
});

describe("FootSimu Career's game", () => {
  it("sets up a player as the issue asks: 12 positions with a spot each on the pitch, shirt and foot kept, a variable starting rating", () => {
    assert.equal(K.POSITIONS.length, 12);
    const spots = K.POSITIONS.map((p) => K.PITCH[p].join(","));
    assert.equal(new Set(spots).size, 12);
    for (const p of K.POSITIONS) for (const v of K.PITCH[p]) assert.ok(v > 0 && v < 100, p);
    assert.ok(K.PITCH.ST[1] < K.PITCH.CM[1] && K.PITCH.CM[1] < K.PITCH.GK[1], "attacking upwards");
    assert.ok(K.PITCH.LB[0] < K.PITCH.CB[0] && K.PITCH.CB[0] < K.PITCH.RB[0], "left on the left");
    const state = newCareer(data, { name: "Silva", number: 10, foot: "left", country: "Portugal", position: "CAM", speed: "intense", seed: 1 });
    assert.deepEqual([state.setup.number, state.setup.foot, state.age], [10, "left", 16]);
    assert.ok(state.initialOvr! >= 55 && state.initialOvr! <= 68);
  });

  it("honours the advertised loan term and preserves the parent contract", () => {
    const player = newCareer(data, { name: "", number: 9, foot: "right", country: "England", position: "ST", speed: "intense", seed: 17 });
    // Use a strong parent club so a relegation decision does not supersede the loan window.
    player.decision = { kind: "academy", options: [{ kind: "club", club: data.league.get("PL")!.clubs[0]! }] };
    let state = choose(data, player, 0);
    assert.equal(state.until, 21);
    while (state.age < 18) state = choose(data, state, loyal(state));
    const parent = state.club;
    const seen = new Set<number>();
    for (let seed = 1; seed <= 30 && seen.size < 2; seed++) {
      const start = { ...state, setup: { ...state.setup, seed } };
      start.decision = structuralDecision(data, start);
      const offer = start.decision.options[0]!;
      assert.ok(offer.kind === "club" && offer.loan);
      const term = contractTerm(start, offer.club, true);
      seen.add(term);
      let loan = choose(data, start, 0);
      assert.equal(loan.loanUntil, 18 + term);
      while (loan.age < 18 + term || loan.decision?.kind === "event") {
        assert.ok(["continue", "event"].includes(loan.decision!.kind));
        loan = choose(data, JSON.parse(JSON.stringify(loan)), loyal(loan));
      }
      assert.equal(loan.decision?.kind, "return");
      const back = choose(data, loan, loyal(loan));
      assert.equal(back.blocks.at(-1)!.club, parent);
      assert.equal(back.parent, null);
      assert.equal(back.loanUntil, undefined);
    }
    assert.deepEqual(seen, new Set([1, 2]));
  });

  it("lets a released player sign for free after reloading", () => {
    const player = newCareer(data, { name: "", number: 9, foot: "right", country: "England", position: "ST", speed: "intense", seed: 17 });
    const state = choose(data, player, 0);
    state.until = state.age + 1;
    state.decision = { kind: "continue", options: [{ kind: "stay" }] };
    const free = choose(data, state, 0);
    assert.equal(free.club, null);
    assert.equal(free.decision?.kind, "free");
    assert.ok(!free.decision.options.some(o => o.kind === "stay"));
    const offer = free.decision.options[0]!;
    assert.ok(offer.kind === "club" && offer.club !== state.club);
    const term = contractTerm(free, offer.club);
    assert.ok(term >= 1 && term <= 5);
    const signed = choose(data, reconcile(data, JSON.parse(JSON.stringify(free))), 0);
    assert.equal(signed.blocks.at(-1)!.club, offer.club);
    assert.equal(signed.until, free.age + term);
  });

  it("requires a renewal, releases struggling players and forces sales without a stay option", () => {
    const player = newCareer(data, { name: "", number: 9, foot: "right", country: "England", position: "ST", speed: "intense", seed: 17 });
    const state = choose(data, player, 0);
    const year = seasons(state)[0]!;
    state.age = 25;
    state.until = 25;
    year.minutes = 0.9;
    year.ovr = 75;
    state.decision = structuralDecision(data, state);
    assert.equal(state.decision.kind, "renew");
    const term = contractTerm(state, state.club!);
    const renewed = choose(data, state, loyal(state));
    assert.equal(renewed.until, 25 + term);
    year.minutes = 0.05;
    assert.equal(structuralDecision(data, state).reason, "expired");
    state.until = 29;
    state.blocks[0]!.seasons = [year, year, year];
    assert.equal(structuralDecision(data, state).reason, "released");
    state.blocks[0]!.seasons = [year];
    year.minutes = 0.45;
    state.age = 35;
    state.until = 38;
    const reasons = new Set<string>();
    for (let seed = 1; seed <= 500; seed++) {
      state.setup.seed = seed;
      const decision = structuralDecision(data, state);
      if (decision.kind !== "sale") continue;
      assert.ok(!decision.options.some(o => o.kind === "stay"));
      reasons.add(decision.reason!);
    }
    assert.deepEqual(reasons, new Set(["finance", "youth"]));
  });

  it("moves every club in the table zones and keeps each division full across saves and loans", () => {
    let state = newCareer(data, { name: "", number: 9, foot: "right", country: "England", position: "ST", speed: "intense", seed: 17 });
    const originals = data.leagues.map(l => [...l.clubs]);
    let testedLoan = false;
    while (state.decision) {
      const previous = state;
      if (state.decision.kind === "loan") {
        const current = expectedMinutes(data, state, state.club!);
        assert.ok(current < K.STARTER);
        for (const option of state.decision.options) {
          if (option.kind === "club") assert.ok(expectedMinutes(data, state, option.club) > current);
        }
      }
      const step = state.decision.kind === "loan" ? 0 : loyal(state);
      state = choose(data, reconcile(data, JSON.parse(JSON.stringify(previous))), step);
      if (state.blocks.length === previous.blocks.length) continue;
      const s = seasons(state).at(-1)!;
      const league = data.league.get(s.league)!;
      const before = previous.rosters?.[s.league] ?? league.clubs;
      assert.deepEqual(new Set(s.table.map(r => r[0])), new Set(before));
      const rosters = state.rosters!;
      const ids = Object.values(rosters).flat();
      const inactive = [...data.club.values()].filter(c => c.reserveOf !== undefined && rosters[c.league]!.includes(c.reserveOf));
      assert.deepEqual(new Set([...ids, ...inactive.map(c => c.id)]), new Set(data.club.keys()));
      assert.equal(ids.length + inactive.length, data.club.size);
      assert.equal(new Set(ids).size, ids.length);
      for (const l of data.leagues) assert.equal(rosters[l.code]!.length + inactive.filter(c => c.league === l.code).length, l.clubs.length);
      for (const [i, row] of s.table.entries()) {
        const destination = i < league.up ? neighbourLeague(data, s.league, "up") :
          i >= s.table.length - league.down ? neighbourLeague(data, s.league, "down") : league;
        assert.ok(rosters[destination!.code]!.includes(row[0]));
      }
      if (state.club === null) {
        assert.equal(state.decision?.kind, "free");
        assert.equal(state.league, null);
      } else assert.ok(rosters[state.league!]!.includes(state.club));
      if (state.parent !== null) {
        testedLoan = true;
        assert.ok(rosters[state.parentLeague!]!.includes(state.parent));
      }
    }
    assert.ok(testedLoan);
    assert.deepEqual(data.leagues.map(l => l.clubs), originals);
    assert.deepEqual(reconcile({ ...data, version: "refresh" }, state).rosters, state.rosters);
  });

  it("replays the same career and the same tables from the same seed and choices", () => {
    const a = play(1234, "CM", ambitious);
    assert.deepEqual(a, play(1234, "CM", ambitious));
    assert.notDeepEqual(seasons(play(1235, "CM", ambitious)), seasons(a));
    assert.ok(a.blocks.every(block => block.seasons.length === 1));
  });

  it("moves older saves to Intense without rewriting their completed seasons", () => {
    const old = newCareer(data, { name: "", number: 9, foot: "right", country: "Portugal", position: "ST", speed: "intense", seed: 4 });
    const saved = JSON.parse(JSON.stringify(choose(data, old, 0)));
    saved.setup.speed = "express";
    delete saved.blocks[0].seasons[0].fixtures;
    const resumed = reconcile(data, saved);
    assert.equal(resumed.setup.speed, "intense");
    assert.deepEqual(resumed.blocks, saved.blocks);
  });

  it("keeps each season's final table: the saved one is the simulated one, matching the place and the title", () => {
    const state = play(42, "ST", loyal);
    const saved = JSON.parse(JSON.stringify(state)) as CareerState;
    assert.deepEqual(saved, state);
    assert.ok(JSON.stringify(saved).length < 2400000);
    for (const s of seasons(saved)) {
      const league = data.league.get(s.league)!;
      assert.equal(s.table.length, league.clubs.length);
      assert.ok(s.table.every((row) => row.length === 7 && row[1] >= league.games - (league.clubs.length % 2)));
      assert.equal(s.table[s.place - 1]![0], s.club);
      assert.equal(s.title, s.place === 1);
      for (let i = 1; i < s.table.length; i++) assert.ok(points(s.table[i - 1]!) >= points(s.table[i]!));
    }
    for (const year of seasons(saved)) {
      const archives = Object.values(year.leagues!);
      assert.equal(archives.length, data.leagues.length - 1);
      const leagues = [year, ...archives.map(a => ({ table: a.table, fixtures: leagueFixtures(a) }))];
      for (const season of leagues) {
        const table = new Map(season.table.map(([id]) => [id, [id, 0, 0, 0, 0, 0, 0]]));
        for (const [round, home, away, h, a] of season.fixtures!) {
          assert.ok(round >= 1);
          for (const [id, gf, ga] of [[home, h, a], [away, a, h]] as const) {
            const row = table.get(id)!;
            row[1]!++;
            row[gf > ga ? 2 : gf === ga ? 3 : 4]!++;
            row[5]! += gf;
            row[6]! += ga;
          }
        }
        assert.deepEqual([...table.values()], season.table);
      }
    }
  });

  it("keeps nationality while academies and early offers use the neighbouring league system", () => {
    for (const [country, { host }] of Object.entries(ORIGINS)) {
      for (let seed = 0; seed < 12; seed++) {
        const player = newCareer(data, { name: "", number: 9, foot: "left", country, position: "ST", speed: "intense", seed });
        const clubs = player.decision!.options.flatMap(o => o.kind === "club" ? [o.club] : []);
        assert.equal(new Set(clubs).size, 3);
        if (country === "Canada") assert.ok(clubs.some(id => [9727, 7318, 9720].includes(id)));
        const pool = offerPool(data, player, 68);
        assert.ok(pool.length);
        for (const id of [...clubs, ...pool]) assert.equal(data.league.get(data.club.get(id)!.league)!.country, host);
        assert.equal(reconcile(data, { ...player, data: "old" }).setup.country, country);
      }
    }
  });

  it("starts at 16 with three academies from the player's country, and ends by 40", () => {
    const state = newCareer(data, { name: "", number: 9, foot: "right", country: "Brazil", position: "ST", speed: "intense", seed: 9 });
    assert.equal(state.age, K.START_AGE);
    assert.ok(state.potential >= K.POTENTIAL_MIN && state.potential <= K.POTENTIAL_MAX);
    assert.equal(state.dynamicPotential, state.potential);
    assert.equal(state.decision!.kind, "academy");
    assert.equal(state.decision!.options.length, 3);
    for (const o of state.decision!.options) assert.equal(data.league.get(data.club.get((o as { club: number }).club)!.league)!.country, "Brazil");
    const end = play(9, "ST", loyal);
    assert.ok(end.retired);
    assert.ok(seasons(end).at(-1)!.age <= K.LAST_AGE);
  });

  it("rewards a strong season in the player's role", () => {
    const club = data.league.get("BSA")!.clubs[0]!;
    const input = { league: "BSA", club, ovr: 82, minutes: 0.85, position: "ST" as const };
    const season = simulateSeason(data, input, createRng(34));
    const great = { ...season, performance: 0, place: 1, title: true, relegated: false, goals: 24, assists: 10 };
    const poor = { ...season, performance: 0, place: 20, title: false, relegated: true, goals: 1, assists: 0 };
    const path = { breakthrough: 18, width: 1.3, fulfilment: 1, decline: 32, wear: 0.02 };
    const rate = (out: typeof season) => seasonOvr(path, 82, 0, 25, input, out);
    assert.ok(rate(great) > input.ovr);
    assert.ok(rate(poor) < input.ovr);
    assert.ok(rate(great) > rate({ ...great, goals: 0, assists: 0 }));
    assert.equal(rate(great), rate({ ...great, title: false, place: 20, relegated: true }));
    const keeper = { ...input, position: "GK" as const };
    const sheets = (cleanSheets: number) => seasonOvr(path, 82, 0, 29, keeper, { ...great, cleanSheets });
    assert.ok(sheets(18) > sheets(2));
  });

  it("scales good and bad form with playing time and position", () => {
    for (const sign of [-1, 1]) {
      const effect = (minutes: number) => sign * Math.log(playerImpact("ST", minutes, sign).attack);
      assert.ok(effect(0.85) > effect(0.45) && effect(0.45) > effect(0.05));
      assert.ok(effect(0.05) < 0.005);
      assert.ok(sign * Math.log(playerImpact("GK", 0.85, sign).defence) < 0);
    }
    assert.equal(playerImpact("ST", 0.85, 0).attack, 1);
  });

  it("requires a strong season for a step up and never skips from Série C to A", () => {
    const player = newCareer(data, { name: "", number: 9, foot: "right", country: "Brazil", position: "ST", speed: "intense", seed: 10 });
    const league = data.league.get("BSC")!;
    const club = data.club.get(league.clubs[0]!)!;
    const input = { league: league.code, club: club.id, ovr: 60, minutes: 0.85, position: "ST" as const };
    const season = { ...input, ...simulateSeason(data, input, createRng(4)), age: 23, loan: false,
      captain: false, value: 500000, performance: -0.8, goals: 1, assists: 0 };
    const state: CareerState = { ...player, age: 24, club: club.id, league: league.code,
      blocks: [{ club: club.id, league: league.code, q: club.q, loan: false, seasons: [season] }] };
    const destinations = () => new Set(offerPool(data, state).map(id => data.club.get(id)!.league));
    assert.deepEqual(destinations(), new Set(["BSC"]));
    Object.assign(season, { performance: 0.9, goals: 22, assists: 8 });
    assert.ok(destinations().has("BSB"));
    assert.ok(!destinations().has("BSA"));
  });

  describe("European and South American transfer windows", () => {
    const named = (name: string) => [...data.club.values()].find(c => c.name === name)!;
    const region = (id: number) => continentOf(data.league.get(data.club.get(id)!.league)!.country);
    const winger = (country: string, name: string): CareerState => {
      const player = newCareer(data, { name: "Jorginho", number: 11, foot: "right", country, position: "LW", speed: "intense", seed: 1 });
      const { id: club, league, q } = named(name);
      const promoted = name === "Pisa";
      const season: SeasonRecord = { league, club, age: 26, ovr: 75, minutes: 0.77, performance: 0.6,
        apps: 31, goals: 8, assists: 6, cleanSheets: 0, place: 2, promoted, relegated: false, title: false,
        table: [[club, 38, 21, 10, 7, 62, 41]], loan: false, captain: false, value: 7000000 };
      return { ...player, age: 27, club, league: promoted ? "SA" : league, until: 30, signed: 25, step: 15,
        blocks: [{ club, league, q, loan: false, seasons: [
          { ...season, age: 25, ovr: 74, apps: 30, goals: 6, assists: 8, place: 9, promoted: false }, season,
        ] }] };
    };
    const windows = (state: CareerState, destination = "Europe") => {
      let count = 0;
      for (let seed = 1; seed <= 1000; seed++) {
        const decision = structuralDecision(data, { ...state, setup: { ...state.setup, seed } });
        const bids = decision.options.filter(o => o.kind === "club");
        assert.equal(bids.length, 2);
        if (bids.some(b => region(b.club) === destination)) count++;
      }
      return count;
    };

    it("makes South American approaches rare for a German winger promoted with Pisa", () => {
      const pisa = winger("Germany", "Pisa");
      const south = windows(pisa, "South America");
      assert.ok(south > 0 && south < 40, `${south} of 1000 windows`);
      assert.ok(windows(winger("Brazil", "Pisa"), "South America") > 100);
      assert.deepEqual(offerPool(data, winger("Poland", "Pisa")), offerPool(data, pisa));
      const local = (country: string) => offerPool(data, winger(country, "Bahia")).filter(id => region(id) === "South America");
      assert.deepEqual(local("Germany"), local("Brazil"));

      // Old windows containing a now-ineligible bid are redrawn once on resume.
      const old: CareerState = { ...pisa, decision: { kind: "transfer", options: [
        { kind: "club", club: named("Brighton").id }, { kind: "club", club: named("Bahia").id }, { kind: "stay" },
      ] } };
      const resumed = reconcile(data, old);
      assert.ok(!resumed.decision!.options.some(o => o.kind === "club" && region(o.club) === "South America"));
      assert.deepEqual(resumed.decision, structuralDecision(data, pisa));
      assert.deepEqual(reconcile(data, resumed).decision, resumed.decision);
      assert.deepEqual(offerPool(data, { ...pisa, step: pisa.step + 1 }), offerPool(data, pisa));
    });

    // Keep the same 31 appearances and 77% share of minutes. At this position,
    // 13 goal contributions is almost exactly the expected season.
    function bahia(ovr: number, goals = 6, assists = 7, performance = 0, age = 27) {
      const state = winger("Brazil", "Bahia");
      Object.assign(state, { age, signed: age - 2, until: age + 3 });
      seasons(state).forEach((s, i) => Object.assign(s, {
        age: age - 2 + i, ovr: ovr - 1 + i, goals, assists, performance,
      }));
      return state;
    }

    it("keeps ordinary Bahia regulars mostly regional and smooths the 71 to 72 OVR step", () => {
      const below = windows(bahia(71));
      const threshold = windows(bahia(72));
      const average = windows(bahia(75));
      const poor = windows(bahia(75, 4, 4));
      const good = windows(bahia(75, 8, 6, 0.6));
      assert.ok(below > 0 && below < threshold && threshold - below < 40);
      assert.ok(threshold < average && average < 200);
      assert.ok(poor < average && average < good && good < 450);
      assert.ok(windows(bahia(75), "South America") > 750);
    });

    it("rewards young standouts, strong leagues and sustained form without stranding elite players", () => {
      const good = bahia(75, 8, 6, 0.6);
      const oneYear = structuredClone(good);
      Object.assign(seasons(oneYear)[0]!, { goals: 6, assists: 7, performance: 0 });
      const sustained = windows(good);
      const promoted = structuredClone(good);
      Object.assign(seasons(promoted)[0]!, { league: "BSB", promoted: true });
      const afterPromotion = windows(promoted);
      assert.ok(sustained > afterPromotion && afterPromotion > windows(oneYear));
      assert.ok(sustained > windows(winger("Chile", "Colo Colo")));
      assert.ok(sustained > windows(bahia(75, 8, 6, 0.6, 34)));
      assert.ok(windows(bahia(75, 8, 6, 0.6, 21)) > sustained);
      assert.ok(windows(bahia(75, 16, 12, 0.6, 21)) > 700);
      assert.ok(windows(bahia(86)) > 900);
    });

    it("uses the same scouting decision during a renewal and when resuming a saved window", () => {
      const state = bahia(75);
      const old: CareerState = { ...state, until: state.age, decision: { kind: "renew", reason: "renew", options: [
        { kind: "club", club: named("Brighton").id }, { kind: "club", club: named("Betis").id }, { kind: "stay" },
      ] } };
      const resumed = reconcile(data, old);
      assert.equal(resumed.decision!.kind, "renew");
      assert.ok(resumed.decision!.options.every(o => o.kind !== "club" || region(o.club) !== "Europe"));
      assert.deepEqual(reconcile(data, resumed).decision, resumed.decision);
      assert.deepEqual(offerPool(data, { ...state, step: state.step + 1 }), offerPool(data, resumed));
    });
  });

  it("keeps strong veteran second-division seasons on the South American market", () => {
    for (const league of ["BSB", "PN", "COLB"]) {
      const source = data.league.get(league)!;
      const player = newCareer(data, { name: "", number: 11, foot: "right", country: source.country, position: "ST", speed: "intense", seed: 10 });
      const club = league === "BSB" ? [...data.club.values()].find(c => c.name === "Vitória")! : data.club.get(source.clubs[2]!)!;
      const input = { league, club: source.clubs[0]!, ovr: 74, minutes: 0.85, position: "ST" as const };
      const season = { ...input, ...simulateSeason(data, input, createRng(4)), club: club.id, age: 29, loan: false,
        captain: false, value: 4700000, performance: 0.45, apps: 37, goals: 20, assists: 10, place: 13, title: false, promoted: false, relegated: false };
      const state: CareerState = { ...player, age: 30, club: club.id, league, until: 31,
        blocks: [{ club: club.id, league, q: club.q, loan: false, seasons: [{ ...season, age: 28, ovr: 73 }, season] }] };
      state.rosters = initialRosters(data, state);
      const pool = offerPool(data, state);
      const division = (id: number) => data.league.get(divisionOf(data, state, id)!)!;
      assert.ok(!pool.some(id => !division(id).up && continentOf(division(id).country) === "Europe"));
      for (let step = 0; step < 30; step++) {
        const window = structuralDecision(data, { ...state, step, until: step % 2 ? 30 : 31 });
        const bids = window.options.filter(o => o.kind === "club").map(o => o.club);
        assert.equal(bids.length, 2);
        assert.ok(bids.every(id => !division(id).up && continentOf(division(id).country) === "South America" && data.club.get(id)!.q > club.q));
        assert.ok(bids.some(id => division(id).country === source.country));
        assert.ok(bids.some(id => division(id).country !== source.country));
      }
      const old = ["Man United", "Mallorca"].map(name => [...data.club.values()].find(c => c.name === name)!.id);
      const [united] = old;
      const { PL, ELC } = state.rosters;
      const index = PL!.indexOf(united!);
      [PL![index], ELC![0]] = [ELC![0]!, united!];
      assert.ok(!offerPool(data, state).includes(united!), "relegation cannot bypass the big-club check");
      const resumed = reconcile(data, { ...state, decision: { kind: "transfer", options: old.map(club => ({ kind: "club", club })) } });
      assert.ok(resumed.decision!.options.every(o => o.kind !== "club" || !old.includes(o.club)));
    }
  });

  it("attracts Brazilian and European contenders after a breakout at Santa Cruz", () => {
    const player = newCareer(data, { name: "", number: 9, foot: "right", country: "Brazil", position: "ST", speed: "intense", seed: 10 });
    const named = (name: string) => [...data.club.values()].find(c => c.name === name)!;
    const club = named("Santa Cruz");
    const input = { league: "BSB", club: data.league.get("BSB")!.clubs[0]!, ovr: 84, minutes: 0.85, position: "ST" as const };
    const season = { ...input, ...simulateSeason(data, input, createRng(4)), club: club.id, age: 22, loan: false,
      captain: false, value: 37200000, apps: 38, goals: 31, assists: 14, place: 1, promoted: true, title: true, relegated: false };
    const state: CareerState = { ...player, age: 23, club: club.id, league: "BSA", until: 24,
      blocks: [{ club: club.id, league: "BSB", q: club.q, loan: false,
        seasons: [{ ...season, age: 21, ovr: 78, goals: 15, assists: 6, title: false, promoted: false }, season] }] };
    const pool = offerPool(data, state);
    for (const name of ["Flamengo", "Palmeiras", "Inter"]) assert.ok(pool.includes(named(name).id), name);
    for (let step = 0; step < 30; step++) {
      const window = structuralDecision(data, { ...state, step });
      const bids = window.options.filter(o => o.kind === "club").map(o => data.club.get(o.club)!);
      assert.equal(bids.length, 2);
      assert.ok(bids.some(c => c.league === "BSA" && c.q >= 77));
      assert.ok(bids.some(c => c.league !== "BSA" && data.league.get(c.league)!.tier <= 1 && c.q >= 79));
    }
    const europeanBid = (age: number, ovr: number) => {
      const block = state.blocks[0]!;
      const candidate = { ...state, age: age + 1, blocks: [{ ...block, seasons: [block.seasons[0]!, { ...season, age, ovr }] }] };
      return offerPool(data, candidate).some(id => {
        const league = data.league.get(data.club.get(id)!.league)!;
        return !league.up && continentOf(league.country) === "Europe";
      });
    };
    assert.ok(europeanBid(22, 81));
    assert.ok(!europeanBid(22, 80));
    assert.ok(!europeanBid(23, 84));
    const resumed = reconcile(data, { ...state, decision: { kind: "transfer", options: [{ kind: "stay" }] } });
    assert.equal(resumed.decision!.options.filter(o => o.kind === "club").length, 2);
    Object.assign(season, { goals: 3, assists: 1, performance: -0.8 });
    assert.ok(!europeanBid(22, 84));
    assert.ok(!offerPool(data, state).includes(named("Flamengo").id));
  });

  it("screens foreign contenders and elite clubs for a 27-year-old Botafogo rotation player", () => {
    const player = newCareer(data, { name: "", number: 11, foot: "right", country: "Brazil", position: "ST", speed: "intense", seed: 10 });
    const named = (name: string) => [...data.club.values()].find(c => c.name === name)!;
    const club = named("Botafogo");
    const input = { league: club.league, club: club.id, ovr: 78, minutes: 0.67, position: "ST" as const };
    const season = { ...input, ...simulateSeason(data, input, createRng(4)), age: 26, loan: false,
      captain: false, value: 11700000, performance: 0.9, goals: 11, assists: 10, relegated: false, title: false };
    const records = [{ ...season, age: 25, ovr: 77, goals: 9, assists: 3 }, season];
    const state: CareerState = { ...player, age: 27, club: club.id, league: club.league, until: 27,
      blocks: [{ club: club.id, league: club.league, q: club.q, loan: false, seasons: records }] };
    const rejected = [named("Real Madrid").id, named("Ajax").id];
    const eligible = offerPool(data, state);
    assert.ok(eligible.length >= 2);
    for (const id of rejected) assert.ok(!eligible.includes(id));
    for (const until of [27, 30]) {
      const decision = structuralDecision(data, { ...state, until });
      assert.equal(decision.kind, until === 27 ? "renew" : "transfer");
      for (const o of decision.options) if (o.kind === "club") assert.ok(eligible.includes(o.club));
    }
    const saved: CareerState = { ...state, decision: { kind: "renew", reason: "renew",
      options: [...rejected.map(id => ({ kind: "club" as const, club: id })), { kind: "stay" }] } };
    assert.deepEqual(reconcile(data, saved).decision, structuralDecision(data, state));
    for (const s of records) Object.assign(s, { minutes: 0.85, goals: 25, assists: 12, ovr: 78 });
    assert.ok(offerPool(data, state).includes(named("Ajax").id));
    season.ovr = 85;
    assert.ok(offerPool(data, state).includes(named("Real Madrid").id));
  });

  it("keeps serious buyers for a Marseille champion sold for cash and after relegation at Betis", () => {
    const player = newCareer(data, { name: "", number: 11, foot: "right", country: "Brazil", position: "LW", speed: "intense", seed: 10 });
    const block = (name: string, age: number, ovr: number, goals: number, assists: number) => {
      const club = [...data.club.values()].find(c => c.name === name)!;
      const input = { league: club.league, club: club.id, ovr, minutes: 0.78, position: "LW" as const };
      const season = { ...input, ...simulateSeason(data, input, createRng(4)), age, loan: false,
        captain: false, value: 52300000, performance: -0.2, apps: 35, goals, assists,
        place: age === 23 ? 1 : 19, title: age === 23, relegated: age === 24 };
      return { club: club.id, league: club.league, q: club.q, loan: false, seasons: [season] };
    };
    const champion = block("Marseille", 23, 84, 9, 7);
    const relegated = block("Betis", 24, 86, 8, 9);
    const state: CareerState = { ...player, age: 24, club: champion.club, league: champion.league,
      until: 28, blocks: [champion] };
    const check = (decision: CareerState["decision"]) => {
      const bids = decision!.options.filter(o => o.kind === "club").map(o => data.club.get(o.club)!.q);
      assert.equal(bids.length, 2);
      assert.ok(bids[0]! >= 82);
      assert.ok(bids[1]! >= expectedOvr(state) - K.PROVEN_GAP);
    };
    let sales = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const window = structuralDecision(data, { ...state, setup: { ...state.setup, seed } });
      if (window.reason === "finance") {
        check(window);
        sales++;
      }
    }
    assert.ok(sales > 0);
    Object.assign(state, { age: 25, club: relegated.club, league: neighbourLeague(data, relegated.league, "down")!.code });
    state.blocks.push(relegated);
    for (let step = 0; step < 30; step++) {
      const window = structuralDecision(data, { ...state, step });
      assert.equal(window.kind, "relegation");
      check(window);
      assert.ok(window.options.some(o => o.kind === "stay"));
    }
    check(reconcile(data, { ...state, decision: { kind: "relegation", options: [{ kind: "stay" }] } }).decision);
  });

  it("keeps a title-winning Flamengo starter in the live top flights, even after other clubs go down", () => {
    const player = newCareer(data, { name: "", number: 9, foot: "right", country: "Brazil", position: "ST", speed: "intense", seed: 10 });
    const club = [...data.club.values()].find(c => c.name === "Flamengo")!;
    const input = { league: club.league, club: club.id, ovr: 86, minutes: 0.8, position: "ST" as const };
    // Division ratings change which draws produce a title-winning campaign.
    const result = Array.from({ length: 32 }, (_, seed) => simulateSeason(data, input, createRng(seed)))
      .find(s => s.title && s.goals + s.assists >= 20);
    assert.ok(result);
    const season = { ...input, ...result, age: 26,
      loan: false, captain: false, value: 10000000 };
    const state: CareerState = { ...player, age: 27, club: club.id, league: club.league,
      blocks: [{ club: club.id, league: club.league, q: club.q, loan: false, seasons: [season] }] };
    const pool = offerPool(data, state);
    assert.ok(pool.length >= 3);
    const rival = pool.find(id => data.club.get(id)!.league === "PL")!;
    assert.ok(rival);
    const rosters = Object.fromEntries(data.leagues.map(l => [l.code, [...l.clubs]]));
    state.rosters = rosters;
    const index = rosters.PL!.indexOf(rival);
    [rosters.PL![index], rosters.EL1![0]] = [rosters.EL1![0]!, rival];
    const eligible = offerPool(data, state);
    assert.ok(!eligible.includes(rival));
    for (const id of eligible) {
      assert.ok(data.club.get(id)!.q >= season.ovr - K.PROVEN_GAP);
      assert.ok(data.leagues.some(l => !l.up && rosters[l.code]!.includes(id)));
    }
    for (let step = 0; step < 30; step++) {
      const offers = structuralDecision(data, { ...state, step }).options.filter(o => o.kind === "club");
      assert.equal(offers.length, 2);
      for (const offer of offers) assert.ok(eligible.includes(offer.club));
    }
  });

  it("offers clubs near the player's level, from his country while he is young", () => {
    const state = newCareer(data, { name: "", number: 9, foot: "right", country: "Spain", position: "CM", speed: "intense", seed: 3 });
    const young = { ...state, age: 18 };
    for (const id of offerPool(data, young, 60)) {
      const c = data.club.get(id)!;
      assert.equal(data.league.get(c.league)!.country, "Spain");
    }
    const older = { ...state, age: 25 };
    const pool = offerPool(data, older, 80);
    assert.ok(pool.every((id) => data.club.get(id)!.q >= 80 - K.OFFER_BELOW - 1e-9 && data.club.get(id)!.q <= 80 + K.OFFER_ABOVE + 1e-9));
    assert.ok(new Set(pool.map((id) => data.league.get(data.club.get(id)!.league)!.country)).size > 1);
  });

  it("keeps peak ratings within one OVR of the recovery-era baseline and rewards loyalty with more games", () => {
    const seeds = Array.from({ length: 60 }, (_, i) => i + 1);
    const strikers = seeds.map(s => summary(play(s, "ST", loyal)));
    const st = avg(strikers.map(s => s.peakOvr));
    const gk = avg(seeds.map((s) => summary(play(s, "GK", loyal)).peakOvr));
    // The loyal policy always rests on a knock. With six events these 60 seeds
    // average 1.25 recoveries for strikers and 1.37 for keepers, each worth +1.
    assert.ok(Math.abs(st - 79.12) < 1, `striker peak ${st}`);
    assert.ok(Math.abs(gk - 76.07) < 1 && gk < 77, `goalkeeper peak ${gk}`);
    assert.ok(gk < st);
    const loyalApps = avg(strikers.map(s => s.apps));
    // Compare transfer strategies with the same event policy. Taking every
    // trainer offer and playing through every injury also changes minutes.
    const move = (s: CareerState) => s.decision?.kind === "event" ? loyal(s) : ambitious(s);
    const ambitiousApps = avg(seeds.map((s) => summary(play(s, "ST", move)).apps));
    // Earned moves prevent repeated jumps to clubs where the player would sit on the bench.
    assert.ok(ambitiousApps < 0.9 * loyalApps, `ambitious ${ambitiousApps}, loyal ${loyalApps}`);
  });

  it("carries a save over to a new data file, a vanished club replaced by one of a similar level", () => {
    let state = newCareer(data, { name: "", number: 9, foot: "right", country: "England", position: "ST", speed: "intense", seed: 5 });
    state = choose(data, state, 0);
    const club = state.club!;
    const gone = data.club.get(club)!;
    const smaller = body
      .split("\n")
      .filter((line) => !line.startsWith(`${club}|`))
      .join("\n");
    const next = parseCareerData(smaller, "next");
    const carried = reconcile(next, state);
    assert.equal(carried.data, "next");
    assert.notEqual(carried.club, club);
    const replacement = next.club.get(carried.club!)!;
    assert.equal(replacement.league, state.league);
    assert.ok(Math.abs(replacement.q - gone.q) < 6);
    assert.ok(carried.decision);
  });
});

describe("FootSimu Career discovery", () => {
  const read = (path: string) => readFileSync(join(root, path), "utf8");
  const files = (dir: string): string[] => readdirSync(join(root, dir), { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? files(posix.join(dir, d.name)) : [posix.join(dir, d.name)]));

  it("is reachable through menus, the home page and site search", () => {
    const linking = [...files("src/components"), ...files("src/app"), ...files("src/config")].map(f => f.replaceAll("\\", "/")).filter(
      (f) => /\.tsx?$/.test(f) && !f.includes("/career/") && !f.endsWith(".test.ts") && /["'`]\/career["'`]/.test(read(f)),
    );
    assert.deepEqual(linking.sort(), ["HomeGameModes", "LeagueMenu", "MobileMenu", "MobileTabBar", "SiteFooter", "SiteSearchDialog"].map((name) => `src/components/${name}.tsx`));
  });
});

describe("Career competitions", () => {
  it("reports continental qualification before mid-table and survival finishes", () => {
    const finish = (code: string, place: number) => {
      const league = data.league.get(code)!;
      return leagueFinish(code, place, league.clubs.length, league.down);
    };
    assert.deepEqual(finish("BSA", 9), { kind: "qualified", competition: "Sudamericana" });
    assert.deepEqual(finish("PL", 7), { kind: "qualified", competition: "Conference League" });
    for (const place of [8, 13]) assert.equal(finish("PL", place).kind, "midTable");
    assert.equal(finish("PPL", 18).kind, "position");
    for (const place of [14, 17]) assert.equal(finish("PL", place).kind, "stayed");
  });

  it("marks each top flight's continental places in its table, the same places the next season draws from", () => {
    assert.deepEqual(continentalZones("BSA").map((z) => [z.name, z.from, z.to, z.tone]), [["Libertadores", 1, 7, 0], ["Sudamericana", 8, 13, 2]]);
    assert.deepEqual(continentalZones("PL").map((z) => [z.name, z.from, z.to]), [["Champions League", 1, 4], ["Europa League", 5, 6], ["Conference League", 7, 7]]);
    assert.deepEqual(continentalZones("BSB"), []);
  });
  const start = newCareer(data, { name: "", number: 9, foot: "right", country: "England", position: "ST", speed: "intense", seed: 56 });
  const state = choose(data, start, 0);
  const year = seasons(state)[0]!;

  it("restores a missing medal on retirement even for a seven-game Dortmund season", () => {
    const saved = structuredClone(state);
    const s = seasons(saved)[0]!;
    const club = [...data.club.values()].find(c => c.name === "Dortmund")!;
    Object.assign(s, { club: club.id, league: "BL1", place: 1, minutes: 0.17, apps: 7, title: false, cups: [] });
    s.table[0]![0] = club.id;
    saved.retired = true;
    const fixed = reconcile(data, saved);
    assert.equal(summary(fixed).titles.length, 1);
    assert.equal(summary(fixed).clubs[0]!.titles, 1);
    assert.deepEqual(reconcile(data, fixed), fixed);
    assert.equal(s.title, false);
  });

  it("counts Stuttgart’s DFB-Pokal in a mid-table year, a double and a treble", () => {
    const saved = structuredClone(state);
    const s = seasons(saved)[0]!;
    Object.assign(s, { club: 134, league: "BL1", place: 12, title: false });
    const domestic = { ...s.cups![0]!, name: "DFB-Pokal", winner: s.club, apps: 3, goals: 0, assists: 0 };
    const continental = { ...s.cups![1]!, name: "Europa League", winner: 132 };
    s.cups = [domestic, continental];
    assert.deepEqual(seasonTitles(s), ["DFB-Pokal"]);
    s.place = 1;
    s.title = true;
    assert.deepEqual(seasonTitles(s), ["BL1", "DFB-Pokal"]);
    continental.winner = s.club;
    assert.deepEqual(seasonTitles(s), ["BL1", "DFB-Pokal", "Europa League"]);
    assert.deepEqual(summary(saved).titles.map(t => t.league), seasonTitles(s));
    assert.equal(summary(saved).clubs[0]!.titles, 3);
    assert.deepEqual(seasonTitles({ ...s, title: false, cups: undefined }), []);
  });

  it("counts actual cup games and keeps the first year domestic", () => {
    assert.deepEqual(year.cups!.map(c => c.name), ["FA Cup", "EFL Cup"]);
    for (const c of year.cups!) {
      assert.ok(c.games.length && c.apps <= c.games.length);
      assert.ok(c.games.slice(0, -1).every(g => g.won));
      assert.equal(c.games.at(-1)!.won, c.winner === year.club);
    }
    for (const k of ["apps", "goals", "assists", "cleanSheets"] as const)
      assert.equal(year[k], year.leagueStats![k] + year.cups!.reduce((n, c) => n + c[k], 0));
  });

  it("uses archived finishes across transfers, with one continental place per club", () => {
    const fields = qualifiers(year);
    assert.equal(fields.size, 5);
    const ids = [...fields.values()].flat();
    assert.equal(new Set(ids).size, ids.length);
    for (const [code, places] of [["BL1", [0, 4, 6]], ["BSA", [0, 6, 7, 12]]] as const) {
      const table = year.leagues![code]!.table;
      for (const i of places) {
        const club = table[i]![0];
        const s = { ...year, ...year.leagueStats!, club, league: code, table, age: 17 };
        completeSeason(data, state, s, [year]);
        const expected = [...fields].find(([, clubs]) => clubs.includes(club))![0];
        assert.deepEqual(s.cups!.map(c => c.name), [expected, code === "BL1" ? "DFB-Pokal" : "Copa do Brasil"]);
      }
    }
  });

  it("awards a cup scoring lead from actual knockout goals", () => {
    for (let seed = 1; seed <= 100; seed++) {
      const s = { ...year, ...year.leagueStats!, minutes: 0.9 };
      completeSeason(data, { ...state, setup: { ...state.setup, seed } }, s);
      const cup = s.cups!.find(c => c.topScorer);
      if (!cup) continue;
      assert.ok(cup.goals > 0 && cup.goals <= cup.games.reduce((n, g) => n + g.gf, 0));
      assert.ok(s.awards!.some(a => a.kind === "scorer" && a.competition === cup.name && a.goals === cup.goals));
      return;
    }
    assert.fail("No cup scoring award in the sample");
  });

  it("keeps Botafogo's first season back in Série A out of the world awards", () => {
    const club = 6086;
    const setup = { ...state.setup, country: "Brazil", seed: 101 };
    const prior = { ...year, age: 22, club, league: "BSB", ovr: 79, apps: 28, goals: 10, assists: 4,
      title: true, promoted: true, place: 1, leagues: undefined };
    // The screenshot doesn't show minutes or hidden form. Seed 101 reproduced
    // the cup exit and a FIFA award under the old voting rules.
    const s: SeasonRecord = { age: 23, club, league: "BSA", ovr: 84, minutes: 0.84, performance: 0.8,
      apps: 32, goals: 20, assists: 12, cleanSheets: 0, title: false, place: 5, promoted: false,
      relegated: false, loan: false, captain: false, value: 37200000,
      table: data.league.get("BSA")!.clubs.map(id => [id, 38, 15, 17, 6, 60, 39]) };
    completeSeason(data, { ...state, setup }, s, [prior]);
    assert.deepEqual([s.apps, s.goals, s.assists], [34, 22, 12]);
    assert.equal(s.cups![0]!.games.at(-1)!.round, 32);
    assert.deepEqual(seasonTitles(s), []);
    assert.ok(s.awards!.every(a => a.kind === "scorer"));

    // Even the best possible hidden form and the full Brazil line cannot turn
    // a fifth-place finish into either award.
    s.performance = 1;
    s.international = { apps: 8, goals: 6, assists: 1, cleanSheets: 0 };
    for (let seed = 1; seed <= 1000; seed++) {
      assert.deepEqual(worldAwards(data, { ...setup, seed }, s), []);
    }
  });

  it("weighs competition strength, personal output and participation in winning campaigns", () => {
    const stats = { apps: 35, goals: 38, assists: 16, cleanSheets: 0 };
    const star = { ...year, ...stats, leagueStats: stats, league: "BSA", club: 6086, title: false,
      table: year.leagues!.BSA!.table, ovr: 91, minutes: 0.9, performance: 0.9, cups: [], tournament: undefined };
    function votes(s: SeasonRecord, position: K.Position = "ST") {
      let wins = 0;
      for (let seed = 1; seed <= 200; seed++)
        wins += worldAwards(data, { ...state.setup, seed, position }, s).length;
      return wins;
    }
    const cup = { ...year.cups![0]!, name: "Libertadores", apps: 6, winner: star.club };
    const champion = { ...star, title: true, cups: [cup] };
    const world: NonNullable<SeasonRecord["tournament"]> = { cup: "world", year: 2034, winner: "BR", won: true, games: [],
      apps: 6, goals: 5, assists: 2, cleanSheets: 0 };
    assert.ok(votes({ ...star, league: "PL" }) > votes(star));
    assert.ok(votes(champion) > votes({ ...champion, cups: [{ ...cup, apps: 0 }] }));
    assert.ok(votes({ ...star, tournament: world }) > votes(star));
    assert.equal(votes({ ...star, tournament: { ...world, apps: 0 } }), votes(star));
    assert.equal(votes({ ...champion, league: "BSB" }), 0);
    assert.equal(votes({ ...champion, minutes: 0.35 }), 0);
    assert.equal(votes({ ...champion, ovr: 99, leagueStats: { ...stats, goals: 12, assists: 6 } }), 0);
    const keeper = { apps: 35, cleanSheets: 23, goals: 0, assists: 0 };
    assert.ok(votes({ ...champion, ...keeper, leagueStats: keeper }, "GK") > 0);
  });

  function doubleWinner(league: string, ovr: number): SeasonRecord {
    const division = data.league.get(league)!;
    const club = league === "BSA" ? 6086 : division.clubs[0]!;
    const name = league === "BSA" ? "Libertadores" : "Champions League";
    return { ...year, age: 24, league, club, ovr, title: true, place: 1, performance: 0.8,
      table: year.leagues![league]?.table ?? year.table, minutes: 29 / division.games,
      apps: 34, goals: 36, assists: 16, cleanSheets: 0, tournament: undefined,
      leagueStats: { apps: 29, goals: 31, assists: 14, cleanSheets: 0 },
      cups: [{ name, winner: club, games: [], apps: 5, goals: 5, assists: 2, cleanSheets: 0, topScorer: false }] };
  }

  it("recognises Barcelona's treble-winning striker even with modest league form", () => {
    const club = [...data.club.values()].find(c => c.name === "Barcelona")!.id;
    const common = { games: [], winner: club, goals: 4, topScorer: true, cleanSheets: 0 };
    const cl = { ...common, name: "Champions League", apps: 5, assists: 3 };
    const copa = { ...common, name: "Copa del Rey", apps: 4, assists: 1 };
    const season: SeasonRecord = {
      ...doubleWinner("PD", 89), age: 30, club, performance: 0, apps: 38, goals: 21, assists: 9,
      leagueStats: { apps: 29, goals: 13, assists: 5, cleanSheets: 0 },
      cups: [cl, copa], international: { apps: 5, goals: 3, assists: 0, cleanSheets: 0 },
    };
    const vote = (change: Partial<SeasonRecord>) => worldAwardChances(data, "ST", { ...season, ...change });
    const chances = vote({});
    assert.ok(chances.fifa > 0.65 && chances.fifa < 0.8);
    assert.ok(chances.ballon > 0.55 && chances.ballon < 0.7);
    for (const performance of [-1, 1]) assert.deepEqual(vote({ performance }), chances);
    const noLead = vote({ cups: [cl, copa].map(c => ({ ...c, topScorer: false })) });
    for (const award of ["ballon", "fifa"] as const) {
      assert.ok(noLead[award] > 0);
      for (const cups of [[cl, { ...copa, topScorer: false }], [{ ...cl, topScorer: false }, copa]]) {
        const single = vote({ cups })[award];
        assert.ok(noLead[award] < single && single < chances[award]);
      }
      assert.ok(vote({ ovr: 84 })[award] < 0.04);
      assert.ok(vote({ ovr: 92 })[award] > chances[award]);
    }
    const none = { fifa: 0, ballon: 0 };
    assert.deepEqual(vote({ title: false }), none);
    assert.deepEqual(vote({ cups: [{ ...cl, winner: -1 }, copa] }), none);
    assert.deepEqual(vote({ cups: [{ ...cl, apps: 2 }, copa], apps: 35 }), none);
    assert.deepEqual(vote({ goals: 13, leagueStats: { ...season.leagueStats!, goals: 5 } }), none);
    assert.deepEqual(vote({ goals: 18, assists: 6, cups: [{ ...cl, goals: 1, assists: 0, topScorer: false }, copa] }), none);
    const libertadores = { ...cl, name: "Libertadores", winner: 6086 };
    const brazil = vote({ league: "BSA", club: 6086, cups: [libertadores, { ...copa, name: "Copa do Brasil", winner: 6086 }] });
    assert.ok(brazil.fifa > 0 && brazil.fifa < 0.4 * chances.fifa);
    const setup = { ...state.setup, country: "Canada" };
    const results = Array.from({ length: 1000 }, (_, seed) => worldAwards(data, { ...setup, seed }, season));
    assert.ok(results.filter(a => a.length).length > 800 && results.some(a => !a.length));
    assert.ok(results.some(a => a.length === 2));
  });

  it("judges continental winners against the qualifiers' opening strength, including in evolving saves", () => {
    const saved = structuredClone(start);
    const clubs = saved.evolution!.clubs;
    for (const [name, league, strength, best, fifa, ballon] of [
      ["Celtic", "SPFL", 73.25, 88.6, 17.11, 4.79],
      ["Benfica", "PPL", 81.7, 88.6, 49.43, 31.70],
      ["Man City", "PL", 84.08, 88.6, 87.31, 78.61],
      ["Botafogo", "BSA", 72.21, 82.77, 22.33, 15.14],
      ["Sport", "BSA", 64.33, 82.77, 24.90, 17.78],
    ] as const) {
      const club = [...data.club.values()].find(c => c.name === name)!.id;
      const rival = data.league.get(league === "BSA" ? "ARG" : "PD")!.clubs[0]!;
      const s = doubleWinner(league, 92);
      const cup = s.cups![0]!;
      Object.assign(s, { club, title: false, place: 3 });
      cup.winner = club;
      clubs[rival]![0] = best;
      const votes = (overall: number, reputation: number) => {
        clubs[club]![0] = overall;
        clubs[club]![1] = reputation;
        const world = careerDataForSave(data, saved);
        const field = new Map([[cup.name, [club, rival]]]);
        const opening = seasonExpectations(world, field).get(club)!.continental;
        return worldAwardChances(world, "ST", s, opening);
      };
      const outsider = votes(strength, 47);
      assert.ok(Math.abs(100 * outsider.fifa - fifa) < 0.01, name);
      assert.ok(Math.abs(100 * outsider.ballon - ballon) < 0.01, name);
      assert.deepEqual(votes(strength, 99), outsider);
      const favourite = votes(best, 47);
      assert.ok(favourite.fifa < outsider.fifa && favourite.ballon < outsider.ballon);
    }
  });

  it("uses the preseason field in the actual end-of-season ballot", () => {
    const world = careerDataForSave(data, state);
    // These draws fall between the domestic and continental estimates.
    for (const [name, seed, award] of [["Celtic", 10927, "ballon"], ["Botafogo", 408, "fifa"]] as const) {
      const { id: club, league } = [...data.club.values()].find(c => c.name === name)!;
      const table = year.leagues![league]!.table;
      const previous = { ...year, league, table: [...table].sort((a,b) => Number(b[0] === club) - Number(a[0] === club)) };
      const continentalExpectation = seasonExpectations(world, qualifiers(previous)).get(club)!.continental;
      const setup = { ...state.setup, seed };
      const s = { ...year, age: 24, club, league, ovr: 92, place: 3, title: false, table, minutes: 1,
        apps: 29, goals: 31, assists: 14, performance: 0.8, tournament: undefined };
      completeSeason(world, { ...state, setup }, s, [previous], undefined, { runs: new Map(), continentalExpectation });
      assert.ok(s.cups!.some(c => c.winner === club && (c.name === "Libertadores" || c.name === "Champions League")));
      assert.ok(worldAwardChances(world, setup.position, s, continentalExpectation)[award] >
        worldAwardChances(world, setup.position, s)[award]);
      assert.ok(s.awards!.some(a => a.kind === award));
      assert.deepEqual(worldAwards(world, setup, s), []);
    }
  });

  it("limits continental expectation credit to eligible Champions League or Libertadores winners without a league title", () => {
    for (const league of ["PL", "BSA"]) {
      const s = doubleWinner(league, 92);
      const cup = s.cups![0]!;
      const single = { ...s, title: false, place: 3 };
      for (const record of [
        s, { ...s, cups: [] }, { ...single, cups: [] },
        { ...single, cups: [{ ...cup, winner: -1 }] },
        { ...single, cups: [{ ...cup, apps: 2 }] },
        { ...single, cups: [{ ...cup, name: league === "PL" ? "Europa League" : "Sudamericana" }] },
      ]) {
        const prior = worldAwardChances(data, "ST", record);
        for (const expectation of [0, 1])
          assert.deepEqual(worldAwardChances(data, "ST", record, expectation), prior);
      }
      const eligible = { ...single, cups: [{ ...cup, apps: 3 }] };
      assert.ok(worldAwardChances(data, "ST", eligible, 0).fifa > worldAwardChances(data, "ST", eligible, 1).fifa);
    }
  });

  it("makes a 52-contribution double rare at 84 and a strong favourite in Europe from 88", () => {
    for (const league of ["PL", "PD", "BL1", "SA", "FL1", "BSA"]) {
      const chances = (ovr: number) => worldAwardChances(data, "ST", doubleWinner(league, ovr));
      for (const award of ["fifa", "ballon"] as const) {
        const odds = (ovr: number) => chances(ovr)[award];
        assert.ok(odds(84) > 0 && odds(84) < 0.04);
        assert.ok(odds(86) > odds(85) && odds(87) > odds(86));
        assert.ok(odds(89) - odds(88) < odds(88) - odds(87));
        if (league === "BSA") assert.ok(odds(88) > 0.25 && odds(99) < 0.5);
        else assert.ok(odds(88) > (award === "fifa" ? 0.9 : 0.84));
        assert.ok(odds(92) > odds(89) && odds(99) > odds(92) && odds(99) < 1);
      }
    }
  });

  it("separates exceptional output from the medals in a Premier League and Champions League double", () => {
    for (const ovr of [88, 92, 99]) {
      const s = doubleWinner("PL", ovr);
      const cup = s.cups![0]!;
      const votes = (changes: Partial<SeasonRecord>) => worldAwardChances(data, "ST", { ...s, ...changes });
      const average = votes({ goals: 12, assists: 7, performance: 0,
        leagueStats: { ...s.leagueStats!, goals: 10, assists: 6 }, cups: [{ ...cup, goals: 2, assists: 1 }] });
      const good = votes({ goals: 22, assists: 12,
        leagueStats: { ...s.leagueStats!, goals: 19, assists: 10 }, cups: [{ ...cup, goals: 3, assists: 2 }] });
      const cupHeavy = votes({ leagueStats: { ...s.leagueStats!, goals: 19, assists: 10 },
        cups: [{ ...cup, goals: 17, assists: 6 }] });
      assert.deepEqual(average, { ballon: 0, fifa: 0 });
      assert.deepEqual(cupHeavy, good);
      for (const award of ["fifa", "ballon"] as const) {
        assert.ok(good[award] > 0 && good[award] < 0.35);
        assert.ok(votes({})[award] > 0.95);
        const championsLeagueOnly = votes({ title: false })[award];
        const leagueAndEuropa = votes({ cups: [{ ...cup, name: "Europa League" }] })[award];
        assert.ok(leagueAndEuropa > votes({ cups: [] })[award] && leagueAndEuropa <= championsLeagueOnly);
        assert.ok(championsLeagueOnly < (ovr === 88 ? 0.7 : 0.9));
      }
      assert.deepEqual(votes({ cups: [{ ...cup, apps: 2 }] }), votes({ cups: [] }));
    }
  });

  function awardScenarios(league: string, ovr: number, club?: number, world = data) {
    const s = doubleWinner(league, ovr);
    if (club !== undefined) s.club = club;
    const other = data.league.get(league)!.clubs.find(id => id !== s.club)!;
    const vote = (title: boolean, continental: boolean) => worldAwardChances(world, "ST", {
      ...s, title, place: title ? 1 : 2,
      cups: [{ ...s.cups![0]!, winner: continental ? s.club : other }],
    });
    return { neither: vote(false, false), league: vote(true, false),
      continental: vote(false, true), both: vote(true, true) };
  }

  it("credits exceptional seasons with one or neither major title from 89 OVR", () => {
    const chances = (ovr: number) => awardScenarios("PL", ovr);
    let previous = chances(80);
    for (let ovr = 81; ovr <= 99; ovr++) {
      const current = chances(ovr);
      for (const award of ["fifa", "ballon"] as const) {
        const { neither, league, continental, both } = current;
        assert.ok(neither[award] < league[award] && league[award] < continental[award] && continental[award] < both[award]);
        for (const result of ["neither", "league", "continental", "both"] as const)
          assert.ok(current[result][award] > previous[result][award]);
      }
      previous = current;
    }

    assert.ok(chances(89).league.fifa > 0.5 && chances(89).continental.ballon > 0.5);
    assert.ok(chances(90).league.fifa > 0.6 && chances(90).continental.ballon > 0.6);
    const { neither, league, continental, both } = chances(95);
    assert.ok(neither.fifa >= 0.30 && neither.fifa <= 0.35 && neither.ballon >= 0.15 && neither.ballon <= 0.20);
    assert.ok(league.fifa >= 0.65 && league.fifa <= 0.75 && league.ballon >= 0.55 && league.ballon <= 0.65);
    assert.ok(continental.fifa >= 0.80 && continental.fifa <= 0.90 && continental.ballon >= 0.75 && continental.ballon <= 0.85);
    assert.ok(both.fifa > 0.99 && both.ballon > 0.99);
  });

  it("credits exposure without a major title and unexpected wins without changing the double", () => {
    const opening = { ...data, recentForm: clubForm(data, []) };
    const city = 382, brighton = 331, bournemouth = 349;
    const favourite = awardScenarios("PL", 92, city, opening);
    const outsider = awardScenarios("PL", 92, brighton, opening);
    const longShot = awardScenarios("PL", 92, bournemouth, opening);
    for (const award of ["fifa", "ballon"] as const) {
      assert.ok(favourite.neither[award] > outsider.neither[award] && outsider.neither[award] > longShot.neither[award]);
      for (const title of ["league", "continental"] as const)
        assert.ok(favourite[title][award] < outsider[title][award] && outsider[title][award] < longShot[title][award]);
      assert.equal((favourite.both[award] * 100).toFixed(2), "99.78");
    }
    for (const [votes, neither, league, continental] of [
      [favourite, 30, 68, 84], [outsider, 20, 75, 90], [longShot, 17, 80, 93],
    ] as const) {
      assert.ok(Math.abs(votes.neither.fifa * 100 - neither) < 2);
      assert.ok(Math.abs(votes.league.fifa * 100 - league) < 2);
      assert.ok(Math.abs(votes.continental.fifa * 100 - continental) < 2);
      assert.deepEqual(votes.both, favourite.both);
    }
  });

  it("updates the club's reputation and title expectations from prior seasons", () => {
    const club = 331;
    const others = data.league.get("PL")!.clubs.filter(id => id !== club)
      .map((id): SeasonRecord["table"][number] => [id, 38, 14, 10, 14, 50, 50]);
    const after = (win: boolean) => {
      const table: SeasonRecord["table"] = win ? [[club, 38, 28, 7, 3, 90, 30], ...others]
        : [...others, [club, 38, 4, 8, 26, 30, 90]];
      const history = Array.from({ length: 5 }, () => ({ ...year, league: "PL", table, leagues: undefined }));
      return awardScenarios("PL", 92, club, { ...data, recentForm: clubForm(data, history) });
    };
    const rising = after(true), opening = awardScenarios("PL", 92, club), falling = after(false);
    for (const award of ["fifa", "ballon"] as const) {
      assert.ok(rising.neither[award] > opening.neither[award] && opening.neither[award] > falling.neither[award]);
      for (const title of ["league", "continental"] as const)
        assert.ok(rising[title][award] < opening[title][award] && opening[title][award] < falling[title][award]);
    }
    assert.deepEqual(rising.both, falling.both);
  });

  it("gives legendary Botafogo seasons a small trophyless chance and separates double winners", () => {
    const chances = (ovr: number) => awardScenarios("BSA", ovr);
    let previous = chances(89);
    assert.deepEqual(previous.neither, { fifa: 0, ballon: 0 });
    for (let ovr = 90; ovr <= 99; ovr++) {
      const current = chances(ovr);
      for (const award of ["fifa", "ballon"] as const) {
        const { neither, league, continental, both } = current;
        assert.ok(neither[award] > previous.neither[award] && neither[award] < 0.02);
        assert.ok(neither[award] < league[award] && league[award] < continental[award] && continental[award] < both[award]);
        assert.ok(both[award] > previous.both[award]);
      }
      previous = current;
    }
    for (const award of ["fifa", "ballon"] as const)
      assert.ok(previous.both[award] - chances(90).both[award] > 0.08);

    const s = doubleWinner("BSA", 99);
    const good = { ...s, title: false, goals: 22, assists: 12, cups: [],
      leagueStats: { ...s.leagueStats!, goals: 19, assists: 10 } };
    assert.deepEqual(worldAwardChances(data, "ST", good), { fifa: 0, ballon: 0 });
  });

  function worldCupRun(round: number, won = false): NonNullable<SeasonRecord["tournament"]> {
    const games = [0, 0, 0, 32, 16, 8, 4, 2].filter(r => !r || r >= round)
      .map(r => ({ round: r, opponent: "FR", gf: 2, ga: r === round && !won ? 3 : 0 }));
    return { cup: "world", year: 2034, won, winner: won ? "BR" : "FR", games,
      apps: Math.min(games.length, 6), goals: 5, assists: 2, cleanSheets: 0 };
  }

  it("scales Botafogo's double with Brazil's World Cup progress at the same individual output", () => {
    const s = doubleWinner("BSA", 92);
    // Portugal and Brazil have the same league strength. Only visibility differs.
    const portugal = worldAwardChances(data, "ST", doubleWinner("PPL", 92));
    const brazil = worldAwardChances(data, "ST", s);
    const finals = worldCupRun(2);
    const withFinals = (changes: Partial<typeof finals>) =>
      worldAwardChances(data, "ST", { ...s, tournament: { ...finals, ...changes } });
    assert.deepEqual(withFinals({ apps: 3 }), brazil);
    assert.deepEqual(withFinals({ games: [] }), brazil);
    assert.deepEqual(withFinals({ cup: "copa" }), brazil);
    assert.deepEqual(withFinals({ goals: 1, assists: 0 }), brazil);
    const exits = [32, 16, 8, 4, 2].map(r => withFinals(worldCupRun(r)));
    const champion = withFinals(worldCupRun(2, true));
    for (const award of ["fifa", "ballon"] as const) {
      assert.ok(Math.abs(brazil[award] - 0.43 * portugal[award]) < 1e-10);
      let previous = brazil[award];
      for (const exit of exits) {
        assert.ok(exit[award] > previous);
        previous = exit[award];
      }
      assert.ok(previous > 0.8 && previous < 0.9);
      assert.ok(champion[award] > 0.99 && champion[award] < 1);
    }
  });

  it("applies the same World Cup visibility rule to all leagues outside Europe", () => {
    // Hold the league strength, club expectations and player line fixed to isolate geography.
    const s = { ...doubleWinner("BSA", 92), cups: [] };
    const club = new Map(data.club).set(s.club, { ...data.club.get(s.club)!, odds: undefined });
    const leagues = new Map(data.league);
    for (const league of data.leagues) leagues.set(league.code, { ...league, tier: data.league.get("PPL")!.tier });
    for (const [tournament, share] of [[worldCupRun(8), 0.64], [worldCupRun(2), 0.88], [worldCupRun(2, true), 1]] as const) {
      const reference = worldAwardChances({ ...data, club }, "ST", { ...s, league: "PPL", tournament });
      for (const league of data.leagues) {
        const chances = worldAwardChances({ ...data, club, league: leagues }, "ST", { ...s, league: league.code, tournament });
        const visibility = league.up ? 0 : continentOf(league.country) === "Europe" ? 1 : share;
        for (const award of ["fifa", "ballon"] as const)
          assert.ok(Math.abs(chances[award] - visibility * reference[award]) < 1e-10, league.code);
      }
    }
  });

  it("credits league scoring leads, world honours and multiple titles at the same age", () => {
    const saved = structuredClone(state);
    const s = seasons(saved)[0]!;
    Object.assign(s, { league: "PL", table: s.leagues!.PL?.table ?? s.table, leagueStats: undefined,
      minutes: 0.9, apps: 35, ovr: 99, goals: 65, assists: 20, performance: 1, title: true });
    s.club = s.table[0]![0];
    s.table[0]![5] = 100;
    completeSeason(data, saved, s);
    for (const kind of ["scorer", "fifa", "ballon"]) assert.ok(s.awards!.some(a => a.kind === kind));
    s.cups![0]!.winner = s.club;
    assert.ok(summary(saved).titles.length >= 2);
    assert.equal(summary(saved).awards.length, s.awards!.length);
  });
});

describe("Náutico's teenage winger in Série A and Série B", () => {
  const club = 7633, league = "BSB";
  function winger(age: number) {
    const s = newCareer(data, { seed: 37, name: "Jorginho", number: 11, country: "Brazil",
      position: "LW", foot: "right", speed: "intense" });
    Object.assign(s, { club, league, age, signed: 16, until: 21, initialOvr: 64 });
    s.rosters = initialRosters(data, s);
    // Reconstruct the visible season totals with estimated minutes and two cup matches each.
    const records = [[70, 25, 13, 14, 0.36], [70, 38, 13, 10, 0.94], [76, 37, 20, 14, 0.92]] as const;
    for (const [i, [ovr, apps, goals, assists, minutes]] of records.slice(0, age - 16).entries()) {
      const year: SeasonRecord = { age: 16 + i, club, league, ovr, apps, goals, assists, minutes,
        cleanSheets: 0, loan: false, captain: false, value: 10800000, place: 12, title: false,
        promoted: false, relegated: false, table: [[9969, 38, 21, 12, 5, 74, 31], [club, 38, 12, 13, 13, 44, 44]],
        leagueStats: { apps: apps - 2, goals: goals - 1, assists: assists - 1, cleanSheets: 0 } };
      s.blocks.push({ club, league, q: data.club.get(club)!.q, loan: false, seasons: [year] });
    }
    return s;
  }

  it("earns Série A bids at 16, keeps them at 17 with flat OVR and attracts stronger clubs at 18", () => {
    for (const age of [17, 18, 19]) {
      const s = winger(age);
      for (let seed = 1; seed <= 25; seed++) {
        s.setup.seed = seed;
        const window = structuralDecision(data, s);
        assert.equal(window.kind, "transfer");
        assert.ok(window.options.some(o => o.kind === "stay"));
        const bids = window.options.filter(o => o.kind === "club");
        assert.equal(new Set(bids.map(o => o.club)).size, 2);
        assert.ok(bids.every(o => !o.loan && data.club.get(o.club)!.q > data.club.get(club)!.q));
        const domestic = bids.filter(o => divisionOf(data, s, o.club) === "BSA");
        assert.ok(domestic.length >= (age < K.ABROAD_AGE ? 2 : 1));
        assert.ok(bids.some(o => expectedMinutes(data, s, o.club, false) >= K.ROTATION));
      }
      s.decision = { kind: "continue", options: [{ kind: "stay" }] };
      const resumed = reconcile(data, s);
      assert.deepEqual(resumed.decision, structuralDecision(data, s));
      assert.equal(resumed.blocks, s.blocks);
      const local = resumed.decision!.options.findIndex(o => o.kind === "club" && divisionOf(data, s, o.club) === "BSA");
      assert.equal(seasons(choose(data, resumed, local)).at(-1)!.league, "BSA");
    }
  });

  function inSerieA(age: number, promoted = false) {
    const s = winger(age);
    s.league = "BSA";
    s.rosters = initialRosters(data, s);
    for (const block of promoted ? s.blocks.slice(-1) : s.blocks) {
      block.league = "BSA";
      block.seasons[0]!.league = "BSA";
    }
    if (promoted) seasons(s).at(-2)!.promoted = true;
    return s;
  }

  it("keeps elite interest after promotion and always finds a stronger Série A buyer at 76 OVR", () => {
    // Unchanged reference for the same 1,000 seeds with all three seasons in Série A.
    const topFlight = 709;
    for (const promoted of [false, true]) {
      const s = inSerieA(19, promoted);
      let european = 0, elite = 0;
      for (let seed = 1; seed <= 1000; seed++) {
        s.setup.seed = seed;
        const window = structuralDecision(data, s);
        const bids = window.options.filter(o => o.kind === "club");
        const local = bids.filter(o => divisionOf(data, s, o.club) === "BSA");
        assert.ok(local.length >= 1);
        assert.ok(local.every(o => !o.loan && o.club !== club &&
          squadLevel(data, s, o.club).q > squadLevel(data, s, club).q &&
          expectedMinutes(data, s, o.club, false) >= K.ROTATION));
        const abroad = bids.filter(o => continentOf(data.league.get(divisionOf(data, s, o.club))!.country) === "Europe");
        european += abroad.length;
        if (abroad.some(o => data.club.get(o.club)!.q >= 82)) elite++;
        if (seed === 1) {
          const old = { ...window, options: window.options.filter(o => o.kind !== "club" || !local.includes(o)) };
          const restored = reconcile(data, { ...s, decision: old });
          assert.deepEqual(restored.decision, window);
          const signed = choose(data, restored, window.options.indexOf(local[0]!));
          assert.equal(signed.club, local[0]!.club);
          assert.equal(seasons(signed).at(-1)!.league, "BSA");
        }
      }
      assert.ok(elite > 0 && elite <= 20, String(elite));
      // The two Série B seasons still count, with less weight than two in Série A.
      if (promoted) assert.ok(european >= 680 && european < topFlight, String(european));
      else assert.equal(european, topFlight);
    }
  });

  it("allows domestic interest before overseas eligibility without manufacturing sideways moves", () => {
    const s = inSerieA(17);
    const bids = structuralDecision(data, s).options.filter(o => o.kind === "club");
    assert.ok(bids.length && bids.every(o => divisionOf(data, s, o.club) === "BSA"));
    // The same debut at the strongest club has no stronger domestic destination.
    const leader = data.league.get("BSA")!.clubs[0]!;
    s.club = s.blocks[0]!.club = seasons(s)[0]!.club = leader;
    s.rosters = initialRosters(data, s);
    assert.equal(structuralDecision(data, s).kind, "continue");
  });

  const foreign = (s: CareerState, decision = structuralDecision(data, s)) => decision.options.flatMap(o => {
    if (o.kind !== "club" || o.loan) return [];
    const destination = data.league.get(divisionOf(data, s, o.club))!;
    return destination.country === data.league.get(s.league!)!.country ? [] : [{ id: o.club, destination }];
  });

  it("draws European bids alongside Série A after 20+14 in 37 matches at 18", () => {
    const s = winger(19);
    const trials = 1000;
    let europe = 0, major = 0, elite = 0;
    for (let seed = 1; seed <= trials; seed++) {
      s.setup.seed = seed;
      const decision = structuralDecision(data, s);
      assert.ok(decision.options.some(o => o.kind === "club" && divisionOf(data, s, o.club) === "BSA"));
      const bids = foreign(s, decision);
      if (!bids.length) continue;
      assert.equal(bids.length, 1);
      const { id, destination } = bids[0]!;
      assert.equal(continentOf(destination.country), "Europe");
      assert.equal(destination.up, 0);
      if (!europe) {
        const saved = { ...s, decision };
        assert.deepEqual(reconcile(data, saved).decision, decision);
        assert.deepEqual(foreign({ ...s, step: s.step + 1 }), bids);
        const index = decision.options.findIndex(o => o.kind === "club" && o.club === id);
        assert.equal(seasons(choose(data, saved, index)).at(-1)!.league, destination.code);
      }
      europe++;
      if (["PL", "PD", "BL1", "SA", "FL1"].includes(destination.code)) major++;
      if (data.club.get(id)!.q >= 82) elite++;
    }
    assert.ok(europe >= trials * 0.25 && europe <= trials * 0.30, String(europe));
    assert.ok(major >= trials * 0.08 && major <= trials * 0.15, String(major));
    assert.ok(elite > 0 && elite <= trials * 0.02, String(elite));
  });

  function europeanWindows(s: CareerState, trials = 200) {
    let bids = 0;
    for (let seed = 1; seed <= trials; seed++) {
      s.setup.seed = seed;
      if (foreign(s).length) bids++;
    }
    return bids;
  }

  it("gives credit for stronger seasons before relegation", () => {
    const relegated = winger(19);
    for (const block of relegated.blocks.slice(0, -1)) {
      block.league = block.seasons[0]!.league = "BSA";
    }
    seasons(relegated).at(-2)!.relegated = true;
    assert.ok(europeanWindows(relegated, 1000) > europeanWindows(winger(19), 1000));
  });

  it("judges a previous club by its own schedule after an international transfer", () => {
    const moved = inSerieA(19);
    moved.blocks.shift();
    moved.signed = 18;
    moved.until = 20;
    const prior = moved.blocks[0]!;
    const team = data.league.get("ABL")!.clubs[5]!;
    Object.assign(prior, { league: "ABL", club: team, q: data.club.get(team)!.q });
    const line = { apps: 19, goals: 10, assists: 8, cleanSheets: 0 };
    Object.assign(prior.seasons[0]!, line, { league: "ABL", club: team, leagueStats: line });
    // 19 games in Austria qualify. A handful of appearances must not.
    const withHistory = europeanWindows(moved);
    Object.assign(line, { apps: 5, goals: 3, assists: 2 });
    Object.assign(prior.seasons[0]!, line);
    const brief = europeanWindows(moved);
    moved.blocks.shift();
    assert.equal(brief, europeanWindows(moved));
    assert.ok(withHistory > brief);
  });

  it("rewards sustained output, stronger competitions and performances relative to position", () => {
    const oneYear = winger(19);
    oneYear.blocks = oneYear.blocks.slice(-1);
    const sustained = europeanWindows(winger(19));
    assert.ok(sustained > europeanWindows(oneYear));
    const earlier = winger(18);
    seasons(earlier).at(-1)!.ovr = 76;
    assert.equal(europeanWindows(earlier), 0);

    // The same record in England's stronger second division attracts more interest.
    const english = winger(19);
    const team = data.league.get("ELC")!.clubs[10]!;
    english.setup.country = "England";
    english.club = team;
    english.league = "ELC";
    for (const block of english.blocks) {
      block.club = team;
      block.league = "ELC";
      Object.assign(block.seasons[0]!, { club: team, league: "ELC" });
    }
    assert.ok(europeanWindows(english) > sustained);

    // A goalkeeper in a short top-flight schedule can earn a move on clean sheets.
    const keeper = winger(19);
    keeper.setup.position = "GK";
    keeper.setup.country = "Austria";
    keeper.league = "ABL";
    keeper.club = data.league.get("ABL")!.clubs[5]!;
    keeper.blocks = keeper.blocks.slice(-1);
    const block = keeper.blocks[0]!;
    Object.assign(block, { league: keeper.league, club: keeper.club });
    const line = { goals: 0, assists: 0, apps: 19, cleanSheets: 10 };
    Object.assign(block.seasons[0]!, line, { leagueStats: line, league: keeper.league, club: keeper.club });
    assert.ok(europeanWindows(keeper) > 0);
    line.cleanSheets = 2;
    assert.equal(europeanWindows(keeper), 0);
  });

  it("uses the new season's Série A roster when clubs change divisions", () => {
    const s = winger(17);
    const { BSA, BSB } = s.rosters!;
    const vitoria = 3457, sport = 7635;
    assert.ok(prospectBids(data, s).flat().includes(vitoria));
    const down = BSA!.indexOf(vitoria), up = BSB!.indexOf(sport);
    [BSA![down], BSB![up]] = [sport, vitoria];
    const buyers = prospectBids(data, s).flat();
    assert.ok(buyers.includes(sport));
    assert.ok(!buyers.includes(vitoria));
  });

  it("requires a sustained breakout and respects a later signing's first season", () => {
    const first = winger(17);
    const year = seasons(first)[0]!;
    year.leagueStats = { apps: 23, goals: 7, assists: 4, cleanSheets: 0 };
    assert.equal(structuralDecision(data, first).kind, "continue");
    const second = winger(18);
    second.blocks.shift();
    assert.equal(structuralDecision(data, second).kind, "continue");
    const third = winger(19);
    third.signed = 18;
    assert.equal(structuralDecision(data, third).kind, "continue");
  });
});

describe("Young players climbing the domestic divisions", () => {
  const cheltenham = 320, wycombe = 344, qpr = 334;
  function career(age: number) {
    const s = newCareer(data, { seed: 12, name: "Jorginho", number: 19, country: "England",
      position: "ST", foot: "right", speed: "intense" });
    s.rosters = initialRosters(data, s);
    // Wycombe and QPR have both dropped into League Two in this save.
    for (const [index, club] of [wycombe, qpr].entries()) {
      const from: number[] = s.rosters[data.club.get(club)!.league]!;
      const i = from.indexOf(club);
      [from[i], s.rosters.EL2![index]] = [s.rosters.EL2![index]!, club];
    }
    const records = [
      [60, 30, 11, 7], [66, 46, 33, 12], [71, 47, 27, 18],
      [71, 46, 20, 10], [71, 43, 17, 4], [71, 44, 18, 8],
    ] as const;
    for (const [i, [ovr, apps, goals, assists]] of records.slice(0, age - 16).entries()) {
      const club = i < 4 ? cheltenham : wycombe;
      const year: SeasonRecord = { age: 16 + i, club, league: "EL2", ovr, apps, goals, assists, cleanSheets: 0,
        minutes: 0.9, performance: -0.1, loan: false, captain: false, value: 4600000, place: 7, title: false,
        promoted: false, relegated: false, table: [[club, 46, 20, 13, 13, 60, 47]],
        leagueStats: { apps: apps - 2, goals: goals - 1, assists, cleanSheets: 0 } };
      s.blocks.push({ club, league: year.league, q: data.club.get(club)!.q, loan: false, seasons: [year] });
    }
    s.age = age;
    s.club = seasons(s).at(-1)!.club;
    s.league = "EL2";
    s.signed = age <= 20 ? 16 : 20;
    s.until = age <= 20 ? 21 : 23;
    s.decision = structuralDecision(data, s);
    return s;
  }
  const divisions = (s: CareerState) => s.decision!.options.flatMap(o =>
    o.kind === "club" ? [divisionOf(data, s, o.club)] : []).sort();

  it("opens domestic bids after 33+12 at 17 and 27+18 at 18, with no Premier League shortcut", () => {
    for (const age of [18, 19]) {
      const s = career(age);
      assert.equal(s.decision!.kind, "transfer");
      assert.deepEqual(divisions(s), ["EL1", "ELC"]);
      assert.ok(s.decision!.options.some(o => o.kind === "stay"));
      const index = s.decision!.options.findIndex(o => o.kind === "club" && divisionOf(data, s, o.club) === "ELC");
      assert.equal(seasons(choose(data, s, index)).at(-1)!.league, "ELC");
      s.decision = { kind: "continue", options: [{ kind: "stay" }] };
      assert.deepEqual(divisions(reconcile(data, s)), ["EL1", "ELC"]);
    }
  });

  it("keeps scouts interested at 71 OVR after 20+10 at Cheltenham and 18+8 at Wycombe", () => {
    for (const age of [20, 22]) {
      const s = career(age);
      for (let step = 0; step < 25; step++) {
        s.decision = structuralDecision(data, { ...s, step });
        assert.deepEqual(divisions(s), ["EL1", "ELC"]);
      }
      s.decision = { kind: "transfer", options: [{ kind: "club", club: qpr }, { kind: "stay" }] };
      assert.deepEqual(divisions(reconcile(data, s)), ["EL1", "ELC"]);
    }
  });

  it("earns one step for 20+10 without the previous standout seasons", () => {
    const s = career(20);
    for (const year of seasons(s).slice(0, -1)) {
      year.goals = year.leagueStats!.goals = 2;
      year.assists = year.leagueStats!.assists = 0;
    }
    s.decision = structuralDecision(data, s);
    assert.ok(divisions(s).includes("EL1"));
    assert.ok(!divisions(s).includes("ELC"));
  });

  it("recognises a goalkeeper's breakout through clean sheets", () => {
    const s = career(18);
    s.setup.position = "GK";
    const year = seasons(s).at(-1)!;
    for (const stats of [year, year.leagueStats!]) {
      stats.goals = stats.assists = 0;
      stats.cleanSheets = 19;
    }
    s.decision = structuralDecision(data, s);
    assert.deepEqual(divisions(s), ["EL1", "ELC"]);
  });

  it("respects the first year of long deals and requires sustained league evidence", () => {
    assert.equal(career(21).decision!.reason, "settling");
    const s = career(18);
    const year = seasons(s).at(-1)!;
    for (const stats of [{ apps: 10, goals: 8, assists: 2 }, { apps: 44, goals: 6, assists: 2 }]) {
      year.leagueStats = { ...stats, cleanSheets: 0 };
      assert.equal(structuralDecision(data, s).kind, "continue");
    }
  });
});

describe("Série B squad roles", () => {
  const novorizontino = 18127, juventude = 6270, ceara = 9969, flamengo = 819;
  function standout() {
    const state = newCareer(data, { seed: 18, name: "", number: 9, country: "Brazil", position: "ST", foot: "right", speed: "intense" });
    state.age = state.until = 22;
    state.club = novorizontino;
    state.league = "BSB";
    state.signed = 20;
    const year: SeasonRecord = {
      age: 20, club: novorizontino, league: "BSB", ovr: 66, apps: 30, goals: 16, assists: 7, minutes: 0.7,
      cleanSheets: 0, title: false, place: 8, promoted: false, relegated: false, loan: false, captain: false,
      table: [[7635, 38, 22, 8, 8, 60, 29], [novorizontino, 38, 15, 10, 13, 55, 43]], value: 1500000,
    };
    state.blocks = [{ club: novorizontino, league: "BSB", loan: false, q: 64, seasons: [
      year, { ...year, age: 21, ovr: 68, apps: 32, goals: 22, assists: 9, minutes: 0.67 },
    ] }];
    state.decision = structuralDecision(data, state);
    return state;
  }

  it("rewards a 68 OVR standout at comparable clubs and uses the offered minutes after signing", () => {
    const state = standout();
    for (const [club, ordinary, earned] of [[juventude, "rotation", "starter"], [ceara, "bench", "rotation"]] as const) {
      const index = state.decision!.options.findIndex(o => o.kind === "club" && o.club === club);
      assert.ok(index >= 0);
      assert.equal(roleOf(minutesShare(68, data.club.get(club)!.q, state.age)), ordinary);
      const projected = expectedMinutes(data, state, club);
      assert.equal(roleOf(projected), earned);
      const signed = seasons(choose(data, state, index)).at(-1)!;
      assert.equal(signed.club, club);
      assert.equal(signed.minutes, Math.round(projected * 100) / 100);
    }
    assert.equal(roleOf(expectedMinutes(data, state, flamengo)), "bench");
    assert.equal(expectedOvr(state), 68);
  });

  // Keep the same season and rating while varying the team's league finish.
  function finishAtCeara(before: CareerState, index: number, place: number) {
    const state = choose(data, before, index);
    const year = seasons(state).at(-1)!;
    assert.equal(year.club, ceara);
    const row = year.table[place - 1]!;
    year.table[year.place - 1]![0] = row[0];
    row[0] = ceara;
    const stats = { apps: 20, goals: 10, assists: 5, cleanSheets: 0 };
    const promoted = place <= data.league.get(year.league)!.up;
    Object.assign(year, stats, { leagueStats: stats, cups: [], performance: 0, ovr: 68, place, promoted, title: place === 1, relegated: false });
    advanceDivisions(before.rosters ? seasonData(data, before) : data, state, year);
    state.decision = structuralDecision(data, state);
    return state;
  }

  function firstAtCeara(promoted: boolean) {
    const offer = standout();
    const index = offer.decision!.options.findIndex(o => o.kind === "club" && o.club === ceara);
    assert.ok(index >= 0);
    const state = finishAtCeara(offer, index, data.league.get("BSB")!.up + (promoted ? 0 : 1));
    const first = seasons(state).at(-1)!;
    assert.equal(first.league, "BSB");
    assert.equal(first.minutes, 0.51);
    assert.equal(roleOf(first.minutes), "rotation");
    return state;
  }

  function stayIndex(state: CareerState) {
    const stay = state.decision!.options.findIndex(o => o.kind === "stay");
    assert.ok(stay >= 0);
    return stay;
  }

  for (const [league, role] of [["BSB", "starter"], ["BSA", "rotation"]] as const) {
    const outcome = league === "BSA" ? "remains in rotation after promotion to Série A" : "earns a starting spot in Série B";
    it(`Ceará’s 68 OVR striker ${outcome} with 10 goals and 5 assists in 20 games`, () => {
      const state = firstAtCeara(league === "BSA");
      assert.equal(state.league, league);
      assert.equal(expectedOvr(state), 68);
      const projected = expectedMinutes(data, state, ceara);
      assert.equal(roleOf(projected), role);
      const next = seasons(choose(data, state, stayIndex(state))).at(-1)!;
      assert.equal(next.club, ceara);
      assert.equal(next.league, league);
      assert.equal(next.minutes, Math.round(projected * 100) / 100);
      assert.equal(roleOf(next.minutes), role);
    });
  }

  function survived() {
    const promoted = firstAtCeara(true);
    const state = finishAtCeara(promoted, stayIndex(promoted), 16);
    assert.equal(state.league, "BSA");
    assert.equal(seasons(state).at(-1)!.minutes, 0.43);
    return state;
  }

  it("rewards another 10 goals and 5 assists in 20 Série A appearances without guaranteeing starts at 68", () => {
    const state = survived();
    assert.equal(expectedOvr(state), 68);
    const projected = expectedMinutes(data, state, ceara);
    assert.ok(projected >= 0.50 && projected < 0.60);
    const next = seasons(choose(data, state, stayIndex(state))).at(-1)!;
    assert.equal(next.minutes, Math.round(projected * 100) / 100);
    assert.equal(roleOf(next.minutes), "rotation");

    const last = seasons(state).at(-1)!;
    for (const [ovr, low, high] of [[65, 30, 39], [66, 40, 49], [67, 40, 49], [68, 50, 59], [69, 55, 64],
      [70, 60, 69], [71, 70, 79], [72, 70, 79], [73, 80, 89], [74, 80, 89], [75, 80, 89], [76, 90, 95]] as const) {
      last.ovr = ovr;
      const share = Math.round(expectedMinutes(data, state, ceara) * 100);
      assert.ok(share >= low && share <= high, `${ovr} OVR earned ${share}%`);
    }
    // Even a spectacular year and a captaincy saved under the old rules cannot bypass the minimum.
    Object.assign(last, { ovr: 68, goals: 30, leagueStats: undefined, minutes: 0.8 });
    state.effects.captain = true;
    assert.equal(roleOf(seasons(choose(data, state, stayIndex(state))).at(-1)!.minutes), "rotation");
  });

  it("raises Ceará’s starter requirement only after sustained stronger Série A finishes", () => {
    const state = survived();
    const year = seasons(state).at(-1)!;
    const block = state.blocks.at(-1)!;
    for (const [place, minimum] of [[16, 71], [10, 73], [5, 76], [1, 79]] as const) {
      const table = year.table.filter(row => row[0] !== ceara);
      table.splice(place - 1, 0, year.table[15]!);
      const finish = { ...year, place, table };
      block.seasons = [year, finish];
      assert.equal(squadLevel(data, state, ceara).minimum, 71);
      block.seasons = Array.from({ length: 5 }, (_, i) => ({ ...finish, age: year.age + i }));
      assert.equal(squadLevel(data, state, ceara).minimum, minimum);
      const last = block.seasons.at(-1)!;
      last.ovr = minimum - 1;
      assert.equal(roleOf(expectedMinutes(data, state, ceara)), "rotation");
      last.ovr = minimum;
      assert.equal(roleOf(expectedMinutes(data, state, ceara)), "starter");
    }
  });

  it("weighs consistency, minutes and the destination's live division, including loans", () => {
    const state = standout();
    const [prior, last] = seasons(state);
    const full = expectedMinutes(data, state, juventude);
    Object.assign(prior!, { goals: 3, assists: 2 });
    const single = expectedMinutes(data, state, juventude);
    assert.ok(single < full);
    state.until = 26;
    state.decision = { kind: "loan", options: [{ kind: "club", club: juventude, loan: true }, { kind: "stay" }] };
    assert.equal(expectedMinutes(data, state, juventude), single);
    const loan = seasons(choose(data, state, 0)).at(-1)!;
    assert.ok(loan.loan);
    assert.equal(loan.minutes, Math.round(single * 100) / 100);

    state.rosters = initialRosters(data, state);
    const serieA = state.rosters.BSA!, serieB = state.rosters.BSB!;
    const index = serieB.indexOf(juventude);
    [serieA[0], serieB[index]] = [juventude, serieA[0]!];
    const promoted = expectedMinutes(data, state, juventude);
    assert.ok(promoted < single);
    last!.minutes = 0.2;
    const limited = expectedMinutes(data, state, juventude);
    assert.ok(limited < promoted);
    Object.assign(last!, { apps: 7, goals: 5, assists: 3 });
    const base = minutesShare(68, data.club.get(juventude)!.q, state.age);
    assert.ok(base < limited);
    assert.equal(expectedMinutes(data, state, juventude), base);
  });
});

describe("Elite club roles", () => {
  const leverkusen = 131, dortmund = 124, bayern = 132;
  function renewal() {
    const state = newCareer(data, { seed: 45, name: "Jorginho", number: 9, country: "Germany", position: "ST", foot: "right", speed: "intense" });
    state.age = state.until = 23;
    state.club = leverkusen;
    state.league = "BL1";
    state.signed = 21;
    state.decision = { kind: "renew", options: [{ kind: "club", club: bayern }, { kind: "club", club: dortmund }, { kind: "stay" }] };
    const year: SeasonRecord = {
      age: 21, league: "BL1", club: leverkusen, ovr: 84, apps: 19, goals: 14, assists: 4, minutes: 0.5,
      cleanSheets: 0, title: false, place: 3, promoted: false, relegated: false, loan: false, captain: false,
      table: [[leverkusen, 34, 20, 7, 7, 66, 34]], value: 52300000,
    };
    state.blocks = [{ club: leverkusen, league: "BL1", loan: false, q: 80, seasons: [
      year, { ...year, age: 22, ovr: 86, apps: 31, goals: 13, assists: 15, minutes: 0.73 },
    ] }];
    return state;
  }

  it("carries two strong Leverkusen seasons into the offer and the actual first season", () => {
    const state = renewal();
    for (const [index, club, role] of [[0, bayern, "rotation"], [1, dortmund, "starter"]] as const) {
      const projection = expectedMinutes(data, state, club);
      assert.equal(roleOf(projection), role);
      const first = seasons(choose(data, state, index)).at(-1)!;
      assert.equal(first.club, club);
      assert.equal(first.minutes, Math.round(projection * 100) / 100);
    }
    const last = seasons(state).at(-1)!;
    Object.assign(last, { goals: 3, assists: 2 });
    assert.equal(roleOf(expectedMinutes(data, state, bayern)), "bench");
    assert.equal(roleOf(expectedMinutes(data, state, dortmund)), "rotation");
  });

  it("lets a strong first Bayern season earn a starting role at the same OVR", () => {
    const state = choose(data, renewal(), 0);
    const first = seasons(state).at(-1)!;
    Object.assign(first, { ovr: 86, apps: 20, goals: 10, assists: 5, leagueStats: undefined, performance: 0 });
    assert.equal(roleOf(expectedMinutes(data, state, bayern)), "starter");
    Object.assign(first, { apps: 5, goals: 4, assists: 1 });
    assert.notEqual(roleOf(expectedMinutes(data, state, bayern)), "starter");
  });
});

describe("Youth career and first-team opportunities", () => {
  const dortmund = 124, bayern = 132;
  const german = (seed: number, position: K.Position = "LW") => newCareer(data, {
    seed, name: "J. Camara", number: 11, country: "Germany", foot: "right", position, speed: "intense",
  });

  it("keeps the youth record repeatable, separate from senior statistics and private traits", () => {
    for (const position of K.POSITIONS) {
      const player = german(3458, position);
      assert.deepEqual(player.youth, german(3458, position).youth);
      assert.deepEqual(player.youth!.map(s => s.age), [13, 14, 15]);
      assert.equal(player.age, 16);
      assert.equal(summary(player).apps, 0);
      assert.ok(player.potential >= player.initialOvr!);
      for (const year of player.youth!) {
        assert.ok(year.apps > 0 && year.cleanSheets <= year.apps);
        if (position === "GK") assert.equal(year.goals + year.assists, 0);
        if (!K.PROFILES[K.PROFILE[position]].cleanSheets) assert.equal(year.cleanSheets, 0);
      }
      assert.deepEqual(reconcile(data, JSON.parse(JSON.stringify(player))), player);
    }
    const old = german(1);
    delete old.youth;
    old.initialOvr = 57;
    const resumed = reconcile(data, old);
    assert.equal(resumed.youth, undefined);
    assert.equal(expectedOvr(resumed), 57);
    assert.deepEqual(resumed.decision, old.decision);
  });

  it("starts most graduates above 60 in every position while preserving lower-rated careers", () => {
    for (const position of K.POSITIONS) {
      const ratings = Array.from({ length: 1000 }, (_, seed) => expectedOvr(german(seed, position)));
      const above60 = ratings.filter(ovr => ovr > 60).length;
      assert.ok(above60 >= 550 && above60 <= 700, `${position}: ${above60} above 60`);
      assert.ok(ratings.filter(ovr => ovr <= 57).length >= 60);
    }
  });

  it("keeps 68 rare, rewards strong youth seasons and lets both late and early developers emerge", () => {
    const pool = Array.from({ length: 5000 }, (_, seed) => german(seed));
    const high = pool.filter(s => s.initialOvr! >= 65);
    const low = pool.filter(s => s.initialOvr! <= 57);
    const exceptional = high.filter(s => s.initialOvr === 68);
    assert.ok(exceptional.length > 20 && exceptional.length < 110);
    assert.ok(high.length > 300 && high.length < 700);
    const output = (state: CareerState) => state.youth!.reduce((n, s) => n + s.goals + s.assists, 0);
    assert.ok(avg(high.map(output)) > avg(low.map(output)));
    assert.ok(low.some(s => s.potential >= 85));
    assert.ok(high.some(s => s.potential <= 75));
  });

  it("gives Bayern a better chance of signing a 67-rated prospect while leaving the draw open", () => {
    const chance = (initialOvr: number) => {
      let hits = 0;
      for (let seed = 1; seed <= 1000; seed++) {
        const player = german(seed);
        const offers = structuralDecision(data, { ...player, initialOvr }).options;
        const clubs = offers.flatMap(o => o.kind === "club" ? [o.club] : []);
        assert.equal(new Set(clubs).size, 3);
        if (clubs.includes(bayern)) hits++;
      }
      return hits / 1000;
    };
    const low = chance(56), good = chance(62), great = chance(67), best = chance(68);
    assert.ok(0 < low && low < good && good < great && great < best && best < 0.5);
    assert.ok(great > 0.25);
  });

  it("offers a lower-rated academy prospect real rotation minutes where the squad allows it", () => {
    for (const initialOvr of [55, 56]) {
      for (const country of ["Germany", "Spain", "Italy"]) {
        const start = german(3, "ST");
        start.setup.country = country;
        start.initialOvr = initialOvr;
        start.decision = structuralDecision(data, start);
        const option = start.decision.options[2]!;
        assert.ok(option.kind === "club");
        const projected = expectedMinutes(data, start, option.club);
        assert.equal(roleOf(projected), "rotation", country);
        assert.equal(seasons(choose(data, start, 2))[0]!.minutes, Math.round(projected * 100) / 100);
        assert.equal(roleOf(expectedMinutes(data, start, dortmund)), "bench");
      }
    }
  });

  it("lets Köln's 56 OVR striker break through at Cottbus on loan and sign permanently", () => {
    const named = (name: string) => [...data.club.values()].find(c => c.name === name)!.id;
    const koln = named("Köln"), cottbus = named("Cottbus");
    const start = german(3, "ST");
    start.initialOvr = 56;
    start.decision = { kind: "academy", options: [{ kind: "club", club: koln }] };
    const decline = (s: CareerState) => s.decision?.kind === "event" ? choose(data, s, loyal(s)) : s;
    const state = decline(choose(data, start, 0));
    assert.equal(seasons(state)[0]!.apps, 1);
    assert.equal(expectedOvr(state), 56);
    assert.equal(state.decision!.kind, "loan");
    assert.equal(roleOf(expectedMinutes(data, state, koln)), "bench");
    const offers = state.decision!.options;
    const index = offers.findIndex(o => o.kind === "club" && o.club === cottbus);
    assert.ok(index >= 0);
    const projected = expectedMinutes(data, state, cottbus);
    assert.equal(roleOf(projected), "rotation");
    const loan = decline(choose(data, state, index));
    const year = seasons(loan).at(-1)!;
    assert.equal(year.minutes, Math.round(projected * 100) / 100);
    assert.equal(loan.decision!.kind, "return");

    // Replay the reported loan, including the minutes from the old Bench projection.
    const stats = { apps: 19, goals: 2, assists: 3, cleanSheets: 0 };
    Object.assign(year, stats, { leagueStats: stats, performance: 0, ovr: 56, minutes: 0.38 });
    const permanent = expectedMinutes(data, loan, cottbus);
    assert.equal(roleOf(permanent), "rotation");
    assert.equal(roleOf(expectedMinutes(data, loan, koln)), "bench");
    const signed = choose(data, loan, 0);
    assert.equal(signed.club, cottbus);
    assert.equal(signed.parent, null);
    assert.equal(seasons(signed).at(-1)!.minutes, Math.round(permanent * 100) / 100);

    // Poor form can cost the player his place. Promotion also raises the bar.
    Object.assign(year, { minutes: 0.5, performance: -1, leagueStats: { ...stats, goals: 0, assists: 0 } });
    assert.equal(roleOf(expectedMinutes(data, loan, cottbus)), "bench");
    const { BL1, BL2 } = loan.rosters!;
    [BL1![0], BL2![BL2!.indexOf(cottbus)]] = [cottbus, BL1![0]!];
    assert.equal(squadLevel(data, loan, cottbus).opportunity, 0);
  });

  it("keeps a route out for a struggling 55 OVR player at the bottom of the 2. Bundesliga", () => {
    const start = german(3, "ST");
    const club = [...data.club.values()].find(c => c.name === "Cottbus")!;
    start.decision = { kind: "academy", options: [{ kind: "club", club: club.id }] };
    const state = choose(data, start, 0);
    const year = seasons(state)[0]!;
    // Keep the other struggling sides near the foot of the table too.
    const table = year.table.filter(row => row[0] !== club.id)
      .sort((a, b) => data.club.get(b[0])!.q - data.club.get(a[0])!.q);
    table.push(year.table[year.place - 1]!);
    state.age = 20;
    state.until = 22;
    state.rosters = initialRosters(data, start);
    const stats = { apps: 15, goals: 2, assists: 1, cleanSheets: 0 };
    const last = { ...year, ...stats, table, leagueStats: stats, leagues: undefined, performance: 0,
      ovr: 55, minutes: 0.33, place: 18, promoted: false, relegated: false };
    state.blocks[0]!.seasons = [16, 17, 18, 19].map(age => ({ ...last, age }));
    assert.equal(squadLevel(data, state, club.id).q, club.q);
    const pool = offerPool(data, state);
    assert.ok(pool.length > 0);
    for (const id of pool) {
      assert.equal(divisionOf(data, state, id), "BL2");
      assert.equal(roleOf(expectedMinutes(data, state, id)), "rotation");
    }
    const better = [table.at(-1)!, ...table.slice(0, -1)];
    for (const s of seasons(state)) s.table = better;
    assert.ok(squadLevel(data, state, club.id).q > club.q);
    assert.equal(roleOf(expectedMinutes(data, state, club.id)), "bench");
  });

  it("still offers a 56 OVR player minutes at a struggling Braunschweig at 23", () => {
    const club = [...data.club.values()].find(c => c.name === "Braunschweig")!;
    const start = german(3, "ST");
    start.decision = { kind: "academy", options: [{ kind: "club", club: club.id }] };
    const state = choose(data, start, 0);
    const last = seasons(state)[0]!;
    const stats = { apps: 4, goals: 1, assists: 1, cleanSheets: 0 };
    Object.assign(last, stats, { age: 22, minutes: 0.1, leagueStats: stats, ovr: 56, performance: 0 });
    state.age = 23;
    state.rosters = initialRosters(data, start);
    assert.equal(roleOf(expectedMinutes(data, state, club.id)), "rotation");
    state.age = 26;
    assert.equal(roleOf(expectedMinutes(data, state, club.id)), "bench");
  });

  it("lets a 67 OVR Dortmund winger earn rotation without leaving the club", () => {
    const player = german(3458);
    assert.equal(expectedOvr(player), 67);
    const offer = player.decision!.options.findIndex(o => o.kind === "club" && o.club === dortmund);
    assert.ok(offer >= 0);
    let state = choose(data, player, offer);
    const debut = seasons(state)[0]!;
    assert.equal(state.youth, undefined);
    assert.equal(summary(state).apps, debut.apps);
    assert.ok(debut.apps >= 5 && debut.apps < 12);
    assert.ok(debut.leagueStats!.apps > Math.round(debut.minutes * 34));
    assert.equal(debut.manager, "prospect");
    assert.notEqual(structuralDecision(data, state).kind, "loan");
    assert.ok(expectedMinutes(data, state, dortmund) > debut.minutes);
    while (state.age < 21) {
      const index = state.decision!.options.findIndex(o => o.kind === "stay" || o.kind === "decline");
      assert.ok(index >= 0);
      state = choose(data, state, index);
    }
    const history = seasons(state);
    assert.ok(history.every(s => !s.loan && s.club === dortmund));
    assert.ok(history[1]!.apps > debut.apps);
    assert.equal(roleOf(history.at(-1)!.minutes), "rotation");
    assert.equal(roleOf(expectedMinutes(data, state, dortmund)), "rotation");
  });

  it("gives stronger Dortmund prospects more appearances without gifting senior minutes or goalkeeper cameos", () => {
    for (const position of ["LW", "GK"] as const) {
      const start = german(3458, position);
      start.decision = { kind: "academy", options: [{ kind: "club", club: dortmund }] };
      const debut = (initialOvr: number) => seasons(choose(data, { ...start, initialOvr }, 0))[0]!;
      const ordinary = debut(56), standout = debut(68);
      assert.equal(ordinary.leagueStats!.apps, 1);
      assert.ok(standout.leagueStats!.apps > ordinary.leagueStats!.apps);
      assert.ok(standout.minutes < K.ROTATION);
      if (position === "GK") assert.equal(standout.leagueStats!.apps, Math.round(standout.minutes * 34));
      const prospect = { ...start, initialOvr: 68 };
      assert.ok(expectedMinutes(data, prospect, bayern) < expectedMinutes(data, prospect, dortmund));
    }
  });

  it("offers a loan after a quiet spell, treats a good spell as a choice and backs a breakthrough", () => {
    const state = choose(data, german(3458), 0);
    const year = seasons(state)[0]!;
    const role = (apps: number, goals: number, performance: number) => {
      const stats = { apps, goals, assists: 0, cleanSheets: 0 };
      Object.assign(year, stats, { leagueStats: stats, minutes: 0.07, performance });
      return structuralDecision(data, state);
    };
    assert.equal(role(2, 1, 1).kind, "loan");
    assert.equal(role(7, 0, -0.5).kind, "loan");
    assert.equal(role(7, 1, 0.4).reason, "prospect");
    assert.equal(role(7, 3, 0.8).kind, "continue");
    year.minutes = 0.45;
    assert.equal(structuralDecision(data, state).kind, "continue");
  });
});

describe("Early opportunities", () => {
  const player = (seed: number) => newCareer(data, { seed, name: "", country: "Brazil",
    number: 11, foot: "right", position: "ST", speed: "intense" });
  const flamengo = [...data.club.values()].find(c => c.name === "Flamengo")!;
  const caxias = [...data.club.values()].find(c => c.name === "Caxias")!;

  it("draws 55 through 68 and preserves the old baseline on resume", () => {
    const ratings = new Set(Array.from({ length: 1500 }, (_, seed) => expectedOvr(player(seed))));
    assert.deepEqual(ratings, new Set(Array.from({ length: 14 }, (_, i) => 55 + i)));
    const old = player(5);
    delete old.initialOvr;
    assert.equal(expectedOvr(reconcile(data, old)), 50);
  });

  it("makes 70 OVR attainable at 18–20 across the starting talent pool", () => {
    // Isolate natural development from club choice, training and match results.
    const setup = player(1).setup;
    const forecasts = Array.from({ length: 1200 }, (_, i) => {
      const position = K.POSITIONS[i % K.POSITIONS.length]!;
      const state = newCareer(data, { ...setup, seed: i + 1, position });
      const path = trajectory(state.setup.seed, position, state.traits);
      return (age: number) => Math.round(careerTarget(path, state.potential, age + 1, state.initialOvr));
    });
    for (const [age, low, high] of [[18, 0.04, 0.10], [19, 0.10, 0.20], [20, 0.17, 0.27]] as const) {
      const share = forecasts.filter(rate => rate(age) >= 70).length / forecasts.length;
      assert.ok(share >= low && share <= high, `age ${age} season-end share at 70+ was ${share}`);
    }
  });

  it("brings early growth forward without a dip or a higher adult target", () => {
    const path = { breakthrough: 18.5, width: 2, fulfilment: 1, decline: 31, wear: 0.02 };
    const target = (age: number, breakthrough = path.breakthrough) => careerTarget({ ...path, breakthrough }, 80, age, 56);
    assert.equal(target(16), 56);
    assert.ok(target(19) >= 70);
    assert.ok(target(19, 25) < 60);
    for (let age = 16; age < 25; age++) assert.ok(target(age + 1) > target(age));
    // The original curve for this player reaches 75.43 at 22.
    assert.ok(Math.abs(target(22) - 75.43) < 0.01);
  });

  it("keeps a productive 17-year-old in the Santa Cruz rotation and removes sideways loans on resume", () => {
    const named = (name: string) => [...data.club.values()].find(c => c.name === name)!.id;
    const club = named("Santa Cruz");
    const destinations = ["Athletic-MG", "Confiança", "Botafogo-SP"].map(named);
    const start = player(5);
    start.initialOvr = 55;
    start.decision = { kind: "academy", options: [{ kind: "club", club }] };
    const state = choose(data, start, 0);
    const debut = seasons(state)[0]!;
    // Reconstruct the reported finish and the two relegations into Série C.
    Object.assign(debut, { ovr: 56, apps: 11, goals: 4, assists: 3, place: 11, title: false, promoted: false, relegated: false,
      leagueStats: { apps: 10, goals: 4, assists: 2, cleanSheets: 0 } });
    state.league = "BSC";
    state.rosters = initialRosters(data, start);
    const { BSB, BSC } = state.rosters;
    for (const id of destinations) {
      const i = BSB!.indexOf(id);
      if (i < 0) continue;
      const j = BSC!.findIndex(c => c !== club && !destinations.includes(c));
      [BSB![i], BSC![j]] = [BSC![j]!, id];
    }
    state.decision = { kind: "loan", options: [...destinations.map(id => ({ kind: "club" as const, club: id, loan: true })), { kind: "stay" }] };
    const projection = expectedMinutes(data, state, club);
    assert.equal(roleOf(projection), "rotation");
    assert.equal(projection, expectedMinutes(data, state, named("Confiança")));
    assert.ok(projection > expectedMinutes(data, state, named("Athletic-MG")));
    const resumed = reconcile(data, structuredClone(state));
    assert.deepEqual(resumed.decision, structuralDecision(data, state));
    assert.equal(resumed.decision!.kind, "continue");
    assert.deepEqual(resumed.blocks, state.blocks);
    const next = seasons(choose(data, resumed, 0)).at(-1)!;
    assert.equal(next.club, club);
    assert.equal(next.minutes, Math.round(projection * 100) / 100);

    const stronger = { ...state, club: flamengo.id, blocks: [{ ...state.blocks[0]!, club: flamengo.id,
      seasons: [{ ...debut, club: flamengo.id }] }] };
    assert.equal(roleOf(expectedMinutes(data, stronger, flamengo.id)), "bench");

    // A handful of appearances or a quiet year doesn't earn the same trust.
    for (const stats of [{ apps: 3, goals: 2, assists: 1 }, { apps: 11, goals: 1, assists: 0 }]) {
      Object.assign(debut, stats, { leagueStats: { ...stats, cleanSheets: 0 } });
      assert.equal(roleOf(expectedMinutes(data, state, club)), "bench");
      assert.equal(structuralDecision(data, state).kind, "continue");
    }
  });

  it("offers first-team minutes after a quiet debut at Flamengo and retries a declined loan", () => {
    const start = player(5);
    start.decision = { kind: "academy", options: [{ kind: "club", club: flamengo.id }] };
    let state = choose(data, start, 0);
    for (const age of [17, 18]) {
      if (state.decision?.kind === "event") state = choose(data, state, loyal(state));
      assert.equal(state.age, age);
      assert.equal(state.decision!.kind, "loan");
      const option = state.decision!.options[0]!;
      assert.ok(option.kind === "club" && option.loan);
      const projected = expectedMinutes(data, state, option.club);
      assert.ok(projected >= K.ROTATION);
      assert.deepEqual(reconcile(data, structuredClone(state)).decision, state.decision);
      const loan = choose(data, state, 0);
      assert.equal(seasons(loan).at(-1)!.minutes, Math.round(projected * 100) / 100);
      state = choose(data, state, loyal(state));
    }
  });

  it("rewards 17 goals and 3 assists in 17 Série B games with growth and a Caxias starting role", () => {
    const state = player(7);
    const input = { league: "BSB", club: caxias.id, minutes: 17 / 38, ovr: 54, position: "ST" as const };
    state.club = caxias.id;
    state.league = "BSB";
    state.age = 20;
    state.until = 23;
    const leagueStats = { apps: 17, goals: 17, assists: 3, cleanSheets: 0 };
    const season = { ...input, ...simulateSeason(data, { ...input, club: data.league.get("BSB")!.clubs[0]! }, createRng(7)),
      ...leagueStats, leagueStats, apps: 18, performance: 0, age: 19, loan: true, captain: false, value: 500000 };
    const path = { breakthrough: 25, width: 1.5, fulfilment: 1, decline: 32, wear: 0.02 };
    const rate = () => seasonOvr(path, 75, 0, 19, input, season);
    const breakout = rate();
    assert.ok(breakout >= 59);
    state.blocks = [{ league: "BSB", club: caxias.id, loan: true, q: caxias.q, seasons: [season] }];
    // Even a legacy +3 rating must not hide a breakout from the manager.
    season.ovr = 57;
    state.decision = { kind: "continue", options: [{ kind: "stay" }] };
    assert.equal(roleOf(expectedMinutes(data, state, caxias.id)), "starter");
    assert.equal(roleOf(expectedMinutes(data, state, flamengo.id)), "bench");
    assert.equal(roleOf(seasons(choose(data, state, 0)).at(-1)!.minutes), "starter");
    leagueStats.goals = 3;
    assert.ok(rate() <= breakout - 4);
    assert.equal(roleOf(expectedMinutes(data, state, caxias.id)), "rotation");
  });
});

describe("Club continuity", () => {
  const player = newCareer(data, { seed: 33, name: "", number: 9, foot: "right", country: "Brazil", position: "ST", speed: "intense" });
  const year = seasons(choose(data, player, 0))[0]!;
  const saints = [...data.club.values()].find(c => c.name === "Southampton")!;
  function finish(place: number) {
    const table = year.leagues!.PL!.table.filter(row => row[0] !== saints.id).slice(0, 19);
    table.splice(place - 1, 0, [saints.id, 38, 20, 10, 8, 65, 40]);
    return { ...year, leagues: { PL: { table, results: "" } } };
  }

  it("applies the live starter minimum to a standout at every club", () => {
    for (const club of data.club.values()) {
      const last = { ...year, club: club.id, league: club.league, apps: 30, goals: 25, assists: 10,
        minutes: 0.8, leagueStats: undefined, performance: 1 };
      const state = { ...player, age: 24, club: club.id, league: club.league,
        blocks: [{ club: club.id, league: club.league, q: club.q, loan: false, seasons: [last] }] };
      const { minimum } = squadLevel(data, state, club.id);
      last.ovr = minimum - 1;
      assert.notEqual(roleOf(expectedMinutes(data, state, club.id)), "starter", club.name);
      last.ovr = minimum;
      assert.equal(roleOf(expectedMinutes(data, state, club.id)), "starter", club.name);
    }
  });

  it("uses other countries’ archived finishes for transfers and loans and handles missing history", () => {
    const state = { ...player, age: 24 };
    const high = finish(1), low = finish(16);
    const missing = { ...year, leagues: undefined };
    const block: CareerState["blocks"][number] = { club: year.club, league: year.league, q: 65, loan: false, seasons: [missing] };
    state.blocks = [block];
    const opening = squadLevel(data, state, saints.id);
    block.seasons = [missing, high];
    assert.deepEqual(squadLevel(data, state, saints.id), opening);
    function projection(result: SeasonRecord) {
      block.seasons = Array.from({ length: 5 }, (_, i) => ({ ...result, age: 19 + i, ovr: 79 }));
      const transfer = expectedMinutes(data, state, saints.id, false);
      assert.equal(expectedMinutes(data, state, saints.id, true), transfer);
      return { transfer, ...squadLevel(data, state, saints.id) };
    }
    const strong = projection(high), struggling = projection(low);
    assert.ok(strong.minimum > struggling.minimum);
    assert.ok(strong.transfer < struggling.transfer);
    assert.equal(projection(missing).q, opening.q);
  });

  it("allows Brazilian giants to drop but usually recover before another relegation", () => {
    const brazil = { ...data, countries: ["Brazil"], leagues: data.leagues.filter(l => l.country === "Brazil") };
    const names = ["Grêmio", "São Paulo", "Cruzeiro", "Atlético-MG", "Athletico-PR", "Internacional"];
    const ids = [...data.club.values()].filter(c => names.includes(c.name)).map(c => c.id);
    assert.equal(ids.length, names.length);
    let drops = 0, returns = 0, third = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const state = newCareer(brazil, { ...player.setup, seed });
      state.rosters = initialRosters(brazil, state);
      state.club = ids[0]!;
      const history: typeof year[] = [];
      state.blocks = [{ club: year.club, league: "PL", q: 75, loan: false, seasons: history }];
      let down: number[] = [];
      let reachedThird = false;
      for (let age = 16; age < 24; age++) {
        // The player is abroad. All three Brazilian divisions run independently.
        const played = { ...year, age, league: "PL" };
        advanceDivisions(seasonData(brazil, state), state, played);
        history.push(played);
        drops += down.length;
        returns += down.filter(id => state.rosters!.BSA!.includes(id)).length;
        down = played.leagues!.BSA!.table.slice(-4).map(row => row[0]).filter(id => ids.includes(id));
        reachedThird ||= ids.some(id => state.rosters!.BSC!.includes(id));
      }
      if (reachedThird) third++;
    }
    assert.ok(drops > 0 && returns > drops / 2);
    assert.ok(third < 6, `${third}/60 careers reached Série C`);
  });

  it("remembers archived results by club across divisions and fades older seasons", () => {
    const high = finish(3), low = finish(18);
    const form = (...years: typeof year[]) => clubForm(data, years).get(saints.id)!;
    assert.ok(form(low, high) > form(high, low));
    assert.ok(form(high, low) > form(low, low));
    assert.ok(form(high, low, low, low) > form(low, low, low, low));
    assert.equal(form(high, low, low, low, low, low), form(low, low, low, low, low));
    assert.ok(form(high) > form({ ...high, league: "ELC", table: high.leagues.PL.table, leagues: {} }));
    assert.equal(form(high), clubForm(data, JSON.parse(JSON.stringify([high]))).get(saints.id));
    assert.equal(clubForm(data, [{ ...year, leagues: undefined }]).get(saints.id), form());
  });

  it("makes a recent third-place finish matter in the next Premier League simulation", () => {
    const input = { league: "PL", club: saints.id, position: "ST" as const, minutes: 0, ovr: 77 };
    const places = (place: number) => {
      const world = { ...data, recentForm: clubForm(data, [finish(place)]) };
      return Array.from({ length: 128 }, (_, seed) => simulateSeason(world, input, createRng(seed)).place);
    };
    const high = places(3);
    assert.ok(avg(high) < avg(places(18)) - 2);
    assert.ok(new Set(high).size > 5);
    assert.equal(data.recentForm, undefined);
  });
});

describe("National teams", () => {
  const player = newCareer(data, { seed: 42, name: "", number: 9, foot: "right", country: "Brazil", position: "ST", speed: "intense" });
  const sport = [...data.club.values()].find(c => c.name === "Sport")!;
  const year = { ...seasons(choose(data, player, 0))[0]!, league: "BSA", club: sport.id, minutes: 0.8, age: 25,
    leagueStats: { apps: 30, goals: 30, assists: 10, cleanSheets: 0 }, performance: 0.85 };
  const call = (country: string, ovr: number, season = year) =>
    internationalSeason(data, { ...player.setup, country }, { ...season, ovr });

  it("covers every nationality and respects its minimum even for an exceptional season", () => {
    for (const country of [...data.countries, ...Object.keys(ORIGINS)]) {
      assert.ok(nationalRegion(country), country);
      const { floor } = nations[country]!;
      assert.equal(call(country, floor - 1), undefined);
      assert.ok(call(country, floor)!.apps > 0);
    }
  });

  describe("National selection for the Montréal winger and comparable players", () => {
    const setup = { ...player.setup, country: "Canada", position: "LW" as const };
    const montreal = { ...year, age: 29, club: 9720, league: "MLS", place: 29, ovr: 81,
      apps: 35, goals: 8, assists: 4, minutes: 0.92, performance: -0.4,
      leagueStats: { apps: 32, goals: 8, assists: 3, cleanSheets: 0 },
      table: [[9720, 34, 6, 10, 18, 32, 70]] as SeasonRecord["table"] };
    // Reconstruct the 26 caps, 7 goals and 6 assists across four seasons.
    const history = [[5,1,1], [6,2,1], [8,3,2], [7,1,2]].map(([apps,goals,assists], i) =>
      ({ ...year, age: 25 + i, international: { apps: apps!, goals: goals!, assists: assists!, cleanSheets: 0 } }));

    it("selects an uncapped 82 OVR Canadian with 8 goals and 4 assists in 35 games", () => {
      const debut = { ...montreal, ovr: 82 };
      const selected = internationalSeason(data, setup, debut, []);
      assert.ok(selected);
      const finals = tournament(setup, debut.age, debut.ovr, !!selected)!;
      assert.equal(finals.cup, "gold");
      assert.equal(finals.year, 2039);
      assert.ok(finals.apps > 0);
      assert.ok(internationalSeason(data, setup, montreal));
      assert.equal(internationalSeason(data, { ...setup, country: "France" }, debut), undefined);
      const partTime = { ...debut, minutes: 0.4, apps: 17, goals: 4, assists: 1,
        leagueStats: { apps: 16, goals: 4, assists: 1, cleanSheets: 0 } };
      assert.equal(internationalSeason(data, setup, partTime), undefined);
      const poor = { ...debut, goals: 0, assists: 0, leagueStats: { ...debut.leagueStats, goals: 0, assists: 0 } };
      assert.equal(internationalSeason(data, setup, poor), undefined);
    });

    it("lets an uncapped 82 OVR regular earn a debut even in the deepest squads", () => {
      const debut = { ...montreal, ovr: 82 };
      for (const country of ["Argentina", "Brazil", "Germany", "France"]) {
        const candidate = { ...setup, country };
        assert.ok(internationalSeason(data, candidate, { ...debut, performance: 0.9 }), country);
        assert.equal(internationalSeason(data, candidate, { ...debut, performance: 0.55 }), undefined, country);
      }
      const colombia = { ...setup, country: "Colombia" };
      assert.ok(internationalSeason(data, colombia, { ...debut, performance: 0.55 }));
      assert.equal(internationalSeason(data, colombia, debut), undefined);
    });

    const rate = (country: string, league: string, clubs: readonly number[], games: number, world = data, prior: SeasonRecord[] = [], fullGrid = false) => {
      const candidate = { ...setup, country };
      let selected = 0, total = 0;
      for (const club of clubs) {
        const season = { ...montreal, ovr: 82, club, league, place: 18,
          table: montreal.table.map(row => [club, games, ...row.slice(2)]) as SeasonRecord["table"] };
        // Match total minutes across 34 and 38 fixtures while varying individual form.
        for (let m = 75; m <= Math.min(97, 100 * games / 34); m += fullGrid ? 1 : 2) for (let v = -100; v <= 100; v += fullGrid ? 1 : 5) {
          const record = { ...season, minutes: m / 100 * 34 / games, performance: v / 100 };
          if (internationalSeason(world, candidate, record, prior)) selected++;
          total++;
        }
      }
      return selected / total;
    };

    const atSport = (code: string) => {
      const division = data.league.get(code)!;
      const clubs = division.clubs.includes(sport.id) ? division.clubs : [...division.clubs.slice(0, -1), sport.id];
      const world = { ...data, league: new Map(data.league).set(code, { ...division, clubs }) };
      return (prior: SeasonRecord[], country = "Brazil") => rate(country, code, [sport.id], division.games, world, prior, true);
    };

    it("uses live opposition and club reputation for debuts and recalls without rewarding resources", () => {
      const state = structuredClone(player);
      state.rosters = initialRosters(data, { ...state, club: sport.id, league: "BSA" });
      const evolution = state.evolution!;
      const row = evolution.clubs[sport.id]!;
      const selection = (prior: SeasonRecord[]) => {
        const world = seasonData(careerDataForSave(data, state), state);
        return rate("Brazil", "BSA", [sport.id], 38, world, prior, true);
      };
      for (const prior of [[], history]) {
        evolution.seasons = 0;
        const opening = selection(prior);
        assert.equal(opening, atSport("BSA")(prior));
        // Sport after finishing 1st, 3rd, 1st, 2nd and 1st.
        evolution.seasons = 5;
        row.splice(0, 3, 79.17, 69.29, 74.49);
        const rising = selection(prior);
        assert.ok(rising > opening + 0.06 && rising < opening + 0.12);
        row[2] = 99;
        assert.equal(selection(prior), rising);
        row[1] = 20;
        assert.ok(selection(prior) < rising);
        row[1] = 69.29;
        // The transfer market still uses opening squads in year one.
        // Selectors can already see stronger opponents on the pitch.
        evolution.seasons = 1;
        const ordinary = selection(prior);
        const opponents = state.rosters!.BSA!.filter(id => id !== sport.id);
        const original = opponents.map(id => evolution.clubs[id]![0]);
        for (const id of opponents) evolution.clubs[id]![0] = 83;
        assert.ok(selection(prior) > ordinary);
        opponents.forEach((id, i) => { evolution.clubs[id]![0] = original[i]!; });
      }
    });

    it("limits lower-division call-ups and favours nearby national teams at Sport", () => {
      const first = atSport("BSA"), second = atSport("BSB"), third = atSport("BSC");
      for (const prior of [[], history]) {
        const canadaB = second(prior, "Canada"), canadaC = third(prior, "Canada");
        assert.equal(first(prior, "Canada"), 1);
        assert.ok(canadaB > 0.35 && canadaB < 0.75);
        assert.ok(canadaC > 0 && canadaC < 0.2);
        assert.ok(first(prior, "Colombia") > second(prior, "Colombia"));
        assert.ok(second(prior, "Colombia") > third(prior, "Colombia"));
        assert.ok(third(prior, "Colombia") < 0.1);
        for (const division of [first, second]) {
          const nearby = division(prior, "Argentina"), distant = division(prior, "Germany");
          assert.ok(division(prior) > nearby && nearby > distant);
          assert.equal(distant, division(prior, "France"));
        }
      }
    });

    it("reduces the value of 26 caps down the divisions while preserving Sport’s first call-up rates", () => {
      for (const [code, debuts, min, max] of [
        ["BSA", 1582, 0.60, 0.62],
        ["BSB", 276, 0.10, 0.15],
        ["BSC", 32, 0.02, 0.05],
      ] as const) {
        const sportRate = atSport(code);
        assert.equal(sportRate([]), debuts / 4623, code);
        const recall = sportRate(history);
        assert.ok(recall >= min && recall <= max, code + " " + recall);
      }
    });

    it("favours domestic regulars, especially in South America", () => {
      for (const [code, country, boost] of [["FL1", "France", 0.06], ["BSA", "Brazil", 0.10], ["ARG", "Argentina", 0.10]] as const) {
        const { clubs, games } = data.league.get(code)!;
        const abroad = rate(code === "FL1" ? "Brazil" : "Germany", code, clubs, games);
        assert.ok(rate(country, code, clubs, games) > abroad + boost, code);
        if (code === "FL1") {
          const nearby = rate("Germany", code, clubs, games);
          assert.ok(abroad < nearby && nearby < rate("France", code, clubs, games));
        }
      }
    });

    it("rewards recent international output and tournament success without double counting caps", () => {
      const selection = (prior: SeasonRecord[]) => rate("France", "MLS", [montreal.club], 34, data, prior);
      const capsOnly = history.map(s => ({ ...s, international: { ...s.international, goals: 0, assists: 0 } }));
      const missed = (years: number) => selection(history.map(s => ({ ...s, age: s.age - years })));
      const finals = (won: boolean) => selection(history.map(s => s.age !== 28 ? s : { ...s,
        tournament: { ...s.international, cup: "world", year: 2038, games: [], winner: won ? "FR" : "BR", won } }));
      assert.ok(selection(history) > selection(capsOnly));
      assert.ok(selection(capsOnly) > selection([]));
      assert.ok(finals(true) > finals(false) && finals(false) > selection(history));
      assert.ok(missed(0) > missed(1) && missed(1) > missed(2));
      assert.equal(missed(4), selection([]));
      assert.ok(Math.abs(selection(history) - 0.36) < 0.04);
      const pl = data.league.get("PL")!;
      assert.ok(Math.abs(rate("France", "PL", pl.clubs, pl.games, data, history) - 0.65) < 0.04);
    });

    it("rewards the same uncapped winger against stronger opposition across national teams", () => {
      const premier = data.league.get("PL")!;
      for (const [country, baseline, target] of [
        ["Canada", 1, 1], ["USA", 0.94, 1], ["Japan", 0.70, 0.95], ["Colombia", 0.50, 0.76],
        ["Argentina", 0.12, 0.36], ["Brazil", 0.12, 0.36], ["Germany", 0.12, 0.36], ["France", 0.12, 0.36],
      ] as const) {
        const mls = rate(country, "MLS", [montreal.club], 34);
        const pl = rate(country, "PL", premier.clubs, 38);
        assert.ok(Math.abs(mls - baseline) < 0.04, country + " MLS " + mls);
        assert.ok(Math.abs(pl - target) < 0.04, country + " PL " + pl);
      }
      // Hold the club and league code constant while replacing its opponents.
      const club = premier.clubs[0]!;
      const league = new Map(data.league);
      league.set("PL", { ...premier, clubs: [club, ...data.league.get("ELC")!.clubs.slice(0, 19)] });
      assert.ok(rate("Brazil", "PL", [club], 38) > rate("Brazil", "PL", [club], 38, { ...data, league }));
    });

    it("judges first call-ups relative to every national team's selection floor", () => {
      for (const [country, nation] of Object.entries(nations)) {
        const candidate = { ...setup, country };
        assert.ok(internationalSeason(data, candidate, { ...montreal, ovr: nation.floor + 14 }), country);
        assert.equal(internationalSeason(data, candidate, { ...montreal, ovr: nation.floor + 3 }), undefined, country);
      }
    });

    it("retains established players and discounts stale caps", () => {
      const selected = internationalSeason(data, setup, montreal, history);
      assert.ok(selected);
      const finals = tournament(setup, montreal.age, montreal.ovr, !!selected)!;
      assert.equal(finals.cup, "gold");
      assert.equal(finals.year, 2039);
      assert.ok(finals.apps > 0);
      const borderline = { ...montreal, ovr: 77 };
      assert.ok(internationalSeason(data, setup, borderline, history));
      assert.equal(internationalSeason(data, setup, borderline), undefined);
      assert.equal(internationalSeason(data, setup, borderline, history.map(s => ({ ...s, age: s.age - 5 }))), undefined);
      assert.equal(internationalSeason(data, setup, { ...montreal, minutes: 0.2 }, history), undefined);
      assert.equal(internationalSeason(data, setup, { ...montreal, ovr: 69 }, history), undefined);
      const barren = { ...montreal, leagueStats: { ...montreal.leagueStats, goals: 0, assists: 0 } };
      assert.equal(internationalSeason(data, setup, barren, history), undefined);
      for (const minutes of [0.75, 0.9, 0.97]) for (const performance of [-1, -0.5, 0, 0.5, 1])
        assert.ok(internationalSeason(data, setup, { ...montreal, minutes, performance }, history));
    });
  });

  it("keeps exceptional players eligible in every lower division for every nation", () => {
    for (const league of data.leagues.filter(l => l.up)) {
      const season = { ...year, league: league.code, club: league.clubs[0]! };
      for (const country of Object.keys(nations)) {
        assert.ok(call(country, 90, season), country + " " + league.code);
        assert.equal(call(country, nations[country]!.floor - 1, season), undefined);
      }
    }
  });

  it("requires a top-flight breakout for Brazil at 77–80 and rewards good Canadian form at 70", () => {
    const good = { ...year, performance: 0.55, leagueStats: { ...year.leagueStats, goals: 16, assists: 5 } };
    for (const rating of [77, 78, 79, 80]) {
      assert.equal(call("Brazil", rating, good), undefined);
      assert.ok(call("Brazil", rating));
    }
    assert.ok(call("Brazil", 90, { ...year, league: "BSB" }));
    assert.ok(call("Canada", 70, good));
    assert.deepEqual(call("Canada", 74, good), call("Canada", 74, JSON.parse(JSON.stringify(good))));
    const poor = { ...year, club: data.league.get("PL")!.clubs[0]!, performance: -1,
      leagueStats: { ...year.leagueStats, goals: 2, assists: 1 } };
    assert.equal(call("Brazil", 95, poor), undefined);
  });
});

describe("Long contracts and loans", () => {
  const top = (code: string) => data.league.get(code)!.clubs[0]!;
  /** A player at a club after one season, the season set to these numbers. */
  function after(club: number, age: number, season: Partial<CareerState["blocks"][number]["seasons"][number]>, country = "England") {
    const player = newCareer(data, { name: "", number: 9, foot: "right", country, position: "ST", speed: "intense", seed: 17 });
    player.decision = { kind: "academy", options: [{ kind: "club", club }] };
    const state = choose(data, player, 0);
    const year = seasons(state)[0]!;
    Object.assign(year, { relegated: false, performance: 0.3, leagueStats: { apps: 30, goals: 12, assists: 6, cleanSheets: 0 } }, season);
    state.age = age;
    return state;
  }
  const kinds = (state: CareerState) => {
    const found = new Set<string>();
    for (let seed = 1; seed <= 300; seed++) {
      const d = structuralDecision(data, { ...state, setup: { ...state.setup, seed } });
      found.add(d.reason ? `${d.kind}:${d.reason}` : d.kind);
    }
    return found;
  };

  it("keeps a player one season into a deal of three seasons or more: no bids, a forced sale or a relegation aside", () => {
    const state = after(top("ELC"), 24, { minutes: 0.8, ovr: 66 });
    Object.assign(state, { signed: 23, until: 26 });
    assert.equal(served(state), 1);
    assert.ok(settling(state));
    assert.deepEqual(kinds(state), new Set(["continue:settling", "sale:finance"]));
    const decision = structuralDecision(data, state);
    assert.deepEqual(decision.options, [{ kind: "stay" }]);
    // Two seasons in, or a two-season deal one season in: the window opens.
    assert.equal(structuralDecision(data, { ...state, signed: 22 }).kind, "transfer");
    assert.equal(structuralDecision(data, { ...state, until: 25 }).kind, "transfer");
    // A relegation still lets him leave.
    seasons(state)[0]!.relegated = true;
    assert.equal(structuralDecision(data, state).kind, "relegation");
    seasons(state)[0]!.relegated = false;
    // A save from before the start was kept counts the seasons at the club.
    const legacy = { ...state };
    delete legacy.signed;
    assert.ok(settling(legacy));
    legacy.blocks = [state.blocks[0]!, state.blocks[0]!];
    assert.ok(!settling(legacy));
    // A window saved in a long deal's first season is drawn again on resume.
    const saved = { ...state, decision: { kind: "transfer" as const, options: [{ kind: "stay" as const }] } };
    assert.equal(reconcile(data, saved).decision!.reason, "settling");
    // A veteran can still retire, and isn't sold for a younger squad straight after signing.
    Object.assign(state, { age: 35, signed: 34, until: 37 });
    seasons(state)[0]!.minutes = 0.45;
    assert.ok(structuralDecision(data, state).options.some(o => o.kind === "retire"));
    assert.ok(!kinds(state).has("sale:youth"));
    assert.ok(kinds({ ...state, signed: 33 }).has("sale:youth"));
  });

  it("blocks Dortmund loans to Schalke at any age while allowing permanent transfers", () => {
    const dortmund = 124, schalke = 133;
    for (const age of [17, 24]) {
      const state = after(dortmund, age, { age: age - 1, apps: 2, goals: 0, assists: 0, minutes: 0.03,
        leagueStats: undefined, performance: 0, ovr: 63 }, "Germany");
      state.until = age + 4;
      state.signed = age - 1;
      assert.ok(offerPool(data, state).includes(schalke));
      for (let step = 0; step < 30; step++) {
        const decision = structuralDecision(data, { ...state, step });
        assert.equal(decision.kind, "loan");
        assert.ok(decision.options.some(o => o.kind === "club"));
        assert.ok(!decision.options.some(o => o.kind === "club" && o.club === schalke));
      }
      state.decision = { kind: "loan", options: [{ kind: "club", club: schalke, loan: true }, { kind: "stay" }] };
      const refreshed = structuralDecision(data, state);
      assert.deepEqual(reconcile(data, structuredClone(state)).decision, refreshed);
      const blocked = choose(data, state, 0);
      assert.equal(blocked.age, age);
      assert.equal(blocked.club, dortmund);
      assert.deepEqual(blocked.decision, refreshed);

      state.decision = { kind: "transfer", options: [{ kind: "club", club: schalke }] };
      const signed = choose(data, state, 0);
      assert.equal(signed.club, schalke);
      assert.equal(signed.parent, null);
    }
  });

  it("loans out a senior who hardly played or played badly, even one season into a long deal", () => {
    const club = top("PL");
    const bench = after(club, 24, { minutes: 0.1, ovr: 72 });
    Object.assign(bench, { signed: 23, until: 28 });
    const decision = structuralDecision(data, bench);
    assert.equal(decision.kind, "loan");
    assert.equal(decision.reason, "bench");
    const current = expectedMinutes(data, bench, club);
    for (const option of decision.options) {
      if (option.kind !== "club") continue;
      assert.ok(option.loan);
      assert.ok(expectedMinutes(data, { ...bench, decision }, option.club) > current);
      assert.ok(bench.age + contractTerm({ ...bench, decision }, option.club, true) < bench.until!);
    }
    const loaned = choose(data, { ...bench, decision }, 0);
    assert.equal(loaned.parent, club);
    assert.equal(loaned.until, 28);
    const poor = after(club, 24, { minutes: 0.6, ovr: 72, performance: -1, leagueStats: { apps: 23, goals: 0, assists: 0, cleanSheets: 0 } });
    Object.assign(poor, { signed: 23, until: 28 });
    assert.equal(structuralDecision(data, poor).reason, "form");
    // Not once his deal is nearly over, nor from 31, nor after a decent season.
    assert.notEqual(structuralDecision(data, { ...bench, until: 25 }).kind, "loan");
    assert.equal(structuralDecision(data, { ...bench, age: 31, signed: 30, until: 35 }).reason, "settling");
    const fine = after(club, 24, { minutes: 0.5, ovr: 72 });
    Object.assign(fine, { signed: 23, until: 28 });
    assert.equal(structuralDecision(data, fine).reason, "settling");
  });

  it("loans out a 17-year-old who didn't get much time, even when his club went down, in Spain one division down", () => {
    const quiet = after(top("PL"), 17, { minutes: 0.3, ovr: 58, relegated: true });
    const loan = structuralDecision(data, quiet);
    assert.equal(loan.kind, "loan");
    assert.equal(loan.reason, undefined);
    assert.equal(structuralDecision(data, after(top("PL"), 17, { minutes: 0.45, ovr: 58 })).kind, "continue");
    const madrid = after(top("PD"), 17, { minutes: 0.02, ovr: 57 }, "Spain");
    const spain = structuralDecision(data, madrid);
    assert.equal(spain.kind, "loan");
    const current = expectedMinutes(data, madrid, top("PD"));
    for (const option of spain.options) {
      if (option.kind !== "club") continue;
      assert.equal(data.club.get(option.club)!.league, "SD");
      assert.ok(expectedMinutes(data, { ...madrid, decision: spain }, option.club) > current);
    }
  });

  it("never opens a transfer window one season into a long deal over whole careers", () => {
    let settled = 0;
    for (let seed = 1; seed <= 8; seed++) {
      let state = newCareer(data, { name: "", number: 9, foot: "right", country: seed % 2 ? "England" : "Brazil", position: "CM", speed: "intense", seed });
      while (state.decision) {
        if (state.decision.kind === "transfer") assert.ok(!settling(state), `seed ${seed} at ${state.age}`);
        if (state.decision.reason === "settling") settled++;
        state = choose(data, state, ambitious(state));
      }
    }
    assert.ok(settled > 0);
  });
});

describe("Prime-age decline", () => {
  const path = { breakthrough: 19, width: 1.5, fulfilment: 1, decline: 26, wear: 0.057 };
  const club = data.league.get("BSA")!.clubs[0]!;
  const input = { league: "BSA", club, position: "ST" as const, ovr: 77, minutes: 0.85 };
  const season = simulateSeason(data, input, createRng(14));
  const rate = (age: number, ovr: number, apps: number, goals: number, assists: number, performance: number) =>
    seasonOvr(path, 80, 0, age, { ...input, ovr, minutes: apps / 43 },
      { ...season, apps, goals, assists, performance }, 56);

  it("keeps Grêmio's 21-goal rebound ahead of an early, steep aging curve", () => {
    const first = rate(27, 77, 38, 13, 6, -0.3);
    const rebound = rate(28, first, 30, 21, 7, 0.6);
    const slump = rate(29, rebound, 28, 5, 1, -0.75);
    assert.ok(first >= 75);
    assert.ok(rebound > first);
    assert.ok(slump < rebound && slump > rebound - 5);
    assert.ok(rate(28, 72, 30, 21, 7, -0.5) >= 72);
    assert.ok(rate(35, rebound, 28, 5, 1, -0.75) < slump);
  });

  it("uses cup production and a league scoring award even when the hidden form draw is low", () => {
    const leagueStats = { apps: 26, goals: 15, assists: 4, cleanSheets: 0 };
    const out = { ...season, ...leagueStats, leagueStats, performance: -0.7 };
    const rating = (r: typeof season) => seasonOvr(path, 80, 0, 28, input, r, 56);
    const full = { ...out, apps: 30, goals: 21, assists: 7 };
    assert.ok(rating(full) > rating(out));
    assert.ok(rating({ ...out, awards: [{ kind: "scorer", competition: "BSA", goals: 15 }] }) >= 77);
  });
});

describe("Late development", () => {
  const setup = { seed: 18, name: "", country: "England", number: 9, foot: "right" as const, position: "ST" as const, speed: "intense" as const };
  const start = newCareer(data, setup);
  const template = seasons(choose(data, start, 0))[0]!;
  const club = [...data.club.values()].find(c => c.name === "Man United")!.id;
  function year(age: number, apps: number, goals: number, assists: number, leagueApps: number, leagueGoals: number, leagueAssists: number) {
    return { ...template, club, league: "PL", age, apps, goals, assists, title: true, performance: -0.2,
      minutes: leagueApps / 38, awards: [], leagueStats: { apps: leagueApps, goals: leagueGoals, assists: leagueAssists, cleanSheets: 0 } };
  }
  const rate = (state: CareerState, s: typeof template, opening: number, previous?: typeof template) => {
    finishRating(data, state, s, { league: s.league, club, position: "ST", ovr: opening, minutes: s.minutes }, previous);
    return s.ovr;
  };

  it("recognises two title-winning seasons at 27 and 28 even after a modest early career", () => {
    const state = { ...start, potential: 76 };
    const first = year(27, 28, 17, 10, 19, 13, 8);
    const second = year(28, 41, 20, 10, 29, 15, 9);
    assert.equal(rate(state, first, 78), 82);
    const resumed = JSON.parse(JSON.stringify(state));
    assert.equal(rate(resumed, second, first.ovr, first), 84);
    const single = rate({ ...state }, { ...second }, first.ovr);
    assert.ok(second.ovr > single);
    const next = year(29, 38, 16, 7, 32, 14, 6);
    assert.ok(rate(resumed, next, second.ovr, second) >= second.ovr - 1);
  });

  it("does not award late development for medals or short scoring streaks alone", () => {
    for (const s of [year(27, 38, 6, 2, 30, 5, 2), year(27, 8, 9, 2, 6, 6, 1)]) {
      const state = { ...start };
      rate(state, s, 78);
      assert.equal(nextPotential(state, s, undefined, 0), state.dynamicPotential);
    }
  });
});

describe("Veteran Bundesliga seasons", () => {
  const setup = { seed: 2, name: "Jorginho", country: "Germany", number: 11, foot: "right", position: "LW", speed: "intense" } as const;
  const state = { ...newCareer(data, setup), potential: 75, dynamicPotential: 75 };
  const clubId = (name: string) => [...data.club.values()].find(c => c.name === name)!.id;
  const werder: SeasonRecord = {
    club: clubId("Werder Bremen"), league: "BL1", age: 34, ovr: 71, minutes: 0.7, performance: 0.7, place: 10,
    apps: 27, goals: 17, assists: 17, cleanSheets: 0, leagueStats: { apps: 26, goals: 17, assists: 17, cleanSheets: 0 },
    title: false, promoted: false, relegated: false, captain: false, loan: false, value: 0,
    table: [[clubId("Werder Bremen"), 34, 11, 12, 11, 46, 49]],
  };
  const schalke: SeasonRecord = {
    ...werder, club: clubId("Schalke"), age: 36, ovr: 70, minutes: 0.75, place: 14,
    table: [[clubId("Schalke"), 34, 9, 12, 13, 40, 47]],
    apps: 31, goals: 10, assists: 15, leagueStats: { apps: 29, goals: 9, assists: 15, cleanSheets: 0 },
  };
  function rate(year: SeasonRecord) {
    const result = { ...year };
    finishRating(data, state, result, { ...year, position: setup.position });
    return result.ovr;
  }

  it("rewards Frankfurt’s 32-year-old right winger for 40 contributions in 37 appearances", () => {
    const club = clubId("Frankfurt");
    const position = "RW" as const;
    const frankfurt = { ...state, setup: { ...setup, position } };
    function finish(ovr: number, extra = 0, leagueGoals = 22 + extra) {
      const season: SeasonRecord = {
        ...werder, club, age: 32, ovr, minutes: 32 / 34, apps: 37, goals: 23 + extra, assists: 17,
        leagueStats: { apps: 32, goals: leagueGoals, assists: 12, cleanSheets: 0 },
        table: [[club, 34, 13, 10, 11, 50, 48]],
        awards: [{ kind: "scorer", competition: "BL1", goals: leagueGoals }],
      };
      finishRating(data, frankfurt, season, { ...season, position });
      return season.ovr;
    }
    assert.equal(finish(80), 83);
    assert.ok(finish(85) >= 87);
    assert.ok(finish(80, 6) > 83);
    assert.ok(finish(80, 0, 10) < 82, "cup goals alone cannot earn the same gain");
  });

  it("rewards 34 contributions in 27 games at Werder Bremen and keeps scaling for stronger records", () => {
    const rating = rate(werder);
    assert.ok(rating >= werder.ovr + 2);
    assert.ok(rate({ ...werder, goals: 23, leagueStats: { ...werder.leagueStats!, goals: 23 } }) > rating);
  });

  it("protects the rating after 25 contributions in 31 games at Schalke, even at 36", () => {
    assert.ok(rate(schalke) >= schalke.ovr);
    assert.ok(rate({ ...schalke, goals: 4, assists: 5, leagueStats: { ...schalke.leagueStats!, goals: 3, assists: 5 } }) < schalke.ovr);
  });

  it("still allows decline for short runs or when most of the production came in cups", () => {
    assert.ok(rate({ ...schalke, apps: 20, leagueStats: { ...schalke.leagueStats!, apps: 18 } }) < schalke.ovr);
    assert.ok(rate({ ...schalke, leagueStats: { apps: 21, goals: 3, assists: 5, cleanSheets: 0 } }) < schalke.ovr);
  });
});

describe("Hidden characteristics and dynamic potential", () => {
  const setup = { seed: 47, name: "", country: "England", number: 9, foot: "right", position: "ST", speed: "intense" } as const;
  const start = newCareer(data, setup);
  const debut = choose(data, start, 0);
  const template = seasons(debut)[0]!;
  const input = { position: setup.position, ovr: 85, minutes: 0.85, club: template.club, league: template.league };
  function year(age: number, goals = 36) {
    const stats = { goals, assists: 0, apps: 32, cleanSheets: 0 };
    return { ...template, manager: undefined, ...input, ...stats, age, leagueStats: stats, performance: goals ? 0.9 : -0.9,
      title: true, cups: [], awards: [] };
  }

  it("keeps timing independent of wear and maintains the opening rating", () => {
    for (let seed = 0; seed < 100; seed++) {
      const traits = playerTraits(seed);
      for (const n of Object.values(traits)) assert.ok(Number.isInteger(n) && n >= 1 && n <= 20);
      const early = trajectory(seed, "ST", { ...traits, timing: 1 });
      const late = trajectory(seed, "ST", { ...traits, timing: 20 });
      assert.equal(early.decline, late.decline);
      assert.equal(early.wear, late.wear);
      assert.equal(careerTarget(early, 85, 16, 56), 56);
      assert.ok(careerTarget(early, 85, 21, 56) > careerTarget(late, 85, 21, 56));
      assert.ok(careerTarget(early, 85, 25, 56) >= careerTarget(early, 85, 22, 56));
      assert.ok(trajectory(seed, "GK", traits).decline > early.decline);
    }
  });

  it("varies training and form without changing the sign of a form draw", () => {
    assert.ok(develop(0, 0.8, 75, 20, 20) > develop(0, 0.8, 75, 20, 1));
    const draw = (consistency: number, adaptation = 0) =>
      simulateSeason(data, { ...input, consistency, adaptation }, createRng(77)).performance!;
    assert.equal(Math.sign(draw(1)), Math.sign(draw(20)));
    assert.ok(Math.abs(draw(1)) > Math.abs(draw(20)));
    assert.ok(draw(10, 0.3) < draw(10));
    assert.equal(adaptation(data, [template], template.club, template.league, 1, setup.seed, setup.position), 0);
    const abroad = data.league.get("BSA")!.clubs[0]!;
    const draws = (trait: number) => Array.from({ length: 200 }, (_, seed) =>
      adaptation(data, [template], abroad, "BSA", trait, seed, setup.position));
    assert.ok(avg(draws(1)) > avg(draws(20)));
  });

  it("allows single-season breakthroughs above +2 even at an established 85 OVR", () => {
    for (const age of [22, 26]) {
      const state = { ...start, potential: 85, dynamicPotential: 85, traits: { ...start.traits, timing: 1 } };
      const season = year(age);
      finishRating(data, state, season, input);
      assert.ok(season.ovr > input.ovr + 2, `age ${age}: ${input.ovr} to ${season.ovr}`);
    }
  });

  it("does not truncate exceptional potential gains at two points", () => {
    const state = { ...start, potential: 75, dynamicPotential: 75, traits: { ...start.traits, timing: 10 } };
    const season = { ...year(20, 45), ovr: 75 };
    assert.ok(nextPotential(state, season, year(19), 0) > 77);
  });

  it("lets an early developer outgrow natural potential with diminishing returns and no relative cap", () => {
    const state = { ...start, potential: 85, dynamicPotential: 85, traits: { ...start.traits, timing: 1 } };
    const gain = (current: number) => nextPotential({ ...state, dynamicPotential: current }, year(22), year(21), 0) - current;
    assert.ok(gain(85) > gain(92) && gain(92) > 0);
    assert.equal(gain(99), 0);
    assert.ok(nextPotential(state, year(22), undefined, 0) > nextPotential(state, { ...year(22), title: false }, undefined, 0));
    let rating = 85;
    for (let age = 22; age <= 28; age++) {
      const season = year(age);
      finishRating(data, state, season, { ...input, ovr: rating }, year(age - 1));
      assert.ok(season.ovr >= rating);
      rating = season.ovr;
      state.dynamicPotential = nextPotential(state, season, year(age - 1), 0);
    }
    assert.ok(rating >= 90 && state.dynamicPotential > state.potential);
  });

  it("distinguishes temporary slumps and bench medals from repeated poor performances", () => {
    const poor = year(24, 0);
    const state = { ...start, potential: 85, dynamicPotential: 85 };
    assert.equal(nextPotential(state, { ...year(24), minutes: 0.1 }, undefined, 0), 85);
    assert.equal(nextPotential(state, poor, year(23), 0), 85);
    assert.ok(nextPotential(state, poor, year(23, 0), 0) < 85);
    finishRating(data, state, poor, input, year(23));
    assert.ok(poor.ovr >= 85);
    finishRating(data, state, poor, input, year(23, 0));
    assert.ok(poor.ovr < 85);
  });

  it("introduces the manager immediately and selects fresh feedback for the player’s role", () => {
    const state = start;
    assert.equal(template.manager, template.apps ? "debut" : "academy");
    assert.equal(managerMessage(state, [], { ...year(16), apps: 0 }, 0), "academy");
    const good = { ...year(24), title: false };
    assert.equal(managerMessage(state, [year(23)], good, 0), "trust");
    assert.equal(managerMessage(state, [{ ...year(23), manager: "trust" }], year(24), 0), undefined);
    assert.equal(managerMessage(state, [year(23)], year(24), 0), "champions");
    const history = [{ ...year(22), manager: "champions" as const }, year(23)];
    assert.equal(managerMessage(state, history, year(24), 0), "trust");
    assert.equal(managerMessage(state, history, { ...good, loan: true }, 0), "loan");
    assert.equal(managerMessage(state, history, { ...good, minutes: 0.1 }, 0), "bench");
    assert.equal(managerMessage(state, [year(23, 0)], year(24, 0), 0), "struggle");
  });

  it("tapers training beyond 24 and preserves late gains from older saves exactly once", () => {
    const gains = [20, 24, 25, 28, 31, 34].map(age => develop(0, 0.8, 75, age));
    assert.ok(gains.every((gain, i) => gain > 0 && (!i || gain < gains[i - 1]!)));
    const old = { ...debut, potential: 69, dynamicPotential: 71, lateDevelopment: 6 };
    const resumed = reconcile(data, old);
    assert.equal(resumed.dynamicPotential, 75);
    assert.equal(resumed.lateDevelopment, undefined);
    assert.deepEqual(resumed.blocks, old.blocks);
    assert.deepEqual(reconcile(data, resumed), resumed);
    assert.equal(reconcile(data, { ...old, dynamicPotential: 78 }).dynamicPotential, 78);
  });

  it("migrates the old scouting save deterministically without rewriting the decision or history", () => {
    const old = JSON.parse(JSON.stringify(debut));
    delete old.traits;
    delete old.dynamicPotential;
    old.scout = 4;
    const resumed = reconcile(data, old);
    assert.equal(resumed.dynamicPotential, old.potential);
    assert.deepEqual(resumed.traits, start.traits);
    assert.ok(!("scout" in resumed));
    assert.deepEqual(resumed.blocks, old.blocks);
    assert.deepEqual(resumed.decision, old.decision);
    assert.deepEqual(choose(data, resumed, 0), choose(data, reconcile(data, old), 0));
  });
});

describe("Jorginho's Athletic-MG breakout", () => {
  // The recap shows the totals and the 66 OVR on leaving Vila Nova. The seed,
  // hidden forecast, minutes and cup splits are reconstructed for this fixture.
  function replay() {
    const state = newCareer(data, { name: "Jorginho", country: "Brazil", position: "ST", number: 11, foot: "right", speed: "intense", seed: 2 });
    Object.assign(state, { initialOvr: 56, potential: 69, dynamicPotential: 69, decision: null, signed: 24, until: 28 });
    const totals = [[32, 9, 7], [35, 37, 18], [38, 10, 7], [37, 13, 7], [37, 19, 5], [24, 4, 1], [24, 13, 8]] as const;
    return totals.map(([apps, goals, assists], i) => {
      const age = 23 + i;
      const name = age === 23 ? "Vila Nova" : age < 28 ? "Athletic-MG" : "Fortaleza";
      const { id: club, league, q } = [...data.club.values()].find(c => c.name === name)!;
      const previous = seasons(state).at(-1);
      const ovr = previous?.ovr ?? 66;
      const minutes = Math.min(0.95, apps / 38);
      const year: SeasonRecord = { age, club, league, minutes, ovr, apps, goals, assists, cleanSheets: 0,
        leagueStats: { apps, goals, assists, cleanSheets: 0 }, performance: age === 24 ? 0.8 : 0,
        table: [[club, 38, 12, 10, 16, 60, 60]], place: 14, title: false, promoted: false,
        relegated: age === 23 || age === 27, loan: false, captain: false, value: 0 };
      if (previous) {
        state.dev = develop(state.dev, minutes, q, age, state.traits.professionalism);
        finishRating(data, state, year, { club, league, minutes, ovr, position: "ST" }, previous);
        state.dynamicPotential = nextPotential(state, year, previous, data.league.get(league)!.tier);
      }
      state.blocks.push({ club, league, q, loan: false, seasons: [year] });
      Object.assign(state, { club, league, age: age + 1 });
      return structuredClone(state);
    });
  }

  it("revises a low forecast after 55 contributions in 35 matches and can still improve at 29", () => {
    const snapshots = replay();
    const ratings = snapshots.map(expectedOvr);
    const breakout = ratings[1]!;
    assert.ok(breakout >= 74 && breakout <= 77, ratings.join(", "));
    assert.ok(snapshots[1]!.dynamicPotential > breakout);
    assert.ok(snapshots[6]!.dynamicPotential >= ratings[6]!);
    assert.equal(ratings[2], breakout);
    assert.ok(ratings[4]! > breakout);
    assert.ok(ratings[5]! >= ratings[4]! - 1);
    assert.ok(ratings[6]! > breakout && ratings[6]! > ratings[5]!, ratings.join(", "));
  });

  it("distinguishes record output from a strong season even when both reach maximum form", () => {
    const [before, after] = replay();
    const year = seasons(after!).at(-1)!;
    const rate = (goals: number, leagueGoals: number) => {
      const line = { ...year, goals, leagueStats: { ...year.leagueStats!, goals: leagueGoals } };
      finishRating(data, before!, line, { ...line, position: "ST", ovr: 66 }, seasons(before!).at(-1));
      return line.ovr;
    };
    assert.ok(rate(37, 37) > rate(26, 26));
    assert.ok(rate(37, 37) > rate(37, 18));
    assert.ok(rate(42, 42) > rate(37, 37), "a nine-point improvement is not an annual limit");
  });

  it("draws Série A and overseas bids even if a long deal delays the first window", () => {
    const [, first, second, third] = replay();
    assert.equal(structuralDecision(data, first!).reason, "settling");
    for (const state of [{ ...first!, until: 26 }, second!]) {
      const bids = structuralDecision(data, state).options.filter(o => o.kind === "club").map(o => data.club.get(o.club)!);
      assert.ok(bids.some(c => c.league === "BSA"));
      assert.ok(bids.some(c => data.league.get(c.league)!.country !== "Brazil" && !data.league.get(c.league)!.up));
      assert.ok(bids.every(c => c.q <= expectedOvr(state)));
    }
    const europeanTopFlight = (state: CareerState) => offerPool(data, state, 70).some(id => {
      const league = data.league.get(data.club.get(id)!.league)!;
      return !league.up && continentOf(league.country) === "Europe";
    });
    assert.ok(europeanTopFlight(first!));
    assert.ok(europeanTopFlight(second!));
    assert.ok(!europeanTopFlight({ ...second!, until: 26 }), "only carry over when the first window was blocked");
    assert.ok(!europeanTopFlight(third!));
    const cupRun = structuredClone(first!);
    seasons(cupRun).at(-1)!.leagueStats = { apps: 17, goals: 7, assists: 3, cleanSheets: 0 };
    assert.ok(!europeanTopFlight(cupRun));
  });
});

it("rewards professionalism through four seasons of increasing appearances at Köln without loans", () => {
  const club = [...data.club.values()].find(c => c.name === "Köln")!;
  const position = "CAM";
  function ratings(professionalism: number, unused = false, potential = 78) {
    const state = newCareer(data, { seed: 12, name: "Götze", country: "Germany", number: 10,
      position, foot: "right", speed: "intense" });
    state.initialOvr = 62;
    state.potential = state.dynamicPotential = potential;
    state.traits = { ...state.traits, professionalism, timing: 20 };
    let previous: SeasonRecord | undefined;
    return ([[6, 0, 0], [8, 0, 1], [9, 1, 0], [15, 1, 2]] as const).map(([apps, goals, assists], i) => {
      const age = 16 + i;
      const minutes = unused ? 0 : apps / 45;
      const ovr = previous?.ovr ?? 62;
      state.dev = develop(state.dev, minutes, club.q, age, professionalism);
      const year: SeasonRecord = { age, club: club.id, league: club.league, ovr, minutes,
        apps: unused ? 0 : apps, goals: unused ? 0 : goals, assists: unused ? 0 : assists,
        cleanSheets: 0, captain: false, loan: false, promoted: false, relegated: false,
        title: i === 1, place: i === 1 ? 1 : 11, table: [[club.id, 34, 11, 10, 13, 42, 47]], value: 0, performance: -0.2 };
      finishRating(data, state, year, { ...year, position }, previous);
      previous = year;
      return year.ovr;
    });
  }
  const motivated = ratings(19);
  assert.ok(ratings(19, false, 62)[3]! > 62);
  assert.ok(motivated[3]! >= 67 && motivated[3]! > motivated[2]!, String(motivated));
  assert.ok(motivated[3]! > ratings(3)[3]!);
  assert.ok(motivated[3]! > ratings(19, true)[3]!);
});

describe("International finals", () => {
  const setup = { seed: 1, name: "", number: 9, foot: "right", country: "Brazil", position: "ST", speed: "intense" } as const;
  it("schedules one competition per season by nationality, including overseas academies", () => {
    for (const country of Object.keys(nations)) assert.equal(calendar(country, 16)?.cup, "world", country);
    for (const [country, cup, first, interval] of [
      ["Germany", "euro", 18, 4], ["Brazil", "copa", 18, 4], ["Nigeria", "africa", 17, 2],
      ["Canada", "gold", 17, 2], ["Japan", "asia", 17, 4], ["New Zealand", "oceania", 18, 4],
    ] as const) {
      for (let age = 16; age <= 40; age++) {
        const expected = age % 4 === 0 ? "world" : (age - first) % interval === 0 ? cup : undefined;
        assert.equal(calendar(country, age)?.cup, expected);
      }
    }
  });

  it("simulates reproducible group and knockout results and reserves medals for squad members", () => {
    for (const [country, age, size] of [["Germany", 24, 32], ["Brazil", 26, 8], ["France", 26, 16],
      ["Morocco", 23, 16], ["Japan", 25, 16], ["USA", 23, 8], ["New Zealand", 26, 4]] as const) {
      let won = false;
      for (let seed = 1; seed <= 300 && !won; seed++) {
        const player = { ...setup, country, seed };
        const result = tournament(player, age, 92, true)!;
        assert.deepEqual(result, tournament(player, age, 92, true));
        assert.ok(result.apps <= result.games.length);
        assert.ok(result.goals + result.assists <= result.games.reduce((n,g) => n + g.gf, 0));
        if (!result.won) continue;
        won = true;
        assert.equal(result.winner, nationalCodes[country]);
        assert.equal(new Set(result.games.slice(0,3).map(g => g.opponent)).size, 3);
        assert.deepEqual(result.games.slice(3).map(g => g.round), [32,16,8,4,2].filter(n => n <= size));
        assert.ok(result.games.slice(3).every(g => g.gf > g.ga || g.pens));
        const omitted = tournament(player, age, 92, false)!;
        assert.equal(omitted.apps, 0);
        assert.equal(omitted.won, false);
      }
      assert.ok(won, country);
    }
    const missed = tournament({ ...setup, country: "Luxembourg" }, 20, 90, true)!;
    assert.equal(missed.games.length, 0);
    assert.equal(missed.won, false);
  });

  it("keeps international titles and caps out of club totals on resume", () => {
    const start = newCareer(data, { ...setup, seed: 11, number: 10 });
    delete start.youth;
    Object.assign(start, { age: 24, club: 134, league: "BL1", initialOvr: 90, potential: 93,
      dynamicPotential: 93, until: 30, signed: 21, decision: { kind: "continue", options: [{ kind: "stay" }] } });
    const state = choose(data, start, 0);
    const year = seasons(state)[0]!;
    const cup = year.tournament!;
    assert.equal(cup.year, 2034);
    assert.ok(cup.won);
    const regular = internationalSeason(data, state.setup, year)!;
    for (const key of ["apps", "goals", "assists", "cleanSheets"] as const)
      assert.equal(year.international![key], regular[key] + cup[key]);
    const after = summary(reconcile(data, JSON.parse(JSON.stringify(state))));
    assert.equal(after.titles.filter(t => t.nation === "Brazil").length, 1);
    assert.equal(after.titles.at(-1)?.league, "world");
    assert.equal(after.clubs[0]!.titles, after.titles.length - 1);
    assert.equal(after.apps, year.apps);
    assert.equal(seasonTitles({ ...year, tournament: undefined }).length, after.titles.length - 1);
  });
});
