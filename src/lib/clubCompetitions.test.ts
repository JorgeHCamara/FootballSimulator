import "./asyncLocalStorageShim.ts";
import assert from "node:assert/strict";
import { describe, it, mock } from "node:test";
import { getCupBySlug } from "../config/cups.ts";
import { getLeagueBySlug } from "../config/leagues.ts";
import type { RealCupTie } from "../engine/cup.ts";
import type { Fixture, Team } from "../engine/types.ts";
import { awaitsFixedTie, byKickoff, continentalGames, cupGames, keptCopyBehind, otherCompetitions, sharesEspnIds } from "./clubCompetitions.ts";
import { loadEspnCupDraw } from "./cupData.ts";
import type { EspnEvent } from "./espn.ts";
import { sampleLeague } from "./sampleLeague.ts";

// The FIFA Intercontinental Cup 2026 as ESPN has it on 10 December (#269): the play-off and the second round played,
// the Challenger Cup (ESPN's "playoff") between Palmeiras and Mamelodi Sundowns on the 12th, the final PSG against
// "TBD Away" (a game the parser leaves out of the draw: no known opponent).
const icc = getCupBySlug("fifa-intercontinental-cup")!;
const [AL_AHLI, AUCKLAND, SUNDOWNS, PALMEIRAS, TOLUCA, PSG] = [8346, 22344, 7084, 2029, 223, 160];
const team = (id: number, name: string, crest?: string): Team => ({ id, name, shortName: name, tla: name.slice(0, 3).toUpperCase(), ...(crest ? { crest } : {}) });
const game = (id: number, utcDate: string, homeId: number, awayId: number, result: Fixture["result"] = null): Fixture => ({ id, matchday: 1, utcDate, homeId, awayId, result });
const real: RealCupTie[] = [
  { round: "firstRound", homeId: AL_AHLI, awayId: AUCKLAND, legs: [game(1, "2026-12-03T15:00Z", AL_AHLI, AUCKLAND, { home: 2, away: 0 })] },
  { round: "secondRound", homeId: SUNDOWNS, awayId: AL_AHLI, legs: [game(2, "2026-12-06T15:00Z", SUNDOWNS, AL_AHLI, { home: 1, away: 0 })] },
  { round: "secondRound", homeId: PALMEIRAS, awayId: TOLUCA, legs: [game(3, "2026-12-07T15:00Z", PALMEIRAS, TOLUCA, { home: 2, away: 1 })] },
  { round: "thirdRound", homeId: PALMEIRAS, awayId: SUNDOWNS, legs: [game(4, "2026-12-12T17:00:00Z", PALMEIRAS, SUNDOWNS)] },
];
const draw = {
  year: 2026,
  real,
  teams: [team(AL_AHLI, "Al Ahli"), team(AUCKLAND, "Auckland FC"), team(SUNDOWNS, "M Sundowns", "https://a.espncdn.com/i/teamlogos/soccer/500/7084.png"), team(PALMEIRAS, "Palmeiras"), team(TOLUCA, "Toluca"), team(PSG, "PSG")],
  venues: { 4: "Jassim bin Hamad Stadium" },
};
const NOW = Date.parse("2026-12-10T12:00:00Z");

describe("a club's games in the other competitions (#269)", () => {
  it("Palmeiras: the Challenger Cup against Mamelodi Sundowns, on 12 December at Jassim bin Hamad Stadium", () => {
    const games = cupGames(PALMEIRAS, icc, draw, NOW);
    assert.equal(games.length, 1);
    const [g] = games;
    assert.equal(g!.code, "ICC");
    assert.equal(g!.name, "FIFA Intercontinental Cup");
    assert.equal(g!.kind, "fifa");
    assert.deepEqual(g!.stage, { tie: "challengerCup" });
    assert.equal(g!.fixture.utcDate, "2026-12-12T17:00:00Z");
    assert.equal(g!.home, true);
    assert.equal(g!.neutral, true);
    assert.equal(g!.venue, "Jassim bin Hamad Stadium");
    // Mamelodi Sundowns keeps its badge, as on the cup's page.
    assert.equal(g!.opponent.id, SUNDOWNS);
    assert.ok(g!.opponent.crest);
    // Sundowns' own (no club page here) is the same game, the other way round.
    assert.equal(cupGames(SUNDOWNS, icc, draw, NOW)[0]?.home, false);
  });

  it("only real games still to play, with both clubs known: no simulated draw, no TBD side, nothing played", () => {
    assert.deepEqual(cupGames(PSG, icc, draw, NOW), [], "PSG's final waits for the Challenger Cup");
    assert.deepEqual(cupGames(TOLUCA, icc, draw, NOW), [], "out, nothing left");
    // Once the Challenger Cup has kicked off (three hours on) or has its result, it's gone.
    assert.deepEqual(cupGames(PALMEIRAS, icc, draw, Date.parse("2026-12-12T20:30:00Z")), []);
    const played = { ...draw, real: real.map((t) => (t.round === "thirdRound" ? { ...t, legs: [{ ...t.legs[0]!, result: { home: 1, away: 0 } }] } : t)) };
    assert.deepEqual(cupGames(PALMEIRAS, icc, played, NOW), []);
    // An opponent the draw doesn't name: left out rather than shown as "TBD".
    assert.deepEqual(cupGames(PALMEIRAS, icc, { ...draw, teams: draw.teams.filter((t) => t.id !== SUNDOWNS) }, NOW), []);
    // The final once both sides are known: its round, at the round's own ground (no venue from the feed yet).
    const final = { ...draw, real: [...real, { round: "final" as const, homeId: PSG, awayId: PALMEIRAS, legs: [game(5, "2026-12-17T17:00Z", PSG, PALMEIRAS)] }] };
    assert.deepEqual(
      cupGames(PSG, icc, final, NOW).map((g) => [g.stage, g.venue, g.opponent.id]),
      [[{ round: "final" }, "Ahmad bin Ali Stadium", PALMEIRAS]],
    );
  });

  it("a continental competition: its league phase by matchday, its knockout games by competition alone", () => {
    const ucl = getLeagueBySlug("champions-league")!;
    const teams = [team(1, "Arsenal"), team(2, "Inter"), team(3, "Ajax")];
    const games = continentalGames(1, ucl, { teams, fixtures: [{ ...game(10, "2027-01-20T20:00Z", 1, 2), matchday: 7 }, game(11, "2026-10-01T20:00Z", 1, 3, { home: 1, away: 1 })], postseason: [game(12, "2027-02-17T20:00Z", 3, 1)], venues: { 10: "Emirates Stadium" } }, NOW);
    assert.deepEqual(
      games.map((g) => [g.code, g.fixture.id, g.home, g.stage, g.venue]),
      [
        ["UCL", 10, true, { matchday: 7 }, "Emirates Stadium"],
        ["UCL", 12, false, undefined, undefined],
      ],
    );
    assert.equal(games[0]!.kind, "continental");
  });

  it("reads only the competitions a club could be in: its country's cups, its continent's, FIFA's", () => {
    const names = (slug: string) => {
      const { cups, continental } = otherCompetitions(getLeagueBySlug(slug)!);
      return [cups.map((c) => c.code), continental.map((c) => c.code)];
    };
    assert.deepEqual(names("brasileirao"), [["CDB", "ICC"], ["LIB", "SUD"]]);
    assert.deepEqual(names("premier-league"), [["FAC", "EFC", "ICC"], ["UCL", "UEL", "UECL"]]);
    assert.deepEqual(names("liga-mx"), [["ICC"], []]);
  });

  it("matches by id only when the league numbers its clubs as ESPN does", () => {
    assert.equal(sharesEspnIds({ source: "live", provider: "espn" }), "espn");
    assert.equal(sharesEspnIds({ source: "live", provider: "football-data" }), undefined, "football-data.org's ids aren't ESPN's");
    assert.equal(sharesEspnIds({ source: "live", provider: "first-party" }), undefined);
    assert.equal(sharesEspnIds({ source: "sample" }), "sample");
  });

  it("every competition's games, soonest first, the league's first at the same kick-off; none at all, the empty state", () => {
    const league = [{ utcDate: "2026-12-13T19:00Z", id: "BSA 38" }, { utcDate: "2026-12-06T19:00Z", id: "BSA 37" }];
    const cup = [{ utcDate: "2026-12-12T17:00Z", id: "ICC" }, { utcDate: "2026-12-13T19:00Z", id: "CDB" }];
    assert.deepEqual(byKickoff(league, cup).map((g) => g.id), ["BSA 37", "ICC", "BSA 38", "CDB"]);
    assert.deepEqual(byKickoff([], []), []);
  });

  it("the sample data agrees with itself: Palmeiras's id in the sample Brasileirão, its league's games league-only", () => {
    const bsa = getLeagueBySlug("brasileirao")!;
    const { teams, fixtures } = sampleLeague(bsa);
    assert.equal(teams.filter((t) => t.id === PALMEIRAS).length, 1);
    // The league-only list the planner reads: the Brasileirão's games, none of the cup's.
    assert.ok(fixtures.some((f) => f.homeId === PALMEIRAS || f.awayId === PALMEIRAS));
    assert.ok(fixtures.every((f) => f.id < 900_000));
  });
});

describe("clubOtherGames: the club page's loader (#269)", () => {
  it("with the sample data, Palmeiras gets the Intercontinental Cup's Challenger Cup and no other cup's games", async () => {
    process.env.FOOTSIMU_SAMPLE_DATA = "1";
    try {
      const { clubOtherGames } = await import("./clubPage.ts");
      const bsa = getLeagueBySlug("brasileirao")!;
      const data = { ...sampleLeague(bsa), season: "2026", seasonKey: "BSA:sample", source: "sample" as const };
      const games = await clubOtherGames(bsa, data, { id: PALMEIRAS });
      assert.deepEqual(games.map((g) => [g.code, g.stage, g.opponent.id]), [["ICC", { tie: "challengerCup" }, SUNDOWNS]]);
      // Another sample club (numbered 1, 2, 3... like every sample cup's): nothing, not a made-up cup's game.
      assert.deepEqual(await clubOtherGames(bsa, data, { id: data.teams.find((t) => t.id !== PALMEIRAS)!.id }), []);
      // A league read from football-data.org: no match by id at all.
      assert.deepEqual(await clubOtherGames(bsa, { ...data, source: "live", provider: "football-data" }, { id: PALMEIRAS }), []);
    } finally {
      delete process.env.FOOTSIMU_SAMPLE_DATA;
    }
  });

  it("says in the cache-reads line what it checked: skipped, or each competition read, missed or filled (#275)", async () => {
    const { clubOtherGames } = await import("./clubPage.ts");
    const { readsEntry, readsSoFar, withRequestScope } = await import("./requestScope.ts");
    const bsa = getLeagueBySlug("brasileirao")!;
    const sample = { ...sampleLeague(bsa), season: "2026", seasonKey: "BSA:sample", source: "sample" as const };
    const line = (data: Parameters<typeof clubOtherGames>[1]) =>
      withRequestScope(async () => {
        const games = await clubOtherGames(bsa, data, { id: PALMEIRAS }, NOW);
        return { games, ...(readsEntry("club", readsSoFar()) as ReturnType<typeof readsEntry> & { other?: string }) };
      });
    // A league whose clubs aren't numbered as ESPN numbers them: nothing read, and the line says so (not "no games").
    const skipped = await line({ ...sample, source: "live", provider: "football-data" });
    assert.equal(skipped.other, "skipped:football-data:live");
    assert.equal(skipped.reads, 0);
    // The sample data: the Intercontinental Cup read, with Palmeiras's game in it.
    process.env.FOOTSIMU_SAMPLE_DATA = "1";
    try {
      assert.equal((await line(sample)).other, "hit=ICC(1)");
    } finally {
      delete process.env.FOOTSIMU_SAMPLE_DATA;
    }

    // Live ESPN data, nothing in the data cache (outside Next every read is a cache-only miss). ESPN answers with the
    // Intercontinental Cup's board as it was on 10 December; any other board it's asked for is counted, and must not be.
    const { cups, continental } = otherCompetitions(bsa);
    const asked: string[] = [];
    const realFetch = globalThis.fetch;
    let espnDown = false;
    globalThis.fetch = (async (url: string | URL) => {
      const slug = /soccer\/([^/]+)\/scoreboard/.exec(String(url))?.[1] ?? String(url);
      asked.push(slug);
      if (espnDown) return new Response("down", { status: 503 });
      const events = slug === "fifa.intercontinental_cup" ? [ICC_FIRST, ICC_AAP, ICC_DERBY, ICC_CHALLENGER, ICC_FINAL] : [];
      return new Response(JSON.stringify({ events, leagues: [{ season: { year: 2026 }, calendar: [] }] }));
    }) as typeof fetch;
    mock.timers.enable({ apis: ["Date"], now: NOW });
    try {
      const live = { ...sample, source: "live" as const, provider: "espn" as const };
      // The fixed-tie cup is read and kept once (its board alone); every other cup and continental board stays
      // cache-only (missed, nothing fetched), and the page comes back sooner for them.
      const filled = await line(live);
      assert.deepEqual([...new Set(asked)], ["fifa.intercontinental_cup"]);
      const rest = [...cups.filter((c) => c.code !== "ICC"), ...continental].map((c) => c.code).sort();
      assert.equal(filled.other, `fill=ICC(1);miss=${rest.join("+")}`);
      assert.match(filled.top, /club-retry=1/);
      assert.deepEqual(
        filled.games.map((g) => [g.code, g.stage, g.fixture.id, g.fixture.utcDate, g.opponent.name, g.venue]),
        [["ICC", { tie: "challengerCup" }, 401931575, "2026-12-12T17:00Z", "Mamelodi Sundowns", "Jassim bin Hamad Stadium"]],
      );
      // ESPN down: the fill fails, nothing else is fetched, and the page comes back sooner.
      asked.length = 0;
      espnDown = true;
      const down = await line(live);
      assert.deepEqual([...new Set(asked)], ["fifa.intercontinental_cup"]);
      assert.deepEqual(down.games, []);
      assert.equal(down.other, `miss=${rest.join("+")};fail=ICC`);
      assert.match(down.top, /club-retry=1/);
    } finally {
      globalThis.fetch = realFetch;
      mock.timers.reset();
    }
  });
});

// #273: the Intercontinental Cup exactly as ESPN's board lists it on 10 December 2026 (ids, kick-offs, scores and
// grounds as read that day): the Challenger Cup ("playoff", 401931575) is a fixed tie whose clubs come from earlier
// rounds' results (the Derby of the Americas' winner v the AAP Cup's), and the final (401931554) is PSG v "TBD Away".
type Side = [id: string, name: string, score: string];
const espnEvent = (id: string, date: string, slug: string, state: "pre" | "post", home: Side, away: Side, venue: string): EspnEvent => ({
  id,
  date,
  season: { year: 2026, slug },
  status: { type: { name: state === "post" ? "STATUS_FULL_TIME" : "STATUS_SCHEDULED", state, completed: state === "post" } },
  competitions: [
    {
      competitors: [home, away].map(([teamId, name, score], i) => ({
        homeAway: i === 0 ? ("home" as const) : ("away" as const),
        score,
        team: { id: teamId, displayName: name, shortDisplayName: name, logo: `https://a.espncdn.com/i/teamlogos/soccer/500/${teamId}.png` },
      })),
      venue: { fullName: venue },
    },
  ],
} as EspnEvent);
const ICC_FIRST = espnEvent("401909659", "2026-08-26T18:00Z", "first-round", "post", ["8346", "Al Ahli", "1"], ["22344", "Auckland FC", "0"], "King Abdullah Sports City");
const ICC_AAP = espnEvent("401913270", "2026-09-19T13:00Z", "second-round", "post", ["7084", "Mamelodi Sundowns", "2"], ["8346", "Al Ahli", "1"], "Loftus Versfeld Stadium");
const ICC_DERBY = espnEvent("401931552", "2026-12-09T17:00Z", "second-round", "post", ["2029", "Palmeiras", "2"], ["223", "Toluca", "1"], "Jassim Bin Hamad Stadium");
const ICC_CHALLENGER = espnEvent("401931575", "2026-12-12T17:00Z", "playoff", "pre", ["2029", "Palmeiras", "0"], ["7084", "Mamelodi Sundowns", "0"], "Jassim Bin Hamad Stadium");
const ICC_FINAL = espnEvent("401931554", "2026-12-16T16:00Z", "final", "pre", ["160", "Paris Saint-Germain", "0"], ["131554", "TBD Away", "0"], "Ahmad bin Ali Stadium");
/** The same game before the feed names its clubs: both sides "TBD". */
const tbd = (event: EspnEvent): EspnEvent => ({
  ...event,
  competitions: [{ ...event.competitions[0]!, competitors: event.competitions[0]!.competitors.map((c, i) => ({ ...c, team: { id: String(131000 + i), displayName: i ? "TBD Away" : "TBD Home" } })) }],
});

/** The draw loadEspnCupDraw keeps for these games, read through a stubbed ESPN board, as getCupDraw returns it. */
async function keptDraw(events: EspnEvent[]) {
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async () => new Response(JSON.stringify({ events, leagues: [{ season: { year: 2026 }, calendar: [] }] }))) as typeof fetch;
  try {
    const { year, real, teams, venues, open } = await loadEspnCupDraw(icc, { cache: "no-store" });
    return { year, real, teams, ...(venues ? { venues } : {}), ...(open ? { open } : {}) };
  } finally {
    globalThis.fetch = realFetch;
  }
}

describe("the Intercontinental Cup as ESPN lists it (#273)", () => {
  const show = (games: ReturnType<typeof cupGames>) =>
    games.map((g) => [g.code, g.name, g.stage, g.fixture.id, g.fixture.utcDate, g.opponent.name, Boolean(g.opponent.crest), g.venue, g.neutral, g.home]);
  const CHALLENGER_CUP = ["ICC", "FIFA Intercontinental Cup", { tie: "challengerCup" }, 401931575, "2026-12-12T17:00Z", "Mamelodi Sundowns", true, "Jassim bin Hamad Stadium", true, true];

  it("Palmeiras: the Challenger Cup against Mamelodi Sundowns, 12 December 17:00 UTC; PSG nothing until the final's opponent is known", async () => {
    const draw = await keptDraw([ICC_FIRST, ICC_AAP, ICC_DERBY, ICC_CHALLENGER, ICC_FINAL]);
    assert.deepEqual(show(cupGames(PALMEIRAS, icc, draw, NOW)), [CHALLENGER_CUP]);
    assert.deepEqual(cupGames(SUNDOWNS, icc, draw, NOW).map((g) => [g.fixture.id, g.opponent.name, g.home]), [[401931575, "Palmeiras", false]]);
    assert.deepEqual(cupGames(PSG, icc, draw, NOW), []);
    assert.deepEqual(cupGames(TOLUCA, icc, draw, NOW), []);
    assert.equal(awaitsFixedTie(PALMEIRAS, icc, draw), false);
    assert.equal(awaitsFixedTie(PSG, icc, draw), false);
  });

  it("a Challenger Cup the feed still lists as TBD v TBD counts once the Derby and the AAP Cup have decided its clubs", async () => {
    const draw = await keptDraw([ICC_FIRST, ICC_AAP, ICC_DERBY, tbd(ICC_CHALLENGER), ICC_FINAL]);
    assert.ok(!draw.real.some((t) => t.round === "thirdRound"), "the parser lists no game without both clubs");
    assert.deepEqual(draw.open?.thirdRound, [{ id: 401931575, utcDate: "2026-12-12T17:00Z", clubs: [] }]);
    assert.deepEqual(show(cupGames(PALMEIRAS, icc, draw, NOW)), [CHALLENGER_CUP]);
    assert.deepEqual(cupGames(PSG, icc, draw, NOW), []);
  });

  it("no side decided by a game not yet played: before the Derby, Palmeiras has the Derby alone, no simulated Challenger Cup", async () => {
    const derbyToCome = espnEvent("401931552", "2026-12-09T17:00Z", "second-round", "pre", ["2029", "Palmeiras", "0"], ["223", "Toluca", "0"], "Jassim Bin Hamad Stadium");
    const draw = await keptDraw([ICC_FIRST, ICC_AAP, derbyToCome, tbd(ICC_CHALLENGER), ICC_FINAL]);
    const before = Date.parse("2026-12-08T12:00:00Z");
    assert.deepEqual(cupGames(PALMEIRAS, icc, draw, before).map((g) => [g.fixture.id, g.opponent.name]), [[401931552, "Toluca"]]);
    assert.deepEqual(cupGames(SUNDOWNS, icc, draw, before), []);
    assert.equal(awaitsFixedTie(SUNDOWNS, icc, draw), false);
  });

  it("once the Challenger Cup is played, PSG's final against its winner, on the feed's date at Ahmad bin Ali Stadium", async () => {
    const played = espnEvent("401931575", "2026-12-12T17:00Z", "playoff", "post", ["2029", "Palmeiras", "2"], ["7084", "Mamelodi Sundowns", "1"], "Jassim Bin Hamad Stadium");
    const draw = await keptDraw([ICC_FIRST, ICC_AAP, ICC_DERBY, played, ICC_FINAL]);
    const after = Date.parse("2026-12-13T12:00:00Z");
    assert.deepEqual(
      cupGames(PSG, icc, draw, after).map((g) => [g.stage, g.fixture.id, g.fixture.utcDate, g.opponent.name, g.venue, g.home]),
      [[{ round: "final" }, 401931554, "2026-12-16T16:00Z", "Palmeiras", "Ahmad bin Ali Stadium", true]],
    );
    assert.deepEqual(cupGames(PALMEIRAS, icc, draw, after).map((g) => [g.fixture.id, g.opponent.name, g.home]), [[401931554, "Paris Saint-Germain", false]]);
    assert.deepEqual(cupGames(SUNDOWNS, icc, draw, after), []);
  });

  it("a draw kept before the feed's TBD games were read: a decided tie it can't place sends the page back sooner", async () => {
    const { open: _, ...old } = await keptDraw([ICC_FIRST, ICC_AAP, ICC_DERBY, tbd(ICC_CHALLENGER), ICC_FINAL]);
    assert.deepEqual(cupGames(PALMEIRAS, icc, old, NOW), []);
    assert.equal(awaitsFixedTie(PALMEIRAS, icc, old), true);
    assert.equal(awaitsFixedTie(SUNDOWNS, icc, old), true);
    assert.equal(awaitsFixedTie(PSG, icc, old), false);
  });
});

// #275: uat on 10 December 2026, 22:26 UTC. Palmeiras's pages kept the Intercontinental Cup's draw from before the
// Derby of the Americas (read cache-only, a stale entry is served as it is: its refresh is refused), and showed no game.
describe("a kept draw behind the clock (#275)", () => {
  const UAT = Date.parse("2026-12-10T22:26:52Z");
  const derbyToCome = espnEvent("401931552", "2026-12-09T17:00Z", "second-round", "pre", ["2029", "Palmeiras", "0"], ["223", "Toluca", "0"], "Jassim Bin Hamad Stadium");
  const legs = (draw: { real: readonly RealCupTie[] }) => draw.real.flatMap((t) => t.legs);

  it("the draw kept before the Derby: no game for Palmeiras and nothing for #273's retry, but its own game is over without a result", async () => {
    const stale = await keptDraw([ICC_FIRST, ICC_AAP, derbyToCome, tbd(ICC_CHALLENGER), ICC_FINAL]);
    assert.deepEqual(cupGames(PALMEIRAS, icc, stale, UAT), []);
    // The Challenger Cup's home side waits for a result the kept draw doesn't have: no tie to place, so no retry.
    assert.equal(awaitsFixedTie(PALMEIRAS, icc, stale), false);
    assert.equal(keptCopyBehind(PALMEIRAS, legs(stale), UAT), true);
    assert.equal(keptCopyBehind(TOLUCA, legs(stale), UAT), true);
    // Clubs whose own games in it are all played or still to come: nothing says the copy is behind for them.
    assert.equal(keptCopyBehind(SUNDOWNS, legs(stale), UAT), false);
    assert.equal(keptCopyBehind(PSG, legs(stale), UAT), false);
  });

  it("the draw as ESPN has it now: up to date, the Challenger Cup on Palmeiras's page", async () => {
    const fresh = await keptDraw([ICC_FIRST, ICC_AAP, ICC_DERBY, ICC_CHALLENGER, ICC_FINAL]);
    assert.equal(keptCopyBehind(PALMEIRAS, legs(fresh), UAT), false);
    assert.deepEqual(cupGames(PALMEIRAS, icc, fresh, UAT).map((g) => [g.stage, g.fixture.id, g.opponent.name, g.venue]), [
      [{ tie: "challengerCup" }, 401931575, "Mamelodi Sundowns", "Jassim bin Hamad Stadium"],
    ]);
  });

  it("only a game over by the clock (three hours after kick-off) and of the last two days", () => {
    const derby = [game(401931552, "2026-12-09T17:00Z", PALMEIRAS, TOLUCA)];
    assert.equal(keptCopyBehind(PALMEIRAS, derby, Date.parse("2026-12-09T19:30:00Z")), false, "still under way, or just over");
    assert.equal(keptCopyBehind(PALMEIRAS, derby, Date.parse("2026-12-09T20:30:00Z")), true);
    assert.equal(keptCopyBehind(PALMEIRAS, derby, Date.parse("2026-12-11T16:00:00Z")), true);
    assert.equal(keptCopyBehind(PALMEIRAS, derby, Date.parse("2026-12-11T18:00:00Z")), false, "a game postponed for good stops counting after two days");
    assert.equal(keptCopyBehind(PALMEIRAS, [game(401931552, "2026-12-09T17:00Z", PALMEIRAS, TOLUCA, { home: 2, away: 1 })], UAT), false);
  });

  it("clubOtherGames: a draw behind the clock is marked, read on the next render as the cup's page reads it, then cleared", async () => {
    const { clubOtherGames } = await import("./clubPage.ts");
    const { readsEntry, readsSoFar, withRequestScope } = await import("./requestScope.ts");
    const bsa = getLeagueBySlug("brasileirao")!;
    const live = { ...sampleLeague(bsa), season: "2026", seasonKey: "BSA:sample", source: "live" as const, provider: "espn" as const };
    const line = () =>
      withRequestScope(async () => {
        const games = await clubOtherGames(bsa, live, { id: PALMEIRAS }, UAT);
        return { games, ...(readsEntry("club", readsSoFar()) as ReturnType<typeof readsEntry> & { other?: string }) };
      });
    const { cups, continental } = otherCompetitions(bsa);
    const rest = [...cups.filter((c) => c.code !== "ICC"), ...continental].map((c) => c.code).sort().join("+");
    // ESPN's board: first as kept before the Derby (what uat's club pages read), then as it is now.
    let board = [ICC_FIRST, ICC_AAP, derbyToCome, tbd(ICC_CHALLENGER), ICC_FINAL];
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (url: string | URL) => {
      const slug = /soccer\/([^/]+)\/scoreboard/.exec(String(url))?.[1];
      const events = slug === "fifa.intercontinental_cup" ? board : [];
      return new Response(JSON.stringify({ events, leagues: [{ season: { year: 2026 }, calendar: [] }] }));
    }) as typeof fetch;
    mock.timers.enable({ apis: ["Date"], now: UAT });
    try {
      // The draw from before the Derby: no game, and it's behind for Palmeiras, so it's marked and the page comes back.
      const stale = await line();
      assert.deepEqual(stale.games, []);
      assert.equal(stale.other, `fill=ICC;behind=ICC;miss=${rest}`);
      assert.match(stale.top, /club-retry=1/);
      // The next render here reads it as the cup's own page does (outside Next: a fresh read), finds it up to date,
      // shows the Challenger Cup and clears the mark.
      board = [ICC_FIRST, ICC_AAP, ICC_DERBY, ICC_CHALLENGER, ICC_FINAL];
      const refreshed = await line();
      assert.equal(refreshed.other, `hit=ICC(1);refresh=ICC;miss=${rest}`);
      assert.deepEqual(refreshed.games.map((g) => [g.stage, g.fixture.id, g.opponent.name]), [[{ tie: "challengerCup" }, 401931575, "Mamelodi Sundowns"]]);
      // Cleared: cache-only again (outside Next, a miss the fixed-tie cup fills).
      assert.equal((await line()).other, `fill=ICC(1);miss=${rest}`);
    } finally {
      globalThis.fetch = realFetch;
      mock.timers.reset();
    }
  });

  it("a draw found behind is read as its cup's page reads it on this server for an hour, or until it's found up to date", async () => {
    const { BehindDraws } = await import("./clubPage.ts");
    const marks = new BehindDraws();
    assert.equal(marks.due("ICC", UAT), false);
    marks.mark("ICC", UAT);
    assert.equal(marks.due("ICC", UAT + 1000), true);
    assert.equal(marks.due("CDB", UAT + 1000), false);
    assert.equal(marks.due("ICC", UAT + 3600_000), false, "an hour at most");
    marks.mark("ICC", UAT);
    marks.clear("ICC");
    assert.equal(marks.due("ICC", UAT + 1000), false);
  });
});
