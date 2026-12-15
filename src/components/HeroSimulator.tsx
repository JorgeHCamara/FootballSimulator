"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { CompetitionPicker } from "./CompetitionPicker.tsx";
import { getLeagueBySlug } from "../config/leagues.ts";
import type { Team } from "../engine/types.ts";
import { Link } from "../i18n/navigation.ts";
import type { SimPack, SimRow } from "../lib/homeSim.ts";
import { Icon } from "./Icon.tsx";
import { TeamBadge } from "./TeamBadge.tsx";

/** A row of the card as the server draws it. */
export interface HeroRow {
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
  season: string;
  /** "After Matchday 12", "Pre-season favourites", "2026 final table"; `live` adds the green dot. */
  status: { text: string; live: boolean };
  rows: HeroRow[];
  /** The league's page, without the locale. */
  href: string;
  /**
   * Whether "Simulate rest of season" can play it (none: the season is over, or the league page has to do it).
   * What it plays (a SimPack) is fetched on the first press, from /api/home-sim/{code}: it isn't in the page.
   */
  sim?: true;
}

export interface HeroLabels {
  change: string;
  failed: string;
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

const preference = "footsimu.heroLeague";

export function HeroSimulator({ tabs, labels, locale }: { tabs: HeroTabData[]; labels: HeroLabels; locale: string }) {
  const [tab, setTab] = useState(tabs[0]!);
  const [selected, setSelected] = useState(tab.href.slice(1));
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [pending, setPending] = useState(false);
  const [results, setResults] = useState<Record<string, { rows: SimRow[]; run: number }>>({});
  const [loading, setLoading] = useState(false);
  /** Each league's SimPack, once fetched (null: the route had none). */
  const packs = useRef<Record<string, SimPack | null>>({});
  const [announcement, setAnnouncement] = useState("");
  const result = results[tab.code];
  useEffect(() => {
    try {
      const saved = localStorage.getItem(preference);
      const league = saved && getLeagueBySlug(saved);
      if (league && !league.continental) setSelected(league.slug);
    } catch { /* Storage may be disabled. */ }
  }, []);

  useEffect(() => {
    const ready = tabs.find(t => t.href === "/" + selected);
    setFailed(false);
    setAnnouncement("");
    if (ready) {
      setTab(ready);
      setPending(false);
      return;
    }
    const controller = new AbortController();
    setPending(true);
    async function load() {
      try {
        const response = await fetch(`/api/hero/${locale}/${selected}`, { signal: controller.signal });
        if (!response.ok) throw new Error("No league data");
        const data: { tab: HeroTabData; pack?: SimPack } = await response.json();
        if (controller.signal.aborted) return;
        if (data.pack) packs.current[data.tab.code] = data.pack;
        setTab(data.tab);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      } finally {
        if (!controller.signal.aborted) setPending(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [selected, tabs, locale, retry]);

  const choose = (slug: string) => {
    if (failed && slug === selected) setRetry(n => n + 1);
    setSelected(slug);
    try { localStorage.setItem(preference, slug); } catch { /* Optional preference. */ }
  };

  const simulate = async () => {
    if (!tab.sim || loading) return;
    setLoading(true);
    setFailed(false);
    try {
      // The engine and the league's pack only now: nothing of either loads with the page. A pack the route didn't
      // give (offline, an error) isn't kept: the next press asks again.
      const code = tab.code;
      const fetchPack = () =>
        fetch(`/api/home-sim/${code}`)
          .then((r) => (r.ok ? (r.json() as Promise<SimPack | null>) : undefined))
          .catch(() => undefined);
      const [{ playRest }, { createRng, randomSeed }, pack] = await Promise.all([import("../lib/homeSim.ts"), import("../engine/rng.ts"), code in packs.current ? packs.current[code] : fetchPack()]);
      if (pack) packs.current[code] = pack;
      if (!pack) throw new Error("No simulation data");
      const rows = playRest(pack, createRng(randomSeed()));
      setResults((r) => ({ ...r, [code]: { rows, run: (r[code]?.run ?? 0) + 1 } }));
      setAnnouncement(labels.announce.replace("{club}", rows[0]!.name));
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  };
  const reset = () => {
    setResults(({ [tab.code]: _gone, ...rest }) => rest);
    setAnnouncement(labels.resetAnnounce);
  };

  const original = tab.rows[0]?.played ? packs.current[tab.code]?.teams : undefined;
  const rows: (HeroRow & { movement?: number })[] = result
    ? result.rows.slice(0, tab.rows.length).map((r, i) => ({
        team: { id: r.id, name: r.name, shortName: r.name, tla: r.tla, ...(r.crest ? { crest: r.crest } : {}) },
        position: r.position,
        played: r.played,
        goalDifference: r.goalDifference,
        points: r.points,
        bar: 0,
        ...(tab.rows[i]?.stripe ? { stripe: tab.rows[i]!.stripe } : {}),
        movement: (original?.findIndex(team => team[0] === r.id) ?? i) - i,
      }))
    : tab.rows;
  const showTable = !!result || tab.rows.some(r => r.played !== undefined);
  const ready = tab.href === "/" + selected && !pending;
  return (
    <div className="sim-card" data-testid="hero-card">
      <div className="stadium-selector">
        <fieldset disabled={loading} className="min-w-0 flex-1">
          <CompetitionPicker value={selected} onPick={choose} leagueLabel={labels.tabs} />
        </fieldset>
        {ready && tab.season && <b>{tab.season}</b>}
      </div>
      {failed && <p role="alert">{labels.failed}</p>}
      {ready ? <>
      <p className="stadium-status" data-testid="hero-card-status">{result ? labels.simulated : tab.status.text}</p>
      <div data-testid="hero-card-body" data-kind={result ? "simulated" : undefined}>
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
              <th scope="col" className="w-[6rem] whitespace-nowrap pb-2 pl-2 text-right font-semibold sm:w-[9rem]">
                {result ? (
                  labels.change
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
              <tr key={`${tab.code}-${result?.run ?? 0}-${row.team.id}`} className="hero-row"
                style={{ "--move": Math.max(-5, Math.min(5, row.movement ?? 0)) } as CSSProperties} data-testid="hero-card-row">
                <td className="hero-pos" style={row.stripe ? { boxShadow: `inset 3px 0 0 ${row.stripe}` } : undefined}>
                  {row.position}
                </td>
                <td className="max-w-0 pl-1.5">
                  <span className="flex min-w-0 items-center gap-2.5">
                    <TeamBadge team={row.team} size={26} eager />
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
                    <span className="stadium-change" data-direction={Math.sign(row.movement ?? 0)}>
                      {row.position === 1 && <span className="winner"><Icon name="trophy" size={18} /><span className="max-sm:sr-only">{labels.champion}</span></span>}
                      {row.movement ? (row.movement > 0 ? "↑ " : "↓ ") + Math.abs(row.movement) : "–"}
                    </span>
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
      <div className="stadium-actions">
        {tab.sim ? (
          <>
            <button
              type="button"
              onClick={simulate}
              disabled={loading}
              className="stadium-play"
              data-testid="hero-simulate-rest"
            >
              <Icon name="play" size={18} />
              {loading ? labels.loading : labels.simulate}
            </button>
            <button
              type="button"
              onClick={reset}
              disabled={!result || loading}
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
      </div>
      </> : pending && <p role="status" className="stadium-pending">{labels.loading}</p>}
      <Link href={`/${selected}`} className={ready && tab.sim ? "stadium-open" : "stadium-play"} data-testid="hero-open">
        {labels.open}<Icon name="arrow-right" size={16} />
      </Link>
      <p className="sr-only" aria-live="polite" data-testid="hero-announce">
        {announcement}
      </p>
    </div>
  );
}
