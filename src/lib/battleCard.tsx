import { readFile } from "node:fs/promises";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import { BrandLogo } from "../components/BrandMark.tsx";
import { battleArtwork, battleSides, type Battle } from "../config/battles.ts";
import { barlowFont, displayUnits } from "./barlowCard.ts";
import { CARD_CACHE_HEADERS } from "./cardCache.ts";
import { outlinedCrest } from "./outlinedCrest.ts";
import { OG_SIZE } from "./ogImage.tsx";

const badgeSize = 222;

export async function renderBattleCard(battle: Battle, question: string) {
  const sides = battleSides(battle);
  const [background, font, crests] = await Promise.all([
    // fileTracing.ts enumerates the artwork. A dynamic path otherwise traces all of public.
    readFile(/* turbopackIgnore: true */ process.cwd() + "/public" + battleArtwork(battle)),
    barlowFont(),
    battle.kind === "players" || process.env.NEXT_PUBLIC_SHOW_CRESTS === "false"
      ? [] : Promise.all(sides.map(side => outlinedCrest(String(side.id), badgeSize))),
  ]);
  const nameSize = Math.min(74, Math.floor(500_000 / Math.max(...sides.map(s => displayUnits(s.name)))));
  const overlay = new ImageResponse(
    <div style={{ ...OG_SIZE, display: "flex", flexDirection: "column", alignItems: "center",
      fontFamily: "Barlow", fontWeight: 800, color: "white", textTransform: "uppercase",
      background: "linear-gradient(180deg, #040b18fa 0%, #040b1800 33%, #040b1844 46%, #040b18fa 78%, #040b18 100%)" }}>
      <div style={{ display: "flex", marginTop: 28 }}><BrandLogo height={56} /></div>
      <div style={{ display: "flex", marginTop: "auto", alignItems: "center", marginBottom: 24 }}>
        {sides.map((side, i) => (
          <div key={side.id} style={{ display: "flex", flexDirection: "column", alignItems: "center", width: 600 }}>
            {crests.length > 0 && <div style={{ display: "flex", width: badgeSize, height: badgeSize, marginBottom: 24,
              alignItems: "center", justifyContent: "center", fontSize: 84, color: side.color }}>
              {crests[i] ? <img alt="" src={crests[i]} width={badgeSize} height={badgeSize} /> : side.name.slice(0, 3)}
            </div>}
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
    "Content-Type": "image/jpeg", ...CARD_CACHE_HEADERS[crests.every(Boolean) ? "final" : "brief"],
  } });
}
