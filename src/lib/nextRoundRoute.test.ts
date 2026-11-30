import assert from "node:assert/strict";
import { AsyncLocalStorage } from "node:async_hooks";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import type { CompetitionConfig } from "../config/competitions.ts";
import { isCacheOnly } from "./cacheOnly.ts";
import type { NextUpView } from "./nextUpView.ts";

// Next's server sets this before any of its storage modules load; a plain Node test has to (see untrackedRead.test.ts).
(globalThis as { AsyncLocalStorage?: typeof AsyncLocalStorage }).AsyncLocalStorage ??= AsyncLocalStorage;
const { workUnitAsyncStorage } = await import("next/dist/server/app-render/work-unit-async-storage.external.js");
const { loadNextUpView } = await import("./nextUpView.ts");
const { NEXT_ROUND_CACHE, NO_DATA_CACHE, NOT_FOUND_CACHE, nextRoundResponse } = await import("./nextRoundRoute.ts");

/*
 * /api/next-round (src/lib/nextRoundRoute.ts) only reads what the
 * competitions' own pages have put in the data cache: it never asks ESPN (or
 * any feed) and never runs a simulation. Here there is no data cache at all,
 * so every read of a feed would be a real request: none may happen, and the
 * answer is "no data", kept a minute.
 */

const view: NextUpView = { slug: "premier-league", name: "Premier League", cup: false, round: "Matchday 14", page: "/premier-league", tz: "Europe/London", total: 0, games: [] };

/** Fails the test if anything is fetched. */
const noFetch = (async (input: unknown) => assert.fail(`nothing may be fetched (${String(input)})`)) as typeof fetch;

async function withoutFetch<T>(work: () => Promise<T>): Promise<T> {
  const real = globalThis.fetch;
  globalThis.fetch = noFetch;
  try {
    return await work();
  } finally {
    globalThis.fetch = real;
  }
}

describe("/api/next-round", () => {
  it("answers the picker's competitions only: anything else is a 404 kept a day, before anything is read", async () => {
    let loads = 0;
    const load = async () => {
      loads++;
      return view;
    };
    for (const [locale, slug] of [
      ["en", "not-a-league"],
      ["en", "wp-login.php"],
      ["fr", "premier-league"],
      ["en", ""],
    ] as const) {
      const res = await nextRoundResponse(locale, slug, load);
      assert.equal(res.status, 404, `${locale}/${slug}`);
      assert.equal(res.headers.get("Cache-Control"), NOT_FOUND_CACHE);
      assert.match(NOT_FOUND_CACHE, /s-maxage=86400/);
    }
    assert.equal(loads, 0);
  });

  it("reads inside cacheOnly, untracked, and is kept by the CDN half an hour, then served stale while renewed", async () => {
    let inside = false;
    let store: unknown = "unset";
    const outer = { type: "request", tags: [] } as never;
    const res = await workUnitAsyncStorage.run(outer, () =>
      nextRoundResponse("pt", "premier-league", async (c: CompetitionConfig) => {
        inside = isCacheOnly();
        store = workUnitAsyncStorage.getStore();
        assert.equal(c.slug, "premier-league");
        return view;
      }),
    );
    assert.equal(inside, true);
    assert.equal(store, undefined, "untracked: outside the work-unit store, so no tags or clock are collected");
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("Cache-Control"), "public, s-maxage=1800, stale-while-revalidate=86400");
    assert.equal(NEXT_ROUND_CACHE, "public, s-maxage=1800, stale-while-revalidate=86400");
    assert.deepEqual(await res.json(), view);
  });

  it("never asks ESPN or runs a season when the data cache has nothing: 'no data', kept a minute", async () => {
    for (const slug of ["premier-league", "fa-cup", "copa-do-brasil", "champions-league", "brasileirao"]) {
      const start = performance.now();
      const res = await withoutFetch(() => nextRoundResponse("en", slug, loadNextUpView));
      assert.equal(res.status, 200, slug);
      assert.equal(res.headers.get("Cache-Control"), NO_DATA_CACHE);
      assert.equal(NO_DATA_CACHE, "public, s-maxage=60");
      const body = (await res.json()) as { none: boolean; page: string };
      assert.equal(body.none, true);
      assert.equal(body.page, `/${slug}`);
      // A season's 10,000 runs take seconds; the refusal is at once.
      assert.ok(performance.now() - start < 1500, `${slug}: refused before any work`);
    }
  });

  it("has no way to the feeds or the simulation in its own code", () => {
    const files = ["./nextRoundRoute.ts", "./nextUpView.ts", "./nextRound.ts", "../app/api/next-round/[locale]/[slug]/route.ts"];
    for (const file of files) {
      const source = readFileSync(new URL(file, import.meta.url), "utf8");
      for (const forbidden of [/montecarlo/i, /runMonteCarlo/, /simulateFixtures/, /simulateCup/, /simulateScore/, /from "\.\/espn\.ts"/, /espnFetch|fetchEspn/, /footballData/, /revalidateTag|revalidatePath|unstable_cache/]) {
        assert.doesNotMatch(source, forbidden, `${file} must not use ${forbidden}`);
      }
    }
  });
});
