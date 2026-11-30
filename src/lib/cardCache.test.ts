import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CARD_CACHE_HEADERS, CARD_NOT_FOUND_HEADERS, crestsDrawn } from "./cardCache.ts";
import { firstCardThatRenders } from "./cardFallback.ts";

const maxAge = (header: string | null, key: "max-age" | "s-maxage") => Number(new RegExp(`(?:^|[ ,])${key}=(\\d+)`).exec(header ?? "")?.[1]);
const card = (cache: keyof typeof CARD_CACHE_HEADERS) => async () => new Response(new Uint8Array([1, 2, 3]), { headers: { "Content-Type": "image/png", ...CARD_CACHE_HEADERS[cache] } });
const broken = async (): Promise<Response> => {
  throw new Error("can't draw");
};

describe("share cards: how long they're kept", () => {
  it("keeps a card that can't change far longer than a live one, and a stand-in briefly", () => {
    const cdn = (cache: keyof typeof CARD_CACHE_HEADERS) => maxAge(CARD_CACHE_HEADERS[cache]["Cache-Control"], "s-maxage");
    assert.equal(cdn("final"), 31536000);
    assert.equal(cdn("live"), 259200, "three days at the CDN: a card may lag its page by a few days");
    assert.equal(maxAge(CARD_CACHE_HEADERS.live["Cache-Control"], "max-age"), 3600, "browsers keep an hour, as before");
    assert.equal(cdn("brief"), 300);
    for (const cache of ["final", "live", "brief"] as const) assert.match(CARD_CACHE_HEADERS[cache]["Cache-Control"], /^public, /);
  });

  it("sends every card that isn't a stand-in with long-lived CDN headers: days, then stale while it's drawn again", () => {
    assert.equal(CARD_CACHE_HEADERS.live["Cache-Control"], "public, max-age=3600, s-maxage=259200, stale-while-revalidate=604800");
    assert.equal(CARD_CACHE_HEADERS.final["Cache-Control"], "public, max-age=86400, s-maxage=31536000, stale-while-revalidate=604800");
    for (const cache of ["final", "live"] as const) {
      const header = CARD_CACHE_HEADERS[cache]["Cache-Control"];
      assert.ok(maxAge(header, "s-maxage") >= 259200, `${cache}: at least three days at the CDN`);
      assert.match(header, /stale-while-revalidate=604800/, `${cache}: a week stale while it's drawn again`);
      assert.doesNotMatch(header, /no-store|no-cache|private/);
    }
    // An address that names nothing: a day, without drawing anything.
    assert.equal(CARD_NOT_FOUND_HEADERS["Cache-Control"], "public, max-age=3600, s-maxage=86400");
  });

  it("counts a card's crests as drawn only when every one asked for is on it", () => {
    assert.equal(crestsDrawn([]), true);
    assert.equal(crestsDrawn([["https://a/1.png", "data:image/png;base64,AA"]]), true);
    // A club without a crest has nothing to miss.
    assert.equal(crestsDrawn([[undefined, undefined], ["https://a/1.png", "data:image/png;base64,AA"]]), true);
    assert.equal(crestsDrawn([["https://a/1.png", "data:image/png;base64,AA"], ["https://a/2.png", undefined]]), false);
  });

  it("returns the first card as it is, and any fallback as a stand-in, kept briefly", async () => {
    const first = await firstCardThatRenders([card("final"), card("live")]);
    assert.equal(first.status, 200);
    assert.equal(first.headers.get("Cache-Control"), CARD_CACHE_HEADERS.final["Cache-Control"]);
    assert.equal(first.headers.get("Content-Type"), "image/png");
    assert.deepEqual([...new Uint8Array(await first.arrayBuffer())], [1, 2, 3]);

    const fallback = await firstCardThatRenders([broken, card("final")]);
    assert.equal(fallback.status, 200);
    assert.equal(fallback.headers.get("Cache-Control"), CARD_CACHE_HEADERS.brief["Cache-Control"]);
    assert.equal(fallback.headers.get("Content-Type"), "image/png");

    const empty = async () => new Response(new Uint8Array(), { headers: CARD_CACHE_HEADERS.final });
    const afterEmpty = await firstCardThatRenders([empty, card("live")]);
    assert.equal(afterEmpty.headers.get("Cache-Control"), CARD_CACHE_HEADERS.brief["Cache-Control"]);

    assert.equal((await firstCardThatRenders([broken])).status, 500);
  });
});
