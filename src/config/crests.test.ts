import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import sharp from "sharp";
import { cornerAlphas, seeThrough } from "../lib/testdata/crests.ts";
import { localCrest } from "../lib/crestImage.ts";
import { CREST_CUTOUTS } from "./crestCutouts.ts";

const ROOT = join(import.meta.dirname, "../..");
const rochdale = CREST_CUTOUTS[303]!;

describe("crests that come with a background", () => {
  it("resolves the original and cut-out to the same optimized badge", () => {
    assert.equal(localCrest(rochdale.from), "/badges/v1/64/303.webp");
    assert.equal(localCrest(rochdale.crest), localCrest(rochdale.from));
  });

  it("has every cut-out saved: a transparent PNG, nothing see-through inside the crest", async () => {
    assert.ok(Object.keys(CREST_CUTOUTS).length > 0);
    for (const [id, cutout] of Object.entries(CREST_CUTOUTS)) {
      assert.equal(cutout.crest, `/crests/cutout/${id}.png`);
      const file = join(ROOT, "public", cutout.crest);
      assert.ok(existsSync(file), file);
      assert.ok(existsSync(join(ROOT, "scripts/data/crest-originals", `${id}.png`)), `${id}: original kept`);
      const { data, info } = await sharp(readFileSync(file)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      assert.deepEqual(cornerAlphas(data, info.width, info.height), [0, 0, 0, 0], id);
      assert.ok(seeThrough(data, info.width, info.height) < 0.01, `${id}: holes in the crest`);
    }
  });
});
