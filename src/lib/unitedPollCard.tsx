import { join } from "node:path";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import { BrandLogo } from "../components/BrandMark.tsx";
import { UNITED_POLL } from "../config/pollList.ts";
import { barlowFont, displayUnits } from "./barlowCard.ts";
import { CARD_CACHE_HEADERS } from "./cardCache.ts";
import { crestDataUri } from "./cardCrests.ts";
import { OG_SIZE } from "./ogImage.tsx";

export async function renderUnitedPollCard(copy: { question: string; yes: string; no: string; vote: string }) {
  // Frame both chevrons on the outside and overlap the terraces behind the crest.
  const mask = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="660" height="460">
    <path fill="white" d="M0 0H660L540 460H0Z"/></svg>`);
  const crop = { top: 0, width: 660, height: 460 };
  const [down, up, crest, font] = await Promise.all([
    sharp(join(process.cwd(), "public/battles/united-down.webp")).flop().resize(920, 460).extract({ ...crop, left: 75 })
      .composite([{ input: mask, blend: "dest-in" }]).png().toBuffer(),
    sharp(join(process.cwd(), "public/battles/united-up.webp")).resize(920, 460).extract({ ...crop, left: 185 }).png().toBuffer(),
    crestDataUri(String(UNITED_POLL.clubId)),
    barlowFont(),
  ]);
  const size = Math.min(88, Math.floor(1_066_000 / displayUnits(copy.question)));
  const fontSize = Math.floor(160_000 / Math.max(displayUnits(copy.yes), displayUnits(copy.no)));
  const answer = { display: "flex", justifyContent: "center", width: 210, fontSize: Math.min(130, fontSize), lineHeight: 1,
    transform: "skewX(-9deg)", textShadow: "0 7px 24px #050910" } as const;
  const overlay = new ImageResponse(
    <div style={{ ...OG_SIZE, display: "flex", flexDirection: "column", alignItems: "center", padding: "32px 54px 40px",
      fontFamily: "Barlow", color: "white", fontWeight: 800, textTransform: "uppercase",
      background: "linear-gradient(180deg, #050910 27%, #05091066 38%, #05091000 54%, #05091000 72%, #050910ee 100%)" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%", fontSize: 32, letterSpacing: 2 }}>
        <BrandLogo height={58} />
        <div style={{ display: "flex", alignItems: "center" }}>
          {UNITED_POLL.league}
          <span style={{ margin: "0 16px", width: 5, height: 28, transform: "skewX(-12deg)", background: "#c0fa4d" }} />
          {UNITED_POLL.season}
        </div>
      </div>
      <span style={{ marginTop: 18, fontSize: size, lineHeight: 1, transform: "skewX(-9deg)", textShadow: "0 6px 16px #050910" }}>{copy.question}</span>
      <div style={{ display: "flex", alignItems: "center", marginTop: "auto", marginBottom: "auto" }}>
        <span style={answer}>{copy.yes}</span>
        <div style={{ width: 172, height: 172, display: "flex", alignItems: "center", justifyContent: "center", background: "#090d16ed",
          borderRadius: "50%", border: "2px solid #ffffff70", boxShadow: "0 8px 30px #05091090" }}>
          {crest ? <img src={crest} width={138} height={138} alt="" /> : <span style={{ fontSize: 96 }}>?</span>}
        </div>
        <span style={answer}>{copy.no}</span>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 20, fontSize: 36, background: "#c0fa4d", color: "#050910",
        borderRadius: 14, padding: "12px 36px", transform: "skewX(-9deg)" }}>
        {copy.vote}
        <svg width="30" height="30" viewBox="0 0 30 30"><path d="M3 15h23M16 5l10 10-10 10" stroke="#050910" strokeWidth="4" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </div>
    </div>,
    { ...OG_SIZE, fonts: [{ name: "Barlow", data: font, weight: 800, style: "normal" }] },
  );
  const jpeg = await sharp({ create: { ...OG_SIZE, channels: 3, background: "#050910" } })
    .composite([{ input: up, left: 540, top: 170 }, { input: down, left: 0, top: 170 }, { input: Buffer.from(await overlay.arrayBuffer()) }])
    .jpeg({ quality: 90, chromaSubsampling: "4:4:4" }).toBuffer();
  return new Response(new Uint8Array(jpeg), { headers: { ...CARD_CACHE_HEADERS.final, "Content-Type": "image/jpeg" } });
}
