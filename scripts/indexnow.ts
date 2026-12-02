// IndexNow (issue #178): tells Bing (and Yandex, Seznam, Naver) which of the site's addresses are new, changed or
// gone since the last run, from the live sitemap. Run by .github/workflows/indexnow.yml, never by the site: no
// route, no runtime cost. See docs/INDEXNOW.md.
//
//   node scripts/indexnow.ts                        diff against INDEXNOW_STATE, send, save the new list
//   INDEXNOW_DRY_RUN=1 node scripts/indexnow.ts     print what would be sent, send nothing (the list is still saved
//                                                   only when INDEXNOW_SAVE_DRY_RUN=1, so a dry run doesn't hide changes)
//
// INDEXNOW_STATE: the last run's list (default .indexnow/urls.json; the workflow keeps it in the Actions cache, never
// in the repository). Without one (the first run), every address in the sitemap is sent once.
// INDEXNOW_BASE: the site to read (default https://footsimu.com). A failed request is logged; the script still exits 0
// so it never fails another job.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { INDEXNOW_BATCH, INDEXNOW_ENDPOINT, INDEXNOW_HOST, INDEXNOW_KEY, INDEXNOW_KEY_LOCATION } from "../src/config/indexNow.ts";
import { batches, diffSitemaps, parseSitemap, sitemapPieces, toSubmit, type SitemapState } from "../src/lib/indexNowDiff.ts";

const base = (process.env.INDEXNOW_BASE ?? `https://${INDEXNOW_HOST}`).replace(/\/$/, "");
const statePath = process.env.INDEXNOW_STATE ?? ".indexnow/urls.json";
const dryRun = process.env.INDEXNOW_DRY_RUN === "1";

async function get(url: string): Promise<string> {
  const res = await fetch(url, { headers: { "user-agent": "footsimu-indexnow" } });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.text();
}

/** Every address in the live sitemap (its index and each piece), with its lastmod. */
async function liveSitemap(): Promise<SitemapState> {
  const index = await get(`${base}/sitemap.xml`);
  // A piece's address is the site's canonical host; read it from the base given (a preview, localhost).
  const pieces = sitemapPieces(index).map((loc) => `${base}${new URL(loc).pathname}`);
  const texts = pieces.length ? await Promise.all(pieces.map(get)) : [index];
  return Object.assign({}, ...texts.map(parseSitemap)) as SitemapState;
}

async function readState(): Promise<SitemapState | undefined> {
  try {
    return JSON.parse(await readFile(statePath, "utf8")) as SitemapState;
  } catch {
    return undefined;
  }
}

const current = await liveSitemap();
const previous = await readState();
const diff = diffSitemaps(previous, current);
const urls = toSubmit(diff);
console.log(
  `${Object.keys(current).length} addresses in the sitemap at ${base}; ${previous ? `last run's list: ${Object.keys(previous).length}` : "no last run (first run: all of them)"}.`,
);
console.log(`new ${diff.added.length}, changed ${diff.changed.length}, removed ${diff.removed.length}, unchanged ${diff.unchanged.length}: ${urls.length} to send.`);

let ok = true;
for (const [i, urlList] of batches(urls, INDEXNOW_BATCH).entries()) {
  if (dryRun) {
    console.log(`[dry run] request ${i + 1}: ${urlList.length} addresses`);
    for (const url of urlList) console.log(`  ${url}`);
    continue;
  }
  try {
    const res = await fetch(INDEXNOW_ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json; charset=utf-8" },
      body: JSON.stringify({ host: INDEXNOW_HOST, key: INDEXNOW_KEY, keyLocation: INDEXNOW_KEY_LOCATION, urlList }),
    });
    // 200: received; 202: received, the key is still being checked. Anything else is logged, not thrown.
    console.log(`request ${i + 1}: ${urlList.length} addresses, HTTP ${res.status}${res.ok ? "" : ` ${(await res.text()).slice(0, 300)}`}`);
    ok &&= res.ok;
  } catch (error) {
    console.log(`request ${i + 1}: ${urlList.length} addresses, failed: ${String(error)}`);
    ok = false;
  }
}

// The new list is kept when everything was sent (else the next run sends these again), or on a dry run when asked.
if ((!dryRun && ok) || (dryRun && process.env.INDEXNOW_SAVE_DRY_RUN === "1")) {
  await mkdir(dirname(statePath), { recursive: true });
  await writeFile(statePath, JSON.stringify(current));
  console.log(`saved ${Object.keys(current).length} addresses to ${statePath}`);
} else if (!dryRun) {
  console.log("not saved: the next run sends these again");
}
