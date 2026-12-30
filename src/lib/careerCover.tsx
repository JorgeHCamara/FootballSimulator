import { join } from "node:path";
import sharp from "sharp";
import { CARD_CACHE_HEADERS } from "./cardCache.ts";
import { gameCoverOverlay, type CoverCopy } from "./gameCover.tsx";
import { OG_SIZE } from "./ogImage.tsx";

const night = "#020b19";
const artWidth = 726;

export async function renderCareerCover(copy: CoverCopy) {
  const overlay = await gameCoverOverlay(copy,
    "linear-gradient(90deg, #020b19 40%, #020b19cd 47%, #020b1900 63%)");
  const png = await sharp(join(process.cwd(), "public/career-cover.webp"))
    .resize(artWidth)
    .extract({ left: 0, top: 315, width: artWidth, height: OG_SIZE.height })
    .extend({ left: OG_SIZE.width - artWidth, background: night })
    .composite([{ input: overlay }])
    .png({ palette: true, effort: 8, dither: 0.3 }).toBuffer();
  return new Response(new Uint8Array(png), { headers: { ...CARD_CACHE_HEADERS.final, "Content-Type": "image/png" } });
}
