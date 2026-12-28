import { join } from "node:path";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import { BrandMark } from "../components/BrandMark.tsx";
import { CARD_CACHE_HEADERS } from "./cardCache.ts";
import { interFonts } from "./cardFonts.ts";
import { OG_SIZE } from "./ogImage.tsx";

type HomeCardCopy = { first: string; accent: string; competitions: string; action: string };

export async function renderHomeCard({ first, accent, competitions, action }: HomeCardCopy) {
  const [fonts, volley] = await Promise.all([
    interFonts(),
    sharp(join(process.cwd(), "public/volley.webp"))
      .resize({ width: OG_SIZE.width })
      .jpeg({ quality: 95 }).toBuffer(),
  ]);
  const image = new ImageResponse(
    <div style={{ ...OG_SIZE, display: "flex", flexDirection: "column", backgroundColor: "#0c0e11", color: "white",
      fontFamily: "Inter", fontWeight: 800, padding: "54px 64px" }}>
      <img alt="" width={1200} height={428} style={{ position: "absolute", top: 100, left: 0 }}
        src={`data:image/jpeg;base64,${volley.toString("base64")}`} />
      <div style={{ position: "absolute", top: 0, left: 0, ...OG_SIZE,
        background: "linear-gradient(90deg, #0c0e11 29%, #0c0e1100 44%)" }} />
      <div style={{ position: "absolute", top: 99, left: 0, width: 1200, height: 431, background: "linear-gradient(180deg, #0c0e11, #0c0e1100 8%, #0c0e1100 80%, #0c0e11)" }} />
      <CardBrand />
      <div style={{ display: "flex", alignItems: "center", gap: 13, marginTop: 80, color: "#c0fa4d",
        fontSize: 22, letterSpacing: 1.5, textTransform: "uppercase" }}>
        <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="#c0fa4d" strokeWidth="1.8">
          <circle cx="12" cy="12" r="10" /><ellipse cx="12" cy="12" rx="4.5" ry="10" /><path d="M2 12H22" />
        </svg>
        {competitions}
      </div>
      <div style={{ display: "flex", flexDirection: "column", marginTop: 24, fontSize: accent.length > 10 ? 70 : 86,
        lineHeight: 1.04, letterSpacing: "-0.05em" }}>
        <span>{first}</span>
        <span style={{ color: "#c0fa4d" }}>{accent}</span>
      </div>
      <CardAction action={action} />
    </div>,
    { ...OG_SIZE, fonts },
  );
  const jpeg = await sharp(await image.arrayBuffer()).jpeg({ quality: 90, chromaSubsampling: "4:4:4" }).toBuffer();
  return new Response(new Uint8Array(jpeg), { headers: { ...CARD_CACHE_HEADERS.final, "Content-Type": "image/jpeg" } });
}

export function CardBrand() {
  return (
    <div style={{ display: "flex", alignItems: "center", fontSize: 44, letterSpacing: -2 }}>
      <BrandMark size={56} /><span style={{ marginLeft: 14 }}>Foot</span><span style={{ color: "#c0fa4d" }}>Simu</span>
    </div>
  );
}

export function CardAction({ action }: { action: string }) {
  return (
    <div style={{ display: "flex", alignSelf: "flex-start", alignItems: "center", gap: 20, marginTop: "auto",
      backgroundColor: "#c0fa4d", borderRadius: 10, color: "#04161a", fontSize: 28, letterSpacing: -0.8, padding: "18px 28px" }}>
      {action}
      <svg width="28" height="28" viewBox="0 0 28 28">
        <path d="M5 23L23 5M6 5h17v17" stroke="#04161a" strokeWidth="3.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );
}
