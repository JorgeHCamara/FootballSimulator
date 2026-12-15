import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import sharp from "sharp";
import ids from "../data/registry/badges.json" with { type: "json" };
import clubs from "../data/registry/clubs.json" with { type: "json" };
import { badgeId, localCrest } from "./crestImage.ts";

test("old saves and resized links resolve locally with the correct ID namespace", () => {
  const badge = "/badges/v2/64/7635.webp";
  assert.equal(localCrest("/badges/v1/64/7635.webp"), badge);
  assert.equal(localCrest("https://a.espncdn.com/i/teamlogos/soccer/500/7635.png"), badge);
  assert.equal(localCrest("https://a.espncdn.com/combiner/i?img=/i/teamlogos/soccer/500/7635.png&w=40&h=40"), badge);
  assert.equal(localCrest(badge, 72), "/badges/v2/160/7635.webp");
  assert.equal(badgeId("/crests/serie-c/20043.png"), 9303);
  assert.equal(badgeId("20043"), 20043);
  for (const src of ["https://example.org/7635.png", "/crests/../7635.png", "999999999", "0"]) {
    assert.equal(localCrest(src), undefined);
  }
});

test("each registered badge has distinct transparent table, header and card assets", async () => {
  const known = clubs.filter(c => c.crest);
  assert.deepEqual(ids, known.map(c => c.id).sort((a, b) => a - b));
  const seen = new Set<string>();
  for (const { id, crest, name } of known) {
    assert.equal(crest, localCrest(String(id)), name);
    for (const size of [64, 160, 128]) {
      const file = size === 128 ? `src/assets/card-badges/${id}.png` : "public" + localCrest(crest, size / 2);
      const bytes = readFileSync(file);
      const digest = createHash("sha256").update(bytes).digest("hex");
      assert.ok(!seen.has(digest), file);
      seen.add(digest);
      const image = sharp(bytes, { failOn: "warning" });
      const meta = await image.metadata();
      assert.equal(meta.format, size === 128 ? "png" : "webp", file);
      assert.equal(meta.width, size, file);
      assert.equal(meta.height, size, file);
      assert.ok(meta.hasAlpha, file);
      const alpha = await image.extractChannel("alpha").raw().toBuffer();
      assert.ok(alpha.some(a => a < 5) && alpha.some(a => a > 200), file);
    }
  }
});
