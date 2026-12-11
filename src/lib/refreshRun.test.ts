import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { LEAGUES } from "../config/leagues.ts";
import type { Fixture } from "../engine/types.ts";
// A plain script, run by Vercel before anything is installed.
import { decide } from "../../scripts/vercel-ignore.mjs";
import { attachXg, type LeagueData } from "./leagueData.ts";
import { publishedSource, publishedTag, sha256 } from "./publishedData.ts";
import { periodicTurn, refreshReason, RUN_MS } from "./leagueRefresh.ts";
import { announcePublications, expireArchives, refreshLeagues } from "./refreshRun.ts";

/*
 * What a run of /api/revalidate/leagues expires (src/lib/refreshRun.ts): a
 * league whose data changed has its pages expired at once, together, and no
 * other league's; an announced publication expires its own file's tags and
 * nothing else, without reading any league's data, and the commit that
 * published it isn't built.
 */

const now = Date.parse("2026-11-09T12:07:00Z");
const HOUR = 3_600_000;
const game = (id: number, kickoff: number, result: Fixture["result"] = null): Fixture => ({ id, matchday: 1, utcDate: new Date(kickoff).toISOString(), homeId: 1, awayId: 2, result });
const data = (fixtures: Fixture[]): LeagueData => ({ teams: [], fixtures, season: "2026/27", seasonKey: "PL:espn:2026", seasonYear: 2026, source: "live", provider: "espn" });

describe("a refresh run", () => {
  it("a league whose data changed: its data and outlook tags, expired at once; every other league untouched", async () => {
    const expired: string[] = [];
    const before = data([game(1, now - 3 * HOUR), game(2, now + 48 * HOUR)]);
    const after = data([game(1, now - 3 * HOUR, { home: 2, away: 1 }), game(2, now + 48 * HOUR)]);
    const result = await refreshLeagues(
      { full: true },
      {
        expire: (tag) => expired.push(tag),
        now,
        cached: async (league) => (league.code === "PL" ? before : data([game(9, now - 30 * 24 * HOUR, { home: 0, away: 0 })])),
        fresh: async (league) => (league.code === "PL" ? after : data([game(9, now - 30 * 24 * HOUR, { home: 0, away: 0 })])),
        scoreboard: async () => [],
      },
    );
    assert.deepEqual(expired, ["league:PL", "league:PL-outlook"]);
    assert.deepEqual(result.refreshed, ["PL"]);
    assert.equal(result.results.find((r) => r.league === "PL")?.reason, "changed");
  });

  it("nothing changed, or ESPN can't be read: nothing expired", async () => {
    const expired: string[] = [];
    const same = data([game(1, now - 3 * HOUR, { home: 2, away: 1 })]);
    await refreshLeagues({ only: "PL" }, { expire: (tag) => expired.push(tag), now, cached: async () => same, fresh: async () => same });
    await refreshLeagues({ only: "PL" }, { expire: (tag) => expired.push(tag), now, cached: async () => same, fresh: async () => undefined });
    assert.deepEqual(expired, []);
  });

  it("a league with a game near, whose small feed shows the same games: the season isn't downloaded", async () => {
    // A run off PL's periodic turn, so the small feed goes first.
    let run = now;
    while (periodicTurn("PL", run)) run += RUN_MS;
    const cached = data([game(1, run - HOUR)]);
    let downloads = 0;
    const result = await refreshLeagues(
      { full: false },
      {
        expire: () => assert.fail("nothing to expire"),
        now: run,
        cached: async (league) => (league.code === "PL" ? cached : undefined),
        fresh: async (league) => {
          if (league.code === "PL") downloads++;
          return undefined;
        },
        scoreboard: async () => [
          {
            id: "1",
            date: cached.fixtures[0]!.utcDate,
            status: { type: { name: "STATUS_SECOND_HALF", state: "in", completed: false } },
            competitions: [{ competitors: [{ homeAway: "home", team: { id: "1", displayName: "A" } }, { homeAway: "away", team: { id: "2", displayName: "B" } }] }],
          },
        ],
      },
    );
    assert.deepEqual(result.results.find((r) => r.league === "PL"), { league: "PL", reason: "unchanged", why: "active", via: "scoreboard" });
    assert.equal(downloads, 0);
  });

  it("checks only the leagues with club pages, the first-party ones never against a feed", async () => {
    const result = await refreshLeagues({ full: true }, { expire: () => {}, now, cached: async () => undefined, fresh: async () => undefined });
    const firstParty: string[] = LEAGUES.filter((l) => l.firstParty).map((l) => l.code);
    for (const r of result.results) if (firstParty.includes(r.league)) assert.equal(r.why, "own-data");
    assert.ok(result.results.length > 20);
  });

  it("an archive correction: those leagues' archive tags only", () => {
    const expired: string[] = [];
    assert.deepEqual(expireArchives("pl,bl1", (tag) => expired.push(tag)), ["PL", "BL1"]);
    assert.deepEqual(expired, ["odds-archive:PL", "odds-archive:BL1"]);
  });
});

describe("the daily job's publication, without a deployment", () => {
  const source = publishedSource({ FOOTSIMU_DATA_URL: "https://data.example/repo" })!;
  const snapshots = '{"seasons":{"2026":[{"round":12}]}}';
  const xg = '{"matches":{"401":[1.2,0.8]}}';
  /** The source as GitHub serves it after the job's commit. */
  const served = (files: Record<string, string>): typeof fetch =>
    (async (input: unknown) => {
      const url = String(input);
      const hit = Object.entries(files).find(([path]) => url.endsWith(path));
      return hit ? new Response(hit[1]) : new Response("", { status: 404 });
    }) as typeof fetch;

  it("new snapshots and xG, announced with their fingerprints: that league's file tags (and archive) expire, nothing else, no league data read", async () => {
    const expired: string[] = [];
    const answer = await announcePublications(`snapshots:PL:${sha256(snapshots)},xg:BSA:${sha256(xg)}`, {
      expire: (tag) => expired.push(tag),
      source,
      fetcher: served({ "/src/data/snapshots/PL.json": snapshots, "/src/data/xg/BSA.json": xg }),
    });
    assert.deepEqual(answer.published, ["snapshots:PL", "xg:BSA"]);
    assert.deepEqual(expired, [publishedTag("snapshots", "PL"), "odds-archive:PL", publishedTag("xg", "BSA")]);
    assert.ok(!expired.some((tag) => tag.startsWith("league:")), "no league's data or outlook tag");
    // The job's commit changes only those folders: Vercel doesn't build it.
    const commit = { ref: "main", previous: "abc1234", changed: ["src/data/snapshots/PL.json", "src/data/xg/BSA.json"] };
    assert.equal(decide(commit as never).build, false);
  });

  it("GitHub still serving the last version: pending, nothing expired (the job asks again)", async () => {
    const expired: string[] = [];
    const answer = await announcePublications(`xg:BSA:${sha256(xg)}`, { expire: (tag) => expired.push(tag), source, fetcher: served({ "/src/data/xg/BSA.json": '{"matches":{}}' }) });
    assert.deepEqual(answer.pending, ["xg:BSA"]);
    assert.deepEqual(expired, []);
  });

  it("the source can't be read: unavailable, nothing expired; no source at all: expired without the check", async () => {
    const expired: string[] = [];
    const down = (async () => new Response("", { status: 503 })) as unknown as typeof fetch;
    assert.deepEqual((await announcePublications(`xg:BSA:${sha256(xg)}`, { expire: (tag) => expired.push(tag), source, fetcher: down })).unavailable, ["xg:BSA"]);
    assert.deepEqual(expired, []);
    const unchecked: string[] = [];
    await announcePublications("snapshots:PL", { expire: (tag) => unchecked.push(tag), source: undefined });
    assert.deepEqual(unchecked, [publishedTag("snapshots", "PL"), "odds-archive:PL"]);
  });
});

describe("the refresh job's comparison without xG", () => {
  // The job reads both sides without the league's stored xG (getLeagueBase, freshLeagueData({ xg: false })):
  // both would carry the same entry, which adds a game's xG only with its result, so it never decides.
  const cached = data([game(1, now - 30 * HOUR, { home: 1, away: 0 }), game(2, now - 3 * HOUR), game(3, now + 48 * HOUR)]);
  const results = { 2: { home: 2, away: 2 } } as const;
  const fresh = data(cached.fixtures.map((f) => (f.id in results ? { ...f, result: results[f.id as 2] } : f)));
  const moved = data(cached.fixtures.map((f) => (f.id === 3 ? { ...f, utcDate: new Date(now + 72 * HOUR).toISOString() } : f)));
  const stores: Record<number, readonly [number, number]>[] = [{}, { 1: [1.1, 0.4] as const }, { 1: [1.1, 0.4] as const, 2: [0.8, 1.9] as const }, { 2: [0.8, 1.9] as const, 3: [1, 1] as const }];

  it("decides exactly as with xG on both sides, whatever xG is stored", () => {
    for (const stored of stores) {
      for (const [before, after] of [[cached, cached], [cached, fresh], [cached, moved], [fresh, fresh]] as const) {
        assert.equal(refreshReason(attachXg(before, stored), attachXg(after, stored)), refreshReason(before, after), JSON.stringify(stored));
      }
    }
    assert.equal(refreshReason(cached, fresh), "changed");
    assert.equal(refreshReason(cached, moved), "changed");
    assert.equal(refreshReason(cached, cached), "unchanged");
  });

  it("the pages' data still carries the xG (the chances use it)", () => {
    assert.deepEqual(attachXg(fresh, stores[2]!).xg, { 1: [1.1, 0.4], 2: [0.8, 1.9] });
    assert.equal(attachXg(cached, stores[3]!).xg, undefined, "no xG for a game without its result");
  });
});

describe("a refresh run: the Brasileirão's berths (#197's review)", () => {
  const holders = (...h: [number, "cupWinner" | "cupFinalist" | "continentalChampion"][]) => h.map(([teamId, reason]) => ({ teamId, reason }));
  const quiet = data([game(9, now - 30 * 24 * HOUR, { home: 0, away: 0 })]);
  const run = (now_: { holders: ReturnType<typeof holders>; complete: boolean } | undefined, kept: ReturnType<typeof holders>, expired: string[]) =>
    refreshLeagues(
      { only: "BSA" },
      { expire: (tag) => expired.push(tag), now, cached: async () => quiet, fresh: async () => quiet, scoreboard: async () => [], berthsNow: async () => now_, berthsKept: async () => kept },
    );

  it("the holders changed (a final decided, or the pages' copy made before the cup's data was cached): only the berth tag expires", async () => {
    const expired: string[] = [];
    const result = await run({ holders: holders([2029, "cupFinalist"], [6273, "cupFinalist"], [2029, "continentalChampion"]), complete: true }, [], expired);
    assert.deepEqual(expired, ["berths:BSA"]);
    assert.deepEqual(result.berths, ["BSA"]);
  });

  it("the same holders, in any order: nothing expired (no extra render)", async () => {
    const expired: string[] = [];
    const result = await run({ holders: holders([6273, "cupFinalist"], [2029, "cupWinner"]), complete: true }, holders([2029, "cupWinner"], [6273, "cupFinalist"]), expired);
    assert.deepEqual(expired, []);
    assert.deepEqual(result.berths, []);
  });

  it("the cup's or the Libertadores' data not cached: nothing compared, nothing expired (it would read as no berths)", async () => {
    const expired: string[] = [];
    await run({ holders: [], complete: false }, holders([2029, "cupWinner"]), expired);
    await run(undefined, holders([2029, "cupWinner"]), expired);
    assert.deepEqual(expired, []);
  });

  it("only leagues whose places move with berths are compared (the Brasileirão)", async () => {
    const asked: string[] = [];
    await refreshLeagues(
      { full: true },
      {
        expire: () => {},
        now,
        cached: async () => quiet,
        fresh: async () => quiet,
        scoreboard: async () => [],
        berthsNow: async (league) => (asked.push(league.code), { holders: [], complete: true }),
        berthsKept: async () => [],
      },
    );
    assert.deepEqual(asked, ["BSA"]);
  });
});

describe("a refresh run: the continental competitions and the cups' draws, kept for the club pages (#285)", () => {
  const ucl = LEAGUES.find((l) => l.code === "UCL")!;
  const uel = LEAGUES.find((l) => l.code === "UEL")!;
  const quiet = data([game(9, now - 30 * 24 * HOUR, { home: 0, away: 0 })]);
  /** A run over the continental competitions given (and no cup), the domestic leagues quiet. */
  const run = (deps: Partial<Parameters<typeof refreshLeagues>[1]>, continental = [ucl, uel], expired: string[] = []) =>
    refreshLeagues(
      { full: false },
      { expire: (tag) => expired.push(tag), now, cached: async () => quiet, fresh: async () => quiet, scoreboard: async () => [], cups: [], continental, ...deps },
    );
  const gameEvent = (f: Fixture, state: "pre" | "in" | "post", score?: [number, number]) => ({
    id: String(f.id),
    date: f.utcDate,
    status: { type: { name: state === "post" ? "STATUS_FULL_TIME" : state === "in" ? "STATUS_SECOND_HALF" : "STATUS_SCHEDULED", state, completed: state === "post" } },
    competitions: [
      {
        competitors: [
          { homeAway: "home" as const, ...(score ? { score: String(score[0]) } : {}), team: { id: "1", displayName: "A" } },
          { homeAway: "away" as const, ...(score ? { score: String(score[1]) } : {}), team: { id: "2", displayName: "B" } },
        ],
      },
    ],
  });

  it("not kept: kept by the run (one download each), nothing compared or expired; kept: read as it is, nothing fetched", async () => {
    const expired: string[] = [];
    const kept = new Set<string>(["UEL"]);
    let downloads = 0;
    const result = await run(
      {
        continentalKept: async (league) => {
          const filled = !kept.has(league.code);
          kept.add(league.code);
          return { data: quiet, filled };
        },
        fresh: async (league) => {
          if (league.continental) downloads++;
          return quiet;
        },
      },
      [ucl, uel],
      expired,
    );
    assert.deepEqual(result.continental.filled, ["UCL"]);
    assert.deepEqual(result.continental.results.find((r) => r.league === "UEL"), { league: "UEL", reason: "skipped", why: "idle" });
    assert.equal(downloads, 0, "no comparison: the kept copy was just downloaded, and UEL has no game near");
    assert.deepEqual(expired, []);
    // The next run: both kept, nothing filled.
    const next = await run({ continentalKept: async (league) => ({ data: quiet, filled: !kept.has(league.code) }) });
    assert.deepEqual(next.continental.filled, []);
  });

  it("a game near: the small feed first; the same games, nothing downloaded or expired; a new result, its season and its tags", async () => {
    const near = data([game(1, now - HOUR), game(2, now + 7 * 24 * HOUR)]);
    let downloads = 0;
    const fresh = async (league: { code: string }) => {
      if (league.code !== "UCL") return quiet;
      downloads++;
      return data([game(1, now - HOUR, { home: 1, away: 0 }), game(2, now + 7 * 24 * HOUR)]);
    };
    const keptNear = async () => ({ data: near, filled: false });
    // The feed shows the game under way, as kept: unchanged, through the small feed alone.
    const same = await run({ continentalKept: keptNear, fresh, scoreboard: async () => [gameEvent(near.fixtures[0]!, "in")] }, [ucl]);
    assert.deepEqual(same.continental.results, [{ league: "UCL", reason: "unchanged", why: "active", via: "scoreboard" }]);
    assert.equal(downloads, 0);
    // The final whistle: the season is downloaded, and the competition's data and outlook tags expire at once.
    const expired: string[] = [];
    const changed = await run({ continentalKept: keptNear, fresh, scoreboard: async () => [gameEvent(near.fixtures[0]!, "post", [1, 0])] }, [ucl], expired);
    assert.deepEqual(changed.continental.refreshed, ["UCL"]);
    assert.equal(downloads, 1);
    assert.deepEqual(expired, ["league:UCL", "league:UCL-outlook"]);
  });

  it("ESPN can't be read: nothing kept or expired, the run goes on (the next run tries again)", async () => {
    const expired: string[] = [];
    const result = await run({ continentalKept: async () => ({ filled: false }) }, [ucl, uel], expired);
    assert.deepEqual(result.continental.results.map((r) => r.reason), ["unavailable", "unavailable"]);
    assert.deepEqual(expired, []);
    assert.ok(result.results.length > 20, "the leagues were checked");
  });

  it("`?league=UCL` checks that one whatever the plan; a domestic league's code checks no continental competition", async () => {
    let downloads = 0;
    const deps = { continentalKept: async () => ({ data: quiet, filled: false }), fresh: async (league: { code: string }) => {
        if (league.code === "UCL") downloads++;
        return quiet;
      }, cups: [], continental: [ucl, uel] };
    const one = await refreshLeagues({ only: "UCL" }, { expire: () => {}, now, cached: async () => quiet, ...deps });
    assert.deepEqual(one.continental.results, [{ league: "UCL", reason: "unchanged", why: "forced", via: "season" }]);
    assert.equal(downloads, 1);
    const domestic = await refreshLeagues({ only: "PL" }, { expire: () => {}, now, cached: async () => quiet, ...deps });
    assert.equal(domestic.continental.checked, 0);
  });

  it("every continental competition the club pages read, by default (UCL, UEL, UECL, Libertadores, Sudamericana)", async () => {
    const asked: string[] = [];
    await refreshLeagues({ full: false }, { expire: () => {}, now, cached: async () => quiet, fresh: async () => quiet, cups: [], continentalKept: async (league) => (asked.push(league.code), { filled: false }) });
    assert.deepEqual(asked.sort(), ["LIB", "SUD", "UCL", "UECL", "UEL"]);
  });

  it("a cup's draw that isn't kept (Copa do Brasil, Coupe de France): kept by the run, nothing compared; without the keeper, skipped as before", async () => {
    const { CUPS } = await import("../config/cups.ts");
    const cups = CUPS.filter((c) => ["CDB", "CDF"].includes(c.code));
    const draw = { year: 2026, real: [], roundDates: {}, teams: [] };
    let downloads = 0;
    const kept = new Set<string>(["CDF"]);
    const result = await run({
      cups,
      continental: [],
      cupKept: async (cup) => {
        const filled = !kept.has(cup.code);
        kept.add(cup.code);
        return { draw, filled };
      },
      cupFresh: async () => (downloads++, draw),
    });
    assert.deepEqual(result.cups.filled, ["CDB"]);
    assert.deepEqual(result.cups.results.find((r) => r.cup === "CDF"), { cup: "CDF", reason: "skipped", why: "idle" });
    assert.equal(downloads, 0);
    const without = await run({ cups, continental: [], cupCached: async () => undefined });
    assert.deepEqual(without.cups.results.map((r) => [r.cup, r.reason, r.why]), [["CDB", "skipped", "cold"], ["CDF", "skipped", "cold"]]);
  });
});
