import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import sharp from "sharp";
import { BATTLES, battleArtwork } from "./battles.ts";

test("static photos have matching mobile and desktop AVIF and WebP variants", async () => {
  const root = "public/photos/";
  const names = new Set(readdirSync(root, { recursive: true, encoding: "utf8" })
    .map(file => file.replaceAll("\\", "/")).filter(file => file.endsWith(".avif"))
    .map(file => file.replace(/(-phone)?\.v1\.avif$/, "")));
  for (const battle of BATTLES) {
    const name = battleArtwork(battle).slice(1, -5);
    assert.ok(names.has(name) && names.has(name + "-small"), name);
  }
  for (const url of readFileSync("src/app/photos.css", "utf8").matchAll(/url\("\/photos\/(.+?)\.v1\.avif"\)/g)) {
    assert.ok(names.has(url[1]!.replace(/-phone$/, "")), url[1]);
  }
  for (const name of ["volley", "career-kit", "career-cover", "mode-world", "mode-quiz", "fan-polls-cover", "fan-leagues-card"]) {
    assert.ok(names.has(name), name);
  }
  for (const name of names) {
    let desktop = 0;
    for (const suffix of ["", "-phone"]) {
      const base = root + name + suffix;
      const avif = await sharp(base + ".v1.avif").metadata();
      const webp = await sharp(base + ".v1.webp").metadata();
      assert.equal(avif.compression, "av1", base);
      assert.equal(webp.format, "webp", base);
      assert.deepEqual([avif.width, avif.height, avif.hasAlpha], [webp.width, webp.height, webp.hasAlpha], base);
      if (suffix) assert.ok(avif.width < desktop, base);
      else desktop = avif.width;
    }
  }
});
