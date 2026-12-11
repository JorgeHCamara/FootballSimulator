import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it, mock } from "node:test";
import { countingCrests, crestFields } from "./cardCrestStats.ts";
import { CrestMemo, crestDataUri } from "./cardCrests.ts";
import { perfLine, PERF_LINE_MAX } from "./perfLog.ts";

/*
 * Issue #284: a card's crests from disk where the function has them, else over HTTP as before, then from the
 * instance's memory; a crest that can't be drawn gives undefined (the card draws the initials) and isn't kept.
 */

const OWN = "/crests/serie-c/20017.png";
const ownBytes = readFileSync(join(process.cwd(), "public", OWN));
const ownUri = `data:image/png;base64,${ownBytes.toString("base64")}`;
const ESPN = "https://a.espncdn.com/i/teamlogos/soccer/500/86.png";
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
/** A folder with no public/crests: a card function on Vercel. */
const noCrests = mkdtempSync(join(tmpdir(), "footsimu-crests-"));
const env = { NEXT_PUBLIC_SITE_URL: "https://footsimu.com", VERCEL_PROJECT_PRODUCTION_URL: "footsimu.com" };

const image = (bytes: Buffer, type: string) => new Response(new Uint8Array(bytes), { status: 200, headers: { "content-type": type } });

afterEach(() => mock.restoreAll());

describe("a card's crests (issue #284)", () => {
  it("reads the site's own crest from disk when the function has it, without a fetch", async () => {
    const fetchMock = mock.method(globalThis, "fetch", async () => assert.fail("no fetch for a crest on disk"));
    const { result, stats } = countingCrests(() => crestDataUri(OWN, { env, memo: new CrestMemo() }));
    assert.equal(await result, ownUri);
    assert.deepEqual([stats.net, stats.disk, stats.mem], [0, 1, 0]);
    assert.ok(stats.ms >= 0);
    assert.equal(fetchMock.mock.callCount(), 0);
  });

  it("falls back to the site's static files as before when it isn't on disk (or reading from disk is off)", async () => {
    const urls: string[] = [];
    mock.method(globalThis, "fetch", async (url: string) => {
      urls.push(url);
      return image(ownBytes, "image/png");
    });
    const { result, stats } = countingCrests(() => crestDataUri(OWN, { env, memo: new CrestMemo(), root: noCrests }));
    assert.equal(await result, ownUri, "the same bytes, so the same card");
    assert.deepEqual(urls, [`https://footsimu.com${OWN}`]);
    assert.equal(stats.net, 1);
    assert.equal(stats.disk, 0);
    assert.equal(await crestDataUri(OWN, { env: { ...env, FOOTSIMU_CRESTS_FROM_DISK: "0" }, memo: new CrestMemo() }), ownUri);
    assert.equal(urls.length, 2);
  });

  it("serves a crest drawn once from the instance's memory: no second read or fetch", async () => {
    const fetchMock = mock.method(globalThis, "fetch", async () => image(JPEG, "image/jpeg"));
    const memo = new CrestMemo();
    const first = countingCrests(async () => [await crestDataUri(ESPN, { env, memo }), await crestDataUri(OWN, { env, memo })]);
    assert.deepEqual(await first.result, [`data:image/jpeg;base64,${JPEG.toString("base64")}`, ownUri]);
    assert.deepEqual([first.stats.net, first.stats.disk, first.stats.mem], [1, 1, 0]);
    const again = countingCrests(async () => [await crestDataUri(ESPN, { env, memo }), await crestDataUri(OWN, { env, memo })]);
    assert.deepEqual(await again.result, await first.result);
    assert.deepEqual([again.stats.net, again.stats.disk, again.stats.mem], [0, 0, 2]);
    assert.equal(fetchMock.mock.callCount(), 1);
  });

  it("loads a crest asked for twice at once only once (a movers card in two languages)", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const fetchMock = mock.method(globalThis, "fetch", async () => {
      await gate;
      return image(JPEG, "image/jpeg");
    });
    const memo = new CrestMemo();
    const a = countingCrests(() => crestDataUri(ESPN, { env, memo }));
    const b = countingCrests(() => crestDataUri(ESPN, { env, memo }));
    release();
    assert.equal(await a.result, await b.result);
    assert.equal(fetchMock.mock.callCount(), 1);
    assert.deepEqual([a.stats.net, a.stats.mem, b.stats.net, b.stats.mem], [1, 0, 0, 1]);
    assert.equal(memo.loading.size, 0, "nothing left loading");
  });

  it("a crest that fails gives undefined (the card draws the initials) and isn't kept: the next card tries again", async () => {
    const memo = new CrestMemo();
    mock.method(globalThis, "fetch", async () => {
      throw new Error("timeout");
    });
    assert.equal(await crestDataUri(ESPN, { env, memo }), undefined);
    assert.equal(await crestDataUri(OWN, { env, memo, root: noCrests }), undefined);
    mock.restoreAll();
    mock.method(globalThis, "fetch", async () => new Response("<html>", { status: 200, headers: { "content-type": "text/html" } }));
    assert.equal(await crestDataUri(ESPN, { env, memo }), undefined, "not an image");
    mock.restoreAll();
    mock.method(globalThis, "fetch", async () => image(Buffer.from("not a png"), "image/png"));
    assert.equal(await crestDataUri(ESPN, { env, memo }), undefined, "says PNG, isn't");
    assert.equal(memo.size, 0);
    mock.restoreAll();
    const fetchMock = mock.method(globalThis, "fetch", async () => image(JPEG, "image/jpeg"));
    assert.ok(await crestDataUri(ESPN, { env, memo }));
    assert.equal(fetchMock.mock.callCount(), 1);
    assert.equal(await crestDataUri(undefined, { env, memo }), undefined, "no crest asked for");
  });

  it("keeps at most its size in bytes (16 MB by default), the least recently used going first, and each crest a day at most", () => {
    const memo = new CrestMemo(10, 1000);
    memo.set("a", "aaaa", 0);
    memo.set("b", "bbbb", 0);
    assert.equal(memo.get("a", 1), "aaaa", "a used again: b is now the oldest");
    memo.set("c", "cccc", 2);
    assert.equal(memo.get("b", 3), undefined);
    assert.deepEqual([memo.size, memo.keptBytes], [2, 8]);
    assert.equal(memo.get("c", 1003), undefined, "past its day");
    memo.set("big", "x".repeat(11), 4);
    assert.equal(memo.get("big", 5), undefined, "larger than the whole memory: not kept");
    assert.equal(new CrestMemo().get("anything"), undefined);
  });

  it("adds its counts to the card's [perf] line, which still fits", () => {
    assert.deepEqual(crestFields({ net: 0, disk: 0, mem: 0, ms: 0 }), {}, "a card without crests: nothing added");
    const fields = crestFields({ net: 3, disk: 1, mem: 14, ms: 212.6 });
    assert.deepEqual(fields, { crestNet: 3, crestDisk: 1, crestMem: 14, crestMs: 213 });
    const line = perfLine({ op: "og-image", key: "/pt/brasileirao-serie-a/odds/38/movers-image", ms: 1234, cache: "miss", route: "movers", locale: "pt", status: 200, kb: 143, sMaxAge: 31536000, snapshot: "kept", ...fields });
    assert.ok(Buffer.byteLength(`[perf] ${line}`) <= PERF_LINE_MAX);
    assert.match(line, /"crestNet":3,"crestDisk":1,"crestMem":14,"crestMs":213\}$/);
  });
});
