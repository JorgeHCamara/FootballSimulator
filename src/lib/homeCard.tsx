import { join } from "node:path";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import { BrandLogo } from "../components/BrandMark.tsx";
import { barlowFont, displayUnits } from "./barlowCard.ts";
import { CARD_CACHE_HEADERS } from "./cardCache.ts";
import { OG_SIZE } from "./ogImage.tsx";

// Use the homepage's type, colours and slant. Fit each translated line independently.
function headline(text: string, accent = false) {
  // The slanted Y in "Your way." starts farther in than the other initials.
  const overhang = text.startsWith("Y");
  const fontSize = Math.min(145, Math.floor((overhang ? 534 : 512) * 1000 / displayUnits(text)));
  return (
    <span style={{ position: "absolute", left: overhang ? 63 : 71, top: (accent ? 417 : 305) - fontSize / 2,
      fontSize, lineHeight: 1, letterSpacing: -0.023 * fontSize, whiteSpace: "nowrap",
      color: accent ? "#c0fa4d" : "white", transform: "skewX(-9deg)" }}>
      {text.toUpperCase()}
    </span>
  );
}

export async function renderHomeCard({ first, accent }: { first: string; accent: string }) {
  const overlay = new ImageResponse(
    <div style={{ ...OG_SIZE, display: "flex", fontFamily: "Barlow", fontWeight: 800,
      background: "linear-gradient(74deg, #0c0e11ee 24%, #0c0e11e0 40%, #0c0e1100 49%)" }}>
      <div style={{ position: "absolute", left: 0, top: 0, ...OG_SIZE,
        background: "linear-gradient(180deg, #0c0e11 0%, #0c0e11cc 12%, #0c0e1100 18%)" }} />
      <div style={{ position: "absolute", display: "flex", left: 67, top: 126 }}>
        <BrandLogo height={84} />
      </div>
      {headline(first)}
      {headline(accent, true)}
    </div>,
    { ...OG_SIZE, fonts: [{ name: "Barlow", data: await barlowFont(), weight: 800, style: "normal" }] },
  );
  // Crop the wide homepage hero so the ball sits at midfield, just clear of the slogan.
  const jpeg = await sharp(join(process.cwd(), "public/volley.webp"))
    .resize(1380, 493)
    .extract({ left: 47, top: 0, width: OG_SIZE.width, height: 493 })
    .extend({ top: 79, bottom: 58, left: 0, right: 0, extendWith: "copy" })
    .flatten({ background: "#0c0e11" })
    .composite([{ input: Buffer.from(await overlay.arrayBuffer()) }])
    .jpeg({ quality: 91, chromaSubsampling: "4:4:4" }).toBuffer();
  return new Response(new Uint8Array(jpeg), { headers: { ...CARD_CACHE_HEADERS.final, "Content-Type": "image/jpeg" } });
}
