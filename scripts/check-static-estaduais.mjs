// Fail before uploading a preview if a state simulator becomes dynamic or uses ISR.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";

const { routes } = JSON.parse(readFileSync(".next/prerender-manifest.json", "utf8"));
let total = 0;
for (const slug of ["paulista", "carioca", "gaucho", "mineiro", "catarinense", "alagoano", "paranaense", "baiano", "cearense", "goiano", "pernambucano"]) {
  for (const lang of ["pt", "en", "es"]) {
    const path = "/" + lang + "/" + slug;
    assert.equal(routes[path]?.initialRevalidateSeconds, false, path + " must be static");
    const html = readFileSync(".next/server/app" + path + ".html", "utf8");
    assert.ok(html.includes('data-state-source="seed"'), path + " has no schedule");
    assert.ok(html.includes("raw.githubusercontent.com/JorgeHCamara/FootballSimulator/season-data/"), path);
    assert.doesNotMatch(html, /href="[^"]*\/(team|match)\//);
    assert.ok(html.includes('class="sim-mast-title"') && html.includes('class="mast-season"'), path + " missing league masthead");
    total += gzipSync(html).length;
  }
}
console.log("33 static Estadual pages, no timed regeneration. Combined gzipped HTML:", total, "bytes");
