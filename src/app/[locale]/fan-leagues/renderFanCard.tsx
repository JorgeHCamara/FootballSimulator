import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import { renderSVG } from "uqr";
import { BrandLogo } from "../../../components/BrandMark.tsx";
import type { Locale } from "../../../i18n/routing.ts";
import type { Club, Country } from "../../../lib/fanLeagues.ts";
import { CARD_CACHE_HEADERS } from "../../../lib/cardCache.ts";
import { crestDataUri } from "../../../lib/cardCrests.ts";
import { interFonts } from "../../../lib/cardFonts.ts";
import { SITE_URL } from "../../../lib/site.ts";
import { fanCopy } from "./copy.ts";
import { invites, invitePath } from "./invite.ts";

const lime = "#c0fa4d";
const ink = "#0b0e12";
const wide = { width: 1200, height: 630 };
const vertical = { width: 1080, height: 1920 };
type Team = { club: Club; country: Country };
const png = (bytes: Buffer) => "data:image/png;base64," + bytes.toString("base64");

async function badge(club: Club) {
  if (process.env.NEXT_PUBLIC_SHOW_CRESTS === "false") return;
  if (club.crest !== `/fan-badges/${club.id}.webp`) return crestDataUri(club.crest);
  const bytes = await sharp(join(process.cwd(), "public", "fan-badges", club.id + ".webp")).png().toBuffer();
  return png(bytes);
}

// Use the same supporter as the game. Keep both ends of the scarf visible in
// the wide crop and keep the story's headline and QR clear of platform controls.
async function stadium(story: boolean) {
  const { width, height } = story ? vertical : wide;
  const photo = sharp(join(process.cwd(), "public", "fan-leagues.webp"));
  const size = story ? 1620 : 1220;
  const x = story ? 540 : 812;
  const y = story ? 233 : 38;
  const left = x - size / 2;
  const crop = await photo.resize(size).extract({
    left: Math.max(0, -left), top: 0, width: width - Math.max(left, 0), height: size * 0.4,
  }).png().toBuffer();
  const mask = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <defs>
      <linearGradient id="edge" x2="0" y2="1">
        <stop stop-color="${ink}"/><stop offset="${story ? ".122" : ".065"}" stop-color="${ink}"/>
        <stop offset="${story ? ".155" : ".124"}" stop-color="${ink}" stop-opacity="0"/>
        <stop offset="${story ? ".332" : ".646"}" stop-color="${ink}" stop-opacity="0"/>
        <stop offset="${story ? ".445" : ".83"}" stop-color="${ink}"/>
      </linearGradient>
      <linearGradient id="shade">
        <stop offset=".17" stop-color="${ink}"/><stop offset=".34" stop-color="${ink}" stop-opacity=".95"/>
        <stop offset=".46" stop-color="${ink}" stop-opacity=".66"/><stop offset=".61" stop-color="${ink}" stop-opacity="0"/>
      </linearGradient>
      <radialGradient id="glow" cx="0" cy="1" r=".67">
        <stop stop-color="#3d552a" stop-opacity=".53"/><stop offset="1" stop-color="#141e20" stop-opacity="0"/>
      </radialGradient>
      <pattern id="dots" width="10" height="10" patternUnits="userSpaceOnUse">
        <circle cx="3" cy="3" r="1" fill="#e0ffbb" opacity=".14"/>
      </pattern>
    </defs>
    <rect width="100%" height="100%" fill="url(#edge)"/>
    ${story ? "" : '<rect width="100%" height="100%" fill="url(#shade)"/>'}
    <rect width="100%" height="100%" fill="url(#glow)"/>
    <path d="M0 ${height-380}v380h290z M${width} ${height-260}v260h-200z" fill="url(#dots)"/>
    <path d="M0 ${height-130}v130h60l330-${height}H270z" fill="#c0fa4d" opacity=".026"/>
    </svg>`);
  return sharp({ create: { width, height, channels: 3, background: ink } })
    .composite([{ input: crop, left: Math.max(0, left), top: y }, { input: mask, top: 0, left: 0 }])
    .jpeg({ quality: 94 }).toBuffer();
}

// Advance widths of the self-hosted Barlow Condensed 800 face, in thousandths
// of an em. Fit the full name, including accents, instead of truncating clubs.
const advances = [508,477,470,480,441,427,473,483,235,462,505,437,558,522,479,474,467,481,454,485,480,506,707,490,492,419];
function headline(text: string, top: number, maxSize: number, color: string, story: boolean) {
  const name = text.toUpperCase();
  const units = [...name.normalize("NFD").replace(/\p{M}/gu, "")].reduce((n, c) =>
    n + (c === " " ? 200 : advances[c.charCodeAt(0) - 65] ?? 490), 0);
  const width = story ? 920 : 520;
  const fontSize = Math.min(maxSize, Math.floor(width * 1000 / units));
  return <div style={{ position: "absolute", display: "flex", alignItems: "center", justifyContent: story ? "center" : "flex-start",
    left: story ? 80 : 60, top, height: maxSize * .8, width, color, fontFamily: "Barlow", fontSize, fontWeight: 800,
    lineHeight: 1, whiteSpace: "nowrap", letterSpacing: -fontSize * .014, transform: "skewX(-9deg)" }}>{name}</div>;
}

let display: Promise<Buffer> | undefined;
export async function renderFanCard(locale: Locale, team?: Team, story = false) {
  const t = invites[locale];
  const { width, height } = story ? vertical : wide;
  display ??= readFile(join(process.cwd(), "src/assets/type/barlow-condensed-card.woff"));
  const [photo, fonts, barlow, crest, qr] = await Promise.all([
    stadium(story), interFonts(), display, team && badge(team.club),
    team ? sharp(Buffer.from(renderSVG(SITE_URL + invitePath(locale, team.club.id), {
      ecc: "M", border: 4, pixelSize: 9,
    }))).png().toBuffer() : undefined,
  ]);
  const title = team ? team.club.shortName : "Fan";
  const tagline = team ? t.rally : "Leagues";
  const country = team && fanCopy[locale].countries[team.country].toUpperCase();
  const image = new ImageResponse(
    <div style={{ width, height, display: "flex", color: "white", fontFamily: "Inter", fontWeight: 800, background: ink }}>
      <img src={`data:image/jpeg;base64,${photo.toString("base64")}`} width={width} height={height} alt="" />
      <div style={{ display: "flex", position: "absolute", top: story ? 108 : 46, left: story ? 365 : 60 }}>
        <BrandLogo height={story ? 86 : 54} />
      </div>
      {team && <div style={{ position: "absolute", display: "flex", alignItems: "center", justifyContent: story ? "center" : "flex-start",
        left: story ? 0 : 62, top: story ? 820 : 144, width: story ? width : 550, height: story ? 150 : 86, gap: story ? 32 : 20 }}>
        {crest && <img src={crest} alt="" width={story ? 150 : 86} height={story ? 150 : 86} style={{ objectFit: "contain" }} />}
        <div style={{ display: "flex", flexDirection: "column", fontSize: story ? 39 : 23, letterSpacing: 2, gap: 5 }}>
          <span style={{ color: lime }}>FAN LEAGUES</span>
          <span style={{ color: "#d9dfe7", fontSize: story ? 29 : 18 }}>{country}</span>
        </div>
      </div>}
      {headline(title, story ? 982 : team ? 240 : 154, story ? 188 : team ? 125 : 169, "white", story)}
      {headline(tagline, story ? 1143 : team ? 345 : 290, story ? 188 : team ? 125 : 169, lime, story)}
      {!team && <span style={{ position: "absolute", top: 462, left: 62, fontSize: 25 }}>{fanCopy[locale].slogan}</span>}
      {team && !story && <div style={{ position: "absolute", display: "flex", alignItems: "center", gap: 20, left: 60, top: 493,
        background: lime, borderRadius: 13, padding: "16px 25px", color: ink, fontSize: 26 }}>
        {t.call}
        <svg width="30" height="30" viewBox="0 0 30 30"><path d="M3 15h23M16 5l10 10-10 10" stroke={ink} strokeWidth="3.5" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </div>}
      {qr && !story && <div style={{ display: "flex", alignItems: "flex-end", gap: 15, position: "absolute", bottom: 36, right: 44 }}>
        <span style={{ color: "#e1e4e9", fontSize: 20, letterSpacing: -.4 }}>footsimu.com</span>
        <img src={png(qr)} width={123} height={123} alt="" style={{ borderRadius: 10 }} />
      </div>}
      {qr && story && <div style={{ position: "absolute", display: "flex", top: 1400, left: 0, width, justifyContent: "center", alignItems: "center", gap: 44 }}>
        <img src={png(qr)} width={252} height={252} alt="" style={{ borderRadius: 16 }} />
        <div style={{ display: "flex", flexDirection: "column", fontSize: 44, gap: 16 }}>
          <span>{t.scan}</span><span style={{ color: lime, fontSize: 34 }}>footsimu.com</span>
        </div>
      </div>}
    </div>,
    { width, height, fonts: [...fonts, { name: "Barlow", data: barlow, weight: 800, style: "normal" }] },
  );
  const jpg = await sharp(await image.arrayBuffer()).jpeg({ quality: 90, chromaSubsampling: "4:4:4" }).toBuffer();
  const cache = team && !crest && process.env.NEXT_PUBLIC_SHOW_CRESTS !== "false" ? "brief" : "final";
  return new Response(new Uint8Array(jpg), { headers: { ...CARD_CACHE_HEADERS[cache], "Content-Type": "image/jpeg" } });
}
