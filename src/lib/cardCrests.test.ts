import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { countingCrests, crestFields } from "./cardCrestStats.ts";
import { CrestMemo, crestDataUri } from "./cardCrests.ts";
import { perfLine, PERF_LINE_MAX } from "./perfLog.ts";

describe("local share badges", () => {
  it("reads once from disk, coalesces aliases, then reuses memory without HTTP", async t => {
    const net = t.mock.method(globalThis, "fetch", () => { throw Error("unexpected network"); });
    const memo = new CrestMemo();
    const read = () => crestDataUri("/badges/v1/64/7635.webp", { memo });
    const {result, stats} = countingCrests(() => Promise.all([
      read(), crestDataUri("https://a.espncdn.com/i/teamlogos/soccer/500/7635.png", { memo }),
    ]));
    const [a, b] = await result;
    assert.equal(a, "data:image/png;base64," + readFileSync("src/assets/card-badges/7635.png").toString("base64"));
    assert.equal(b, a);
    assert.equal(stats.disk, 1);
    assert.equal(stats.mem, 1);
    assert.equal(await read(), a);
    assert.equal(await crestDataUri("/crests/168.png", {root: "missing", memo}), undefined);
    assert.equal(await crestDataUri("https://invalid.example/badge.png"), undefined);
    assert.equal(await crestDataUri(undefined), undefined);
    assert.equal(net.mock.callCount(), 0);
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
