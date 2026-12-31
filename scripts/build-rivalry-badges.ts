import { writeFile } from "node:fs/promises";
import sharp from "sharp";
import { CLUB_BATTLES } from "../src/config/battles.ts";
import { localCrest } from "../src/lib/crestImage.ts";

// Keep the client payload small. All measurements use the 160px image coordinate system.
async function measure(id: number) {
  const path = localCrest(String(id), 160);
  if (!path) throw new Error(`Missing rivalry badge for club ${id}`);
  const alpha = await sharp("public" + path).resize(160, 160, { fit: "contain", background: "#0000" })
    .ensureAlpha().extractChannel("alpha").raw().toBuffer();
  let left = 160, right = 0, top = 160, bottom = 0, weight = 0, moment = 0;
  for (const [i, opacity] of alpha.entries()) {
    const x = i % 160, y = Math.floor(i / 160);
    weight += opacity;
    moment += opacity * (y + 0.5);
    // Ignore faint antialiasing at the edges when measuring the visible footprint.
    if (opacity <= 64) continue;
    left = Math.min(left, x);
    right = Math.max(right, x + 1);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y + 1);
  }
  if (bottom <= top) throw new Error(`Empty rivalry badge for club ${id}`);
  return { left, right, center: Number((moment / weight).toFixed(3)), size: Math.max(bottom - top, right - left) };
}

const ids = new Set(CLUB_BATTLES.flatMap(({ clubs }) => clubs.map(club => club.id)));
const entries = await Promise.all([...ids].map(async id => [id, await measure(id)]));
const json = entries.map(([id, metrics]) => `  "${id}": ${JSON.stringify(metrics)}`).join(",\n");
await writeFile("src/config/rivalryBadges.json", `{\n${json}\n}\n`);
