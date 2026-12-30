import { join } from "node:path";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import { BrandLogo } from "../components/BrandMark.tsx";
import { barlowFont, displayUnits } from "./barlowCard.ts";
import { CARD_CACHE_HEADERS } from "./cardCache.ts";
import { OG_SIZE } from "./ogImage.tsx";

// Links to specific battles use fragments. The shared preview represents both sections
// and stays accurate when the weekly choices rotate.
export async function renderBattleCover(copy: { title: string; players: string; clubs: string; challenge: string }) {
  const [shirt, flags, font] = await Promise.all([
    sharp(join(process.cwd(), "public/battles/ronaldinho-vs-ronaldo.webp"))
      .resize({ height: 525 }).extract({ left: 126, top: 0, width: 600, height: 525 }).png().toBuffer(),
    sharp(join(process.cwd(), "public/battles/clasico.webp"))
      .resize(600, 525, { position: "right" }).png().toBuffer(),
    barlowFont(),
  ]);
  const lime = "#c0fa4d";
  const titleSize = Math.min(160, Math.floor(720_000 / displayUnits(copy.title)));
  const overlay = new ImageResponse(
    <div style={{ ...OG_SIZE, display: "flex", flexDirection: "column", alignItems: "center", color: "white",
      fontFamily: "Barlow", fontWeight: 800, textTransform: "uppercase",
      background: "linear-gradient(90deg, #05091000 0%, #05091044 18%, #050910ee 41%, #050910 50%, #050910ee 59%, #05091044 82%, #05091000 100%)" }}>
      <div style={{ display: "flex", marginTop: 64 }}><BrandLogo height={62} /></div>
      <div style={{ display: "flex", alignItems: "center", fontSize: 44, letterSpacing: 5, marginTop: 70, color: lime }}>
        {copy.players}
        <span style={{ margin: "0 24px", width: 6, height: 38, transform: "skewX(-18deg)", background: "white" }} />
        {copy.clubs}
      </div>
      <span style={{ fontSize: titleSize, lineHeight: 1, transform: "skewX(-9deg)", textShadow: "0 8px 18px #050910" }}>{copy.title}</span>
      <div style={{ display: "flex", justifyContent: "center", alignItems: "center", width: "100%", height: 105,
        marginTop: "auto", background: lime, color: "#050910", fontSize: 64 }}>
        <span style={{ transform: "skewX(-9deg)" }}>{copy.challenge}</span>
      </div>
    </div>,
    { ...OG_SIZE, fonts: [{ name: "Barlow", data: font, weight: 800, style: "normal" }] },
  );
  const jpeg = await sharp({ create: { ...OG_SIZE, channels: 3, background: "#050910" } })
    .composite([{ input: shirt, left: 0, top: 0 }, { input: flags, left: 600, top: 0 }, { input: Buffer.from(await overlay.arrayBuffer()) }])
    .jpeg({ quality: 90, chromaSubsampling: "4:4:4" }).toBuffer();
  return new Response(new Uint8Array(jpeg), { headers: { ...CARD_CACHE_HEADERS.final, "Content-Type": "image/jpeg" } });
}
