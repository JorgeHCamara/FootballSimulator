/*
 * The header search's club index (src/lib/siteSearchIndex.ts), written to public/search/clubs.<hash>.txt before
 * every build and dev server (package.json: build, dev). next.config.ts gives the browser its address
 * (NEXT_PUBLIC_SEARCH_INDEX) and has the CDN keep it for a year. Earlier copies are removed. Reads only the
 * repository's files: no feed is called.
 *
 *   node scripts/build-search-index.ts
 */
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildSearchIndex, searchIndexName } from "../src/lib/siteSearchIndex.ts";

const dir = join(dirname(fileURLToPath(import.meta.url)), "../public/search");
const body = buildSearchIndex();
const name = searchIndexName(body);
mkdirSync(dir, { recursive: true });
for (const old of readdirSync(dir)) if (old !== name && /^clubs\..+\.(json|txt)$/.test(old)) rmSync(join(dir, old));
writeFileSync(join(dir, name), body);
const leagues = body.split("\n").filter((line) => line.startsWith("#")).length;
console.log(`search index: ${body.split("\n").length - leagues} clubs of ${leagues} leagues, ${Buffer.byteLength(body)} bytes, public/search/${name}`);
