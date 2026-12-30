import { join } from "node:path";
import sharp from "sharp";
import { CARD_CACHE_HEADERS } from "./cardCache.ts";
import { gameCoverOverlay, type CoverCopy } from "./gameCover.tsx";
import { OG_SIZE } from "./ogImage.tsx";

const lime = "#c0fa4d";
const night = "#020b19";

// The pin points to the centre spot of the stadium in mode-world.webp.
function stadiumPin() {
  return (
    <svg width="1200" height="630" viewBox="0 0 1200 630" style={{ position: "absolute", left: 0, top: 0 }}>
      <path d="M612 201Q760 8 942 339Q1030 97 1137 166" stroke={lime} strokeWidth="3" strokeDasharray="9 10" fill="none" opacity=".86" />
      {[[612, 201], [1137, 166]].map(([x, y]) => (
        <g key={x} fill={lime}>
          <circle cx={x} cy={y} r="16" opacity=".25" />
          <circle cx={x} cy={y} r="7" />
        </g>
      ))}
      <g transform="translate(942 375)">
        <ellipse rx="43" ry="15" fill={lime} opacity=".3" stroke={lime} strokeWidth="3" />
        <ellipse rx="8" ry="4" fill="white" />
        <g stroke={night} strokeWidth="4" fill="none">
          <path d="M0 -12C-9 -23 -44 -62 -44 -88A44 44 0 0 1 44 -88C44 -62 9 -23 0 -12Z" fill={lime} />
          <circle cx="0" cy="-88" r="26" />
          <ellipse cx="0" cy="-88" rx="12" ry="26" />
          <path d="M-26 -88H26M-21 -102Q0 -95 21 -102M-21 -74Q0 -81 21 -74" />
        </g>
      </g>
    </svg>
  );
}

/** Main game link only. Shared season summaries have their own result card. */
export async function renderWorldCover(copy: CoverCopy) {
  const overlay = await gameCoverOverlay({ ...copy, title: copy.title + "." },
    "linear-gradient(83deg, #020b19 15%, #020b19f2 38%, #020b1900 64%)", stadiumPin());
  const png = await sharp(join(process.cwd(), "public/mode-world.webp"))
    .resize(OG_SIZE.width, OG_SIZE.height)
    .extract({ left: 0, top: 0, width: OG_SIZE.width - 60, height: OG_SIZE.height })
    .extend({ left: 60, background: night })
    .composite([{ input: overlay }])
    .png({ palette: true, effort: 8, dither: 0.3 }).toBuffer();
  return new Response(new Uint8Array(png), { headers: { ...CARD_CACHE_HEADERS.final, "Content-Type": "image/png" } });
}
