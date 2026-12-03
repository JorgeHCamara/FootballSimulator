import "./asyncLocalStorageShim.ts";
// The file itself (".js"): these modules also run outside Next (scripts, tests), whose Node needs the extension.
import { workUnitAsyncStorage } from "next/dist/server/app-render/work-unit-async-storage.external.js";

/*
 * Reads for a page that keeps its own clock (the home page: src/app/[locale]/page.tsx).
 *
 * A page is tagged with every data cache entry it reads (Next collects each
 * entry's tags, and its shortest revalidate, into the render's work-unit
 * store), so revalidating any of those tags expires the page. The home page
 * reads eleven leagues' data, outlooks and odds reports: it was rewritten, in
 * every language, whenever any of them changed. Inside `untracked`, the same
 * readers read the same entries (and still see their tags' expiries, so their
 * data is as fresh as the leagues' own pages'), but nothing is collected for
 * the page: it keeps only its own `revalidate`.
 *
 * Done by running the reads outside the work-unit store, as Next does for a
 * read with none (its scripts, Pages Router): workUnitAsyncStorage is Next's
 * own (not a public API), so src/lib/untrackedRead.test.ts and the build's
 * check (e2e/cost.cjs: the home page's cache tags) catch a Next that moves it.
 */
export function untracked<T>(work: () => Promise<T>): Promise<T> {
  return workUnitAsyncStorage.exit(work);
}
