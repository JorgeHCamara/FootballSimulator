import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { getLeagueByCode } from "../config/leagues.ts";
import type { Fixture, Team } from "../engine/types.ts";
import { withClubPages } from "./clubs.ts";
import { fixtureChanged, formatFixture, freezeFixture, freezeInput, replayFixture, type DriftFixture } from "./driftFixtures.ts";
import type { LeagueData } from "./leagueData.ts";
import { SIM_VERSION } from "./simVersion.ts";
import { completedRounds } from "./snapshots.ts";

/*
 * The drift check's frozen fixtures (src/lib/driftFixtures.ts): the same input
 * gives the same snapshot until the code changes, whatever the live feed does.
 */

const pl = getLeagueByCode("PL")!;
const snap = JSON.parse(readFileSync(new URL("./testdata/pl-2026-27-md9.json", import.meta.url), "utf8")) as { teams: Team[]; fixtures: Fixture[] };
const data: LeagueData = { teams: withClubPages(pl, snap.teams), fixtures: snap.fixtures, season: "2026/27", seasonKey: "PL:espn:2026", seasonYear: 2026, source: "live", provider: "espn", venues: { 1: "Somewhere" } };
const round9 = completedRounds(data.fixtures, Date.parse("2026-11-05T12:00:00Z")).find((r) => r.round === 9)!;
const round = { round: 9, lastKickoff: round9.lastKickoff, takenAt: "2026-11-05T12:00:00.000Z", iterations: 500, model: SIM_VERSION };
const fixture = freezeFixture("PL", data, round, new Date("2026-11-30T12:00:00Z"))!;

describe("the drift check's frozen fixtures", () => {
  it("freeze the league's data (without the grounds), the round and the snapshot the engine made of it", () => {
    assert.equal(fixture.league, "PL");
    assert.equal(fixture.round, 9);
    assert.equal(fixture.iterations, 500);
    assert.equal(fixture.input.venues, undefined, "no figure depends on the grounds");
    assert.deepEqual(freezeInput(data).fixtures, data.fixtures);
    assert.equal(Object.keys(fixture.expected.teams).length, 20);
    assert.equal(fixture.expected.played, data.fixtures.filter((f) => f.result && f.utcDate <= fixture.expected.asOf).length);
  });

  it("replayed with the same code: no drift, from the committed JSON too", () => {
    assert.deepEqual(replayFixture(fixture), []);
    const committed = JSON.parse(formatFixture(fixture)) as DriftFixture;
    assert.deepEqual(committed, fixture);
    assert.deepEqual(replayFixture(committed), []);
  });

  it("a live feed moving a game or correcting a result can't make it drift: its input is frozen", () => {
    // What ESPN did to DJL and J1: a game still to play moved months away, a played one's score corrected.
    const moved = structuredClone(data);
    const unplayed = moved.fixtures.find((f) => !f.result)!;
    unplayed.utcDate = "2027-04-14T10:00:00Z";
    const played = moved.fixtures.find((f) => f.result)!;
    played.result = { home: played.result!.home + 3, away: 0 };
    // The live data has moved; the fixture, frozen before, replays as it was.
    assert.deepEqual(replayFixture(fixture), []);
    // Refreshing it from the moved data is a change (the weekly pull request), and its snapshot follows.
    const refreshed = freezeFixture("PL", moved, round, new Date("2026-12-07T12:00:00Z"))!;
    assert.ok(fixtureChanged(fixture, refreshed));
    assert.deepEqual(replayFixture(refreshed), []);
  });

  it("a change to what the engine makes of the same input is a drift", () => {
    const tampered = structuredClone(fixture);
    const [id, team] = Object.entries(tampered.expected.teams)[0]!;
    team.expectedPosition += 0.0001;
    const drift = replayFixture(tampered);
    assert.deepEqual(drift.map((d) => `${d.teamId}:${d.field}`), [`${id}:expectedPosition`]);
  });

  it("a refresh that only re-reads the same data is no change (frozenAt alone)", () => {
    const again = freezeFixture("PL", data, round, new Date("2026-12-07T12:00:00Z"))!;
    assert.notEqual(again.frozenAt, fixture.frozenAt);
    assert.equal(fixtureChanged(fixture, again), false);
    assert.equal(fixtureChanged(undefined, again), true, "a league with no fixture yet");
  });

  it("an unknown league or a model today's engine can't take: none", () => {
    assert.equal(freezeFixture("XX", data, round), undefined);
    assert.equal(freezeFixture("PL", data, { ...round, model: "0" }), undefined);
    assert.deepEqual(replayFixture({ ...fixture, model: "0" }), [{ teamId: "-", field: "model" }]);
  });
});
