import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getLeagueByCode } from "../config/leagues.ts";
import type { BerthHolder } from "./berthHolders.ts";
import { KEPT_BERTHS_SECONDS, keptBerths, PENDING_BERTHS_SECONDS, storedBerths, type KeepBerths } from "./berthData.ts";
import type { LeagueData } from "./leagueData.ts";

/*
 * The berths the Brasileirão's pages read (#206): a copy made while the cup's or the Libertadores' data wasn't cached
 * is kept ten minutes, not a day, so a later render fills the holders in once the data is there; a complete copy is
 * kept a day and read back by every page.
 */
const BSA = getLeagueByCode("BSA")!;
const data = { teams: [], fixtures: [], season: "2026", seasonKey: "BSA:espn:2026", seasonYear: 2026, source: "live", provider: "espn" } as LeagueData;
const FINALISTS: BerthHolder[] = [
  { teamId: 2029, reason: "cupFinalist" },
  { teamId: 6273, reason: "cupFinalist" },
  { teamId: 2029, reason: "continentalChampion" },
];

/** The data cache, in memory: the first value kept under a key is read back until its time runs out. */
function dataCache() {
  let clock = 0;
  const entries = new Map<string, { holders: BerthHolder[]; until: number; seconds: number }>();
  const keep: KeepBerths = async (key, seconds, holders) => {
    const id = key.join("|");
    const hit = entries.get(id);
    if (hit && hit.until > clock) return hit.holders;
    entries.set(id, { holders, until: clock + seconds, seconds });
    return holders;
  };
  return { keep, entries, pass: (seconds: number) => (clock += seconds) };
}

describe("the Brasileirão's kept berths (#206)", () => {
  it("a cold cache that later warms: the empty copy is kept ten minutes, then the holders come in", async () => {
    const cache = dataCache();
    let warm = false;
    const current = async () => (warm ? { holders: FINALISTS, complete: true } : { holders: [], complete: false });
    // The build's prerender: the cup's and the Libertadores' data not cached yet.
    assert.deepEqual(await keptBerths(BSA, data, { current, keep: cache.keep }), []);
    const pending = [...cache.entries].find(([key]) => key.startsWith("berths-pending"));
    assert.equal(pending?.[1].seconds, PENDING_BERTHS_SECONDS, "kept ten minutes, so the pages render again soon");
    assert.ok(PENDING_BERTHS_SECONDS <= 900 && PENDING_BERTHS_SECONDS >= 300, "bounded: never every visit, never a day");
    assert.ok(![...cache.entries.keys()].some((key) => key.startsWith("berths-v2")), "no day-long empty copy");
    // The data is cached now: the next render gets the holders, whatever the pending copy says.
    warm = true;
    assert.deepEqual(await keptBerths(BSA, data, { current, keep: cache.keep }), FINALISTS);
    assert.equal(cache.entries.get("berths-v2|BSA|2026")?.seconds, KEPT_BERTHS_SECONDS);
  });

  it("a complete copy stays cached: read back by every later page, all day", async () => {
    const cache = dataCache();
    let calls = 0;
    const current = async () => (calls++, { holders: FINALISTS, complete: true });
    assert.deepEqual(await keptBerths(BSA, data, { current, keep: cache.keep }), FINALISTS);
    // Hours later, another language's page: the same copy (even if a read now saw something else).
    cache.pass(6 * 3600);
    const other = async () => ({ holders: [], complete: true });
    assert.deepEqual(await keptBerths(BSA, data, { current: other, keep: cache.keep }), FINALISTS);
    // The refresh job reads the same copy.
    assert.deepEqual(await storedBerths(BSA, data, [], cache.keep), FINALISTS);
    assert.equal(calls, 1);
  });

  it("a league whose places don't move with berths: none, nothing kept", async () => {
    const cache = dataCache();
    assert.deepEqual(await keptBerths(getLeagueByCode("PL")!, data, { current: async () => undefined, keep: cache.keep }), []);
    assert.equal(cache.entries.size, 0);
  });
});
