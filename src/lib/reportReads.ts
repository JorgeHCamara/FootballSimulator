import { after } from "next/server";
import { perfLog } from "./perfLog.ts";
import { readsEntry, readsSoFar } from "./requestScope.ts";

/**
 * One `[perf]` line for the render being made (#222): {"op":"cache-reads","route":"match","reads":24,"writes":1,
 * "top":"league-data=3,…"}, how many data cache entries it read (each a billed Runtime Cache read on Vercel), how many
 * of them it had to make and which entries it read most. Logged after the response (`after`), by which time the page
 * has read everything; the counter is the render's own (src/lib/requestScope.ts). Call it once at the top of a page.
 * Nothing outside a Next.js render (scripts, tests): no `after` there.
 */
export function reportReads(route: string): void {
  try {
    const counter = readsSoFar();
    after(() => perfLog(readsEntry(route, counter)));
  } catch {
    // Not in a request: nothing to report.
  }
}
