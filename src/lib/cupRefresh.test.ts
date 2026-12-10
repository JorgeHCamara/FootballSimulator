import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { CUPS, type CupRoundKey } from "../config/cups.ts";
import type { RealCupTie } from "../engine/cup.ts";
import type { Fixture, Team } from "../engine/types.ts";
import { CUP_DRAW_SECONDS, cupKeepSeconds, LONG_CUP_DRAW_SECONDS } from "./costChoices.ts";
import type { CupDraw } from "./cupData.ts";
import { cupChange, cupDrawVersion, cupPlan, cupTag } from "./cupRefresh.ts";
import type { EspnEvent } from "./espn.ts";
import type { LeagueData } from "./leagueData.ts";
import { ACTIVE_AFTER_MS, ACTIVE_BEFORE_MS, OVERDUE_MS } from "./leagueRefresh.ts";
import { refreshLeagues } from "./refreshRun.ts";

/*
 * Cups on the refresh job (issue #241): a cup's draw is kept a day with the job's token (an hour without), and the
 * job expires its `cup:{code}` tag only when the draw or a result changed, checking a cup only while one of its games
 * is near, under way or just over.
 */

const HOUR = 3_600_000;
const now = Date.parse("2026-12-09T12:07:00Z");
const leg = (id: number, kickoff: number, result: Fixture["result"] = null, penalties?: Fixture["penalties"]): Fixture => ({
  id,
  matchday: 1,
  utcDate: new Date(kickoff).toISOString(),
  homeId: 1,
  awayId: 2,
  result,
  ...(penalties ? { penalties } : {}),
});
const tie = (legs: Fixture[], round: CupRoundKey = "roundOf16"): RealCupTie => ({ round, homeId: legs[0]!.homeId, awayId: legs[0]!.awayId, legs });
const club = (id: number, name: string): Team => ({ id, name, shortName: name, tla: name, crest: "" });
const draw = (real: RealCupTie[], roundDates: CupDraw["roundDates"] = {}): CupDraw => ({ year: 2026, real, roundDates, teams: [club(1, "A"), club(2, "B")] });

const FAC = CUPS.find((c) => c.code === "FAC")!;
const CDB = CUPS.find((c) => c.code === "CDB")!;
/** Only the cups in `cached` are looked at, each with its own cached and fresh draws. */
const cupsDeps = (cached: Record<string, CupDraw | undefined>, fresh: Record<string, CupDraw | undefined>, calls: string[] = []) => ({
  cups: CUPS.filter((c) => c.code in cached),
  cupCached: async (c: { code: string }) => cached[c.code],
  cupFresh: async (c: { code: string }) => (calls.push(`download:${c.code}`), fresh[c.code]),
});
const noLeagues = { cached: async () => undefined, fresh: async () => undefined, scoreboard: async () => [] as EspnEvent[] };
const liveEvent = (f: Fixture): EspnEvent => ({
  id: String(f.id),
  date: f.utcDate,
  status: { type: { name: "STATUS_SECOND_HALF", state: "in", completed: false } },
  competitions: [{ competitors: [{ homeAway: "home", team: { id: "1", displayName: "A" } }, { homeAway: "away", team: { id: "2", displayName: "B" } }] }],
});

describe("a cup's draw is kept a day with the job's token, an hour without (choice E)", () => {
  it("24 hours with REVALIDATE_TOKEN, an hour without, an hour with the choice off", () => {
    assert.equal(LONG_CUP_DRAW_SECONDS, 86400);
    assert.equal(CUP_DRAW_SECONDS, 3600);
    assert.equal(cupKeepSeconds({ REVALIDATE_TOKEN: "x" }), 86400);
    assert.equal(cupKeepSeconds({}), 3600);
    assert.equal(cupKeepSeconds({ REVALIDATE_TOKEN: "x" }, false), 3600);
  });

  it("the cup's draw, its ESPN requests and My World's start all carry the same tag the job expires", () => {
    const source = readFileSync(new URL("./cupData.ts", import.meta.url), "utf8");
    assert.equal([...source.matchAll(/tags: \[`cup:\$\{cup\.code\}`\]/g)].length, 2);
    assert.match(readFileSync(new URL("./myWorldStart.ts", import.meta.url), "utf8"), /tags: \[`cup:\$\{cup\.code\}`\]/);
    assert.equal(cupTag(FAC), "cup:FAC");
  });
});

describe("which cups a run checks (cupPlan)", () => {
  it("no cached draw: nothing to compare, not even when asked for", () => {
    assert.deepEqual(cupPlan(undefined, now), { check: false, why: "cold" });
    assert.deepEqual(cupPlan(undefined, now, true), { check: false, why: "cold" });
  });

  it("a game near, under way or just over: checked, through the small feed first", () => {
    for (const kickoff of [now + ACTIVE_BEFORE_MS - 1, now - HOUR, now - ACTIVE_AFTER_MS + 1]) {
      assert.deepEqual(cupPlan(draw([tie([leg(1, kickoff, { home: 1, away: 0 })])]), now), { check: true, why: "active", scoreboardFirst: true }, new Date(kickoff).toISOString());
    }
  });

  it("a game over without a result, up to two days after kick-off: still checked", () => {
    assert.equal(cupPlan(draw([tie([leg(1, now - 30 * HOUR)])]), now).check, true);
    assert.equal(cupPlan(draw([tie([leg(1, now - OVERDUE_MS - 1)])]), now).check, false);
  });

  it("no game near (a round weeks away, one long over): idle", () => {
    assert.deepEqual(cupPlan(draw([tie([leg(1, now + ACTIVE_BEFORE_MS + HOUR)]), tie([leg(2, now - 3 * 24 * HOUR, { home: 2, away: 2 })])]), now), { check: false, why: "idle" });
    assert.deepEqual(cupPlan(draw([]), now), { check: false, why: "idle" });
  });

  it("asked for by name or with full=1: checked whatever the plan, season first", () => {
    assert.deepEqual(cupPlan(draw([]), now, true), { check: true, why: "forced" });
  });
});

describe("has a cup's draw changed (cupDrawVersion, cupChange)", () => {
  const base = draw([tie([leg(1, now - HOUR)]), tie([leg(2, now + 24 * HOUR)])], { quarterFinals: "2027-01-20T19:00:00.000Z" });

  it("the same draw: unchanged, however the object was built", () => {
    assert.equal(cupChange(base, structuredClone(base)), "unchanged");
  });

  it("a result in, a shoot-out, a game moved, a new tie, a new round date or a new club: each changes it", () => {
    const edits: Record<string, CupDraw> = {
      result: draw([tie([leg(1, now - HOUR, { home: 1, away: 0 })]), tie([leg(2, now + 24 * HOUR)])], base.roundDates),
      penalties: draw([tie([leg(1, now - HOUR, { home: 1, away: 1 }, { home: 4, away: 3 })]), tie([leg(2, now + 24 * HOUR)])], base.roundDates),
      moved: draw([tie([leg(1, now - HOUR)]), tie([leg(2, now + 48 * HOUR)])], base.roundDates),
      tie: draw([tie([leg(1, now - HOUR)]), tie([leg(2, now + 24 * HOUR)]), tie([leg(3, now + 72 * HOUR)], "quarterFinals")], base.roundDates),
      date: draw(base.real, { quarterFinals: "2027-01-21T19:00:00.000Z" }),
      club: { ...base, teams: [...base.teams, club(3, "C")] },
    };
    for (const [what, changed] of Object.entries(edits)) assert.equal(cupChange(base, changed), "changed", what);
  });

  it("ESPN not readable: unavailable, and the version names the season", () => {
    assert.equal(cupChange(base, undefined), "unavailable");
    assert.notEqual(cupDrawVersion(base), cupDrawVersion({ ...base, year: 2027 }));
  });
});

describe("a refresh run's cups: what is expired (#241)", () => {
  const playing = leg(1, now - HOUR);
  const before = draw([tie([playing])]);
  const after = draw([tie([{ ...playing, result: { home: 2, away: 1 } }])]);

  it("a cup whose result changed: its tag, expired at once, and it alone; listed in the answer", async () => {
    const expired: string[] = [];
    const calls: string[] = [];
    const result = await refreshLeagues({}, { ...noLeagues, expire: (tag) => expired.push(tag), now, ...cupsDeps({ FAC: before, CDR: draw([]) }, { FAC: after }, calls), scoreboard: async () => [] });
    assert.deepEqual(expired, ["cup:FAC"]);
    assert.deepEqual(result.cups.refreshed, ["FAC"]);
    assert.deepEqual(result.cups.results.find((r) => r.cup === "FAC"), { cup: "FAC", reason: "changed", why: "active", via: "season" });
    assert.deepEqual(result.cups.results.find((r) => r.cup === "CDR"), { cup: "CDR", reason: "skipped", why: "idle" });
    assert.deepEqual(calls, ["download:FAC"], "the idle cup isn't downloaded");
    assert.equal(result.cups.checked, 2);
    assert.equal(result.cups.fetched, 1);
  });

  it("the small feed shows the same game: the season isn't downloaded and nothing is expired", async () => {
    const expired: string[] = [];
    const calls: string[] = [];
    const result = await refreshLeagues({}, { ...noLeagues, expire: (tag) => expired.push(tag), now, ...cupsDeps({ FAC: before }, { FAC: after }, calls), scoreboard: async () => [liveEvent(playing)] });
    assert.deepEqual(expired, []);
    assert.deepEqual(calls, []);
    assert.deepEqual(result.cups.results, [{ cup: "FAC", reason: "unchanged", why: "active", via: "scoreboard" }]);
    assert.equal(result.cups.scoreboards, 1);
  });

  it("the small feed shows a result the draw lacks: the season is downloaded on the same run and the tag expired", async () => {
    const expired: string[] = [];
    const finished: EspnEvent = { ...liveEvent(playing), status: { type: { name: "STATUS_FULL_TIME", state: "post", completed: true } }, competitions: [{ competitors: [{ homeAway: "home", score: "2", team: { id: "1", displayName: "A" } }, { homeAway: "away", score: "1", team: { id: "2", displayName: "B" } }] }] };
    const result = await refreshLeagues({}, { ...noLeagues, expire: (tag) => expired.push(tag), now, ...cupsDeps({ FAC: before }, { FAC: after }), scoreboard: async () => [finished] });
    assert.deepEqual(expired, ["cup:FAC"]);
    assert.deepEqual(result.cups.refreshed, ["FAC"]);
  });

  it("a scoreboard that can't be read goes on to the season; a season that can't be read expires nothing", async (t) => {
    t.mock.method(console, "warn", () => undefined);
    const expired: string[] = [];
    const result = await refreshLeagues({}, { ...noLeagues, expire: (tag) => expired.push(tag), now, ...cupsDeps({ FAC: before }, { FAC: undefined }), scoreboard: async () => Promise.reject(new Error("ESPN down")) });
    assert.deepEqual(expired, []);
    assert.deepEqual(result.cups.results, [{ cup: "FAC", reason: "unavailable", why: "active", via: "season" }]);
  });

  it("a cup with no game near isn't looked at: no scoreboard, no download, no expiry", async () => {
    const asked: string[] = [];
    const quiet = draw([tie([leg(1, now - 5 * 24 * HOUR, { home: 1, away: 0 })]), tie([leg(2, now + 9 * 24 * HOUR)])]);
    const result = await refreshLeagues({}, { ...noLeagues, expire: () => assert.fail("nothing to expire"), now, ...cupsDeps({ FAC: quiet }, { FAC: after }, asked), scoreboard: async () => (asked.push("scoreboard"), []) });
    assert.deepEqual(asked, []);
    assert.deepEqual(result.cups.results, [{ cup: "FAC", reason: "skipped", why: "idle" }]);
  });

  it("a cup that isn't cached has nothing to compare: skipped", async () => {
    const result = await refreshLeagues({}, { ...noLeagues, expire: () => assert.fail("nothing to expire"), now, ...cupsDeps({ FAC: undefined }, { FAC: after }) });
    assert.deepEqual(result.cups.results, [{ cup: "FAC", reason: "skipped", why: "cold" }]);
  });

  it("?league=FAC checks that cup whatever the plan, and no other; ?league=PL no cup at all; ?full=1 every cup", async () => {
    const quiet = draw([tie([leg(1, now - 5 * 24 * HOUR, { home: 1, away: 0 })])]);
    const both = { FAC: quiet, CDR: quiet };
    const named: string[] = [];
    await refreshLeagues({ only: "FAC" }, { ...noLeagues, expire: () => undefined, now, ...cupsDeps(both, both, named) });
    assert.deepEqual(named, ["download:FAC"]);
    const league: string[] = [];
    const run = await refreshLeagues({ only: "PL" }, { ...noLeagues, expire: () => undefined, now, ...cupsDeps(both, both, league) });
    assert.deepEqual(league, []);
    assert.equal(run.cups.checked, 0);
    const all: string[] = [];
    await refreshLeagues({ full: true }, { ...noLeagues, expire: () => undefined, now, ...cupsDeps(both, both, all) });
    assert.deepEqual(all.sort(), ["download:CDR", "download:FAC"]);
  });

  it("the Brasileirão's berths are worked out from the draw this run downloaded, the cup's own entry being expired just now", async () => {
    const expired: string[] = [];
    const seen: unknown[] = [];
    const cdb = draw([tie([{ ...playing, id: 7, result: { home: 1, away: 0 } }], "final")]);
    const quiet: LeagueData = { fixtures: [], teams: [], season: "2026", seasonKey: "BSA:espn:2026", seasonYear: 2026, source: "live", provider: "espn" };
    const result = await refreshLeagues(
      { full: true },
      {
        expire: (tag) => expired.push(tag),
        now,
        ...noLeagues,
        cached: async () => ({ ...quiet, fixtures: [leg(9, now - 30 * 24 * HOUR, { home: 0, away: 0 })] }),
        fresh: async () => ({ ...quiet, fixtures: [leg(9, now - 30 * 24 * HOUR, { home: 0, away: 0 })] }),
        ...cupsDeps({ CDB: draw([tie([playing], "final")]) }, { CDB: cdb }),
        berthsNow: async (_league, _data, preloaded) => (seen.push(preloaded?.cup), { holders: [{ teamId: 1, reason: "cupWinner" }], complete: true }),
        berthsKept: async () => [],
      },
    );
    assert.deepEqual(expired, ["cup:CDB", "berths:BSA"]);
    assert.deepEqual(result.berths, ["BSA"]);
    assert.deepEqual(seen, [{ season: "2026", teams: cdb.teams, real: cdb.real }]);
    assert.ok(CDB.espn.seasons === "calendar", "the Copa do Brasil's season is a calendar year, labelled by it");
  });
});
