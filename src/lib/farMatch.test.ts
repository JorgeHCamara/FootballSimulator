import assert from "node:assert/strict";
import { AsyncLocalStorage } from "node:async_hooks";
import { afterEach, beforeEach, describe, it } from "node:test";

// Next's server sets this before any of its storage modules load; a plain Node test has to.
(globalThis as { AsyncLocalStorage?: typeof AsyncLocalStorage }).AsyncLocalStorage ??= AsyncLocalStorage;
const { workAsyncStorage } = await import("next/dist/server/app-render/work-async-storage.external.js");
const { workUnitAsyncStorage } = await import("next/dist/server/app-render/work-unit-async-storage.external.js");
const { getLeagueByCode } = await import("../config/leagues.ts");
const { getLeagueData } = await import("./leagueData.ts");
const { farClockEntry, farFuture, loadMatch } = await import("./matchPreview.ts");
const { leagueMatches } = await import("./matches.ts");
const { SAFETY_NET_SECONDS, LONG_SAFETY_NET_SECONDS } = await import("./costChoices.ts");
const { withRequestScope } = await import("./requestScope.ts");
const { INDEX_NEXT_DAYS, inIndexWindow } = await import("./indexPolicy.ts");

const DAY = 86_400_000;
const HOUR = 3_600_000;

/*
 * A far-future match page (#222) takes no tag of its league: it reads the league's data untracked and follows its own
 * clock, so the refresh job expiring `league:CODE` (a result elsewhere) doesn't rewrite it, while a game inside the
 * window keeps every tag and updates at once.
 */
describe("far-future match pages (#222)", () => {
  const slug = (date: string) => `a-vs-b-${date}`;
  const at = (days: number, now: number) => new Date(now + days * DAY).toISOString().slice(0, 10);
  const now = Date.parse("2026-12-06T12:00:00Z");

  it("far is decided by the address, certainly beyond the window (a day and a bit of slack for the time zones)", () => {
    // Noon UTC of the address's date, against the window plus 26 hours.
    assert.equal(farFuture(slug(at(INDEX_NEXT_DAYS + 3, now)), now), true, "ten days out");
    assert.equal(farFuture(slug(at(INDEX_NEXT_DAYS + 2, now)), now), true, "nine days out");
    assert.equal(farFuture(slug(at(INDEX_NEXT_DAYS + 1, now)), now), false, "eight days out: still tagged (a tagged page only costs a rebuild)");
    assert.equal(farFuture(slug(at(INDEX_NEXT_DAYS, now)), now), false, "inside the window's edge");
    for (const days of [-30, -1, 0, 1, 3, 6]) assert.equal(farFuture(slug(at(days, now)), now), false, `${days} days: tagged`);
    assert.equal(farFuture("not-a-match", now), false, "no date, no cut");
  });

  it("every far address is a game more than INDEX_NEXT_DAYS ahead, in any time zone", () => {
    // The kick-off of a game on an address's local day is at most 26 hours before that date's noon UTC (UTC+14).
    for (let hours = 0; hours < 24 * 14; hours += 3) {
      const t = now + hours * HOUR;
      const date = new Date(t).toISOString().slice(0, 10);
      if (!farFuture(slug(date), now)) continue;
      const earliestKickoff = Date.parse(`${date}T12:00:00Z`) - 26 * HOUR;
      assert.ok(earliestKickoff > now + INDEX_NEXT_DAYS * DAY, `${date}: its game is outside the window`);
      assert.equal(inIndexWindow(new Date(earliestKickoff).toISOString(), now), false);
    }
  });

  it("its own clock: its game's entry into the window when that's sooner than the net, else the net", () => {
    const kickoff = new Date(now + (INDEX_NEXT_DAYS + 2) * DAY).toISOString();
    assert.deepEqual(farClockEntry("PL", kickoff, now, LONG_SAFETY_NET_SECONDS), { key: ["page-clock", "PL"], seconds: LONG_SAFETY_NET_SECONDS }, "two days off: the net");
    const soon = new Date(now + INDEX_NEXT_DAYS * DAY + 5 * HOUR).toISOString();
    assert.deepEqual(farClockEntry("PL", soon, now, LONG_SAFETY_NET_SECONDS), { key: ["match-window-start", "PL", soon], seconds: 5 * 3600 }, "five hours before it enters the window: exactly then");
    const imminent = new Date(now + INDEX_NEXT_DAYS * DAY + 10_000).toISOString();
    assert.equal(farClockEntry("PL", imminent, now, LONG_SAFETY_NET_SECONDS).seconds, 60, "never under a minute");
    assert.equal(farClockEntry("PL", kickoff, now, SAFETY_NET_SECONDS).seconds, SAFETY_NET_SECONDS, "no refresh job: its six hours");
  });

  describe("the tags and clock a render collects", () => {
    // A data cache of this test's own, so Next's unstable_cache works as in a render and collects its tags.
    const store = new Map<string, unknown>();
    const incrementalCache = {
      isOnDemandRevalidate: false,
      generateSimpleCacheKey: async (key: string) => key,
      get: async (key: string) => (store.has(key) ? { value: store.get(key), isStale: false, isFresh: true, revalidateAfter: Date.now() + DAY } : null),
      set: async (key: string, value: unknown) => void store.set(key, value),
    };
    let previous: unknown;
    beforeEach(() => {
      process.env.FOOTSIMU_SAMPLE_DATA = "1";
      previous = (globalThis as { __incrementalCache?: unknown }).__incrementalCache;
      (globalThis as { __incrementalCache?: unknown }).__incrementalCache = incrementalCache;
      store.clear();
    });
    afterEach(() => {
      delete process.env.FOOTSIMU_SAMPLE_DATA;
      (globalThis as { __incrementalCache?: unknown }).__incrementalCache = previous;
    });

    /** What a render of the page collects: its tags and shortest revalidate. */
    async function render(path: string) {
      const unit = { type: "prerender-legacy", revalidate: Number.POSITIVE_INFINITY, tags: null as string[] | null } as never;
      const work = { incrementalCache, nextFetchId: 1, route: "/match", page: "/match" } as never;
      const loaded = await workAsyncStorage.run(work, () => workUnitAsyncStorage.run(unit, () => withRequestScope(() => loadMatch("premier-league", path))));
      const collected = unit as unknown as { tags: string[] | null; revalidate: number };
      return { loaded, tags: collected.tags ?? [], revalidate: collected.revalidate };
    }

    it("a game more than a week ahead has no league tag and a clock of the net at most; one inside the window has the tags", async () => {
      const pl = getLeagueByCode("PL")!;
      const matches = leagueMatches(pl, await getLeagueData(pl)).filter((m) => !m.fixture.result);
      const far = matches.find((m) => Date.parse(m.fixture.utcDate) > Date.now() + (INDEX_NEXT_DAYS + 3) * DAY);
      const near = matches.find((m) => Date.parse(m.fixture.utcDate) > Date.now() + 2 * DAY && Date.parse(m.fixture.utcDate) < Date.now() + 6 * DAY);
      assert.ok(far && near, "the sample season has games both near and far");

      const inWindow = await render(near!.slug);
      assert.ok(inWindow.loaded && !("moved" in inWindow.loaded), "the near game loads");
      assert.ok(inWindow.tags.includes("league:PL-outlook"), `a game inside the window follows the league's tags: ${inWindow.tags.join(",")}`);

      const beyond = await render(far!.slug);
      assert.ok(beyond.loaded && !("moved" in beyond.loaded), "the far game loads");
      assert.deepEqual(beyond.tags.filter((t) => t.startsWith("league:")), [], `a far game takes no league tag: ${beyond.tags.join(",")}`);
      assert.ok(beyond.revalidate <= LONG_SAFETY_NET_SECONDS, `its own clock is at most the net: ${beyond.revalidate}`);
      assert.ok(Number.isFinite(beyond.revalidate), "it has a clock: it isn't left on the route's 30 days");
      // The same page, as the club cards show it: it still has them.
      assert.ok(beyond.loaded.homeClub && beyond.loaded.awayClub, "the clubs' cards are read all the same");
    });
  });
});
