import { join } from "node:path";
import sharp from "sharp";
import { CARD_CACHE_HEADERS } from "./cardCache.ts";
import { gameCoverOverlay, type CoverCopy } from "./gameCover.tsx";
import { OG_SIZE } from "./ogImage.tsx";

export async function renderFanCover(copy: CoverCopy) {
  // Position the lettering between the supporter's hands on the 1600 × 640 photo.
  const width = 1160;
  const height = 464;
  const center = 809;
  const top = 84;
  const left = center - width / 2;
  const overlay = await gameCoverOverlay(copy,
    "linear-gradient(67deg, #020b19 23%, #020b19f5 40%, #020b1900 59%)",
    <div style={{ position: "absolute", display: "flex", left: center - 240, top: top + 38,
      width: 480, height: 72, alignItems: "center", justifyContent: "center",
      fontSize: 60, letterSpacing: 2, color: "#091808", opacity: 0.9 }}>
      FAN LEAGUES
    </div>,
    { maxSize: 88, gap: 82, width: 635 });

  // Fade both horizontal edges of the panoramic photo into the navy background.
  const shade = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
    <linearGradient id="v" gradientUnits="userSpaceOnUse" x1="0" y1="${top}" x2="0" y2="${top + height}">
      <stop stop-color="#020b19"/>
      <stop offset=".07" stop-color="#020b19" stop-opacity="0"/>
      <stop offset=".82" stop-color="#020b19" stop-opacity="0"/>
      <stop offset="1" stop-color="#020b19"/>
    </linearGradient>
    <radialGradient id="headline" gradientUnits="userSpaceOnUse" cx="575" cy="357" r="180">
      <stop stop-color="#020b19" stop-opacity=".85"/>
      <stop offset=".55" stop-color="#020b19" stop-opacity=".68"/>
      <stop offset="1" stop-color="#020b19" stop-opacity="0"/>
    </radialGradient>
    <rect width="1200" height="630" fill="url(#v)"/>
    <rect width="1200" height="630" fill="url(#headline)"/>
  </svg>`);
  const jpg = await sharp(join(process.cwd(), "public/fan-leagues.webp"))
    .resize(width)
    .extract({ left: 0, top: 0, width: OG_SIZE.width - left, height })
    .extend({ left, top, bottom: OG_SIZE.height - top - height, background: "#020b19" })
    .composite([{ input: shade }, { input: overlay }])
    .jpeg({ quality: 93, chromaSubsampling: "4:4:4" }).toBuffer();
  return new Response(new Uint8Array(jpg), { headers: { ...CARD_CACHE_HEADERS.final, "Content-Type": "image/jpeg" } });
}
