"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import type { FlagCode } from "../config/leagues.ts";
import type { Team } from "../engine/types.ts";
import { Link } from "../i18n/navigation.ts";
import type { SimPack, SimRow } from "../lib/homeSim.ts";
import { unpackCrest } from "../lib/packCrest.ts";
import { Icon } from "./Icon.tsx";
import { TeamBadge } from "./TeamBadge.tsx";

/**
 * A row as the server sends it, compact: [club id, short name, code, crest
 * (packed: src/lib/homeSim.ts), place, played (-1: none), goal difference
 * (null: none), points, title chance shown ("" for none), bar width, stripe colour ("" for none)].
 */
export type HeroRowData = readonly [id: number, name: string, tla: string, crest: string, position: number, played: number, gd: number | null, points: number, chance: string, bar: number, stripe: string];

/** A row of the card. */
interface HeroRow {
  team: Pick<Team, "id" | "name" | "shortName" | "tla" | "crest">;
  position: number;
  played?: number;
  goalDifference?: number;
  points: number;
  /** The title chance, formatted ("71%"), and its bar's width (0–100). */
  chance?: string;
  bar: number;
  /** The place's stripe colour (its zone's), if any. */
  stripe?: string;
}

export interface HeroTabData {
  code: string;
  /** The tab's name ("Premier League", "La Liga", "Brasileirão"). */
  label: string;
  flag: FlagCode;
  /** "After Matchday 12", "Pre-season favourites", "2026 final table"; `live` adds the green dot. */
  status: { text: string; live: boolean };
  rows: readonly HeroRowData[];
  /** The league's page, without the locale. */
  href: string;
  /** What "Simulate rest of season" plays (none: the season is over, or the league page has to do it). */
  sim?: SimPack;
}

export interface HeroLabels {
  tabs: string;
  position: string;
  club: string;
  played: string;
  playedFull: string;
  gd: string;
  gdFull: string;
  points: string;
  pointsFull: string;
  title: string;
  /** "Title": the chance column's heading on phones. */
  titleShort: string;
  champion: string;
  simulate: string;
  loading: string;
  reset: string;
  open: string;
  simulated: string;
  /** "Rest of the season simulated: {club} finish top." */
  announce: string;
  resetAnnounce: string;
  seasonOver: string;
}

const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");

/**
 * The hero's dark simulator card: three leagues in tabs (the language's
 * featured league first), each its table's top seven with games played, goal
 * difference, points and title chance. "Simulate rest of season" plays the
 * rest of that league's season once, here, with the site's engine (loaded on
 * the first press: src/lib/homeSim.ts) and shows the simulated final top
 * seven with its champion; the reset button brings the real table back.
 */
export function HeroSimulator({ tabs, labels, sprite }: { tabs: HeroTabData[]; labels: HeroLabels; sprite: string }) {
  const [selected, setSelected] = useState(0);
  const [results, setResults] = useState<Record<string, { rows: SimRow[]; run: number }>>({});
  const [loading, setLoading] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const tab = tabs[selected]!;
  const result = results[tab.code];

  const select = (index: number) => {
    setSelected(index);
    tabRefs.current[index]?.focus();
  };
  const onKey = (event: KeyboardEvent) => {
    const last = tabs.length - 1;
    const next = { ArrowRight: selected === last ? 0 : selected + 1, ArrowLeft: selected === 0 ? last : selected - 1, Home: 0, End: last }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    select(next);
  };

  const simulate = async () => {
    if (!tab.sim || loading) return;
    setLoading(true);
    try {
      // The engine only now: nothing of it loads with the page.
      const [{ playRest }, { createRng, randomSeed }] = await Promise.all([import("../lib/homeSim.ts"), import("../engine/rng.ts")]);
      const rows = playRest(tab.sim, createRng(randomSeed()));
      setResults((r) => ({ ...r, [tab.code]: { rows, run: (r[tab.code]?.run ?? 0) + 1 } }));
      setAnnouncement(labels.announce.replace("{club}", rows[0]!.name));
    } finally {
      setLoading(false);
    }
  };
  const reset = () => {
    setResults(({ [tab.code]: _gone, ...rest }) => rest);
    setAnnouncement(labels.resetAnnounce);
  };

  // The rows shown: the real table, or the simulated one (a row whose club moved flashes).
  const real = tab.rows.map(
    ([id, name, tla, crest, position, played, gd, points, chance, bar, stripe]): HeroRow => ({
      team: { id, name, shortName: name, tla, ...(unpackCrest(id, crest) ? { crest: unpackCrest(id, crest)! } : {}) },
      position,
      ...(played >= 0 ? { played } : {}),
      ...(gd !== null ? { goalDifference: gd } : {}),
      points,
      ...(chance ? { chance } : {}),
      bar,
      ...(stripe ? { stripe } : {}),
    }),
  );
  const realIds = real.map((r) => r.team.id);
  const rows: (HeroRow & { flash?: boolean })[] = result
    ? result.rows.slice(0, tab.rows.length).map((r, i) => ({
        team: { id: r.id, name: r.name, shortName: r.name, tla: r.tla, ...(r.crest ? { crest: r.crest } : {}) },
        position: r.position,
        played: r.played,
        goalDifference: r.goalDifference,
        points: r.points,
        bar: 0,
        ...(real[i]?.stripe ? { stripe: real[i]!.stripe } : {}),
        flash: realIds[i] !== r.id,
      }))
    : real;
  const showTable = real.some((r) => r.played !== undefined);

  return (
    <div className="sim-card relative overflow-hidden rounded-2xl p-3.5 text-[#e8f5ee] shadow-[0_30px_60px_-30px_rgba(5,46,22,0.55)] sm:rounded-[20px] sm:p-5" data-testid="hero-card">
      <div className="mb-3 flex items-center gap-2.5">
        <div role="tablist" aria-label={labels.tabs} className="flex min-w-0 gap-1 rounded-[11px] bg-white/[0.06] p-1" onKeyDown={onKey}>
          {tabs.map((t, i) => (
            <button
              key={t.code}
              ref={(el) => {
                tabRefs.current[i] = el;
              }}
              type="button"
              role="tab"
              id={`hero-tab-${t.code}`}
              aria-selected={i === selected}
              aria-controls={i === selected ? "hero-panel" : undefined}
              tabIndex={i === selected ? 0 : -1}
              onClick={() => setSelected(i)}
              className={`flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-semibold transition sm:px-3 sm:text-[13px] ${
                i === selected ? "bg-white text-[#0b1410]" : "text-[#a7c4b5] hover:bg-white/10 hover:text-white"
              }`}
              data-testid="hero-tab"
            >
              <span className="hidden sm:contents">
                {/* The flag from the sprite (src/lib/flagSprite.tsx), as <Flag width={18}> draws it. */}
                <svg viewBox="0 0 30 20" width={18} height={12} aria-hidden="true" className="sflag hero-flag">
                  <use href={`${sprite}#${t.flag}`} />
                </svg>
              </span>
              {t.label}
            </button>
          ))}
        </div>
        <span className="ml-auto hidden items-center gap-1.5 text-xs font-semibold text-[#86efac] sm:flex" data-testid="hero-card-status">
          {(result || tab.status.live) && <span className="home-pulse h-[7px] w-[7px] rounded-full bg-green-500" aria-hidden />}
          {result ? labels.simulated : tab.status.text}
        </span>
      </div>
      <div role="tabpanel" id="hero-panel" aria-labelledby={`hero-tab-${tab.code}`} data-testid="hero-card-body" data-kind={result ? "simulated" : undefined}>
        <p className="mb-1 text-xs font-semibold text-[#86efac] sm:hidden">{result ? labels.simulated : tab.status.text}</p>
        <table className="w-full border-collapse text-sm tabular-nums">
          <thead>
            <tr className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#8fae9f]">
              <th scope="col" className="w-7 pb-2 font-semibold">
                <span className="sr-only">{labels.position}</span>
              </th>
              <th scope="col" className="pb-2 pl-1.5 text-left font-semibold">
                {labels.club}
              </th>
              {showTable && (
                <>
                  <th scope="col" className="hidden w-10 pb-2 text-right font-semibold sm:table-cell">
                    <abbr title={labels.playedFull} className="no-underline">
                      {labels.played}
                    </abbr>
                  </th>
                  <th scope="col" className="hidden w-12 pb-2 text-right font-semibold sm:table-cell">
                    <abbr title={labels.gdFull} className="no-underline">
                      {labels.gd}
                    </abbr>
                  </th>
                </>
              )}
              <th scope="col" className="w-11 pb-2 text-right font-semibold">
                <abbr title={labels.pointsFull} className="no-underline">
                  {labels.points}
                </abbr>
              </th>
              <th scope="col" className="w-[7.5rem] whitespace-nowrap pb-2 pl-2 text-right font-semibold sm:w-[9.5rem]">
                {result ? (
                  labels.champion
                ) : (
                  <>
                    <span className="sm:hidden">{labels.titleShort}</span>
                    <span className="max-sm:hidden">{labels.title}</span>
                  </>
                )}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={`${result?.run ?? 0}-${row.team.id}`} className={row.flash ? "hero-row row-flash" : "hero-row"} data-testid="hero-card-row">
                <td className="hero-pos" style={row.stripe ? { boxShadow: `inset 3px 0 0 ${row.stripe}` } : undefined}>
                  {row.position}
                </td>
                <td className="max-w-0 pl-1.5">
                  <span className="flex min-w-0 items-center gap-2.5">
                    <TeamBadge team={row.team} size={22} eager />
                    <span className="truncate font-semibold text-white" data-testid="hero-card-club">
                      {row.team.shortName}
                    </span>
                  </span>
                </td>
                {showTable && (
                  <>
                    <td className="hero-num">{row.played ?? "–"}</td>
                    <td className="hero-num">{row.goalDifference === undefined ? "–" : signed(row.goalDifference)}</td>
                  </>
                )}
                <td className="text-right font-extrabold text-white" data-testid="hero-card-points">
                  {row.points}
                </td>
                <td className="pl-2 text-right" data-testid="hero-card-chance">
                  {result ? (
                    row.position === 1 ? (
                      <span className="inline-flex items-center gap-1.5 font-bold text-[#86efac]">
                        <Icon name="trophy" size={16} />
                        <span className="hidden sm:inline">{labels.champion}</span>
                      </span>
                    ) : null
                  ) : (
                    <span className="flex items-center justify-end gap-2">
                      <span className="hero-bar" aria-hidden>
                        <span style={{ width: `${row.bar}%` }} />
                      </span>
                      <b className="w-10 font-bold text-[#86efac]">{row.chance ?? "–"}</b>
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-3.5 flex flex-wrap items-center gap-2.5">
        {tab.sim ? (
          <>
            <button
              type="button"
              onClick={simulate}
              disabled={loading}
              className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-green-500 px-4 text-[15px] font-bold text-[#052e16] transition hover:bg-green-400 disabled:opacity-70 sm:flex-none"
              data-testid="hero-simulate-rest"
            >
              <Icon name="fast-forward" size={18} />
              {loading ? labels.loading : labels.simulate}
            </button>
            <button
              type="button"
              onClick={reset}
              disabled={!result}
              aria-label={labels.reset}
              title={labels.reset}
              className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/[0.07] text-[#e8f5ee] transition hover:bg-white/15 disabled:opacity-40"
              data-testid="hero-reset"
            >
              <Icon name="rotate-ccw" size={18} />
            </button>
          </>
        ) : (
          <span className="text-sm text-[#a7c4b5]">{tab.status.live ? "" : labels.seasonOver}</span>
        )}
        <Link href={tab.href} className="ml-auto flex items-center gap-1.5 rounded text-[13.5px] font-semibold text-[#a7c4b5] hover:text-white max-sm:mx-auto max-sm:mt-1" data-testid="hero-open">
          {labels.open}
          <Icon name="arrow-right" size={16} />
        </Link>
      </div>
      <p className="sr-only" aria-live="polite" data-testid="hero-announce">
        {announcement}
      </p>
    </div>
  );
}
