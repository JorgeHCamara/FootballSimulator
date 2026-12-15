import { ImageResponse } from "next/og";
import { BrandMark } from "../components/BrandMark.tsx";
import { zoneHex } from "../components/zones.ts";
import type { LeagueConfig, ZoneKind } from "../config/leagues.ts";
import type { Team, TeamId } from "../engine/types.ts";
import { CARD_CACHE_HEADERS, type CardCache } from "./cardCache.ts";
import { interFonts } from "./cardFonts.ts";
import type { FeaturedChance } from "./clubOutlook.ts";
import { OG_SIZE } from "./ogImage.tsx";
import { cardRows, legendKinds, type ScenarioOutcome } from "./scenario.ts";

const PITCH_700 = "#166534";

const PITCH_900 = "#0b3b20";


/** The card's text, already translated for the link's language. */
export interface ShareCardText {
  pill: string;
  myPrediction: string;
  headline: string;
  badge?: string;
  /** "Based on 10,000 simulated seasons": only on a card whose chances were simulated (the share card's aren't: see scenarioTable). */
  basedOn?: string;
  cta: string;
  columns: { position: string; team: string; points: string };
  zones: Partial<Record<ZoneKind, string>>;
}

const truncate = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

/** A long headline gets a smaller size so it stays on two lines. */
const headlineSize = (text: string) => (text.length <= 18 ? 64 : text.length <= 26 ? 54 : text.length <= 34 ? 46 : 40);

export async function renderShareCard({
  league,
  outcome,
  teams,
  text,
  crests,
  cache = "final",
}: {
  league: LeagueConfig;
  outcome: ScenarioOutcome;
  teams: ReadonlyMap<TeamId, Team>;
  text: ShareCardText;
  /** Each row's crest (a data URI, see crestDataUri) beside its name; without, names only. */
  crests?: ReadonlyMap<TeamId, string>;
  /** The same link always shows the same card: kept (see CardCache), unless a crest didn't load. */
  cache?: CardCache;
}) {
  const rows = cardRows(outcome.rows);
  const legend = legendKinds(outcome.places, !league.playoff?.title);
  const compact = rows.length > 10;
  const rowHeight = compact ? 38 : 34;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: PITCH_700, fontFamily: "Inter", color: "#ffffff" }}>
        {/* Left: the prediction. */}
        <div style={{ width: 560, display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "48px 40px 48px 56px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <BrandMark size={52} />
            <span style={{ fontSize: 32, fontWeight: 800, letterSpacing: -0.5 }}>FootSimu</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <div style={{ display: "flex" }}>
              <span style={{ fontSize: 20, fontWeight: 700, letterSpacing: 1.5, padding: "8px 16px", borderRadius: 999, background: "rgba(255,255,255,0.16)", color: "#dcfce7" }}>
                {text.pill}
              </span>
            </div>
            <span style={{ fontSize: 28, fontWeight: 600, color: "#bbf7d0" }}>{text.myPrediction}</span>
            <span style={{ fontSize: headlineSize(text.headline), fontWeight: 800, lineHeight: 1.05, letterSpacing: -1.5, maxWidth: 470 }}>{text.headline}</span>
            {text.badge && (
              <div style={{ display: "flex" }}>
                <span style={{ fontSize: 24, fontWeight: 700, padding: "8px 18px", borderRadius: 12, background: "#facc15", color: PITCH_900 }}>{text.badge}</span>
              </div>
            )}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            {text.basedOn && <span style={{ fontSize: 20, color: "#bbf7d0" }}>{text.basedOn}</span>}
            <div style={{ display: "flex" }}>
              <span style={{ fontSize: 24, fontWeight: 700, padding: "14px 24px", borderRadius: 14, background: "#ffffff", color: PITCH_700 }}>{text.cta}</span>
            </div>
          </div>
        </div>
        {/* Right: the table. */}
        <div style={{ flex: 1, display: "flex", alignItems: "center", padding: "36px 48px 36px 8px" }}>
          <div style={{ width: "100%", display: "flex", flexDirection: "column", background: "#ffffff", borderRadius: 24, padding: "22px 26px 18px", color: "#18181b", boxShadow: "0 20px 40px rgba(0,0,0,0.25)" }}>
            <div style={{ display: "flex", fontSize: 16, fontWeight: 700, color: "#71717a", paddingBottom: 8, borderBottom: "2px solid #e4e4e7" }}>
              <span style={{ width: 52 }}>{text.columns.position}</span>
              <span style={{ flex: 1 }}>{text.columns.team}</span>
              <span style={{ width: 72, textAlign: "right", justifyContent: "flex-end" }}>{text.columns.points}</span>
            </div>
            {rows.map((row, i) =>
              row === "gap" ? (
                <div key="gap" style={{ display: "flex", justifyContent: "center", height: 26, alignItems: "center", fontSize: 18, color: "#a1a1aa", letterSpacing: 6 }}>
                  • • •
                </div>
              ) : (
                <div
                  key={row.teamId}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    height: rowHeight,
                    fontSize: 21,
                    borderBottom: i < rows.length - 1 && rows[i + 1] !== "gap" ? "1px solid #f4f4f5" : "none",
                    background: row.zone?.kind === "title" ? "#fef9c3" : "transparent",
                    fontWeight: row.zone?.kind === "title" ? 800 : 600,
                  }}
                >
                  <span style={{ width: 6, height: rowHeight - 10, borderRadius: 3, marginRight: 12, background: row.zone ? zoneHex(row.zone.kind) : "transparent" }} />
                  <span style={{ width: 34, color: "#52525b" }}>{row.position}</span>
                  {crests && (
                    <div style={{ width: 26, height: 26, marginRight: 10, display: "flex", alignItems: "center", justifyContent: "center" }}>
                      {crests.get(row.teamId) && (
                        // eslint-disable-next-line @next/next/no-img-element -- next/og renders plain img elements
                        <img src={crests.get(row.teamId)} width={26} height={26} style={{ objectFit: "contain" }} alt="" />
                      )}
                    </div>
                  )}
                  <span style={{ flex: 1, overflow: "hidden", whiteSpace: "nowrap" }}>{truncate(teams.get(row.teamId)?.shortName ?? "", crests ? 20 : 22)}</span>
                  <span style={{ width: 72, justifyContent: "flex-end", fontWeight: 800 }}>{row.points}</span>
                </div>
              ),
            )}
            <div style={{ display: "flex", flexWrap: "wrap", gap: "6px 16px", marginTop: 14, fontSize: 15, color: "#52525b" }}>
              {legend.map((kind) => (
                <div key={kind} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <span style={{ width: 12, height: 12, borderRadius: 3, background: zoneHex(kind) }} />
                  <span>{text.zones[kind] ?? kind}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    ),
    { ...OG_SIZE, fonts: await interFonts(), headers: CARD_CACHE_HEADERS[cache] },
  );
}

/**
 * A league's card without a scenario (no or unreadable predictions): brand,
 * league and call to action. Kept for good ("final") when there's nothing else
 * to show; "brief" when it stands in for a card whose data didn't load.
 */
export async function renderGenericShareCard({ title, subtitle, cta }: { title: string; subtitle: string; cta: string }, cache: CardCache = "final") {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 72, background: PITCH_700, fontFamily: "Inter", color: "#ffffff" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <BrandMark size={72} />
          <span style={{ fontSize: 44, fontWeight: 800 }}>FootSimu</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <span style={{ fontSize: 76, fontWeight: 800, lineHeight: 1.05, letterSpacing: -2 }}>{title}</span>
          <span style={{ fontSize: 32, color: "#dcfce7" }}>{subtitle}</span>
        </div>
        <div style={{ display: "flex" }}>
          <span style={{ fontSize: 28, fontWeight: 700, padding: "16px 28px", borderRadius: 16, background: "#ffffff", color: PITCH_700 }}>{cta}</span>
        </div>
      </div>
    ),
    { ...OG_SIZE, fonts: await interFonts(), headers: CARD_CACHE_HEADERS[cache] },
  );
}

/** One shareable club forecast. All layout text comes from the card snapshot. */
export interface ClubCardText {
  heading: string;
  league: string;
  club: string;
  tla: string;
  crest?: string;
  standing: string;
  finishLabel: string;
  finish: string;
  chances: { label: string; value: string; share: number; kind: FeaturedChance["kind"] }[];
  basedOn: string;
}

const cardAccents = {
  trophy: { color: "#ffd066", path: "M6 3h12v6a6 6 0 1 1-12 0V3ZM6 5H2v2a5 5 0 0 0 5 5M18 5h4v2a5 5 0 0 1-5 5M12 15v4M7 21h10M9 21l1-2h4l1 2" },
  up: { color: "#54efb7", path: "M5 11l7-7 7 7M5 20l7-7 7 7" },
  down: { color: "#ff8999", path: "M5 4l7 7 7-7M5 13l7 7 7-7" },
  ticket: { color: "#8cbcff", path: "M2 5h20v4a3 3 0 0 0 0 6v4H2v-4a3 3 0 0 0 0-6V5ZM14 5v3M14 11v2M14 16v3" },
};
const outcomeAccent = {
  title: "trophy",
  playoffWin: "trophy",
  promotion: "up",
  relegation: "down",
  playoffs: "ticket",
  zone: "ticket",
  continental: "ticket",
} as const;

/** Keep the percentage prominent even when an outcome needs two lines. */
function chanceTile({ label, value, share, kind }: ClubCardText["chances"][number]) {
  const { color, path } = cardAccents[outcomeAccent[kind]];
  return (
    <div key={label} style={{ display: "flex", flex: 1, flexDirection: "column", justifyContent: "space-between", padding: "22px 26px 28px", borderRadius: 24, background: "#122435", border: "2px solid #2a4051" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <span style={{ fontSize: 72, fontWeight: 800, lineHeight: 1, letterSpacing: -3, color, whiteSpace: "nowrap" }}>{value}</span>
        <svg width="46" height="46" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          <path d={path} />
        </svg>
      </div>
      <span style={{ fontSize: label.length > 37 ? 23 : 28, lineHeight: 1.1, fontWeight: 700, letterSpacing: -0.6 }}>{label}</span>
      <div style={{ display: "flex", height: 12, background: "#314658", borderRadius: 6 }}>
        {share > 0 && <div style={{ width: `${Math.min(100, share * 100)}%`, minWidth: 5, borderRadius: 6, background: color }} />}
      </div>
    </div>
  );
}

export async function renderClubCard(text: ClubCardText, cache: CardCache = "live") {
  const nameSize = text.club.length <= 19 ? 56 : text.club.length <= 26 ? 43 : 35;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "38px 48px 32px", backgroundImage: "linear-gradient(150deg, #0c4746 0%, #0a1d2c 48%, #06111f 90%)", fontFamily: "Inter", color: "#fff" }}>
        <svg width="650" height="360" viewBox="0 0 650 360" style={{ position: "absolute", right: 0, top: 0 }} fill="none" stroke="#51edb4" strokeWidth="3" opacity="0.09">
          <g transform="rotate(-22 330 180)">
            <path d="M97 -180H657V590H97ZM97 201H657M239 -180V-2H515V-180" />
            <circle cx="377" cy="201" r="82" />
            <circle cx="377" cy="201" r="4" />
          </g>
        </svg>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14, fontWeight: 800, fontSize: 25, letterSpacing: 2.5, color: "#64f4c1" }}>
            <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="#64f4c1" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M2 18l7-7 4 4 9-9M15 6h7v7" />
            </svg>
            {text.heading}
          </div>
          <div style={{ display: "flex", gap: 12, alignItems: "center", fontSize: 32, fontWeight: 800, letterSpacing: -1 }}>
            <BrandMark size={42} />
            FootSimu
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 28, height: 170 }}>
          {crest({ name: text.club, tla: text.tla, ...(text.crest ? { crest: text.crest } : {}) }, 126)}
          <div style={{ display: "flex", flex: 1, flexDirection: "column", gap: 9 }}>
            <span style={{ fontSize: 25, fontWeight: 600, color: "#bed2df" }}>{text.league}</span>
            <span style={{ fontSize: nameSize, fontWeight: 800, letterSpacing: -1.6, lineHeight: 1.05 }}>{text.club}</span>
            <span style={{ fontSize: 25, fontWeight: 600, color: "#e0ebf4" }}>{text.standing}</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: 300, gap: 4, padding: "14px 12px", borderRadius: 20, background: "#0b3739", border: "2px solid #227463" }}>
            <span style={{ fontSize: 24, color: "#c0f8e6", fontWeight: 600 }}>{text.finishLabel}</span>
            <span style={{ fontSize: text.finish.length > 9 ? 41 : 54, fontWeight: 800, color: "#60f2bb", letterSpacing: -1.5 }}>{text.finish}</span>
          </div>
        </div>
        <div style={{ display: "flex", gap: 18, height: 234 }}>
          {text.chances.map(chanceTile)}
        </div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 23, color: "#b6cddd", fontWeight: 600 }}>
          <span>{text.basedOn}</span>
          <span style={{ color: "#64f4c1", fontWeight: 800 }}>footsimu.com</span>
        </div>
      </div>
    ),
    { ...OG_SIZE, fonts: await interFonts(), headers: CARD_CACHE_HEADERS[cache] },
  );
}

export interface MatchCardText {
  pill: string;
  home: { name: string; tla: string; crest?: string };
  away: { name: string; tla: string; crest?: string };
  /** e.g. "Sat 8 Nov 2026 · 15:00 GMT". */
  when: string;
  /** Once played: the score and "Full time". */
  result?: { score: string; label: string };
  /** Above the odds once played ("Pre-match prediction"). */
  oddsTitle?: string;
  odds: { label: string; value: string; share: number; color: string }[];
  cta: string;
}

const crest = (side: MatchCardText["home"], size: number) =>
  side.crest ? (
    // eslint-disable-next-line @next/next/no-img-element -- next/og renders plain img elements
    <img src={side.crest} width={size} height={size} style={{ objectFit: "contain" }} alt="" />
  ) : (
    <div style={{ width: size, height: size, borderRadius: size / 2, background: "rgba(255,255,255,0.18)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: size * 0.32, fontWeight: 800 }}>
      {side.tla.slice(0, 3)}
    </div>
  );

/** A match page's card: the two clubs, when they meet, and the model's odds (or the final score). */
export async function renderMatchCard(text: MatchCardText, cache: CardCache = "live") {
  const nameSize = (name: string) => (name.length <= 14 ? 46 : name.length <= 20 ? 38 : 32);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: PITCH_700, fontFamily: "Inter", color: "#ffffff" }}>
        <div style={{ width: 600, display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "44px 36px 44px 56px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <BrandMark size={48} />
            <span style={{ fontSize: 30, fontWeight: 800, letterSpacing: -0.5 }}>FootSimu</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <div style={{ display: "flex" }}>
              <span style={{ fontSize: 19, fontWeight: 700, letterSpacing: 1.5, padding: "8px 16px", borderRadius: 999, background: "rgba(255,255,255,0.16)", color: "#dcfce7" }}>
                {text.pill}
              </span>
            </div>
            {[text.home, text.away].map((side, i) => (
              <div key={i} style={{ display: "flex", alignItems: "center", gap: 18 }}>
                {crest(side, 64)}
                <span style={{ fontSize: nameSize(side.name), fontWeight: 800, letterSpacing: -1, lineHeight: 1.05, maxWidth: 400 }}>{truncate(side.name, 26)}</span>
                {text.result && (
                  <span style={{ marginLeft: "auto", fontSize: 52, fontWeight: 800 }}>{text.result.score.split("–")[i]}</span>
                )}
              </div>
            ))}
            <span style={{ fontSize: 24, fontWeight: 600, color: "#bbf7d0" }}>{text.result ? `${text.result.label} · ${text.when}` : text.when}</span>
          </div>
          <div style={{ display: "flex" }}>
            <span style={{ fontSize: 22, fontWeight: 700, padding: "12px 22px", borderRadius: 14, background: "#ffffff", color: PITCH_700 }}>{text.cta}</span>
          </div>
        </div>
        <div style={{ flex: 1, display: "flex", alignItems: "center", padding: "36px 48px 36px 4px" }}>
          <div style={{ width: "100%", display: "flex", flexDirection: "column", gap: 24, background: "#ffffff", borderRadius: 24, padding: "30px 32px", color: "#18181b", boxShadow: "0 20px 40px rgba(0,0,0,0.25)" }}>
            {text.oddsTitle && <span style={{ fontSize: 20, fontWeight: 700, color: "#71717a", textTransform: "uppercase", letterSpacing: 1 }}>{text.oddsTitle}</span>}
            {text.odds.map((o) => (
              <div key={o.label} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between" }}>
                  <span style={{ fontSize: 24, fontWeight: 700, color: "#3f3f46" }}>{truncate(o.label, 22)}</span>
                  <span style={{ fontSize: 42, fontWeight: 800, letterSpacing: -1 }}>{o.value}</span>
                </div>
                <div style={{ display: "flex", height: 14, borderRadius: 7, background: "#e4e4e7" }}>
                  <div style={{ display: "flex", width: `${Math.max(o.share > 0 ? 2 : 0, o.share * 100)}%`, height: 14, borderRadius: 7, background: o.color }} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    ),
    { ...OG_SIZE, fonts: await interFonts(), headers: CARD_CACHE_HEADERS[cache] },
  );
}

export interface OddsCardText {
  pill: string;
  /** "Title race after Matchday 11". */
  title: string;
  /** "After the games up to 2 November 2026". */
  date: string;
  rows: { name: string; tla: string; crest?: string; value: string; share?: number; delta?: { text: string; good: boolean; up: boolean } }[];
  basedOn: string;
  cta: string;
}

/** A Lucide trend arrow, drawn inline (next/og renders SVG elements). */
const trend = (up: boolean, color: string) => (
  <svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
    {up ? (
      <>
        <path d="M16 7h6v6" />
        <path d="m22 7-8.5 8.5-5-5L2 17" />
      </>
    ) : (
      <>
        <path d="M16 17h6v-6" />
        <path d="m22 17-8.5-8.5-5 5L2 7" />
      </>
    )}
  </svg>
);

/** Reports and movers use the same 1200 × 630 layout, including archived rounds. */
function reportFrame(text: OddsCardText | MoversCardText, content: React.ReactNode) {
  return (
    <div style={{
      width: "100%", height: "100%", display: "flex", flexDirection: "column", padding: "30px 44px 24px",
      background: "linear-gradient(125deg, #092f34, #0a1829 55%, #06101d)", color: "#ffffff", fontFamily: "Inter",
    }}>
      <div style={{ position: "absolute", top: -340, right: -70, width: 760, height: 760, border: "2px solid #214355", borderRadius: 380 }} />
      <div style={{ position: "absolute", top: -290, right: -20, width: 660, height: 660, border: "2px solid #214355", borderRadius: 330 }} />
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", height: 42 }}>
        <div style={{ display: "flex", alignItems: "center", fontSize: 27, fontWeight: 800, gap: 14 }}>
          <BrandMark size={40} />
          <span>FootSimu</span>
          <span style={{ fontSize: 19, color: "#72f8be", letterSpacing: 1.3, borderLeft: "2px solid #496673", paddingLeft: 18 }}>{truncate(text.pill, 42)}</span>
        </div>
        <span style={{ color: "#c0d4e4", fontSize: 18, fontWeight: 600 }}>{text.date}</span>
      </div>
      <div style={{ height: 88, display: "flex", alignItems: "center", fontWeight: 800, letterSpacing: -1.6, fontSize: Math.min(50, 1950 / text.title.length) }}>
        {text.title}
      </div>
      <div style={{ display: "flex", flexDirection: "column", height: 404, justifyContent: "center", gap: 8 }}>{content}</div>
      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", flex: 1, fontSize: 19, fontWeight: 600 }}>
        <span style={{ color: "#b7ccdc" }}>{text.basedOn}</span>
        <span style={{ color: "#72f8be" }}>{text.cta}</span>
      </div>
    </div>
  );
}

function changeBadge(delta: MoverCardRow["delta"], small = false) {
  const color = delta.good ? "#6bf7bc" : "#ff9dac";
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6, borderRadius: 10,
      width: small ? 120 : 156, height: small ? 35 : 46, background: delta.good ? "#103e37" : "#422232", color,
      fontSize: small ? 19 : 23, fontWeight: 800 }}>
      {trend(delta.up, color)}{delta.text}
    </div>
  );
}

export async function renderOddsCard(text: OddsCardText, cache: CardCache = "live") {
  return new ImageResponse(
    reportFrame(text, text.rows.map((row, i) => {
      const first = i === 0;
      // Earlier cached snapshots have only the formatted integer percentage.
      const share = row.share ?? (Number(row.value.replace(/[^0-9]/g, "")) / 100);
      return (
        <div key={i} style={{
          display: "flex", alignItems: "center", gap: 19, height: first ? 92 : 70, padding: "0 22px",
          borderRadius: 15, background: first ? "#0c3939" : "#132537", border: first ? "1px solid #39ab87" : "1px solid #294054",
        }}>
          <span style={{ width: 30, color: first ? "#68fbbd" : "#9bb4cc", fontWeight: 700, fontSize: 23 }}>{i + 1}</span>
          {crest(row, first ? 54 : 44)}
          <span style={{ width: first ? 295 : 305, fontSize: row.name.length > 16 ? 22 : first ? 31 : 27, fontWeight: 800 }}>{truncate(row.name, 22)}</span>
          <div style={{ flex: 1, display: "flex", height: 14, borderRadius: 7, background: "#365162", overflow: "hidden" }}>
            <div style={{ width: `${100 * share}%`, height: 14, background: first ? "#63f5bb" : "#82bfff", borderRadius: 7 }} />
          </div>
          <div style={{ width: 112, display: "flex", justifyContent: "flex-end", fontSize: first ? 40 : 32, fontWeight: 800, color: first ? "#63f5bb" : "#ffffff" }}>{row.value}</div>
          {row.delta ? changeBadge(row.delta) : <div style={{ width: 156 }} />}
        </div>
      );
    })),
    { ...OG_SIZE, fonts: await interFonts(), headers: CARD_CACHE_HEADERS[cache] },
  );
}

/** One club on the biggest-movers card: its change, and its chance before and now. */
export interface MoverCardRow {
  name: string;
  tla: string;
  crest?: string;
  /** Its chance before and now ("34%", "46%"). */
  from: string;
  to: string;
  delta: { text: string; good: boolean; up: boolean };
}

export interface MoversCardText {
  pill: string;
  /** "Biggest movers after Matchday 11". */
  title: string;
  /** "After the games up to 2 November 2026". */
  date: string;
  /** The halves' headings ("Up", "Down"). */
  up: string;
  down: string;
  sections: { name: string; color: string; up: MoverCardRow[]; down: MoverCardRow[] }[];
  basedOn: string;
  cta: string;
}

/** Up and down refer to probability. A falling relegation risk is good. */
export async function renderMoversCard(text: MoversCardText, cache: CardCache = "final") {
  const side = (rows: MoverCardRow[]) => (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, flex: 1, justifyContent: "center" }}>
      {rows.map((row, i) => (
        <div key={i} style={{ display: "flex", alignItems: "center", gap: 9 }}>
          {crest(row, 34)}
          <span style={{ flex: 1, fontSize: row.name.length > 12 ? 17 : 20, fontWeight: 700 }}>{truncate(row.name, 16)}</span>
          <div style={{ display: "flex", alignItems: "center", gap: 6, marginRight: 6 }}>
            <span style={{ fontSize: 17, color: "#b4c7da" }}>{row.from}</span>
            <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="#b4c7da" strokeWidth={2.5}>
              <path d="M3 12h18m-7-7 7 7-7 7" />
            </svg>
            <span style={{ fontSize: 20, fontWeight: 800 }}>{row.to}</span>
          </div>
          {changeBadge(row.delta, true)}
        </div>
      ))}
      {!rows.length && <span style={{ color: "#a5bccd", fontSize: 25 }}>–</span>}
    </div>
  );
  return new ImageResponse(
    reportFrame(text, <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", paddingLeft: 193, height: 28, color: "#c4d6ea", fontSize: 18, fontWeight: 800, letterSpacing: 1.5 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, width: 459 }}>{trend(true, "#c4d6ea")}{text.up.toUpperCase()}</div>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>{trend(false, "#c4d6ea")}{text.down.toUpperCase()}</div>
      </div>
      {text.sections.map((section, i) => (
        <div key={i} style={{
          display: "flex", alignItems: "center", background: "#122537", border: "1px solid #2b4254", borderRadius: 16,
          height: text.sections.length === 3 ? 112 : 146, padding: "0 16px", gap: 16,
        }}>
          <div style={{ width: 160, display: "flex", alignItems: "center", gap: 12, fontSize: 21, lineHeight: 1.15, fontWeight: 800 }}>
            <div style={{ width: 6, height: 54, borderRadius: 4, background: section.color }} />
            <span style={{ maxWidth: 140 }}>{section.name}</span>
          </div>
          {side(section.up)}
          <div style={{ width: 1, height: 76, background: "#385168" }} />
          {side(section.down)}
        </div>
      ))}
    </div>),
    { ...OG_SIZE, fonts: await interFonts(), headers: CARD_CACHE_HEADERS[cache] },
  );
}
