// Fail before uploading a preview if a state simulator becomes dynamic or uses ISR.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";

const { routes } = JSON.parse(readFileSync(".next/prerender-manifest.json", "utf8"));
const directory = readFileSync("public/llms.txt", "utf8");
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
    const graph = [...html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>(.*?)<\/script>/gs)]
      .flatMap(m => JSON.parse(m[1])["@graph"] ?? []);
    const app = graph.find(item => item["@type"] === "WebApplication" && item.url?.endsWith(path));
    assert.ok(app?.inLanguage === lang && app.description && app.isAccessibleForFree, path + " missing simulator data");
    assert.ok(graph.some(item => item["@type"] === "BreadcrumbList" && item.itemListElement.at(-1).item === app.url), path);
    assert.ok(directory.includes("(https://footsimu.com" + path + ")"), path + " absent from llms.txt");
    total += gzipSync(html).length;
  }
}
console.log("33 static Estadual pages, no timed regeneration. Combined gzipped HTML:", total, "bytes");
