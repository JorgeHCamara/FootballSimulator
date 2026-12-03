import { ImageResponse } from "next/og";
import { getTranslations } from "next-intl/server";
import type { ReactElement } from "react";
import { BrandMark } from "../components/BrandMark.tsx";
import { Flag } from "../components/Flag.tsx";
import { CARD_CACHE_HEADERS, cardNotFound } from "./cardCache.ts";
import type { SiteLocale } from "../config/leagues.ts";
import { OG_SIZE } from "./ogImage.tsx";
import { interFonts } from "./cardFonts.ts";
import { moveLower, resultPosition, resultSeason } from "./worldCard.ts";
import { resolveWorldResult, type ResolvedSummary } from "./worldCardClub.ts";
import {
  CHAMP_ROW_GAP,
  CHAMP_ROW_H,
  CLUB_ROW_GAP,
  CLUB_ROW_H,
  COL_GAP,
  COL_PAD,
  FOOTER_H,
  GROUP_LABEL_H,
  HEADER_H,
  INITIALS,
  layoutConstants,
  PAD,
  PLAYER_H,
  planCard,
  textWidth,
  fitText,
  BODY_GAP,
  type ClubInfo,
  type ListItem,
  type MoveInput,
  type PlanBlock,
  type PlanGroup,
} from "./worldCardLayout.ts";
import { COUNTRY_FLAG, LOWER_LEAGUE } from "./worldCountries.ts";

/**
 * My World's season-summary card (issues #180 and #214): the visitor's club and its place, the champions of the
 * country's leagues and cups, and who went up and down, from the link alone (every club's name from the site's list,
 * src/lib/worldCardClub.ts). Nothing is read or simulated to draw it, and the same link always draws the same card, so
 * the CDN keeps it a year. An unknown language, a code that isn't a summary, or a club that isn't on the list is a 404,
 * drawn nothing and kept a day.
 *
 * The card is laid out in px by src/lib/worldCardLayout.ts (next/og has no text measurement): every club's name is at
 * least 18px and whole, and what doesn't fit a list is a "+N", never a smaller font.
 */
const LANGS: readonly SiteLocale[] = ["en", "pt", "es"];
const cardLang = (locale: string) => LANGS.find((l) => l === locale);

// Lucide icons (https://lucide.dev, ISC License): the card's trophy and arrows, as the SVG paths next/og draws.
const ICON_PATHS = {
  trophy: [
    "M10 14.66V17a1 1 0 0 1-1 1 2 2 0 0 0-2 2v2",
    "M14 14.66V17a1 1 0 0 0 1 1 2 2 0 0 1 2 2v2",
    "M17.916 10H19.5A2.5 2.5 0 0 0 22 7.5V5a1 1 0 0 0-1-1h-3",
    "M4 22h16",
    "M6 9a6 6 0 0 0 12 0V3a1 1 0 0 0-1-1H7a1 1 0 0 0-1 1z",
    "M6.084 10H4.5A2.5 2.5 0 0 1 2 7.5V5a1 1 0 0 1 1-1h3",
  ],
  "arrow-up": ["m5 12 7-7 7 7", "M12 19V5"],
  "arrow-down": ["M12 5v14", "m19 12-7 7-7-7"],
} as const;

function LucideIcon({ name, size, color, strokeWidth = 2 }: { name: keyof typeof ICON_PATHS; size: number; color: string; strokeWidth?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      {ICON_PATHS[name].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

const GOLD = "#fcd34d";
const GREEN = "#86efac";
const RED = "#fca5a5";
const MUTED = "#bbf7d0";

const nowrap = { whiteSpace: "nowrap", overflow: "hidden" } as const;

/** A club's initials in a circle (its crest isn't drawn: a crest is a remote image, fetched at every render). */
function Initials({ tla, size, strong = false, bright = false }: { tla: string; size: number; strong?: boolean; bright?: boolean }) {
  const text = tla.slice(0, 3).toUpperCase();
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        width: size,
        height: size,
        borderRadius: size,
        flexShrink: 0,
        background: strong || bright ? "#ffffff" : "rgba(255,255,255,0.18)",
        color: strong || bright ? "#14532d" : "#ffffff",
        fontSize: strong ? 22 : 9,
        fontWeight: 800,
        letterSpacing: "-0.02em",
      }}
    >
      {text}
    </div>
  );
}

function ClubRow({ item, width }: { item: ListItem; width: number }) {
  if (item.kind === "more") {
    return (
      <div style={{ display: "flex", alignItems: "center", height: CLUB_ROW_H, width }}>
        <span style={{ fontSize: 18, fontWeight: 800, color: MUTED, letterSpacing: "-0.02em" }}>{item.text}</span>
      </div>
    );
  }
  return (
    <div style={{ display: "flex", alignItems: "center", height: CLUB_ROW_H, width, gap: 7, ...nowrap }}>
      {/* The visitor's own club: a white circle and a bolder name. */}
      <Initials tla={item.initials} size={INITIALS} bright={item.mine} />
      <span style={{ fontSize: 18, fontWeight: item.mine ? 800 : 600, letterSpacing: "-0.02em", color: "#ffffff", ...nowrap }}>{item.text}</span>
    </div>
  );
}

function Group({ group, width }: { group: PlanGroup; width: number }) {
  const color = group.direction === "up" ? GREEN : RED;
  const cell = group.columns === 2 ? (width - 10) / 2 : width;
  const rows = Array.from({ length: group.rows }, (_, r) => group.items.slice(r * group.columns, (r + 1) * group.columns));
  return (
    <div style={{ display: "flex", flexDirection: "column", width }}>
      <div style={{ display: "flex", alignItems: "center", gap: 4, height: GROUP_LABEL_H, marginBottom: 5, color, ...nowrap }}>
        <LucideIcon name={group.direction === "up" ? "arrow-up" : "arrow-down"} size={13} color={color} strokeWidth={2.5} />
        <span style={{ fontSize: group.labelSize, fontWeight: 800, letterSpacing: "0.06em", ...nowrap }}>{group.label}</span>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: CLUB_ROW_GAP }}>
        {rows.map((row, r) => (
          <div key={r} style={{ display: "flex", gap: 10 }}>
            {row.map((item, c) => (
              <ClubRow key={c} item={item} width={cell} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function MoveBlock({ block, width, height }: { block: PlanBlock; width: number; height: number }) {
  const inner = width - 2 * COL_PAD.side;
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        width,
        height,
        padding: `${COL_PAD.top}px ${COL_PAD.side}px ${COL_PAD.bottom}px`,
        borderRadius: 14,
        background: "rgba(255,255,255,0.08)",
        border: "1px solid rgba(255,255,255,0.16)",
      }}
    >
      <div style={{ display: "flex", flexDirection: "column", marginBottom: layoutConstants.TITLE_GAP }}>
        {block.title.map((line) => (
          <span key={line} style={{ display: "flex", height: layoutConstants.TITLE_LINE_H, fontSize: block.titleSize, fontWeight: 800, letterSpacing: "-0.01em", color: "#ffffff", ...nowrap }}>
            {line}
          </span>
        ))}
      </div>
      {block.mode === "split" ? (
        <div style={{ display: "flex", gap: 12 }}>
          <Group group={block.groups[0]} width={(inner - 12) / 2} />
          <Group group={block.groups[1]} width={(inner - 12) / 2} />
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: layoutConstants.GROUP_GAP }}>
          <Group group={block.groups[0]} width={inner} />
          <Group group={block.groups[1]} width={inner} />
        </div>
      )}
    </div>
  );
}

/** The summary's texts for the planner, in the language. */
function planInput(r: ResolvedSummary, t: Translate) {
  const champions = [
    ...r.champions.map((c, i) => {
      const info = r.championClubs[i];
      const label = c.tournament ? `${t(`leagues.${c.code}.name`)} · ${t(`zones.${c.tournament}`)}` : t(`leagues.${c.code}.name`);
      return { label, ...champion(info, t) };
    }),
    ...r.cups.map((c, i) => ({ label: t(`cups.${c.code}.name`), ...champion(r.cupClubs[i], t) })),
  ];
  const moves = r.moves.map((m, i): MoveInput => {
    const lower = moveLower(m.upper);
    const lowerLeague = t(`leagues.${LOWER_LEAGUE[r.country]}.the`);
    const upperName = t(`leagues.${m.upper}.name`);
    const info = (list: ClubInfo[]) => list;
    return {
      title: lower ? `${upperName} · ${t(`leagues.${lower}.name`)}` : upperName,
      titleLines: lower ? [`${upperName} ·`, t(`leagues.${lower}.name`)] : [upperName],
      upLabel: lower ? t("review.up") : t("review.in_", { league: lowerLeague }),
      downLabel: lower ? t("review.down") : t("review.out_", { league: lowerLeague }),
      up: info(r.upClubs[i]!),
      upMore: m.upMore,
      down: info(r.downClubs[i]!),
      downMore: m.downMore,
    };
  });
  return { champions, moves };
}

type Translate = (key: string, values?: Record<string, string | number>) => string;
const champion = (club: ClubInfo | undefined, t: Translate) => (club ? { name: club.name, shortName: club.shortName } : { name: t("card.newClub"), shortName: t("card.newClub") });

function Champions({ items, columns, cellWidth }: { items: { label: string; name: string }[]; columns: number; cellWidth: number }) {
  const rows = Array.from({ length: Math.ceil(items.length / columns) }, (_, r) => items.slice(r * columns, (r + 1) * columns));
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: CHAMP_ROW_GAP }}>
      {rows.map((row, r) => (
        <div key={r} style={{ display: "flex", gap: 28 }}>
          {row.map((c) => (
            <div key={c.label} style={{ display: "flex", alignItems: "center", gap: 8, width: cellWidth, height: CHAMP_ROW_H, ...nowrap }}>
              <LucideIcon name="trophy" size={18} color={GOLD} />
              <span style={{ fontSize: 15, fontWeight: 600, color: "#fde68a", ...nowrap }}>{c.label}</span>
              <span style={{ fontSize: 20, fontWeight: 800, letterSpacing: "-0.02em", color: "#ffffff", ...nowrap }}>{c.name}</span>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

/** The card's tree, from a resolved summary (exported for the layout tests). */
export function worldCardTree(r: ResolvedSummary, lang: SiteLocale, t: Translate): ReactElement {
  const plan = planCard(planInput(r, t));
  const season = resultSeason(r);
  const country = t(`countries.${r.country}`);
  const contentW = layoutConstants.CONTENT_W;
  // The visitor's club at 40px, smaller only when it can't fit the row (never cut before 28px).
  const clubRoom = contentW - 64 - 18;
  const clubSize = [40, 36, 32, 28].find((s) => textWidth(r.club.name, 800, s, -0.02) <= clubRoom) ?? 28;
  const clubName = fitText(r.club.name, 800, clubSize, -0.02, clubRoom);
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        padding: `${PAD.top}px ${PAD.side}px ${PAD.bottom}px`,
        color: "#ffffff",
        fontFamily: "Inter",
        background: "linear-gradient(135deg, #14532d 0%, #166534 55%, #15803d 100%)",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", height: HEADER_H }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, fontSize: 28, fontWeight: 800 }}>
          <BrandMark size={44} />
          <span>FootSimu</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 20, fontWeight: 700 }}>
          <Flag code={COUNTRY_FLAG[r.country]} width={36} />
          <span>{country}</span>
          <span style={{ color: MUTED, fontWeight: 600 }}>{t("card.footer", { season })}</span>
        </div>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 18, height: PLAYER_H, marginTop: BODY_GAP }}>
        <Initials tla={r.club.tla} size={64} strong />
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", height: PLAYER_H }}>
          <span style={{ display: "flex", height: 46, fontSize: clubSize, fontWeight: 800, lineHeight: 1.15, letterSpacing: "-0.02em", whiteSpace: "nowrap" }}>{clubName}</span>
          <span style={{ display: "flex", height: 22, fontSize: 21, fontWeight: 600, lineHeight: 1.1, color: MUTED, whiteSpace: "nowrap" }}>{resultPosition(r, lang, t)}</span>
        </div>
      </div>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          marginTop: layoutConstants.CHAMP_MARGIN,
          height: plan.champions.height - layoutConstants.CHAMP_MARGIN,
          padding: `${layoutConstants.CHAMP_PAD.top}px ${layoutConstants.CHAMP_PAD.side}px ${layoutConstants.CHAMP_PAD.bottom}px`,
          borderRadius: 14,
          background: "rgba(252,211,77,0.13)",
          border: "1px solid rgba(252,211,77,0.4)",
        }}
      >
        <span style={{ display: "flex", height: layoutConstants.CHAMP_LABEL_H, fontSize: 13, fontWeight: 800, letterSpacing: "0.08em", color: GOLD }}>{t("review.champions").toUpperCase()}</span>
        <Champions items={plan.champions.items} columns={plan.champions.columns} cellWidth={plan.champions.cellWidth} />
      </div>
      <div style={{ display: "flex", gap: COL_GAP, marginTop: layoutConstants.MOVES_MARGIN, height: plan.moves.height }}>
        {plan.moves.blocks.map((block, i) => (
          <MoveBlock key={r.moves[i]!.upper} block={block} width={plan.moves.widths[i]!} height={plan.moves.blockHeight} />
        ))}
      </div>
      <div style={{ display: "flex", alignItems: "flex-end", height: FOOTER_H, fontSize: 18, fontWeight: 600, color: MUTED }}>footsimu.com</div>
    </div>
  );
}

export async function worldResultCard(locale: string, code: string): Promise<Response> {
  const lang = cardLang(locale);
  const result = await resolveWorldResult(code);
  if (!lang || !result) return cardNotFound();
  const t = (await getTranslations({ locale: lang, namespace: "World" })) as unknown as Translate;
  return new ImageResponse(worldCardTree(result, lang, t), { ...OG_SIZE, fonts: await interFonts(), headers: CARD_CACHE_HEADERS.final });
}
