import { AsyncLocalStorage } from "node:async_hooks";
import { cache } from "react";
import type { PerfEntry } from "./perfLog.ts";

/*
 * What is shared within one request (#222): the loaders that a page and its metadata both call, and a count of the data
 * cache reads the request makes.
 *
 * Every data cache read is a billed Runtime Cache read on Vercel. React's `cache()` keys a call by the identity of its
 * arguments, so two calls with equal but distinct objects (the league's data as the metadata read it and as the page
 * read it) each read the same entries again. `memoPerRequest` keys the call by a string made of primitives instead
 * (the league's code, its data's version…), so equal inputs read once whichever objects carry them.
 *
 * The scope is React's `cache()` (one per server render, shared by the page and its metadata), or, outside a render
 * (tests, scripts, a route that opts in), an AsyncLocalStorage store from `withRequestScope`.
 */

/** The reads and writes of the data cache one request has made, in total and by what was read ("league-data"…). */
export interface ReadCounter {
  reads: number;
  writes: number;
  byOp: Map<string, number>;
  /**
   * What a page says about its reads besides the counts, by field (#275: the club page's other competitions,
   * "club": "CDB=ok,ICC=behind"), shown in full on its cache-reads line, never cut to the top readers.
   */
  notes: Map<string, string>;
  /** performance.now() when the scope began, for the line's ms. */
  start: number;
}

interface RequestScope {
  memo: Map<string, Promise<unknown>>;
  counter: ReadCounter;
}

const newScope = (): RequestScope => ({ memo: new Map(), counter: { reads: 0, writes: 0, byOp: new Map(), notes: new Map(), start: performance.now() } });

const stored = new AsyncLocalStorage<RequestScope>();
const rendered = cache(newScope);

/** This request's scope: an explicit one (withRequestScope), else this render's. */
const scope = (): RequestScope => stored.getStore() ?? rendered();

/** Runs `work` with a scope of its own (tests, scripts), and returns what it returns. */
export const withRequestScope = <T,>(work: () => T): T => stored.run(newScope(), work);

/**
 * One answer per key per request: the first caller's work is shared by every later one (a rejection too, as React's
 * cache does). The key is made of primitives, never object identity.
 */
export function memoPerRequest<T>(key: string, work: () => Promise<T>): Promise<T> {
  const { memo } = scope();
  const known = memo.get(key);
  if (known) return known as Promise<T>;
  const made = work();
  memo.set(key, made);
  return made as Promise<T>;
}

/** A data cache read of `op` ("league-data", "league-outlook"…) by this request. */
export function countRead(op: string): void {
  const { counter } = scope();
  counter.reads++;
  counter.byOp.set(op, (counter.byOp.get(op) ?? 0) + 1);
}

/** A note on this request's cache-reads line (`field`: its value; a later note on the same field replaces it). */
export function noteReads(field: string, value: string): void {
  scope().counter.notes.set(field, value);
}

/** A data cache write (an entry computed and stored: the read missed) by this request. */
export function countWrite(): void {
  scope().counter.writes++;
}

/** The counter of this request so far. */
export const readsSoFar = (): ReadCounter => scope().counter;

/** The [perf] fields for a request's counter: its totals and its top readers ("league-data=3,league-pages=2"). */
export function readsEntry(route: string, counter: ReadCounter, top = 4): PerfEntry & { reads: number; writes: number; top: string } {
  const readers = [...counter.byOp.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, top);
  return {
    op: "cache-reads",
    key: route,
    ms: performance.now() - counter.start,
    cache: "hit" as const,
    route,
    reads: counter.reads,
    writes: counter.writes,
    // Before the top readers: a line too long for perfLine loses its last fields first.
    ...Object.fromEntries(counter.notes),
    top: readers.map(([op, n]) => `${op}=${n}`).join(","),
  };
}
