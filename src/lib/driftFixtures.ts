import { getLeagueByCode } from "../config/leagues.ts";
import type { LeagueData } from "./leagueData.ts";
import { REPRODUCIBLE_MODELS, snapshotAfter, snapshotDrift, type Drift, type OddsSnapshot } from "./snapshots.ts";

/*
 * The snapshot drift check's frozen fixtures (src/data/drift/<CODE>.json,
 * scripts/check-snapshots.ts).
 *
 * The check used to take each league's latest stored odds snapshot again from
 * ESPN's live data, so it went red whenever ESPN corrected a result or moved a
 * game still to play (the seeded run walks the games in kick-off order), with
 * no code changed: DJL in #135, J1 in #141. A fixture freezes the input
 * instead: the league's data as it was read (teams, every game with its
 * result and kick-off, xG, groups, tournaments…), the round, its moment, the
 * run's seed (`takenAt`), iterations and model, and the snapshot the engine
 * made of it. Replaying it needs no network and gives the same figures until
 * the code that makes them (the engine, the outlook, the league config, the
 * priors) changes: then, and only then, the check fails.
 *
 * The fixtures are refreshed from live data by `npm run snapshots:freeze`
 * (scripts/freeze-snapshots.ts), monthly, in one pull request
 * (.github/workflows/snapshot-fixtures.yml).
 */

/** Where the fixtures are, one file per league. */
export const DRIFT_DIR = "src/data/drift";

export interface DriftFixture {
  league: string;
  round: number;
  /** The round's last kick-off: the snapshot is as of a minute later. */
  lastKickoff: string;
  /** The run's seed (the stored snapshot's moment of taking). */
  takenAt: string;
  iterations: number;
  /** One of REPRODUCIBLE_MODELS. */
  model: string;
  /** When the input was read from the live feed. */
  frozenAt: string;
  /** The league's data as read then (without the grounds: no figure depends on them). */
  input: LeagueData;
  /** What the engine made of it. */
  expected: OddsSnapshot;
}

/** What a fixture freezes of a league's data: all of it but the games' grounds (match pages only). */
export function freezeInput(data: LeagueData): LeagueData {
  const { venues: _venues, ...input } = data;
  return input;
}

/**
 * A league's fixture from its data and the round to take (normally its latest
 * stored snapshot's: the same round, moment, seed, iterations and model), or
 * undefined when the engine can't take that round (no table yet, an older model).
 */
export function freezeFixture(
  code: string,
  data: LeagueData,
  round: { round: number; lastKickoff: string; takenAt: string; iterations: number; model: string },
  frozenAt = new Date(),
): DriftFixture | undefined {
  const league = getLeagueByCode(code);
  if (!league || !REPRODUCIBLE_MODELS[round.model]) return undefined;
  const input = freezeInput(data);
  const expected = snapshotAfter(league, input, round.round, round.lastKickoff, new Date(round.takenAt), round.iterations, round.model);
  if (!expected) return undefined;
  return { league: code, ...round, frozenAt: frozenAt.toISOString(), input, expected };
}

/** A fixture replayed with today's code: the figures that differ from its expected snapshot (none: no drift). */
export function replayFixture(fixture: DriftFixture): Drift[] {
  const league = getLeagueByCode(fixture.league);
  if (!league) return [{ teamId: "-", field: "league" }];
  if (!REPRODUCIBLE_MODELS[fixture.model]) return [{ teamId: "-", field: "model" }];
  const again = snapshotAfter(league, fixture.input, fixture.round, fixture.lastKickoff, new Date(fixture.takenAt), fixture.iterations, fixture.model);
  return again ? snapshotDrift(fixture.expected, again) : [{ teamId: "-", field: "snapshot" }];
}

/** A fixture as committed: one line of JSON per top-level field, the input and expected snapshot on one line each. */
export function formatFixture(fixture: DriftFixture): string {
  const lines = Object.entries(fixture).map(([key, value]) => `  ${JSON.stringify(key)}: ${JSON.stringify(value)}`);
  return `{\n${lines.join(",\n")}\n}\n`;
}

/**
 * Whether a refreshed fixture says anything new: its input or expected
 * snapshot differ (a new round, a corrected result, a moved game, new xG).
 * Its frozenAt alone isn't a change.
 */
export function fixtureChanged(before: DriftFixture | undefined, after: DriftFixture): boolean {
  if (!before) return true;
  const { frozenAt: _a, ...a } = before;
  const { frozenAt: _b, ...b } = after;
  return JSON.stringify(a) !== JSON.stringify(b);
}
