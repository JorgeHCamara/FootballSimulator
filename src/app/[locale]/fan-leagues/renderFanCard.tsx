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
import { textWidth } from "../../../lib/worldCardLayout.ts";
import { fanCopy } from "./copy.ts";
import { invites, invitePath } from "./invite.ts";
import type { FanCard } from "./rally.ts";
import { clubColours } from "./clubColours.ts";

const lime = "#c0fa4d";
const gold = "#ffcf55";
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
async function stadium(story: boolean, winner: boolean, colours?: ReturnType<typeof clubColours>) {
  const { width, height } = story ? vertical : wide;
  const photo = sharp(join(process.cwd(), "public", "fan-leagues.webp"));
  if (colours) {
    // The scarf is lime on a monochrome photograph. Map its green-blue
    // difference to the club colour, preserving grey pixels and fabric shading.
    const peak = Math.max(...colours.rgb);
    const channel = (value: number): [number, number, number] => {
      const strength = 0.08 + value / Math.max(peak, 100) * 0.92;
      return [0, strength, 1 - strength];
    };
    const [r, g, b] = colours.rgb;
    photo.recomb([channel(r!), channel(g!), channel(b!)]);
  }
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
        <stop stop-color="${colours?.primary ?? "#3d552a"}" stop-opacity="${colours ? ".19" : ".53"}"/><stop offset="1" stop-color="#141e20" stop-opacity="0"/>
      </radialGradient>
      <pattern id="dots" width="10" height="10" patternUnits="userSpaceOnUse">
        <circle cx="3" cy="3" r="1" fill="#e0ffbb" opacity=".14"/>
      </pattern>
    </defs>
    <rect width="100%" height="100%" fill="url(#edge)"/>
    ${story ? "" : '<rect width="100%" height="100%" fill="url(#shade)"/>'}
    <rect width="100%" height="100%" fill="url(#glow)"/>
    <path d="M0 ${height-380}v380h290z M${width} ${height-260}v260h-200z" fill="url(#dots)"/>
    <path d="M0 ${height-130}v130h60l330-${height}H270z" fill="${colours?.accent ?? lime}" opacity=".026"/>
    ${winner ? `<g transform="${story ? "translate(-325 240) scale(1.08)" : ""}">
      <path fill="${gold}" d="M371 67l14-13 6 9-15 10z M529 31l4 13 7-2-5-14z M591 193l-12 15 7 6 13-14z
        M714 37l16 4-3 9-15-5z M1004 49l9-18 8 7-11 14z M932 210l14 7 4-9-15-6z M1110 280l12 13-8 7-9-14z
        M681 320l13-6 2 9-12 4z M927 388l13 12-7 6-10-13z M643 462l18-11 3 9-16 9z M1161 404l8-10 5 6-9 9z"/>
      <path fill="#fff0be" d="M482 177l-4 13 8 2 3-15z M860 17l13 13-5 6-14-11z M1013 173l17-7 1 7-17 7z
        M720 246l-10 9 6 5 8-11z M1004 345l6-12 6 4-6 11z M541 414l14 5-5 8-11-8z"/>
    </g>` : ""}
    </svg>`);
  return sharp({ create: { width, height, channels: 3, background: ink } })
    .composite([{ input: crop, left: Math.max(0, left), top: y }, { input: mask, top: 0, left: 0 }])
    .jpeg({ quality: 94 }).toBuffer();
}

// Advance widths of the self-hosted Barlow Condensed 800 face, in thousandths
// of an em. Fit the full name, including accents, instead of truncating clubs.
const advances = [508,477,470,480,441,427,473,483,235,462,505,437,558,522,479,474,467,481,454,485,480,506,707,490,492,419];
function displayUnits(text: string) {
  return [...text.toUpperCase().normalize("NFD").replace(/\p{M}/gu, "")].reduce((n, c) =>
    n + (c === " " ? 200 : advances[c.charCodeAt(0) - 65] ?? 490), 0);
}

const headlineWidth = (story: boolean) => story ? 920 : 520;

function headline(text: string, top: number, maxSize: number, color: string, story: boolean) {
  const name = text.toUpperCase();
  const width = headlineWidth(story);
  const fontSize = Math.min(maxSize, Math.floor(width * 1000 / displayUnits(name)));
  return <div style={{ position: "absolute", display: "flex", alignItems: "center", justifyContent: story ? "center" : "flex-start",
    left: story ? 80 : 60, top, height: maxSize * .8, width, color, fontFamily: "Barlow", fontSize, fontWeight: 800,
    lineHeight: 1, whiteSpace: "nowrap", letterSpacing: -fontSize * .014, transform: "skewX(-9deg)" }}>{name}</div>;
}

// Balance longer promotion and relegation calls over two lines to stay readable in a chat preview.
function cardHeadline(text: string, accent: string, story: boolean) {
  const width = headlineWidth(story);
  if (!text.includes(" ") || displayUnits(text) * (story ? 70 : 40) <= width * 1000) {
    return headline(text, story ? 1120 : 307, story ? 126 : 85, accent, story);
  }
  const best = [...text.matchAll(/ /g)].map(({ index }) => {
    const first = text.slice(0, index);
    const second = text.slice(index + 1);
    return { first, second, units: Math.max(displayUnits(first), displayUnits(second)) };
  }).sort((a, b) => a.units - b.units)[0]!;
  const size = Math.min(story ? 75 : 48, Math.floor(width * 1000 / best.units));
  return <div style={{ display: "flex", position: "absolute", left: 0, top: story ? 1118 : 308 }}>
    {headline(best.first, 0, size, accent, story)}
    {headline(best.second, story ? 69 : 45, size, accent, story)}
  </div>;
}

function Trophy({ size }: { size: number }) {
  return <svg width={size} height={size} viewBox="0 0 100 100">
    <path fill="none" stroke="#f3aa2f" strokeWidth="6" d="M27 18H6q0 34 32 34M73 18h21q0 34-32 34" />
    <path fill={gold} d="M21 9h58Q78 52 56 61v9q0 9 13 12v5H31v-5q13-3 13-12v-9Q22 52 21 9Z" />
    <path fill="#e69828" d="M50 9h29Q78 52 56 61v9q0 9 13 12v5H50Z" />
    <path fill="#fff0b4" d="M19 7h62v7H19zM30 82h40v6H30z" />
    <path fill="#fff" d="m50 21 4 9 10 1-7 7 2 10-9-5-9 5 2-10-7-7 10-1Z" />
    <path fill={gold} d="M25 89h50v6H25z" />
  </svg>;
}

// The gold sash sits over the shirt number, separate from the live points needed on the left.
function WeeklyBonus({ bonus, story }: { bonus: NonNullable<FanCard["bonus"]>; story: boolean }) {
  const amount = story ? 218 : 136;
  const unit = bonus.unit.toUpperCase();
  const label = bonus.label.toUpperCase();
  const room = story ? 426 : 255;
  return <div style={{ display: "flex", position: "absolute", alignItems: "center", transform: "rotate(-4deg) skewX(-8deg)",
    left: story ? 180 : 606, top: story ? 610 : 367, width: story ? 720 : 438, height: story ? 162 : 107,
    background: gold, border: `3px solid ${gold}`, borderRadius: 10, overflow: "hidden" }}>
    <div style={{ display: "flex", width: amount, height: "100%", justifyContent: "center", alignItems: "center",
      color: ink, fontFamily: "Barlow", fontWeight: 800, lineHeight: 1,
      fontSize: Math.min(story ? 166 : 106, Math.floor((amount - 15) * 1000 / displayUnits(bonus.amount))) }}>
      {bonus.amount}
    </div>
    <div style={{ display: "flex", flexDirection: "column", height: "100%", flex: 1, background: ink,
      justifyContent: "center", paddingLeft: story ? 34 : 20, gap: story ? 10 : 5,
      whiteSpace: "nowrap", lineHeight: 1 }}>
      <span style={{ color: gold, letterSpacing: 1, fontSize: Math.min(story ? 32 : 20, Math.floor((room - label.length) / textWidth(label, 800, 1))) }}>
        {label}
      </span>
      <span style={{ fontFamily: "Barlow", fontSize: Math.min(story ? 70 : 44, Math.floor(room * 1000 / displayUnits(unit))) }}>{unit}</span>
    </div>
  </div>;
}

function MatchDetails({ card, story }: { card: FanCard; story: boolean }) {
  const winner = card.kind === "winner";
  const width = story ? 940 : card.bonus ? 520 : 590;
  const trophy = story ? 98 : 68;
  const gap = story ? 32 : 20;
  const room = width - (winner ? trophy + gap : 0);
  // Leave room for accents below two-line calls and above the opposing club's name.
  const top = winner ? (story ? 1240 : 424) : (story ? 1260 : 398);
  const fit = (text: string, weight: 600 | 800, size: number) =>
    Math.min(size, Math.floor(room / textWidth(text, weight, 1)));
  return <div style={{ display: "flex", alignItems: "center", justifyContent: story ? "center" : "flex-start", gap,
    position: "absolute", left: story ? 70 : 62, top, width, height: story ? 142 : 104 }}>
    {winner && <Trophy size={trophy} />}
    <div style={{ display: "flex", flexDirection: "column", alignItems: story && !winner ? "center" : "flex-start",
      gap: story ? 12 : 7, whiteSpace: "nowrap" }}>
      {card.detail && <span style={{ fontSize: fit(card.detail, 800, story ? 51 : 34), letterSpacing: -.6 }}>{card.detail}</span>}
      <span style={{ fontSize: fit(card.period, 600, winner ? (story ? 44 : 28) : (story ? 34 : 23)), fontWeight: 600, color: winner ? "#ffe4a5" : "#cdd4dc" }}>{card.period}</span>
    </div>
  </div>;
}

let display: Promise<Buffer> | undefined;
export async function renderFanCard(locale: Locale, team?: Team, story = false, card?: FanCard) {
  const t = invites[locale];
  const winner = card?.kind === "winner";
  const colours = team && card?.bonus ? clubColours(team.club.id) : undefined;
  const accent = colours?.accent ?? lime;
  const badgeSize = card ? (story ? 130 : 73) : (story ? 150 : 86);
  const { width, height } = story ? vertical : wide;
  display ??= readFile(join(process.cwd(), "src/assets/type/barlow-condensed-card.woff"));
  const [photo, fonts, barlow, crest, qr] = await Promise.all([
    stadium(story, winner, colours), interFonts(), display, team && badge(team.club),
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
        left: story ? 0 : 62, top: card ? (story ? 802 : 116) : (story ? 820 : 144), width: story ? width : 550, height: badgeSize, gap: story ? 32 : 20 }}>
        {crest && <img src={crest} alt="" width={badgeSize} height={badgeSize} style={{ objectFit: "contain" }} />}
        <div style={{ display: "flex", flexDirection: "column", fontSize: story ? 39 : 23, letterSpacing: 2, gap: 5 }}>
          <span style={{ color: winner ? gold : lime }}>FAN LEAGUES</span>
          <span style={{ color: "#d9dfe7", fontSize: story ? 29 : 18 }}>{country}</span>
        </div>
      </div>}
      {card ? headline(title, story ? 966 : 205, story ? 150 : 100, "white", story)
        : headline(title, story ? 982 : team ? 240 : 154, story ? 188 : team ? 125 : 169, "white", story)}
      {card ? cardHeadline(card.headline, accent, story)
        : headline(tagline, story ? 1143 : team ? 345 : 290, story ? 188 : team ? 125 : 169, lime, story)}
      {card && <MatchDetails card={card} story={story} />}
      {card?.bonus && <WeeklyBonus bonus={card.bonus} story={story} />}
      {!team && <span style={{ position: "absolute", top: 462, left: 62, fontSize: 25 }}>{fanCopy[locale].slogan}</span>}
      {team && !story && !winner && <div style={{ position: "absolute", display: "flex", alignItems: "center", gap: 20, left: 60, top: card ? 508 : 493,
        background: lime, borderRadius: 13, padding: "16px 25px", color: ink, fontSize: 26 }}>
        {t.call}
        <svg width="30" height="30" viewBox="0 0 30 30"><path d="M3 15h23M16 5l10 10-10 10" stroke={ink} strokeWidth="3.5" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </div>}
      {qr && !story && <div style={{ display: "flex", alignItems: "flex-end", gap: 15, position: "absolute", bottom: 36, right: 44 }}>
        <span style={{ color: "#e1e4e9", fontSize: 20, letterSpacing: -.4 }}>footsimu.com</span>
        <img src={png(qr)} width={123} height={123} alt="" style={{ borderRadius: 10 }} />
      </div>}
      {qr && story && <div style={{ position: "absolute", display: "flex", top: card ? 1430 : 1400, left: 0, width, justifyContent: "center", alignItems: "center", gap: 44 }}>
        <img src={png(qr)} width={252} height={252} alt="" style={{ borderRadius: 16 }} />
        <div style={{ display: "flex", flexDirection: "column", fontSize: 44, gap: 16 }}>
          <span>{t.scan}</span><span style={{ color: accent, fontSize: 34 }}>footsimu.com</span>
        </div>
      </div>}
    </div>,
    { width, height, fonts: [...fonts, { name: "Barlow", data: barlow, weight: 800, style: "normal" }] },
  );
  const jpg = await sharp(await image.arrayBuffer()).jpeg({ quality: 90, chromaSubsampling: "4:4:4" }).toBuffer();
  const cache = team && !crest && process.env.NEXT_PUBLIC_SHOW_CRESTS !== "false" ? "brief" : "final";
  const headers = card ? { "Cache-Control": "no-store" } : CARD_CACHE_HEADERS[cache];
  return new Response(new Uint8Array(jpg), { headers: { ...headers, "Content-Type": "image/jpeg" } });
}
