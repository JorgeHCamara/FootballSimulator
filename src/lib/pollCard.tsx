import { join } from "node:path";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import { BrandMark } from "../components/BrandMark.tsx";
import { POLL_LIST } from "../config/pollList.ts";
import { interFonts } from "./cardFonts.ts";
import { CARD_CACHE_HEADERS } from "./cardCache.ts";
import { OG_SIZE } from "./ogImage.tsx";

type Poll = (typeof POLL_LIST)[number];
const mint = "#59f4b1";

// Frame each crowd on the right so the left side stays readable at thumbnail size.
function crowd({ country }: Poll) {
  return sharp(join(process.cwd(), "public", `poll-${country}.webp`))
    .resize({ height: OG_SIZE.height });
}

async function backdrop(poll?: Poll) {
  if (poll) return crowd(poll).resize({ ...OG_SIZE, position: "right" }).jpeg({ quality: 95 }).toBuffer();

  // The hub has no featured club or league. Give each photo a diagonal slice.
  const slices = await Promise.all(POLL_LIST.map(async (entry, i) => {
    const mask = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="360" height="630">
      <path fill="white" d="M110 0 H360 L250 630 H0 Z"/></svg>`);
    const left = { "gb-eng": 940, de: 1100, es: 980 }[entry.country];
    const input = await crowd(entry).extract({ left, top: 0, width: 360, height: 630 })
      .composite([{ input: mask, blend: "dest-in" }]).png().toBuffer();
    return { input, top: 0, left: 480 + i * 240 };
  }));
  return sharp({ create: { ...OG_SIZE, channels: 3, background: "#06151b" } })
    .composite(slices).jpeg({ quality: 95 }).toBuffer();
}

export async function renderPollCard(copy: { first: string; accent: string; vote: string; title: string }, poll?: Poll) {
  const [photo, fonts] = await Promise.all([backdrop(poll), interFonts()]);
  const image = new ImageResponse(
    <div style={{ ...OG_SIZE, display: "flex", flexDirection: "column", color: "white", fontFamily: "Inter", fontWeight: 800, padding: "54px 66px" }}>
      <img src={`data:image/jpeg;base64,${photo.toString("base64")}`} width={1200} height={630} alt=""
        style={{ position: "absolute", left: 0, top: 0 }} />
      <div style={{ position: "absolute", top: 0, left: 0, width: 1200, height: 630,
        background: "linear-gradient(90deg, #051016 0%, #051016fa 24%, #051016e6 43%, #051016aa 55%, #05101600 76%)" }} />
      <div style={{ display: "flex", alignItems: "center", fontSize: 40, letterSpacing: -2 }}>
        <BrandMark size={54} /><span style={{ marginLeft: 14 }}>Foot</span><span style={{ color: mint }}>Simu</span>
      </div>
      <div style={{ display: "flex", alignItems: "center", marginTop: 76, fontSize: 26, letterSpacing: 1.8, textTransform: "uppercase" }}>
        <div style={{ display: "flex", gap: 4, alignItems: "flex-end", marginRight: 14 }}>
          {[17, 28, 22].map(height => <div key={height} style={{ height, width: 7, backgroundColor: mint, borderRadius: 2 }} />)}
        </div>
        {poll?.league ?? copy.title}
        <span style={{ marginLeft: 18, paddingLeft: 18, borderLeft: "2px solid #8ba4ad", color: "#dbecf0", fontWeight: 600 }}>2026/27</span>
      </div>
      <div style={{ display: "flex", flexDirection: "column", marginTop: 26, fontSize: 84, letterSpacing: -4, lineHeight: 1.04 }}>
        <span>{copy.first}</span>
        <span style={{ color: mint }}>{copy.accent}</span>
      </div>
      <div style={{ display: "flex", alignSelf: "flex-start", alignItems: "center", marginTop: "auto", padding: "18px 30px",
        backgroundColor: mint, borderRadius: 14, color: "#04161a", fontSize: 28, letterSpacing: -0.8, gap: 22 }}>
        {copy.vote}
        <svg width="30" height="30" viewBox="0 0 30 30"><path d="M3 15h23M16 5l10 10-10 10" stroke="#04161a" strokeWidth="3.5" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </div>
    </div>,
    { ...OG_SIZE, fonts },
  );
  // Keep photographic previews small enough for messaging clients.
  const jpeg = await sharp(await image.arrayBuffer()).jpeg({ quality: 90, chromaSubsampling: "4:4:4" }).toBuffer();
  return new Response(new Uint8Array(jpeg), { headers: { ...CARD_CACHE_HEADERS.final, "Content-Type": "image/jpeg" } });
}
