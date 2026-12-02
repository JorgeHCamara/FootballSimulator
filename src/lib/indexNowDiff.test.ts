import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { INDEXNOW_BATCH, INDEXNOW_KEY, INDEXNOW_KEY_LOCATION } from "../config/indexNow.ts";
import { batches, diffSitemaps, parseSitemap, sitemapPieces, toSubmit } from "./indexNowDiff.ts";

const u = (path: string) => `https://footsimu.com${path}`;

describe("IndexNow: the sitemap against the last run's (issue #178)", () => {
  it("added, changed (another lastmod), removed and unchanged addresses", () => {
    const previous = { [u("/en")]: "2026-12-01", [u("/en/premier-league")]: "2026-11-30", [u("/en/premier-league/chances/title")]: "" };
    const current = { [u("/en")]: "2026-12-01", [u("/en/premier-league")]: "2026-12-02", [u("/en/quiz")]: "2026-12-02" };
    const diff = diffSitemaps(previous, current);
    assert.deepEqual(diff, {
      added: [u("/en/quiz")],
      changed: [u("/en/premier-league")],
      removed: [u("/en/premier-league/chances/title")],
      unchanged: [u("/en")],
    });
    assert.deepEqual(toSubmit(diff), [u("/en/quiz"), u("/en/premier-league"), u("/en/premier-league/chances/title")]);
  });

  it("the first run (no previous list): every address once; nothing changed: nothing to send", () => {
    const current = { [u("/en")]: "", [u("/pt")]: "" };
    assert.deepEqual(toSubmit(diffSitemaps(undefined, current)), [u("/en"), u("/pt")]);
    assert.deepEqual(toSubmit(diffSitemaps(current, current)), []);
  });

  it("at most 10,000 addresses a request", () => {
    assert.equal(INDEXNOW_BATCH, 10_000);
    const urls = Array.from({ length: 23_456 }, (_, i) => u(`/en/x-${i}`));
    const sent = batches(urls, INDEXNOW_BATCH);
    assert.deepEqual(sent.map((b) => b.length), [10_000, 10_000, 3_456]);
    assert.deepEqual(sent.flat(), urls);
    assert.deepEqual(batches([], INDEXNOW_BATCH), []);
    assert.deepEqual(batches(urls.slice(0, 10_000), INDEXNOW_BATCH).length, 1);
    assert.throws(() => batches(urls, 0));
  });

  it("reads a sitemap index's pieces and a piece's addresses with their lastmod", () => {
    const index = `<?xml version="1.0"?><sitemapindex><sitemap><loc>https://footsimu.com/sitemaps/sitemap/site.xml</loc></sitemap><sitemap><loc>https://footsimu.com/sitemaps/sitemap/premier-league.xml</loc></sitemap></sitemapindex>`;
    assert.deepEqual(sitemapPieces(index), ["https://footsimu.com/sitemaps/sitemap/site.xml", "https://footsimu.com/sitemaps/sitemap/premier-league.xml"]);
    const piece = `<urlset><url><loc>${u("/en")}</loc><lastmod>2026-12-02T06:00:00.000Z</lastmod></url><url>\n<loc>${u("/en/about")}</loc>\n</url></urlset>`;
    assert.deepEqual(parseSitemap(piece), { [u("/en")]: "2026-12-02T06:00:00.000Z", [u("/en/about")]: "" });
    assert.deepEqual(sitemapPieces(piece), []);
  });

  it("the key file serves the key (public/{key}.txt), an IndexNow-valid key", () => {
    assert.match(INDEXNOW_KEY, /^[A-Za-z0-9-]{8,128}$/);
    assert.equal(readFileSync(new URL(`../../public/${INDEXNOW_KEY}.txt`, import.meta.url), "utf8"), INDEXNOW_KEY);
    assert.equal(INDEXNOW_KEY_LOCATION, `https://footsimu.com/${INDEXNOW_KEY}.txt`);
  });
});
