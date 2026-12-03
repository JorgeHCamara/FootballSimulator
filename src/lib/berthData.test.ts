import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getLeagueByCode } from "../config/leagues.ts";
import { reallocateZones } from "../engine/berths.ts";
import { berthSetup } from "./berthHolders.ts";
import type { BerthHolder } from "./berthHolders.ts";
import { coldEntry, KEPT_BERTHS_SECONDS, keptBerths, onceFor, PENDING_BERTHS_SECONDS, readFor, storedBerths, warmBerths, type KeepBerths, type PeekBerths } from "./berthData.ts";
import { cacheOnly, isCacheOnly } from "./cacheOnly.ts";
import { PERF_LINE_MAX, perfLine } from "./perfLog.ts";
import { CUPS } from "../config/cups.ts";
import { cupSeasonLabel } from "./cupData.ts";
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
  /** Reads without keeping: what a peek of the complete copy does. */
  const peek: PeekBerths = async (key) => {
    const hit = entries.get(key.join("|"));
    return hit && hit.until > clock ? hit.holders : undefined;
  };
  return { keep, peek, entries, pass: (seconds: number) => (clock += seconds) };
}

describe("the Brasileirão's kept berths (#206)", () => {
  it("a cold cache that later warms: the empty copy is kept ten minutes, then the holders come in", async () => {
    const cache = dataCache();
    let warm = false;
    const current = async () => (warm ? { holders: FINALISTS, complete: true } : { holders: [], complete: false });
    // The build's prerender: the cup's and the Libertadores' data not cached yet.
    assert.deepEqual(await keptBerths(BSA, data, { current, keep: cache.keep, peek: cache.peek }), []);
    const pending = [...cache.entries].find(([key]) => key.startsWith("berths-pending"));
    assert.equal(pending?.[1].seconds, PENDING_BERTHS_SECONDS, "kept ten minutes, so the pages render again soon");
    assert.ok(PENDING_BERTHS_SECONDS <= 900 && PENDING_BERTHS_SECONDS >= 300, "bounded: never every visit, never a day");
    assert.ok(![...cache.entries.keys()].some((key) => key.startsWith("berths-v2")), "no day-long empty copy");
    // The data is cached now: the next render gets the holders, whatever the pending copy says.
    warm = true;
    assert.deepEqual(await keptBerths(BSA, data, { current, keep: cache.keep, peek: cache.peek }), FINALISTS);
    assert.equal(cache.entries.get("berths-v2|BSA|2026")?.seconds, KEPT_BERTHS_SECONDS);
  });

  it("a complete copy stays cached: read back by every later page, all day", async () => {
    const cache = dataCache();
    let calls = 0;
    const current = async () => (calls++, { holders: FINALISTS, complete: true });
    assert.deepEqual(await keptBerths(BSA, data, { current, keep: cache.keep, peek: cache.peek }), FINALISTS);
    // Hours later, another language's page: the same copy (even if a read now saw something else).
    cache.pass(6 * 3600);
    const other = async () => ({ holders: [], complete: true });
    assert.deepEqual(await keptBerths(BSA, data, { current: other, keep: cache.keep, peek: cache.peek }), FINALISTS);
    // The refresh job reads the same copy.
    assert.deepEqual(await storedBerths(BSA, data, [], cache.keep), FINALISTS);
    assert.equal(calls, 1);
  });

  it("a complete copy exists and a later read is incomplete (#208): the complete copy is returned and nothing pending is written", async () => {
    const cache = dataCache();
    // The build's prerender (PT, ES): the data was cached, a complete copy is kept for a day.
    const warm = async () => ({ holders: FINALISTS, complete: true });
    assert.deepEqual(await keptBerths(BSA, data, { current: warm, keep: cache.keep, peek: cache.peek }), FINALISTS);
    // A regeneration (EN) whose cup read is cold, and sees only the Libertadores' champion: the same copy, not its own.
    cache.pass(3600);
    const partial = async () => ({ holders: FINALISTS.slice(2), complete: false });
    assert.deepEqual(await keptBerths(BSA, data, { current: partial, keep: cache.keep, peek: cache.peek }), FINALISTS);
    assert.ok(![...cache.entries.keys()].some((key) => key.startsWith("berths-pending")), "nothing pending written: the page isn't rendered again in ten minutes");
    assert.equal(cache.entries.size, 1);
    // A day on, the complete copy has run out: the partial read is kept ten minutes again, as before.
    cache.pass(KEPT_BERTHS_SECONDS);
    assert.deepEqual(await keptBerths(BSA, data, { current: partial, keep: cache.keep, peek: cache.peek }), FINALISTS.slice(2));
    assert.equal([...cache.entries].find(([key]) => key.startsWith("berths-pending"))?.[1].seconds, PENDING_BERTHS_SECONDS);
  });

  it("no complete copy and an incomplete read: pending, ten minutes, as in #206 (never under the day-long key)", async () => {
    const cache = dataCache();
    const partial = async () => ({ holders: FINALISTS.slice(2), complete: false });
    assert.deepEqual(await keptBerths(BSA, data, { current: partial, keep: cache.keep, peek: cache.peek }), FINALISTS.slice(2));
    assert.deepEqual([...cache.entries.keys()], ["berths-pending|BSA|2026"]);
    assert.equal(cache.entries.get("berths-pending|BSA|2026")?.seconds, PENDING_BERTHS_SECONDS);
  });

  it("a league whose places don't move with berths: none, nothing kept", async () => {
    const cache = dataCache();
    assert.deepEqual(await keptBerths(getLeagueByCode("PL")!, data, { current: async () => undefined, keep: cache.keep, peek: cache.peek }), []);
    assert.equal(cache.entries.size, 0);
  });
});

describe("the cup's season, as the berths read it (#208)", () => {
  it("the label is the one the pages show: a calendar year for the Copa do Brasil, two years for a season over two", () => {
    const cdb = CUPS.find((c) => c.code === "CDB")!;
    assert.equal(cupSeasonLabel(cdb, 2026), "2026");
    assert.equal(cupSeasonLabel({ espn: { slug: "x", seasons: "split" } }, 2026), "2026/27");
  });
});

describe("berths on a prebuilt deployment (#210)", () => {
  it("a locale whose first read is incomplete, after another locale of the same deployment kept a complete copy, gets it and writes nothing pending", async () => {
    const cache = dataCache();
    const complete = async () => ({ holders: FINALISTS, complete: true });
    const cold = async () => ({ holders: [], complete: false });
    // PT (and ES) prerendered with the data; EN's read was cold, whatever the order of the renders.
    assert.deepEqual(await keptBerths(BSA, data, { current: complete, keep: cache.keep, peek: cache.peek }), FINALISTS);
    assert.deepEqual(await keptBerths(BSA, data, { current: cold, keep: cache.keep, peek: cache.peek }), FINALISTS);
    assert.deepEqual([...cache.entries.keys()], ["berths-v2|BSA|2026"]);
  });

  it("the build reads the cup's and the Libertadores' data freely; the running site only cache-only", async () => {
    assert.equal(await readFor(true, async () => isCacheOnly()), false, "at the build: not cache-only (the build already downloads the data)");
    assert.equal(await readFor(false, async () => isCacheOnly()), true, "at runtime: cache-only, no ESPN at a page's render");
    assert.equal(await readFor(false, async () => isCacheOnly(), true), false, "the one-time fill of the day-long copy (#216) may read what isn't cached");
  });

  it("the cup's own page leaves the complete berths for the Brasileirão's regenerations (the build's don't reach a prebuilt runtime)", async () => {
    const cache = dataCache();
    const asked: unknown[] = [];
    const current = async (_league: unknown, _data: unknown, preloaded: unknown) => (asked.push(preloaded), { holders: FINALISTS, complete: true });
    const preloaded = { cup: { season: "2026", teams: [], real: [] } };
    const warmed = await warmBerths("cup", "CDB", preloaded, { leagueData: async () => data, current: current as never, keep: cache.keep });
    assert.deepEqual(warmed, ["BSA"]);
    assert.deepEqual(asked, [preloaded], "the page's own read is used, not a data-cache read it hasn't written yet");
    assert.equal(cache.entries.get("berths-v2|BSA|2026")?.seconds, KEPT_BERTHS_SECONDS);
    // A regeneration of any language now peeks at it, even when its own cup read is cold.
    assert.deepEqual(await keptBerths(BSA, data, { current: async () => ({ holders: [], complete: false }), keep: cache.keep, peek: cache.peek }), FINALISTS);
  });

  it("the warm step keeps nothing incomplete, nothing when the league's data isn't cached, and only the competition's own leagues", async () => {
    const cache = dataCache();
    const cold = async () => ({ holders: FINALISTS.slice(2), complete: false });
    assert.deepEqual(await warmBerths("cup", "CDB", {}, { leagueData: async () => data, current: cold, keep: cache.keep }), []);
    assert.deepEqual(await warmBerths("cup", "CDB", {}, { leagueData: async () => undefined, current: async () => ({ holders: FINALISTS, complete: true }), keep: cache.keep }), []);
    // Another cup (Copa Argentina) or a competition no league's berths come from: none of the Brasileirão's.
    assert.deepEqual(await warmBerths("cup", "CAR", {}, { leagueData: async () => data, current: async () => ({ holders: FINALISTS, complete: true }), keep: cache.keep }), []);
    // The Libertadores' own page warms every league that has berths (its champion is one of them).
    assert.deepEqual(await warmBerths("continental", "LIB", {}, { leagueData: async () => data, current: async () => ({ holders: FINALISTS, complete: true }), keep: cache.keep }), ["BSA"]);
    assert.equal(cache.entries.size, 1);
  });

  it("a render asks once per data object, however many places call withBerths: one read, one log line", async () => {
    const map = new WeakMap<object, Promise<number>>();
    const a = {};
    let reads = 0;
    const make = async () => ++reads;
    assert.deepEqual(await Promise.all([onceFor(map, a, make), onceFor(map, a, make), onceFor(map, a, make)]), [1, 1, 1]);
    assert.equal(await onceFor(map, {}, make), 2, "another render's data: its own read");
    assert.equal(reads, 2);
  });

  it("the cold line names the competition, what refused it and the cache scope, within the line limit", () => {
    const entry = coldEntry("CDB", "not in the data cache (cache-only read): ESPN", "preview:dpl_9ReWRsxbrLjreCLtwGun9LBCQHyj");
    assert.equal(entry.reason, "ESPN");
    const line = perfLine(entry);
    assert.ok(`[perf] ${line}`.length <= PERF_LINE_MAX, `${line.length} bytes`);
    assert.deepEqual(JSON.parse(line), { op: "berths-cold", key: "CDB", ms: 0, cache: "miss", reason: "ESPN", scope: "preview:dpl_9ReWRsxbrLjreCLtwGun9LBCQHyj" });
  });
});

describe("EN, PT and ES read one set of berths, in any region and after any regeneration (#216)", () => {
  /**
   * One region's view: its own data cache, and the competitions' data in it. `cold`: the cup's draw isn't cached there
   * (the Libertadores' is); a read that may fill it (`fill`) caches it, as the cup's own page does. `down`: ESPN fails.
   */
  function region({ cold = true, down = false }: { cold?: boolean; down?: boolean } = {}) {
    const cache = dataCache();
    const filled: boolean[] = [];
    let cupCached = !cold;
    const current = async (_l: unknown, _d: unknown, _p?: unknown, fill = false) => {
      filled.push(fill);
      if (!cupCached && fill && !down) cupCached = true;
      return cupCached ? { holders: FINALISTS, complete: true } : { holders: FINALISTS.slice(2), complete: false };
    };
    const render = () => keptBerths(BSA, data, { current: current as never, keep: cache.keep, peek: cache.peek, fill: true });
    return { cache, render, filled };
  }

  /** What a locale's page shows from its berths: the holders and the places they give (the same call for all three). */
  const shown = (holders: BerthHolder[]) => {
    const setup = berthSetup(BSA, holders)!;
    const table = Array.from({ length: 20 }, (_, i) => i + 1);
    // Clubs by place as ids: Palmeiras 2029 second, Grêmio 6273 eighteenth.
    const order = table.map((place) => (place === 2 ? 2029 : place === 18 ? 6273 : 1000 + place));
    return { holders: [...holders].map((h) => `${h.teamId}:${h.reason}`).sort(), zones: reallocateZones(order, setup.zones, setup.berths, setup.rules).zones };
  };

  it("a region where the cup isn't cached: whichever locale renders first fills it once and all three agree on holders and ranges", async () => {
    for (const order of [["en", "pt", "es"], ["pt", "es", "en"], ["es", "en", "pt"]]) {
      const { render, cache, filled } = region();
      const pages: Record<string, ReturnType<typeof shown>> = {};
      for (const locale of order) pages[locale] = shown(await render());
      assert.deepEqual(pages.en, pages.pt, order.join());
      assert.deepEqual(pages.pt, pages.es, order.join());
      assert.deepEqual(pages.en!.zones.slice(0, 3), [
        { kind: "libertadores", from: 1, to: 6 },
        { kind: "libertadoresQualifying", from: 7, to: 8 },
        { kind: "sudamericana", from: 9, to: 14 },
      ]);
      assert.equal(pages.en!.holders.length, 3, "the finalists are in, not only the champion");
      assert.deepEqual([...cache.entries.keys()], ["berths-v2|BSA|2026"], "only the complete copy is kept: nothing pending");
      assert.equal(filled.filter(Boolean).length, 1, "the missing data is read once, not by every locale");
    }
  });

  it("another region, a later regeneration of one locale: it fills its own and gets the same berths, never the champion alone", async () => {
    const first = region({ cold: false });
    const complete = shown(await first.render());
    // EN's regeneration lands in a region whose data cache has nothing of the cup (the #216 report: iad1 against cle1).
    const other = region();
    assert.deepEqual(shown(await other.render()), complete);
    assert.equal(other.cache.entries.get("berths-v2|BSA|2026")?.seconds, KEPT_BERTHS_SECONDS);
    // A day on, its regeneration reads the same copy again.
    other.cache.pass(KEPT_BERTHS_SECONDS + 1);
    assert.deepEqual(shown(await other.render()), complete);
  });

  it("the feed failing in a region: the partial answer is kept ten minutes only, never as the complete copy, and the next render fills it", async () => {
    const down = region({ down: true });
    const partial = await down.render();
    assert.deepEqual(partial, FINALISTS.slice(2));
    assert.deepEqual([...down.cache.entries.keys()], ["berths-pending|BSA|2026"]);
    assert.equal(down.cache.entries.get("berths-pending|BSA|2026")?.seconds, PENDING_BERTHS_SECONDS);
  });

  it("a cache-only read (a share card) never reaches for the feed: it takes the cached data or the complete copy alone", async () => {
    const cache = dataCache();
    const calls: boolean[] = [];
    const current = async (_l: unknown, _d: unknown, _p?: unknown, fill = false) => (calls.push(fill), { holders: FINALISTS.slice(2), complete: false });
    await keptBerths(BSA, data, { current: current as never, keep: cache.keep, peek: cache.peek, fill: false });
    assert.deepEqual(calls, [false]);
    // And by default: inside cacheOnly the fill is off, outside it's on.
    calls.length = 0;
    await cacheOnly(() => keptBerths(BSA, data, { current: current as never, keep: cache.keep, peek: cache.peek }));
    assert.deepEqual(calls, [false]);
    calls.length = 0;
    await keptBerths(BSA, data, { current: current as never, keep: cache.keep, peek: cache.peek });
    assert.deepEqual(calls, [false, true]);
  });
});
