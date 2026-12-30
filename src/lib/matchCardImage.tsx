import { join } from "node:path";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import { BrandLogo } from "../components/BrandMark.tsx";
import { Flag } from "../components/Flag.tsx";
import type { FlagCode } from "../config/leagues.ts";
import { barlowFont, displayUnits } from "./barlowCard.ts";
import { CARD_CACHE_HEADERS, type CardCache } from "./cardCache.ts";
import { crestDataUri } from "./cardCrests.ts";
import { interFonts } from "./cardFonts.ts";
import type { Club } from "./clubRegistry.ts";
import { lightType, matchColours } from "./matchColours.ts";
import { OG_SIZE } from "./ogImage.tsx";
import { textWidth } from "./worldCardLayout.ts";

type Side = { name: string; shortName: string; tla: string; colors?: Club["colors"]; crest?: string };
type Chance = { value: string; share: number };

export interface MatchCardText {
  league: string;
  flag: FlagCode;
  home: Side;
  away: Side;
  date: string;
  result?: { home: number; away: number; label: string };
  oddsTitle: string;
  draw: string;
  odds: [Chance, Chance, Chance];
}

const lime = "#c0fa4d";
const paper = "#fffaf0";
const ink = "#0b1016";
const badgeSize = 156;
const masthead = 96;
const printHeight = 404;

// A narrow paper keyline keeps even a red badge legible on its own team's red.
export async function matchCrest(url?: string) {
  const uri = await crestDataUri(url);
  if (!uri) return;
  try {
    const bytes = Buffer.from(uri.slice(uri.indexOf(",") + 1), "base64");
    const badge = await sharp(bytes)
      .resize(badgeSize - 16, badgeSize - 16, { fit: "contain", background: "#00000000" })
      .extend({ top: 8, bottom: 8, left: 8, right: 8, background: "#00000000" })
      .ensureAlpha().png().toBuffer();
    const alpha = await sharp(badge).extractChannel("alpha").png().toBuffer();
    const outline = await sharp(alpha).erode(5).blur(0.65).threshold(80).toColourspace("b-w").raw().toBuffer();
    const size = { width: badgeSize, height: badgeSize };
    const base = await sharp({ create: { ...size, channels: 3, background: paper } })
      .joinChannel(outline, { raw: { ...size, channels: 1 } }).png().toBuffer();
    const keyline = await sharp(base).composite([{ input: badge }]).png().toBuffer();
    return `data:image/png;base64,${keyline.toString("base64")}`;
  } catch {
    return undefined;
  }
}

let artwork: Promise<Buffer> | undefined;
function terraces() {
  return artwork ??= sharp(join(process.cwd(), "src/assets/match-terraces.webp")).ensureAlpha().raw().toBuffer();
}

function header({ league, flag, result, date }: MatchCardText) {
  const stamp = date.toUpperCase();
  const status = result?.label.toUpperCase();
  const leagueName = league.toUpperCase();
  // The full-time label takes the calendar's place on the ticket.
  const dateSize = Math.min(30, Math.floor((result ? 266 : 330) / textWidth(stamp, 800, 1)));
  const prefixWidth = status ? Math.ceil(displayUnits(status) * 0.033) + 36 : 49;
  const stampWidth = Math.ceil(textWidth(stamp, 800, dateSize)) + 81 + prefixWidth;
  const leagueSize = Math.min(29, Math.floor((OG_SIZE.width - 369 - 40 - stampWidth) / textWidth(leagueName, 800, 1)));
  return (
    <div style={{ display: "flex", alignItems: "center", height: masthead, width: OG_SIZE.width, paddingLeft: 44 }}>
      <BrandLogo height={52} />
      <div style={{ height: 37, width: 2, margin: "0 28px", background: "#ffffff44" }} />
      <Flag code={flag} width={40} />
      <span style={{ fontSize: leagueSize, marginLeft: 14 }}>{leagueName}</span>
      <div style={{ display: "flex", position: "absolute", right: -24, height: masthead, width: stampWidth + 24,
        background: lime, transform: "skewX(-10deg)" }} />
      <div style={{ display: "flex", position: "absolute", right: 44, alignItems: "center", gap: 15, color: ink, fontSize: dateSize }}>
        {status ? (
          <span style={{ borderRight: "2px solid #0b101677", paddingRight: 16, fontFamily: "Barlow", fontSize: 33, lineHeight: 1 }}>
            {status}
          </span>
        ) : (
          <svg width="34" height="36" viewBox="0 0 34 36" fill="none" stroke={ink} strokeWidth="3.3" strokeLinecap="round">
            <rect x="2" y="5" width="30" height="28" rx="4" />
            <path d="M10 2V8M24 2V8M3 14H31M10 21H11M17 21H18M24 21H25M10 27H11M17 27H18" />
          </svg>
        )}
        <span>{stamp}</span>
      </div>
    </div>
  );
}

function team(side: Side, colour: string, centre: number, goals?: string) {
  const fit = (s: string) => Math.floor(667 * 1000 / displayUnits(s));
  const name = (fit(side.name) < 74 && side.shortName ? side.shortName : side.name).toUpperCase();
  const fontSize = Math.min(112, fit(name));
  const color = lightType(colour) ? paper : ink;
  return (
    <div style={{ position: "absolute", display: "flex", width: 1200, height: 180, top: centre - 90,
      alignItems: "center", paddingLeft: 42, fontFamily: "Barlow", color }}>
      {side.crest ? <img alt="" src={side.crest} width={badgeSize} height={badgeSize} /> : (
        <div style={{ display: "flex", width: badgeSize, alignItems: "center", justifyContent: "center" }}>
          <svg width="132" height="142" viewBox="0 0 132 142">
            <path d="M66 4L128 20V63Q128 113 66 138Q4 113 4 63V20Z" fill={colour} stroke={color} strokeWidth="7" />
          </svg>
          <span style={{ position: "absolute", fontSize: 54, marginBottom: 8 }}>{(side.tla || name).slice(0, 3)}</span>
        </div>
      )}
      <span style={{ fontSize, lineHeight: 1, marginLeft: 24, marginBottom: 14, letterSpacing: -1, transform: "skewX(-6deg)" }}>
        {name}
      </span>
      {goals && (
        <div style={{ position: "absolute", right: 49, top: 11, width: 128, height: 130, display: "flex",
          alignItems: "center", justifyContent: "center", background: paper, color: ink,
          boxShadow: "4px 6px #080b1350", transform: "rotate(-3deg)", fontSize: goals.length > 1 ? 105 : 134, lineHeight: 1 }}>
          {goals}
        </div>
      )}
    </div>
  );
}

function forecast({ odds, oddsTitle, draw, home, away }: MatchCardText) {
  const best = Math.max(...odds.map(o => o.share));
  const titleSize = Math.min(34, Math.floor(202 * 1000 / displayUnits(oddsTitle)));
  const short = (s: Side) => s.tla && displayUnits(s.shortName) > 6400 ? s.tla : s.shortName;
  const labels = [short(home), draw, short(away)];
  return (
    <div style={{ display: "flex", position: "absolute", top: masthead + printHeight, left: 44, width: 1112,
      height: 130, alignItems: "center", justifyContent: "space-between", fontFamily: "Barlow" }}>
      <span style={{ padding: "6px 16px 9px", background: lime, color: ink, fontSize: titleSize, transform: "skewX(-7deg)" }}>
        {oddsTitle.toUpperCase()}
      </span>
      {odds.map(({ value, share }, i) => {
        const label = labels[i]!;
        const percent = value.replace(/\s/g, "");
        const fontSize = Math.min(35, Math.floor(160 * 1000 / displayUnits(label)));
        return (
          <div key={i} style={{ display: "flex", gap: 14, alignItems: "center" }}>
            <span style={{ fontSize }}>{label.toUpperCase()}</span>
            <span style={{ fontSize: percent.length > 3 ? 51 : 62, lineHeight: 1, color: share === best ? lime : paper }}>
              {percent}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/** The shared Open Graph and Twitter image for league fixtures, including settled matches. */
export async function renderMatchCard(text: MatchCardText, cache: CardCache) {
  const [print, fonts, barlow] = await Promise.all([terraces(), interFonts(), barlowFont()]);
  const [home, away] = matchColours(text.home.colors, text.away.colors);
  const overlay = new ImageResponse(
    <div style={{ ...OG_SIZE, display: "flex", color: paper, fontFamily: "Inter", whiteSpace: "nowrap", fontWeight: 800 }}>
      {header(text)}
      {team(text.home, home, 204, text.result?.home.toString())}
      {team(text.away, away, 405, text.result?.away.toString())}
      {forecast(text)}
    </div>,
    { ...OG_SIZE, fonts: [...fonts, { name: "Barlow", data: barlow, weight: 800, style: "normal" }] },
  );
  // Run the colour break underneath the torn edge of the transparent print.
  const bands = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="404">
    <rect width="1200" height="404" fill="${away}"/><path d="M0 0H1200V184L0 220Z" fill="${home}"/></svg>`);
  const position = { left: 0, top: masthead };
  const png = await sharp({ create: { ...OG_SIZE, channels: 3, background: ink } })
    .composite([
      { input: bands, ...position },
      { input: print, raw: { width: OG_SIZE.width, height: printHeight, channels: 4 }, ...position },
      { input: Buffer.from(await overlay.arrayBuffer()) },
    ]).png({ adaptiveFiltering: true }).toBuffer();
  return new Response(new Uint8Array(png), { headers: { ...CARD_CACHE_HEADERS[cache], "Content-Type": "image/png" } });
}
