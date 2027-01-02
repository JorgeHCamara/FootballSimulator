import { readFile } from "node:fs/promises";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import { BrandLogo } from "../components/BrandMark.tsx";
import { battleArtwork, battleSides, type Battle } from "../config/battles.ts";
import { barlowFont, displayUnits } from "./barlowCard.ts";
import { OG_SIZE } from "./ogImage.tsx";

export async function renderBattleCard(battle: Battle, question: string, score?: string[]) {
  const [background, font] = await Promise.all([
    // fileTracing.ts enumerates the artwork. A dynamic path otherwise traces all of public.
    readFile(/* turbopackIgnore: true */ process.cwd() + "/public" + battleArtwork(battle)),
    barlowFont(),
  ]);
  const sides = battleSides(battle);
  const nameSize = Math.min(74, Math.floor(500_000 / Math.max(...sides.map(s => displayUnits(s.name)))));
  const overlay = new ImageResponse(
    <div style={{ ...OG_SIZE, display: "flex", flexDirection: "column", alignItems: "center",
      fontFamily: "Barlow", fontWeight: 800, color: "white", textTransform: "uppercase",
      background: "linear-gradient(180deg, #040b18fa 0%, #040b1800 33%, #040b1844 46%, #040b18fa 78%, #040b18 100%)" }}>
      <div style={{ display: "flex", marginTop: 28 }}><BrandLogo height={56} /></div>
      <div style={{ display: "flex", marginTop: "auto", alignItems: "center", marginBottom: 24 }}>
        {sides.map((side, i) => (
          <div key={side.id} style={{ display: "flex", flexDirection: "column", alignItems: "center", width: 600 }}>
            {score && <span style={{ fontSize: 94, color: side.color, textShadow: "0 4px 12px #040b18" }}>{score[i]}</span>}
            <span style={{ fontSize: nameSize, lineHeight: 1 }}>{side.name}</span>
          </div>
        ))}
        <span style={{ position: "absolute", left: 567, width: 66, textAlign: "center", fontSize: 44 }}>VS</span>
      </div>
      <div style={{ display: "flex", justifyContent: "center", alignItems: "center", width: 1200,
        height: 110, color: "#040b18", background: "#c0fa4d", fontSize: Math.min(72, Math.floor(1080000 / displayUnits(question))) }}>
        {question}
      </div>
    </div>,
    { ...OG_SIZE, fonts: [{ name: "Barlow", data: font, weight: 800, style: "normal" }] },
  );
  const jpeg = await sharp(background).resize(1200, 630).composite([{ input: Buffer.from(await overlay.arrayBuffer()) }])
    .jpeg({ quality: 90, chromaSubsampling: "4:4:4" }).toBuffer();
  return new Response(new Uint8Array(jpeg), { headers: {
    "Content-Type": "image/jpeg", "Cache-Control": score ? "public, max-age=0, s-maxage=60" : "no-store",
  } });
}
