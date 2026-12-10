"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { DivisionCode } from "../lib/myWorld.ts";
import type { WinnerRow } from "../lib/winners.ts";
import type { WorldCupCode } from "../lib/worldCountries.ts";

/**
 * The real Past Winners of My World's leagues and cups (src/data/history): a league's by its division, a cup's by
 * "cup:" and its code (the Copa do Brasil's, "cup:CDB": issue #270), so the two never clash. One without a file is absent.
 */
export type RealWinners = Partial<Record<DivisionCode | `cup:${WorldCupCode}`, WinnerRow[]>>;

/** Where they're read from (issue #179: a static file, src/lib/worldStatic.ts), not the page's HTML. */
const RealWinnersContext = createContext<string | null>(null);

export function PastWinnersProvider({ url, children }: { url: string; children: ReactNode }) {
  return <RealWinnersContext.Provider value={url}>{children}</RealWinnersContext.Provider>;
}

/** Each address's read, once per page (a second Past Winners view reuses the first's), and what it read. */
const reads = new Map<string, Promise<RealWinners>>();
const loaded = new Map<string, RealWinners>();
function read(url: string): Promise<RealWinners> {
  let promise = reads.get(url);
  if (!promise) {
    promise = fetch(url)
      .then((res) => (res.ok ? (res.json() as Promise<RealWinners>) : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((value) => {
        loaded.set(url, value);
        return value;
      })
      .catch((error: unknown) => {
        // Not kept: the next view tries again. Meanwhile the world's own seasons show alone.
        reads.delete(url);
        console.warn("my world: no real past winners:", error);
        return {};
      });
    reads.set(url, promise);
  }
  return promise;
}

/**
 * The real Past Winners, read when first `wanted` (the Past Winners view): undefined until they arrive, {} when they
 * can't be read (the world's own seasons then show alone).
 */
export function useRealWinners(wanted: boolean): RealWinners | undefined {
  const url = useContext(RealWinnersContext);
  // Already read (another league's view, a view opened before): at once, no loading state.
  const [winners, setWinners] = useState<RealWinners | undefined>(() => (url ? loaded.get(url) : undefined));
  useEffect(() => {
    if (!wanted || winners || !url) return;
    let live = true;
    void read(url).then((value) => live && setWinners(value));
    return () => {
      live = false;
    };
  }, [wanted, winners, url]);
  return url ? winners : {};
}
