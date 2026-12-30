import { join } from "node:path";
import sharp from "sharp";
import { ImageResponse } from "next/og";
import { barlowFont, displayUnits } from "./barlowCard.ts";
import { CARD_CACHE_HEADERS } from "./cardCache.ts";
import type { CoverCopy } from "./gameCover.tsx";
import { ink, lime, paper, post, posterBase, PosterBrand, printPoster } from "./fanPoster.tsx";

export async function renderFanCover({ title, slogan }: CoverCopy) {
  // In each translation the first two words name the supporter's club.
  const words = title.split(" ");
  const lines = [words.slice(0, 2).join(" "), words.slice(2).join(" ")];
  const [base, leader, font] = await Promise.all([
    posterBase(lime),
    sharp(join(process.cwd(), "src/assets/fan-leader.webp"))
      .resize(642).extract({ left: 0, top: 0, width: 600, height: 570 }).png().toBuffer(),
    barlowFont(),
  ]);
  const overlay = new ImageResponse(
    <div style={{ ...post, display: "flex", fontFamily: "Barlow", fontWeight: 800 }}>
      <PosterBrand />
      <svg width="1200" height="630" viewBox="0 0 1200 630" style={{ position: "absolute", top: 0, left: 0 }}>
        <path fill={lime} d="M609 124L575 55L595 49Z M600 133L538 91L551 77Z M594 146L510 149L511 129Z" />
      </svg>
      <div style={{ position: "absolute", top: 169, left: 51, width: 537, height: 270, display: "flex", flexDirection: "column", transform: "rotate(-4deg)" }}>
        {lines.map((line, i) => {
          const size = Math.min(146, Math.floor(544000 / displayUnits(line)));
          return <span key={i} style={{ display: "flex", alignItems: "center", height: 125, color: i ? lime : paper,
            letterSpacing: -size * .018, fontSize: size, lineHeight: 1, whiteSpace: "nowrap", transform: "skewX(-9deg)" }}>
            {line.toUpperCase()}
          </span>;
        })}
      </div>
      <div style={{ position: "absolute", top: 448, left: 56, width: 515, height: 83, display: "flex",
        alignItems: "center", justifyContent: "center", color: ink, background: paper, transform: "rotate(-4deg) skewX(-9deg)",
        lineHeight: 1, whiteSpace: "nowrap", fontSize: Math.floor(486000 / displayUnits(slogan)) }}>
        {slogan.toUpperCase()}
      </div>
      <div style={{ position: "absolute", top: 540, left: 51, width: 515, height: 48, display: "flex",
        alignItems: "center", justifyContent: "center", gap: 18, transform: "rotate(-4deg) skewX(-9deg)",
        fontSize: 40, lineHeight: 1, letterSpacing: 1, color: lime }}>
        <div style={{ width: 82, height: 3, background: lime }} />
        footsimu.com
        <div style={{ width: 82, height: 3, background: lime }} />
      </div>
    </div>,
    { ...post, fonts: [{ name: "Barlow", data: font, weight: 800, style: "normal" }] },
  );
  const jpg = await printPoster(post, [...base, { input: leader, left: 600, top: 60 },
    { input: Buffer.from(await overlay.arrayBuffer()) }]);
  return new Response(new Uint8Array(jpg), { headers: { ...CARD_CACHE_HEADERS.final, "Content-Type": "image/jpeg" } });
}
