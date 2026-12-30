import { ImageResponse } from "next/og";
import { BrandLogo } from "../components/BrandMark.tsx";
import { barlowFont, displayUnits } from "./barlowCard.ts";
import type { ReactNode } from "react";
import { OG_SIZE } from "./ogImage.tsx";

const lime = "#c0fa4d";


function headline(text: string, accent = false) {
  const fontSize = Math.min(146, Math.floor(550 * 1000 / displayUnits(text)));
  return (
    <span style={{ position: "absolute", left: text.startsWith("Y") ? 62 : 69, top: (accent ? 414 : 308) - fontSize / 2,
      fontSize, lineHeight: 1, letterSpacing: -0.018 * fontSize, transform: "skewX(-9deg)",
      whiteSpace: "nowrap", color: accent ? lime : "white" }}>
      {text.toUpperCase()}
    </span>
  );
}

export type CoverCopy = { title: string; slogan: string };

export async function gameCoverOverlay({ title, slogan }: CoverCopy, background: string, graphic?: ReactNode) {
  const overlay = new ImageResponse(
    <div style={{ ...OG_SIZE, display: "flex", fontFamily: "Barlow", fontWeight: 800,
      background }}>
      <div style={{ position: "absolute", display: "flex", top: 124, left: 65 }}>
        <BrandLogo height={84} />
      </div>
      {headline(title)}
      {headline(slogan, true)}
      {graphic}
    </div>,
    { ...OG_SIZE, fonts: [{ name: "Barlow", data: await barlowFont(), weight: 800, style: "normal" }] },
  );
  return Buffer.from(await overlay.arrayBuffer());
}
