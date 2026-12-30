import { join } from "node:path";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import { renderSVG } from "uqr";
import { ink, lime, paper, post, posterBase, PosterBrand, printPoster, vertical } from "../../../lib/fanPoster.tsx";
import type { Locale } from "../../../i18n/routing.ts";
import type { Club, Country } from "../../../lib/fanLeagues.ts";
import { CARD_CACHE_HEADERS } from "../../../lib/cardCache.ts";
import { crestDataUri } from "../../../lib/cardCrests.ts";
import { barlowFont, displayUnits } from "../../../lib/barlowCard.ts";
import { interFonts } from "../../../lib/cardFonts.ts";
import { SITE_URL } from "../../../lib/site.ts";
import { textWidth } from "../../../lib/worldCardLayout.ts";
import { fanCopy } from "./copy.ts";
import { invites, invitePath } from "./invite.ts";
import type { FanCard } from "./rally.ts";
import { clubColours } from "./clubColours.ts";

const gold = "#ffcf55";
type Team = { club: Club; country: Country };
const png = (bytes: Buffer) => "data:image/png;base64," + bytes.toString("base64");

async function badge(club: Club) {
  if (process.env.NEXT_PUBLIC_SHOW_CRESTS === "false") return;
  if (club.crest !== `/fan-badges/${club.id}.webp`) return crestDataUri(club.crest);
  const bytes = await sharp(join(process.cwd(), "public", "fan-badges", club.id + ".webp")).png().toBuffer();
  return png(bytes);
}

// Follow the actual silhouette, including the separate stars above some crests.
async function crestSticker(club: Club, size: number) {
  const uri = await badge(club);
  if (!uri) return;
  const source = Buffer.from(uri.slice(uri.indexOf(",") + 1), "base64");
  const edge = Math.round(size / 25);
  const face = await sharp(source).resize(size - 2 * edge, size - 2 * edge, {
    fit: "contain", background: "transparent",
  }).extend({ top: edge, bottom: edge, left: edge, right: edge, background: "transparent" })
    .ensureAlpha().sharpen({ sigma: 1.1 }).png().toBuffer();
  const mask = await sharp(face).extractChannel("alpha").blur(edge / 2).raw().toBuffer();
  // A short ramp between transparent and opaque smooths the edge without a glow.
  for (const [i, v] of mask.entries()) mask[i] = Math.min(255, Math.max(0, (v - 15) * 20));
  const border = await sharp({ create: { width: size, height: size, channels: 3, background: "white" } })
    .joinChannel(mask, { raw: { width: size, height: size, channels: 1 } }).png().toBuffer();
  const sticker = await sharp(border).composite([{ input: face }]).png().toBuffer();
  return png(sticker);
}

function Confetti({ story }: { story: boolean }) {
  const size = story ? 850 : 530;
  return <svg width={size} height={size} viewBox="0 0 530 530"
    style={{ position: "absolute", left: story ? 115 : 628, top: story ? 132 : 0 }}>
    <path fill={gold} stroke={ink} strokeWidth="2" d="M86 102l-8 -16 -8 16 -17 2 13 12 -3 17 15 -8 15 8 -3 -17 13 -12z
      M442 162l-9 -18 -9 18 -20 3 14 14 -3 20 18 -10 18 10 -4 -20 15 -14z
      M72 321l-6 -13 -6 13 -14 2 10 10 -2 14 12 -7 13 7 -3 -14 11 -10z
      M127 42l15 -12 9 8 -16 11z M98 198l14 7 -5 11 -13 -7z M52 244l11 -7 6 19 -8 4z
      M415 42l7 -4 10 15 -11 5z M365 65l-4 16 11 4 5 -16z M396 330l13 -13 8 8 -12 13z M474 238l-6 21 12 2 5 -22z"/>
    <path fill="white" d="M108 315l6 -16 11 4 -8 17z M54 161l14 5 -4 11 -13 -6z M359 19l21 6 -5 11 -20 -7z
      M412 107l6 -15 12 4 -8 15z M429 269l12 6 -9 18 -9 -8z M125 390l15 -12 8 8 -16 11z"/>
  </svg>;
}

function ClubArt({ crest, club, country, story, bonus }: {
  crest?: string; club: Club; country: string; story: boolean; bonus: boolean;
}) {
  const size = crestSize(story, bonus);
  const x = story ? 540 : 893;
  const top = story ? 303 : 52;
  return <>
    <div style={{ position: "absolute", display: "flex", top, left: x - size / 2, width: size, height: size,
      alignItems: "center", justifyContent: "center", transform: "rotate(5deg)" }}>
      {crest ? <img src={crest} alt="" height={size} width={size} /> :
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: size * .82, height: size * .82,
          background: ink, color: "white", fontFamily: "Barlow", fontSize: size * .36, border: "10px solid white", borderRadius: 500 }}>
          {club.tla}
        </div>}
    </div>
    <div style={{ display: "flex", position: "absolute", top: top + size + 4, left: x - 300, width: 600, justifyContent: "center" }}>
      <span style={{ background: paper, color: ink, fontSize: story ? 33 : 22, letterSpacing: 2,
        transform: "rotate(-4deg)", padding: story ? "9px 26px" : "6px 21px" }}>{country.toUpperCase()}</span>
    </div>
  </>;
}

const crestSize = (story: boolean, bonus: boolean) => story ? (bonus ? 420 : 470) : (bonus ? 328 : 378);

// Balance long multilingual calls on two lines without splitting a word.
function linesFor(text: string, width: number, minSize: number) {
  if (!text.includes(" ") || displayUnits(text) * minSize <= width * 1000) return [text];
  return [...text.matchAll(/ /g)].map(({ index }) => {
    const lines = [text.slice(0, index), text.slice(index + 1)];
    return { lines, units: Math.max(...lines.map(displayUnits)) };
  }).sort((a, b) => a.units - b.units)[0]!.lines;
}

function Headline({ name, call, accent, story, live }: {
  name: string; call: string; accent: string; story: boolean; live: boolean;
}) {
  const width = story ? 933 : 538;
  const lines = linesFor(call, width, story ? 78 : 48);
  const titleSize = Math.min(story ? (live ? 140 : 172) : live ? 101 : 146, Math.floor(width * 1000 / displayUnits(name)));
  const callSize = Math.min(lines.length === 2 ? (story ? 72 : 50) : (story ? (live ? 116 : 165) : live ? 86 : 136),
    Math.floor(width * 1000 / Math.max(...lines.map(displayUnits))));
  return <div style={{ position: "absolute", display: "flex", flexDirection: "column",
    left: story ? 73 : 52, width, top: story ? 990 : live ? 112 : 133, height: story ? (live ? 300 : 390) : live ? 225 : 288,
    justifyContent: "center", alignItems: story ? "center" : "flex-start", transform: live ? "rotate(-2deg)" : "rotate(-4deg)",
    fontFamily: "Barlow", fontWeight: 800, whiteSpace: "nowrap", gap: story ? 21 : 10 }}>
    <span style={{ fontSize: titleSize, letterSpacing: -titleSize * .018, lineHeight: 1, transform: "skewX(-9deg)", color: paper }}>{name.toUpperCase()}</span>
    <div style={{ display: "flex", flexDirection: "column", alignItems: story ? "center" : "flex-start" }}>
      {lines.map((line, i) => <span key={i} style={{ fontSize: callSize, lineHeight: 1, letterSpacing: -callSize * .012,
        color: accent, transform: "skewX(-9deg)" }}>{line.toUpperCase()}</span>)}
    </div>
  </div>;
}

function Invite({ qr, label, story, accent }: { qr: Buffer; label: string; story: boolean; accent: string }) {
  const size = story ? 260 : 132;
  return <div style={{ position: "absolute", display: "flex", alignItems: "center", gap: story ? 40 : 24,
    left: story ? 0 : 55, top: story ? 1450 : 456, width: story ? 1080 : 530, justifyContent: story ? "center" : "flex-start" }}>
    <img src={png(qr)} width={size} height={size} alt="" />
    <div style={{ display: "flex", flexDirection: "column", gap: story ? 20 : 11, alignItems: "flex-start" }}>
      <div style={{ display: "flex", background: accent, color: ink, padding: story ? "10px 28px" : "7px 20px",
        transform: "skewX(-9deg)", fontFamily: "Barlow", fontSize: story ? 64 : 42, whiteSpace: "nowrap", lineHeight: 1.08 }}>
        {label.toUpperCase()}
      </div>
      <span style={{ fontSize: story ? 38 : 23, paddingLeft: 4 }}>footsimu.com</span>
    </div>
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

// Projected prizes and confirmed awards stay separate from the live tally.
function WeeklyBonus({ bonus, story }: { bonus: NonNullable<FanCard["bonus"]>; story: boolean }) {
  const amount = story ? 218 : 136;
  const unit = bonus.unit.toUpperCase();
  const label = bonus.label.toUpperCase();
  const room = story ? 426 : 255;
  return <div style={{ display: "flex", position: "absolute", alignItems: "center", transform: "rotate(-4deg) skewX(-8deg)",
    left: story ? 180 : 676, top: story ? 826 : 464, width: story ? 720 : 438, height: story ? 162 : 107,
    background: gold, border: `3px solid ${gold}`, overflow: "hidden" }}>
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
  const width = story ? 940 : 513;
  const trophy = story ? 98 : 68;
  const gap = story ? 32 : 20;
  const room = width - (winner ? trophy + gap : 0);
  // Leave room for accents below two-line calls and above the opposing club's name.
  const top = story ? 1280 : 343;
  const fit = (text: string, weight: 600 | 800, size: number) =>
    Math.min(size, Math.floor(room / textWidth(text, weight, 1)));
  return <div style={{ display: "flex", alignItems: "center", justifyContent: story ? "center" : "flex-start", gap,
    position: "absolute", left: story ? 70 : 55, top, width, height: story ? 142 : 104 }}>
    {winner && <Trophy size={trophy} />}
    <div style={{ display: "flex", flexDirection: "column", alignItems: story && !winner ? "center" : "flex-start",
      gap: story ? 12 : 7, whiteSpace: "nowrap" }}>
      {card.detail && <span style={{ fontSize: fit(card.detail, 800, story ? 51 : 34), letterSpacing: -.6 }}>{card.detail}</span>}
      <span style={{ fontSize: fit(card.period, 600, winner ? (story ? 44 : 28) : (story ? 34 : 23)), fontWeight: 600, color: winner ? "#ffe4a5" : "#cdd4dc" }}>{card.period}</span>
    </div>
  </div>;
}

export async function renderFanCard(locale: Locale, team: Team, story = false, card?: FanCard) {
  const { club, country } = team;
  const t = invites[locale];
  const winner = card?.kind === "winner";
  const colours = clubColours(club.id);
  const accent = winner ? gold : colours?.accent ?? lime;
  const { width, height } = story ? vertical : post;
  const [base, fonts, barlow, crest, qr] = await Promise.all([
    posterBase(colours?.stand ?? lime, story), interFonts(), barlowFont(),
    crestSticker(club, crestSize(story, !!card?.bonus)),
    sharp(Buffer.from(renderSVG(SITE_URL + invitePath(locale, club.id), {
      ecc: "M", border: 4, pixelSize: 9,
    }))).png().toBuffer(),
  ]);
  const image = new ImageResponse(
    <div style={{ width, height, display: "flex", color: "white", fontFamily: "Inter", fontWeight: 800 }}>
      {winner && <Confetti story={story} />}
      <PosterBrand story={story} />
      <ClubArt crest={crest} club={club} country={fanCopy[locale].countries[country]} story={story} bonus={!!card?.bonus} />
      <Headline name={club.shortName} call={card?.headline ?? t.rally} accent={accent} story={story} live={!!card} />
      {card && <MatchDetails card={card} story={story} />}
      {card?.bonus && <WeeklyBonus bonus={card.bonus} story={story} />}
      <Invite qr={qr} label={story || winner ? t.scan : t.call} accent={accent} story={story} />
    </div>,
    { width, height, fonts: [...fonts, { name: "Barlow", data: barlow, weight: 800, style: "normal" }] },
  );
  const jpg = await printPoster({ width, height }, [...base, { input: Buffer.from(await image.arrayBuffer()) }]);
  const cache = !crest && process.env.NEXT_PUBLIC_SHOW_CRESTS !== "false" ? "brief" : "final";
  const headers = card ? { "Cache-Control": "no-store" } : CARD_CACHE_HEADERS[cache];
  return new Response(new Uint8Array(jpg), { headers: { ...headers, "Content-Type": "image/jpeg" } });
}
