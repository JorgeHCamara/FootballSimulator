// Production-only IndexNow ping after a refresh. Never exits non-zero: a failed ping must not fail the job.
//
//   node scripts/indexnow-ping.ts PL BSA
//   node scripts/indexnow-ping.ts --refresh-json '{"refreshed":["PL"]}'
//   INDEXNOW_SITE=https://footsimu.com node scripts/indexnow-ping.ts --published 'snapshots:PL:sha,xg:PL:sha'
//
// Sends Home, Career and Fan Leagues in every locale and the named competitions' own pages. See docs/INDEXNOW.md.

import { indexNowCodesFromRefresh, pingIndexNow } from "../src/lib/indexNow.ts";

const args = process.argv.slice(2);
const codes: string[] = [];

for (let i = 0; i < args.length; i++) {
  const arg = args[i]!;
  if (arg === "--refresh-json") {
    const raw = args[++i] ?? "";
    try {
      codes.push(...indexNowCodesFromRefresh(JSON.parse(raw) as unknown));
    } catch {
      console.warn("IndexNow skipped: refresh JSON could not be read");
    }
    continue;
  }
  if (arg === "--published") {
    codes.push(...indexNowCodesFromRefresh({ published: args[++i] ?? "" }));
    continue;
  }
  if (arg.startsWith("-")) {
    console.warn(`IndexNow skipped: unknown flag ${arg}`);
    continue;
  }
  codes.push(arg);
}

if (!codes.length) {
  console.log("IndexNow: nothing refreshed, nothing to send.");
} else {
  await pingIndexNow({
    site: process.env.INDEXNOW_SITE ?? process.env.SITE_URL ?? process.env.SITE,
    leagueCodes: codes,
  });
}
