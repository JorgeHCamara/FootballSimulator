import assert from "node:assert/strict";
import { after, before, describe, it, mock } from "node:test";
import { getCupBySlug } from "../config/cups.ts";
import { getLeagueByCode } from "../config/leagues.ts";
import { runMonteCarlo } from "../engine/montecarlo.ts";
import { publishedSchedule } from "./fixtureRegistry.ts";
import type { EspnEvent } from "./espn.ts";
import { loadEspnCupDraw, reviewLeagueSeason } from "../../scripts/seasons/review.ts";
import { earlyRollover, seasonOver } from "./leagueData.ts";
import { scenarioSimulation } from "./scenario.ts";
import { UNSCHEDULED_ID_BASE, unscheduledGames } from "./unscheduled.ts";

/*
 * Brazil 2027 (issue #177), on recorded ESPN-shaped boards: the Brasileirão from its first rounds once 2026 is over,
 * the Copa do Brasil once its 2027 first round is drawn, and 2026's final state while nothing of 2027 is out.
 */

const DAY = 86_400_000;
const CLUBS = Array.from({ length: 20 }, (_, i) => 1001 + i);

/** An ESPN game: `played` with a 1–0 home win, else scheduled. */
function event(id: number, date: string, home: number, away: number, year: number, played: boolean, slug?: string): EspnEvent {
  const side = (homeAway: "home" | "away", team: number, score: string) => ({
    homeAway,
    team: { id: String(team), displayName: `Club ${team}`, shortDisplayName: `C${team}`, abbreviation: `C${team % 100}` },
    ...(played ? { score } : {}),
  });
  return {
    id: String(id),
    date,
    season: { year, ...(slug ? { slug } : {}) },
    status: { type: { name: played ? "STATUS_FULL_TIME" : "STATUS_SCHEDULED", state: played ? "post" : "pre", completed: played } },
    competitions: [{ competitors: [side("home", home, "1"), side("away", away, "0")] }],
  } as EspnEvent;
}

/** A double round robin of CLUBS by the circle method, round by round from `start`, a week apart. */
function roundRobin(year: number, start: string, rounds: number, played: (round: number) => boolean, idBase: number): EspnEvent[] {
  const n = CLUBS.length;
  const out: EspnEvent[] = [];
  for (let r = 0; r < rounds; r++) {
    const half = r % (n - 1);
    const order = [CLUBS[0]!, ...CLUBS.slice(1).map((_, i) => CLUBS[1 + ((i + half) % (n - 1))]!)];
    for (let k = 0; k < n / 2; k++) {
      const [a, b] = [order[k]!, order[n - 1 - k]!];
      const [home, away] = r < n - 1 ? [a, b] : [b, a];
      out.push(event(idBase + r * 100 + k, new Date(Date.parse(start) + r * 7 * DAY).toISOString(), home, away, year, played(r)));
    }
  }
  return out;
}

const realFetch = globalThis.fetch;
/** The boards ESPN answers with, by competition slug and year. */
let boards: Record<string, Record<number, EspnEvent[]>> = {};
before(() => {
  globalThis.fetch = (async (url: string) => {
    const [, slug, year] = /soccer\/([^/]+)\/scoreboard\?dates=(\d+)/.exec(String(url)) ?? [];
    const events = boards[slug!]?.[Number(year)] ?? [];
    const calendarYear = { season: { year: Number(year) }, calendar: [] };
    return new Response(JSON.stringify({ events, leagues: [calendarYear] }));
  }) as typeof fetch;
  // 20 January 2027: the Brasileirão starts on the 27th, the Copa do Brasil's first round on the 6th.
  mock.timers.enable({ apis: ["Date"], now: Date.parse("2027-01-20T12:00:00Z") });
});
after(() => {
  globalThis.fetch = realFetch;
  mock.timers.reset();
});

const bsa = getLeagueByCode("BSA")!;
// 2026 is already published. Only the new year's draw uses synthetic IDs.
const season2026 = (lastPlayed = true) => [...publishedSchedule("BSA:espn:2026")!.byId.values()].map(g =>
  event(g.id, g.date + "T22:00:00Z", g.homeId, g.awayId, 2026, g.matchday < 38 || lastPlayed));

describe("the Brasileirão 2027 from its first rounds (issue #177)", () => {
  it("rounds 1–4 published, 2026 over: 2027 with 0 played and every game of its season simulated", async () => {
    boards = { "bra.1": { 2026: season2026(), 2027: roundRobin(2027, "2027-01-27T22:00:00Z", 4, () => false, 700_000) } };
    const data = (await reviewLeagueSeason(bsa))!;
    assert.equal(data.season, "2027");
    assert.equal(data.fixtures.length, 40);
    assert.equal(data.fixtures.filter((f) => f.result).length, 0, "preseason: 0 played");
    // The 340 games 2027 still owes stand in for the unpublished ones, after its 4th round, never before.
    assert.equal(data.unscheduled!.length, 340);
    assert.ok(data.unscheduled!.every((f) => f.id >= UNSCHEDULED_ID_BASE && f.matchday > 4 && !f.result));
    const pairs = new Set([...data.fixtures, ...data.unscheduled!].map((f) => `${f.homeId}-${f.awayId}`));
    assert.equal(pairs.size, 380, "each club at home to every other once");
    // Preseason chances: the simulation plays all 38 rounds (each club 38 games), from the 2026 priors.
    const simulation = scenarioSimulation(bsa, data, {})!;
    assert.equal(simulation.input.fixtures.length, 380);
    assert.equal(simulation.rows.every((r) => r.played === 0), true);
    const result = runMonteCarlo({ ...simulation.input, iterations: 200, seed: 1 });
    const points = Object.values(result.averagePoints).reduce((a, b) => a + b, 0);
    assert.ok(points > 380 * 2.4 && points < 380 * 3, `${points} points over 380 games`);
  });

  it("2026 not over yet (its last round to play): 2026 stays", async () => {
    boards = { "bra.1": { 2026: season2026(false), 2027: roundRobin(2027, "2027-01-27T22:00:00Z", 4, () => false, 700_000) } };
    const data = (await reviewLeagueSeason(bsa))!;
    assert.equal(data.season, "2026");
    assert.equal(data.unscheduled, undefined);
  });

  it("nothing of 2027 published: 2026's final state, no error", async () => {
    boards = { "bra.1": { 2026: season2026() } };
    const data = (await reviewLeagueSeason(bsa))!;
    assert.equal(data.season, "2026");
    assert.equal(data.fixtures.length, 380);
    assert.equal(seasonOver(bsa, data), true);
  });

  it("only a calendar year's single double round robin rolls over early; split seasons, groups and stages keep the half rule", () => {
    const round1 = roundRobin(2027, "2027-01-27T22:00:00Z", 1, () => false, 1).map((e, i) => ({ id: i, matchday: 1, utcDate: e.date, homeId: 1, awayId: 2, result: null }));
    assert.equal(earlyRollover(bsa, 2027, 2027, round1), true);
    assert.equal(earlyRollover(bsa, 2026, 2027, round1), false, "only this year's season");
    assert.equal(earlyRollover(bsa, 2027, 2027, round1.slice(0, 5)), false, "its first round in full");
    for (const code of ["PL", "MLS", "ARG", "ECU", "COL"] as const) assert.equal(earlyRollover(getLeagueByCode(code)!, 2027, 2027, round1), false, code);
  });

  it("the games a double round robin owes: none for another format or a complete season", () => {
    const full = roundRobin(2026, "2026-01-28T22:00:00Z", 38, () => true, 1).map((e, i) => ({ id: i, matchday: 1, utcDate: e.date, homeId: Number(e.competitions[0]!.competitors[0]!.team.id), awayId: Number(e.competitions[0]!.competitors[1]!.team.id), result: null }));
    assert.deepEqual(unscheduledGames(full, 38), []);
    assert.deepEqual(unscheduledGames(full.slice(0, 10), 19), [], "a single round robin isn't completed");
  });
});

describe("the Copa do Brasil 2027 (issue #177)", () => {
  const cdb = getCupBySlug("copa-do-brasil")!;
  const firstRound = (year: number, ties: number) =>
    Array.from({ length: ties }, (_, i) => event(800_000 + i, `${year}-01-07T22:00:00Z`, 2001 + 2 * i, 2002 + 2 * i, year, false, "first-round"));
  const final2026 = [event(790_000, "2026-12-06T21:00:00Z", 2001, 2002, 2026, true, "final")];

  it("its 2027 first round drawn: the 2027 draw", async () => {
    boards = { "bra.copa_do_brazil": { 2026: [...firstRound(2026, 14), ...final2026], 2027: firstRound(2027, 14) } };
    const draw = await loadEspnCupDraw(cdb);
    assert.equal(draw.year, 2027);
    assert.equal(draw.real.filter((t) => t.round === "firstRound").length, 14);
    assert.ok(draw.real.every((t) => t.legs.every((f) => !f.result)));
  });

  it("before the 2027 draw: 2026's final state, no error", async () => {
    boards = { "bra.copa_do_brazil": { 2026: [...firstRound(2026, 14), ...final2026] } };
    const draw = await loadEspnCupDraw(cdb);
    assert.equal(draw.year, 2026);
    assert.equal(draw.real.find((t) => t.round === "final")!.legs[0]!.result!.home, 1);
  });

  it("each season's own format: 2026's rounds, and 2027 with the latest until its regulations are in", async () => {
    const { cupForSeason } = await import("../config/cups.ts");
    assert.equal(cupForSeason(cdb, 2026).rounds.length, 9);
    assert.equal(cupForSeason(cdb, 2027).rounds, cdb.rounds);
    assert.equal(cdb.nextSeason?.start, "2027-01-06");
  });
});
