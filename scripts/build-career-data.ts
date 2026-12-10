// FootSimu Career's data file (issue #267, src/lib/career/buildData.ts): public/career/career.<hash>.txt, from the
// repository's committed clubs, priors and first odds snapshots. Run before `next dev` and `next build` (package.json),
// so next.config.ts finds it and hands its address to the page. Old files are removed.
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildCareerData, careerDataName } from "../src/lib/career/buildData.ts";

const dir = join(import.meta.dirname, "../public/career");
const body = buildCareerData();
const name = careerDataName(body);
mkdirSync(dir, { recursive: true });
for (const file of readdirSync(dir)) if (file !== name && /^career\.[0-9a-f]+\.txt$/.test(file)) rmSync(join(dir, file));
writeFileSync(join(dir, name), body);
console.log(`career data: public/career/${name}, ${body.split("\n").filter((l) => l.startsWith("L|")).length} leagues, ${(body.length / 1024).toFixed(1)} KB`);
