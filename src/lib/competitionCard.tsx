import { join } from "node:path";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import { Flag, shapes } from "../components/Flag.tsx";
import { isCupLike, type CompetitionConfig } from "../config/competitions.ts";
import { CARD_CACHE_HEADERS } from "./cardCache.ts";
import { interFonts } from "./cardFonts.ts";
import { svgMarkup } from "./flagSprite.tsx";
import { CardAction, CardBrand } from "./homeCard.tsx";
import { OG_SIZE } from "./ogImage.tsx";

type Copy = { country: string; prompt: string; action: string };

// Backdrops are independent of language. Reuse the same crop for each build worker.
const photos = new Map<string, Promise<Buffer>>();
function backdrop(competition: CompetitionConfig) {
  const cup = isCupLike(competition);
  const key = cup ? "cup" : competition.flag;
  const existing = photos.get(key);
  if (existing) return existing;
  const photo = cup
    ? sharp(join(process.cwd(), "public/odds-world.webp")).resize({ ...OG_SIZE, position: "right" })
    : sharp(join(process.cwd(), "public/match-night.webp")).resize(760, 630, { position: "bottom" })
      .composite([{
        // Fade the flag into the floodlights above the pitch.
        input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="760" height="630">
          <defs><linearGradient id="fade" x2="0" y2="1">
            <stop stop-color="white" stop-opacity=".9"/><stop offset=".48" stop-color="white" stop-opacity=".7"/>
            <stop offset="1" stop-color="white" stop-opacity="0"/>
          </linearGradient><mask id="sky"><rect width="760" height="430" fill="url(#fade)"/></mask></defs>
          <g mask="url(#sky)"><g transform="translate(62 -72) rotate(-7 372 248) scale(24.8)">
          ${svgMarkup(shapes(competition.flag))}</g></g></svg>`),
        blend: "screen",
      }]);
  const result = photo.jpeg({ quality: 94 }).toBuffer();
  photos.set(key, result);
  return result;
}

export async function renderCompetitionCard(competition: CompetitionConfig, copy: Copy) {
  const [fonts, photo] = await Promise.all([interFonts(), backdrop(competition)]);
  const cup = isCupLike(competition);
  const name = competition.name;
  const fontSize = name.length > 20 ? 65 : name.length > 15 ? 72 : 84;
  const image = new ImageResponse(
    <div style={{ ...OG_SIZE, display: "flex", flexDirection: "column", padding: "54px 64px",
      backgroundColor: "#030b13", color: "white", fontFamily: "Inter", fontWeight: 800 }}>
      <img alt="" src={`data:image/jpeg;base64,${photo.toString("base64")}`}
        style={{ position: "absolute", top: 0, right: 0 }} width={cup ? 1200 : 760} height={630} />
      <div style={{ ...OG_SIZE, position: "absolute", left: 0, top: 0,
        background: "linear-gradient(90deg, #030b13 37%, #030b13ef 46%, #030b1399 58%, #030b1300 76%)" }} />
      <CardBrand />
      <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", height: 388, width: 665 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16, color: "#ddf6ef", fontSize: 24,
          textTransform: "uppercase", letterSpacing: 2, marginBottom: 22 }}>
          <Flag code={competition.flag} width={48} />
          {copy.country}
        </div>
        <div style={{ fontSize, lineHeight: 1.02, letterSpacing: "-0.05em" }}>{name}</div>
        <div style={{ color: "#23f58a", fontSize: 55, letterSpacing: "-0.045em", marginTop: 8 }}>{copy.prompt}</div>
      </div>
      <CardAction action={copy.action} />
    </div>,
    { ...OG_SIZE, fonts },
  );
  // Keep the PNG contract for the simulator's downloadable share image.
  const png = await sharp(await image.arrayBuffer()).png({ palette: true, effort: 2 }).toBuffer();
  return new Response(new Uint8Array(png), { headers: { ...CARD_CACHE_HEADERS.final, "Content-Type": "image/png" } });
}
