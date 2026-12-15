"use client";

import "./cup.css";
import "./world-simulator.css";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { SiteLocale } from "../config/leagues.ts";
import type { TeamId } from "../engine/types.ts";
import { ordinal } from "../lib/clubText.ts";
import { ShareMenu } from "./ShareMenu.tsx";
import { encodeWorldResult, resultHeadline, worldCardPath } from "../lib/worldCard.ts";
import { summarizeSeason } from "../lib/worldSummary.ts";
import {
  clubCountry,
  clubDivision,
  clubPath,
  COUNTRY_CUPS,
  COUNTRY_FLAG,
  COUNTRY_LEAGUES,
  createWorld,
  cupCountry,
  divisionConfig,
  divisionCountry,
  gamesInSeason,
  gamesLeft,
  LOWER_LEAGUE,
  packReady,
  playSeason,
  seasonLabelFor,
  worldSeasonLabel,
  seasonMoves,
  seasonStates,
  startNextSeason,
  type DivisionCode,
  type PathOutcome,
  type SeasonRecord,
  type StartPack,
  type World,
  type WorldClub,
  type WorldCountry,
  isDivision,
  WORLD_COUNTRIES,
  worldCups,
  worldDivisions,
} from "../lib/myWorld.ts";
import { browserStore, clearWorld, loadWorld, saveWorld } from "../lib/myWorldStorage.ts";
import { markWorldPlaying } from "./WorldPlayingFlag.tsx";
import { countryFacts, PLAY_ANCHOR } from "../lib/worldHero.ts";
import { cupGamesInSeason, cupGamesLeft, cupStates, isWorldCup, outsidersNeeded, type WorldCupCode } from "../lib/worldCups.ts";
import { Flag } from "./Flag.tsx";
import { Icon } from "./Icon.tsx";
import { TeamBadge } from "./TeamBadge.tsx";
import { zoneHex } from "./zones.ts";
import { WorldCup } from "./WorldCup.tsx";
import { ConfirmDialog } from "./ConfirmDialog.tsx";
import { DivisionTabs, openingMatchday, Picker, WorldSeason } from "./WorldSeason.tsx";

type View = { kind: "loading" } | { kind: "setup"; reset?: "incompatible" | "unreadable" } | { kind: "world"; world: World; saved: boolean };

/** Changes within a season that Undo can take back (in this visit only). */
const UNDO_STEPS = 50;

const card = "rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900";
const secondary = "flex h-11 items-center justify-center gap-2 rounded-lg border border-zinc-300 px-4 text-sm font-semibold hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-800";

/**
 * My World (see src/lib/myWorld.ts): set up a world from the live data, then
 * play it season by season, result by result, league by league. Everything
 * happens in the browser and is saved there after every step
 * (src/lib/myWorldStorage.ts).
 */
export function MyWorld({ packUrl, locale }: { packUrl: string; locale: SiteLocale }) {
  const [view, setView] = useState<View>({ kind: "loading" });
  // The live data a new world starts from (issue #179: read from its own address once in the browser, not the page's HTML).
  const [pack, setPack] = useState<StartPack | null>(null);
  const [packFailed, setPackFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // The worlds before each change in the season in progress, for Undo.
  const [past, setPast] = useState<World[]>([]);

  useEffect(() => {
    let live = true;
    setPackFailed(false);
    fetch(packUrl)
      .then((res) => (res.ok ? (res.json() as Promise<StartPack>) : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((value) => live && setPack(value))
      .catch((error: unknown) => {
        console.warn("my world: no start data:", error);
        if (live) setPackFailed(true);
      });
    return () => {
      live = false;
    };
  }, [packUrl, attempt]);

  // The saved world, once in the browser (the server has none) and the live data is in; the live data is for a world from before the cups (see upgradeWorld).
  useEffect(() => {
    if (!pack || view.kind !== "loading") return;
    const found = loadWorld(browserStore(), pack);
    setView(found.world ? { kind: "world", world: found.world, saved: true } : { kind: "setup", ...(found.reason === "incompatible" || found.reason === "unreadable" ? { reset: found.reason } : {}) });
  }, [pack]); // eslint-disable-line react-hooks/exhaustive-deps

  // A world being played: the page's hero goes (it's for visitors yet to start one); back on a reset.
  useEffect(() => {
    if (view.kind !== "loading") markWorldPlaying(view.kind === "world");
  }, [view.kind]);

  const keep = (world: World) => setView({ kind: "world", world, saved: saveWorld(browserStore(), world) });
  /** A change in the season in progress: Undo can take it back. */
  const change = (world: World) => {
    if (view.kind === "world") {
      const current = view.world;
      setPast((list) => [...list.slice(-(UNDO_STEPS - 1)), current]);
    }
    keep(world);
  };
  /** A season finished or started, or a new world: nothing to undo before it. */
  const commit = (world: World) => {
    setPast([]);
    keep(world);
  };
  const undo = () => {
    const previous = past.at(-1);
    if (!previous) return;
    setPast((list) => list.slice(0, -1));
    keep(previous);
  };

  if (view.kind === "loading" || !pack) return <Loading failed={packFailed} onRetry={() => setAttempt((n) => n + 1)} />;
  if (view.kind === "setup") {
    const onCreate = (league: DivisionCode, club: number, countries: WorldCountry[]) => {
      commit(createWorld(pack, { league, club, countries }));
      // The world opens at its top (below the hero): the club, its season and the ways to play it.
      requestAnimationFrame(() => (document.getElementById(PLAY_ANCHOR) ?? document.querySelector('[data-testid="my-world"]'))?.scrollIntoView({ block: "start" }));
    };
    return <Setup pack={pack} locale={locale} reset={view.reset} onCreate={onCreate} />;
  }
  return (
    <WorldScreen
      world={view.world}
      saved={view.saved}
      locale={locale}
      onChange={change}
      onCommit={commit}
      onSet={keep}
      canUndo={past.length > 0}
      onUndo={undo}
      onReset={() => {
        clearWorld(browserStore());
        setPast([]);
        setView({ kind: "setup" });
      }}
    />
  );
}

function Loading({ failed, onRetry }: { failed: boolean; onRetry: () => void }) {
  const t = useTranslations("World");
  // As tall as the set-up's first step (the country cards), so nothing below moves when it appears.
  return (
    <div className="lp-card flex min-h-[520px] items-start gap-2 p-4 text-sm text-zinc-500 sm:min-h-[400px] lg:min-h-[396px]" data-testid="world-loading">
      {failed ? (
        <div className="space-y-3" data-testid="world-load-failed">
          <p>{t("loadFailed")}</p>
          <button type="button" onClick={onRetry} className={secondary}>
            <Icon name="rotate-ccw" size={16} />
            {t("loadRetry")}
          </button>
        </div>
      ) : (
        <>
          <Icon name="loader-circle" size={18} className="animate-spin" />
          {t("loading")}
        </>
      )}
    </div>
  );
}

/**
 * Picking the countries (one card each, with what it brings; every one picked is played in full), then the league,
 * then the club; "Your world" beside the steps (a bar above the tab bar on phones) fills in and creates the world.
 */
function Setup({ pack, locale, reset, onCreate }: { pack: StartPack; locale: SiteLocale; reset?: "incompatible" | "unreadable"; onCreate: (league: DivisionCode, club: number, countries: WorldCountry[]) => void }) {
  const t = useTranslations("World");
  const [countries, setCountries] = useState<WorldCountry[]>([]);
  const [league, setLeague] = useState<DivisionCode | null>(null);
  const [club, setClub] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  // A country whose live data didn't load can't be picked; with none to pick, no new world for now.
  const available = (country: WorldCountry) => packReady(pack, [country]);
  const ready = WORLD_COUNTRIES.some(available);
  const name = (code: string) => t(isWorldCup(code) ? `cups.${code}.name` : `leagues.${code}.name`);
  const leagues = worldDivisions(countries);
  const cups = worldCups(countries);
  const season = leagues[0] ? seasonLabelFor(countries, pack.leagues.find((l) => l.code === leagues[0])?.year ?? NaN) : "";
  const clubs = league ? (pack.leagues.find((l) => l.code === league)?.teams ?? []) : [];
  const chosen = clubs.find((c) => c.id === club);
  const sectionRef = useRef<HTMLElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  // Phones: the panel is a bar above the tab bar while the set-up is on screen, away once it has scrolled above it
  // (never over the footer).
  useEffect(() => {
    const section = sectionRef.current;
    const panel = panelRef.current;
    if (!section || !panel) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const below = window.innerHeight - panel.getBoundingClientRect().height - (window.matchMedia("(min-width: 768px)").matches ? 0 : 57);
      panel.toggleAttribute("data-away", section.getBoundingClientRect().bottom - 76 < below);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    // And when the set-up grows or shrinks (a league's clubs listed), not only on a scroll.
    const sized = new ResizeObserver(schedule);
    sized.observe(section);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    update();
    return () => {
      sized.disconnect();
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      cancelAnimationFrame(frame);
    };
  }, [ready]);
  const toggle = (country: WorldCountry) => {
    setCountries((picked) => WORLD_COUNTRIES.filter((c) => (c === country ? !picked.includes(c) : picked.includes(c))));
    setLeague(null);
    setClub(null);
    setQuery("");
  };
  const selectAll = () => {
    setCountries(WORLD_COUNTRIES.filter(available));
    setLeague(null);
    setClub(null);
  };
  const clearAll = () => {
    setCountries([]);
    setLeague(null);
    setClub(null);
  };
  const countryNames = (list: readonly WorldCountry[]) => list.map((c) => t(`countries.${c}`)).join(t("setup.and"));
  const counts = countries.length ? `${t("setup.leaguesCount", { count: leagues.length })} · ${t("setup.cupsCount", { count: cups.length })}` : "";
  const q = query.trim().toLocaleLowerCase(locale);
  const shownClubs = [...clubs].sort((a, b) => a.name.localeCompare(b.name, locale)).filter((c) => !q || c.name.toLocaleLowerCase(locale).includes(q));
  const stepCard = "lp-card p-4";
  const stepHead = "flex items-center gap-2 text-sm font-bold text-zinc-900 dark:text-white";
  const number = (active: boolean) =>
    `inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${active ? "bg-pitch-600 text-white" : "bg-zinc-200 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400"}`;
  const locked = "rounded-xl border border-dashed border-zinc-200 p-4 text-center text-xs text-zinc-400 dark:border-zinc-800";
  const tag = "inline-flex items-center gap-1 rounded border border-zinc-200/80 bg-white px-1.5 py-0.5 dark:border-zinc-700 dark:bg-zinc-900";
  const muted = (text: string) => <span className="font-normal text-zinc-500 dark:text-zinc-400">{text}</span>;
  const rows: [string, ReactNode][] = [
    [t("setup.rowCountries"), countries.length ? countries.map((c) => t(`countries.${c}`)).join(", ") : muted(t("setup.noneYet"))],
    [t("competitions"), counts || muted("–")],
    [t("yourClub"), chosen && league ? `${chosen.name} (${t(`leagues.${league}.name`)})` : muted(t("setup.notPicked"))],
    [t("setup.rowSeason"), season || muted("–")],
  ];
  return (
    <section ref={sectionRef} className="max-lg:pb-[76px]" data-testid="world-setup">
      {/* The strip and the steps' numbers say what this is; the heading stays for screen readers. */}
      <h2 className="sr-only">{t("setup.title")}</h2>
      {reset && (
        <p className="lp-card mb-3.5 flex gap-2 p-4 text-sm" role="status" data-testid="world-reset">
          <Icon name="info" size={18} className="mt-0.5 shrink-0 text-pitch-700" />
          {t(`reset.${reset}`)}
        </p>
      )}
      {!ready ? (
        <p className="lp-card flex gap-2 p-4 text-sm" role="alert" data-testid="world-missing">
          <Icon name="info" size={18} className="mt-0.5 shrink-0 text-red-600" />
          {t("missing", { leagues: (pack.missing.length ? pack.missing : worldDivisions(WORLD_COUNTRIES)).map(name).join(", ") })}
        </p>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-12">
          <div className="min-w-0 space-y-3.5 lg:col-span-9">
            {/* Step 1: one card per country, with what it brings (counted from the config), a tick once picked. */}
            <div className={stepCard}>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <h3 className={`${stepHead} self-center`}>
                    <span className={number(true)}>1</span>
                    {t("setup.countries")}
                  </h3>
                  <p className="text-xs text-zinc-500 max-sm:hidden dark:text-zinc-400">{t("setup.countriesHint")}</p>
                </div>
                <p className="flex items-center gap-1.5 text-[11px] font-semibold">
                  <button type="button" onClick={selectAll} className="text-pitch-700 hover:underline max-sm:py-2 dark:text-pitch-500" data-testid="world-select-all">
                    {t("setup.selectAll")}
                  </button>
                  <span className="text-zinc-300 dark:text-zinc-700" aria-hidden>
                    ·
                  </span>
                  <button type="button" onClick={clearAll} disabled={!countries.length} className="text-zinc-500 hover:text-zinc-700 disabled:opacity-50 max-sm:py-2 dark:hover:text-zinc-300" data-testid="world-clear">
                    {t("setup.clear")}
                  </button>
                </p>
              </div>
              <ul className="grid grid-cols-2 gap-2.5 xl:grid-cols-3">
                {WORLD_COUNTRIES.map((country) => {
                  const picked = countries.includes(country);
                  const ok = available(country);
                  const countryName = t(`countries.${country}`);
                  const facts = countryFacts(country);
                  // A country whose live data didn't load can't be picked: why, on the card's tooltip.
                  const why = ok ? undefined : t("setup.unavailable", { leagues: [...COUNTRY_LEAGUES[country], ...COUNTRY_CUPS[country]].filter((code) => pack.missing.includes(code)).map(name).join(", ") });
                  return (
                    <li key={country}>
                      <button
                        type="button"
                        onClick={() => toggle(country)}
                        aria-pressed={picked}
                        disabled={!ok}
                        {...(why ? { title: why, "aria-description": why } : {})}
                        className={`flex h-full w-full flex-col items-stretch gap-1.5 rounded-xl border p-3 text-left transition ${picked ? "border-pitch-500 bg-pitch-50/70 ring-1 ring-pitch-500/30 dark:bg-pitch-900/30" : "border-zinc-200 bg-zinc-50/50 hover:border-zinc-300 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-zinc-200 dark:border-zinc-800 dark:bg-zinc-800/30 dark:hover:border-zinc-700 dark:disabled:hover:border-zinc-800"}`}
                        data-testid="world-country"
                        data-country={country}
                        data-picked={picked}
                      >
                        <span className="flex items-center justify-between gap-2">
                          <span className="flex min-w-0 items-center gap-2">
                            <Flag code={COUNTRY_FLAG[country]} width={22} />
                            <span className="truncate text-sm font-extrabold text-zinc-900 dark:text-white">{countryName}</span>
                          </span>
                          <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full ${picked ? "bg-pitch-600 text-white" : "border border-zinc-300 dark:border-zinc-600"}`} aria-hidden>
                            {picked && <Icon name="check" size={10} strokeWidth={3} />}
                          </span>
                        </span>
                        <span className="flex flex-wrap gap-1.5 text-[10px] font-semibold text-zinc-600 dark:text-zinc-300">
                          <span className={tag}>{t("setup.leaguesCount", { count: facts.leagues })}</span>
                          <span className={tag}>{t("setup.cupsCount", { count: facts.cups })}</span>
                          <span className={tag}>{t("setup.clubs", { count: facts.clubs })}</span>
                        </span>
                        <span className="block min-w-0 max-sm:hidden">
                          <span className="block truncate text-[11px] text-zinc-600 dark:text-zinc-400">{COUNTRY_LEAGUES[country].map((code) => t(`leagues.${code}.name`)).join(" · ")}</span>
                          <span className="mt-0.5 block truncate text-[10px] text-zinc-400 dark:text-zinc-500">
                            {COUNTRY_CUPS[country].map((code) => t(`cups.${code}.name`)).join(" · ")} · {t("setup.relegatedTo", { league: t(`leagues.${facts.lower}.name`) })}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
            {/* Steps 2 and 3 side by side (tablets and up), each list scrolling within its card. */}
            <div className="grid gap-3.5 md:grid-cols-12">
              <div className={`${stepCard} flex flex-col md:col-span-5`}>
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <h3 className={stepHead}>
                    <span className={number(countries.length > 0)}>2</span>
                    {t("setup.league")}
                  </h3>
                  {countries.length > 0 && <span className="text-[11px] font-medium text-zinc-400">{t("setup.available", { count: leagues.length })}</span>}
                </div>
                {countries.length === 0 ? (
                  <p className={locked}>{t("setup.leagueLocked")}</p>
                ) : (
                  <ul className="thin-scroll space-y-1.5 md:max-h-[250px] md:overflow-y-auto md:pr-1">
                    {leagues.map((code) => {
                      const active = league === code;
                      return (
                        <li key={code}>
                          <button
                            type="button"
                            onClick={() => {
                              setLeague(code);
                              setClub(null);
                              setQuery("");
                            }}
                            aria-pressed={active}
                            className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition max-sm:min-h-11 ${active ? "border-pitch-500 bg-pitch-50/70 text-pitch-900 dark:bg-pitch-900/40 dark:text-pitch-100" : "border-zinc-200 text-zinc-800 hover:bg-zinc-50 dark:border-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-800/50"}`}
                            data-testid="world-league"
                            data-league={code}
                          >
                            <span className="flex min-w-0 items-center gap-2">
                              <Flag code={divisionConfig(code).flag} width={18} />
                              <span className="min-w-0">
                                <span className="block truncate text-xs font-bold">{t(`leagues.${code}.name`)}</span>
                                <span className="block truncate text-[10px] text-zinc-500 dark:text-zinc-400">
                                  {t(`countries.${divisionCountry(code)}`)} · {t("setup.clubs", { count: divisionConfig(code).teams })}
                                </span>
                              </span>
                            </span>
                            <span className="shrink-0 rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-bold text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">{code}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
              <div className={`${stepCard} flex flex-col md:col-span-7`}>
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                  <h3 className={stepHead}>
                    <span className={number(Boolean(league))}>3</span>
                    {t("setup.club")}
                  </h3>
                  {league && (
                    <label className="relative">
                      <span className="sr-only">{t("setup.filterClubs")}</span>
                      <Icon name="search" size={14} className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-zinc-400" />
                      <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("setup.filterClubs")} className="lp-input w-40 pl-7 sm:w-44" data-testid="world-club-search" />
                    </label>
                  )}
                </div>
                {!league ? (
                  <p className={locked}>{t("setup.clubLocked")}</p>
                ) : shownClubs.length === 0 ? (
                  <p className="p-4 text-center text-xs text-zinc-400" data-testid="world-club-none">
                    {t("setup.noClubs", { query: query.trim() })}
                  </p>
                ) : (
                  <ul className="thin-scroll grid grid-cols-2 gap-1.5 sm:grid-cols-3 md:max-h-[250px] md:overflow-y-auto md:pr-1">
                    {shownClubs.map((c) => (
                      <li key={c.id}>
                        <button
                          type="button"
                          onClick={() => setClub(c.id)}
                          aria-pressed={club === c.id}
                          className={`flex w-full items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition max-sm:min-h-11 ${club === c.id ? "border-pitch-500 bg-pitch-50/80 ring-1 ring-pitch-500/30 dark:bg-pitch-900/40" : "border-zinc-200 hover:bg-zinc-50 dark:border-zinc-800 dark:hover:bg-zinc-800/60"}`}
                          data-testid="world-club"
                        >
                          <TeamBadge team={c} size={20} textless />
                          <span className="truncate text-xs font-semibold text-zinc-800 dark:text-zinc-100">{c.name}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>

          {/* "Your world": what's picked so far, and the button. Desktop: a card beside the steps, stuck under the
              header. Phones: a bar above the tab bar (globals.css: .world-panel), two lines and the button. */}
          <aside ref={panelRef} className="world-panel lg:col-span-3 lg:space-y-3.5" aria-live="polite" data-testid="world-panel">
            <div className="flex items-center justify-between border-b border-zinc-100 pb-2.5 max-lg:hidden dark:border-zinc-800">
              <h2 className="text-sm font-extrabold text-zinc-900 dark:text-white">{t("setup.yourWorld")}</h2>
              <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400">{t("setup.draft")}</span>
            </div>
            <dl className="space-y-2.5 text-xs max-lg:hidden">
              {rows.map(([label, value]) => (
                <div key={label} className="flex items-start justify-between gap-2">
                  <dt className="shrink-0 font-medium text-zinc-500 dark:text-zinc-400">{label}</dt>
                  <dd className="min-w-0 text-right font-semibold text-zinc-900 dark:text-white">{value}</dd>
                </div>
              ))}
            </dl>
            {countries.length > 1 && (
              <p className="rounded-xl border border-amber-200/80 bg-amber-50 px-3 py-2 text-[11px] leading-snug text-amber-900 max-lg:hidden dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200" data-testid="world-multi">
                {t.rich("setup.multi", {
                  b: (chunks) => <strong>{chunks}</strong>,
                  count: countries.length,
                  leagues: t("setup.leaguesCount", { count: leagues.length }),
                  cups: t("setup.cupsCount", { count: cups.length }),
                })}
              </p>
            )}
            <div className="min-w-0 flex-1 lg:hidden">
              <p className="truncate text-sm font-bold">{chosen ? chosen.name : countries.length ? countries.map((c) => t(`countries.${c}`)).join(", ") : t("setup.startHint")}</p>
              <p className="truncate text-[13px] text-zinc-500 dark:text-zinc-400">{chosen && league ? `${t(`leagues.${league}.name`)} · ${counts}` : counts || t("setup.stepOf", { n: 1 })}</p>
            </div>
            {chosen && league && (
              <p className="sr-only" data-testid="world-summary">
                {t("setup.summary", { club: chosen.name, league: t(`leagues.${league}.in`), season })} {t("setup.summaryCountries", { countries: countryNames(countries) })}
              </p>
            )}
            <div className="shrink-0 lg:space-y-2 lg:border-t lg:border-zinc-100 lg:pt-2 lg:dark:border-zinc-800">
              <button
                type="button"
                className="flex h-11 items-center justify-center gap-2 rounded-xl bg-pitch-600 px-4 text-sm font-bold text-white shadow-sm hover:bg-pitch-700 disabled:cursor-not-allowed disabled:bg-zinc-200 disabled:text-zinc-400 lg:h-auto lg:w-full lg:py-2.5 lg:text-xs dark:disabled:bg-zinc-800 dark:disabled:text-zinc-600"
                disabled={!chosen || !league}
                onClick={() => chosen && league && onCreate(league, chosen.id, [...countries])}
                data-testid="world-create"
              >
                {t("setup.create")}
                <Icon name="arrow-right" size={14} strokeWidth={2.5} className="shrink-0" />
              </button>
              <p className="pt-0.5 text-center text-[11px] text-zinc-400 max-lg:hidden dark:text-zinc-500">
                {t("hero.saved")} · {t("hero.noSignup")}
              </p>
            </div>
          </aside>
        </div>
      )}
    </section>
  );
}

interface ScreenProps {
  world: World;
  saved: boolean;
  locale: SiteLocale;
  /** A change in the season in progress (Undo can take it back). */
  onChange: (world: World) => void;
  /** A season finished: the next one starts. */
  onCommit: (world: World) => void;
  /** A change that isn't the season's (the next season started from the review): kept, nothing to undo. */
  onSet: (world: World) => void;
  canUndo: boolean;
  onUndo: () => void;
  onReset: () => void;
}

function WorldScreen({ world, saved, locale, onChange, onCommit, onSet, canUndo, onUndo, onReset }: ScreenProps) {
  const t = useTranslations("World");
  const me = world.clubs[world.userClub]!;
  const myDivision = clubDivision(world, world.userClub);
  const myCountry = myDivision ? divisionCountry(myDivision) : clubCountry(me);
  /** The competition a country opens on: the visitor's club's division when it's there, else the country's top league. */
  const opening = (c: WorldCountry): DivisionCode => (myDivision && divisionCountry(myDivision) === c ? myDivision : COUNTRY_LEAGUES[c][0]!);
  // The country whose competitions the tabs show, and the competition shown.
  const [country, setCountry] = useState<WorldCountry>(myCountry);
  // The competition's season (its table and fixtures, or rounds), or the club's seasons (the strip's button).
  const [tab, setTab] = useState<"main" | "seasons">("main");
  const [viewed, setViewed] = useState<DivisionCode | WorldCupCode>(opening(myCountry));
  // The matchday each league's fixtures show (else its next round).
  const [matchdays, setMatchdays] = useState<Partial<Record<DivisionCode, number>>>({});
  // The season the tables and fixtures show: this one, or a finished one picked to look back at.
  const [year, setYear] = useState(world.year);
  const [playing, setPlaying] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const last = world.history.at(-1);
  // The season's review, over the tables once the season ends ("Keep viewing tables" closes it, the header opens it again).
  const [reviewOpen, setReviewOpen] = useState(Boolean(world.review));
  const stripRef = useRef<HTMLDivElement>(null);
  // Where the visitor's club is when the season changes: its own division, on its next round, this season (while the
  // review is out, the season just finished).
  useEffect(() => {
    setCountry(myCountry);
    setViewed(opening(myCountry));
    setMatchdays({});
    setYear(world.review && last ? last.year : world.year);
    setReviewOpen(Boolean(world.review));
  }, [world.year, world.userClub, world.review]); // eslint-disable-line react-hooks/exhaustive-deps
  const states = useMemo(() => seasonStates(world), [world]);
  const cups = useMemo(() => cupStates(world), [world]);
  // The competition shown: a league's season, or a cup's.
  const state = states.find((s) => s.code === viewed);
  const cupShown = cups.find((c) => c.code === viewed);
  const mine = states.find((s) => s.code === myDivision);
  const myRow = mine?.rows.find((r) => r.teamId === world.userClub);
  const firstSeason = world.divisions.some((d) => d.games);
  const season = worldSeasonLabel(world, world.year);
  // Games left to play in each league (play-offs included) and each cup, by country; the next season once there are none.
  const left = world.countries.map((c) => {
    const items = [
      ...states.filter((s) => divisionCountry(s.code) === c).map((s) => ({ code: s.code as DivisionCode | WorldCupCode, games: gamesLeft(s), total: gamesInSeason(s) })),
      ...cups.filter((x) => cupCountry(x.code) === c).map((x) => ({ code: x.code as DivisionCode | WorldCupCode, games: cupGamesLeft(x), total: cupGamesInSeason(x) })),
    ];
    return { country: c, items, games: items.reduce((n, i) => n + i.games, 0), total: items.reduce((n, i) => n + i.total, 0) };
  });
  const leftAll = left.reduce((n, c) => n + c.games, 0);
  const totalAll = left.reduce((n, c) => n + c.total, 0);
  /** Share of a season's games played (a shoot-out still to come doesn't count against it). */
  const playedShare = (games: number, total: number) => (total > 0 ? Math.min(1, Math.max(0, 1 - games / total)) : 1);
  const done = states.every((s) => s.done) && cups.every((c) => c.done);
  const lowerOf = (c: WorldCountry) => ({ lower: t(`leagues.${LOWER_LEAGUE[c]}.the`), back: t(`leagues.${COUNTRY_LEAGUES[c].at(-1)!}.name`) });
  const competition = left.find((l) => l.country === country)?.items.find((i) => i.code === viewed);
  const shownSeason = worldSeasonLabel(world, year, country);
  /** A competition's name: a league's or a cup's. */
  const name = (code: DivisionCode | WorldCupCode) => t(isWorldCup(code) ? `cups.${code}.name` : `leagues.${code}.name`);

  /** Every game is played: the season ends (promotion and relegation) and its review shows; the next season starts from there. */
  const endSeason = () => {
    setPlaying(true);
    // Let the button show it's working first (the season's ratings are worked out, a few milliseconds).
    setTimeout(() => {
      onCommit(playSeason(world));
      setPlaying(false);
    }, 30);
  };
  /** A country picked: its competitions, opening on the visitor's club's division when it's there. */
  const pickCountry = (c: WorldCountry) => {
    setCountry(c);
    setViewed(opening(c));
    setTab("main");
  };
  /** A league's or a cup's games left, tapped: its table and fixtures (its rounds), this season. */
  const showLeague = (code: DivisionCode | WorldCupCode) => {
    setCountry(isWorldCup(code) ? cupCountry(code) : divisionCountry(code));
    setViewed(code);
    setYear(world.year);
    setTab("main");
    // The strip into view when the header has pushed it below the screen (phones).
    const strip = stripRef.current;
    if (strip && strip.getBoundingClientRect().top > window.innerHeight - 120) strip.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  /** The next season, from the review: it opens at the top, on the club and its games left. */
  const startNext = () => {
    onSet(startNextSeason(world));
    requestAnimationFrame(() => document.querySelector('[data-testid="world-club-card"]')?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };
  // The fixtures stay on the matchday shown while its scores change (as on the league pages), even once it's complete.
  const shown = state ? (matchdays[state.code] ?? openingMatchday(state)) : 1;
  const changeShown = (changed: World) => {
    if (state) setMatchdays((m) => (m[state.code] === undefined ? { ...m, [state.code]: shown } : m));
    onChange(changed);
  };

  const newWorldButton = (extra: string) => (
    <button
      type="button"
      className={`flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 max-sm:min-h-9 dark:border-zinc-700 dark:bg-zinc-800/60 dark:text-zinc-200 dark:hover:bg-zinc-800 ${extra}`}
      onClick={() => setConfirming(true)}
      data-testid="world-new-button"
    >
      <Icon name="rotate-ccw" size={13} className="shrink-0" />
      <span className="max-sm:sr-only">{t("newWorld.button")}</span>
    </button>
  );
  const pill = "flex items-center gap-1.5 rounded-lg border px-2 py-0.5 text-[11px] font-semibold transition max-sm:min-h-8";
  const reviewSeason = last ? worldSeasonLabel(world, last.year, myCountry) : season;
  // While the review is out, the header is on the season just finished: the club's league and final place in it.
  const finished = (() => {
    if (!world.review || !last) return undefined;
    for (const d of last.divisions) {
      const at = d.rows.findIndex((r) => r[0] === world.userClub);
      if (at >= 0) return { code: d.code, position: at + 1, points: d.rows[at]![7] };
    }
    return undefined;
  })();

  return (
    <div className="space-y-3.5" data-testid="world" data-year={world.year}>
      {/* The command header: the visitor's club, the season's games left (all countries, then the one shown) and the
          season's end, and a new world. */}
      <section className="lp-card relative scroll-mt-4 p-4" data-testid="world-club-card">
        <div className="grid items-center gap-4 xl:grid-cols-12">
          <div className="flex items-center justify-between gap-3 max-xl:pr-12 sm:max-xl:pr-32 xl:col-span-4">
            <div className="flex min-w-0 items-center gap-3">
              <TeamBadge team={me} size={44} textless />
              <div className="min-w-0">
                <p className="flex items-center gap-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-pitch-700 dark:text-pitch-500">{t("yourClub")}</span>
                  <span className="text-zinc-300 dark:text-zinc-700" aria-hidden>
                    ·
                  </span>
                  <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400" data-testid="world-season-tag">
                    {t("season", { season: finished ? reviewSeason : worldSeasonLabel(world, world.year, myCountry) })}
                  </span>
                </p>
                <h2 className="truncate text-lg font-extrabold tracking-tight text-zinc-900 dark:text-white" data-testid="world-my-club">
                  {me.name}
                </h2>
                <p className="truncate text-xs font-medium text-zinc-600 dark:text-zinc-400" data-testid="world-season">
                  {finished
                    ? `${t(`leagues.${finished.code}.name`)} · ${t("standing", { position: ordinal(finished.position, locale), points: finished.points })}`
                    : <>
                        {myDivision ? t(`leagues.${myDivision}.name`) : world.nationalLeague.includes(me.id) ? t(`leagues.${LOWER_LEAGUE[clubCountry(me)]}.name`) : ""}
                        {myRow && myRow.played > 0 ? ` · ${t("standing", { position: ordinal(myRow.position, locale), points: myRow.points })}` : ""}
                      </>}
                </p>
              </div>
            </div>
          </div>
          <div className="space-y-2 border-t border-zinc-100 pt-3 xl:col-span-6 xl:border-l xl:border-t-0 xl:pl-4 xl:pt-0 dark:border-zinc-800">
            {world.review ? (
              // The season is over and its review is out: the review again, or the next season.
              <div className="space-y-2" data-testid="world-review-bar">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                    <Icon name="trophy" size={14} className="shrink-0 text-amber-500" />
                    {t("review.title", { season: reviewSeason })}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" onClick={() => setReviewOpen(true)} className="rounded-lg border border-zinc-200 px-2.5 py-1 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-50 max-sm:min-h-9 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800" data-testid="world-review-open">
                      {t("review.open")}
                    </button>
                    <button type="button" onClick={startNext} className="flex items-center gap-1 rounded-lg bg-pitch-600 px-2.5 py-1 text-[11px] font-bold text-white shadow-sm hover:bg-pitch-700 max-sm:min-h-9" data-testid="world-review-next">
                      {t("review.next")}
                      <Icon name="arrow-right" size={13} strokeWidth={2.5} className="shrink-0" />
                    </button>
                  </div>
                </div>
                <ProgressBar share={1} />
              </div>
            ) : (
              <div className="space-y-2" data-testid="world-left-card">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">{t("left.title")}</p>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-xs font-bold tabular-nums ${leftAll === 0 ? "border-pitch-500/40 bg-pitch-50 text-pitch-700 dark:border-pitch-700 dark:bg-pitch-900/40 dark:text-pitch-100" : "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300"}`}
                      data-testid="world-left-total"
                      data-left={leftAll}
                    >
                      {t("left.count", { count: leftAll })}
                    </span>
                  </div>
                  {/* The season's end, once every game is played (play-offs and cups included). */}
                  {done && (
                    <button type="button" onClick={endSeason} disabled={playing} className="flex items-center gap-1.5 rounded-lg bg-pitch-600 px-2.5 py-1 text-[11px] font-bold text-white shadow-sm hover:bg-pitch-700 disabled:opacity-60 max-sm:min-h-9" data-testid="world-end-season">
                      <Icon name={playing ? "loader-circle" : "trophy"} size={13} className={`shrink-0 ${playing ? "animate-spin" : ""}`} />
                      {t("endSeason")}
                    </button>
                  )}
                </div>
                <ProgressBar share={playedShare(leftAll, totalAll)} />
                {/* Every country's games left, a tap to show it (more than one country). */}
                {left.length > 1 && (
                  <div className="flex flex-wrap items-center gap-1.5 border-b border-zinc-100 pb-2 dark:border-zinc-800/80">
                    <span className="mr-0.5 text-[10px] font-bold uppercase tracking-wider text-zinc-400">{t("left.allCountries")}</span>
                    {left.map(({ country: c, games }) => {
                      const active = c === country;
                      const finished = games === 0;
                      return (
                        <button
                          key={c}
                          type="button"
                          onClick={() => pickCountry(c)}
                          aria-pressed={active}
                          className={`${pill} font-bold ${active ? "border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-900" : finished ? "border-pitch-500/40 bg-pitch-50 text-pitch-700 dark:border-pitch-800 dark:bg-pitch-900/40 dark:text-pitch-100" : "border-amber-200/80 bg-amber-50/50 text-zinc-700 hover:border-amber-400 dark:border-amber-800/70 dark:bg-amber-950/30 dark:text-zinc-200"}`}
                          data-testid="world-left-country"
                          data-country={c}
                          data-left={games}
                        >
                          <Flag code={COUNTRY_FLAG[c]} width={14} />
                          {t(`countries.${c}`)}
                          <span className={`flex items-center gap-0.5 text-[10px] tabular-nums ${active ? (finished ? "text-pitch-100 dark:text-pitch-700" : "text-amber-300 dark:text-amber-700") : finished ? "text-pitch-600 dark:text-pitch-500" : "text-amber-700 dark:text-amber-400"}`}>
                            {finished && <Icon name="check" size={10} strokeWidth={3} />}
                            {t("left.countShort", { count: games })}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
                {/* The shown country's leagues and cups, each with its games left: a tap shows it. */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {left.length > 1 && <span className="mr-0.5 text-[10px] font-bold text-zinc-400">{t(`countries.${country}`)}:</span>}
                  {(left.find((l) => l.country === country)?.items ?? []).map(({ code, games: n }) => {
                    const current = tab === "main" && viewed === code;
                    return (
                      <button
                        key={code}
                        type="button"
                        onClick={() => showLeague(code)}
                        aria-pressed={current}
                        className={`${pill} ${current ? "border-pitch-500 bg-pitch-50 text-pitch-800 dark:bg-pitch-900/50 dark:text-pitch-100" : "border-zinc-200 bg-zinc-50 text-zinc-600 hover:border-zinc-300 dark:border-zinc-700 dark:bg-zinc-800/60 dark:text-zinc-300"}`}
                        data-testid="world-left"
                        data-league={code}
                        data-left={n}
                      >
                        {name(code)}
                        <span className={`flex items-center gap-0.5 font-bold tabular-nums ${n === 0 ? "text-pitch-600 dark:text-pitch-500" : "text-zinc-400 dark:text-zinc-500"}`}>
                          {n === 0 && <Icon name="check" size={10} strokeWidth={3} />}
                          {t("left.countShort", { count: n })}
                        </span>
                      </button>
                    );
                  })}
                </div>
                {done && <p className="text-[11px] text-zinc-500 dark:text-zinc-400">{t("endSeasonNote", { season })}</p>}
              </div>
            )}
          </div>
          {/* A new world, and where this one is saved: the right column on a wide screen, the card's top right corner below it. */}
          <div className="flex flex-col items-end justify-center gap-1.5 max-xl:absolute max-xl:right-4 max-xl:top-4 xl:col-span-2 xl:border-l xl:border-zinc-100 xl:pl-4 xl:dark:border-zinc-800">
            {newWorldButton("")}
            <p className="text-right text-[10px] leading-tight text-zinc-400 max-xl:hidden dark:text-zinc-500" data-testid="world-saved-note">
              {t("savedNote")}
            </p>
          </div>
        </div>
      </section>

      {!saved && (
        <p className="lp-card flex gap-2 p-4 text-sm" role="status" data-testid="world-unsaved">
          <Icon name="info" size={18} className="mt-0.5 shrink-0 text-red-600" />
          {t("notSaved")}
        </p>
      )}
      {!myDivision && me.left !== undefined && (
        <p className="lp-card flex gap-2 p-4 text-sm" role="status" data-testid="world-out">
          <Icon name="info" size={18} className="mt-0.5 shrink-0 text-pitch-700" />
          {/* A season in the league below, then back up; or (a world from before the National League) gone for good. */}
          {world.nationalLeague.includes(me.id)
            ? t("outNotice", { club: me.name, season: worldSeasonLabel(world, me.left, clubCountry(me)), ...lowerOf(clubCountry(me)) })
            : t("goneNotice", { club: me.name, season: worldSeasonLabel(world, me.left, clubCountry(me)) })}
        </p>
      )}

      {/* The season, league by league, as on the league pages (or a finished one, picked to look back at); the club's seasons instead, a tap away. */}
      <section className="scroll-mt-4 space-y-3.5" data-testid="world-tables">
        {/* The country, the season, its competitions; the club's seasons on the right. */}
        <div ref={stripRef} className="lp-card flex scroll-mt-20 flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5" data-testid="world-strip">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <div className="flex items-center gap-2 border-zinc-200 pr-2 sm:border-r dark:border-zinc-800">
              <CountryPicker world={world} value={country} onChange={pickCountry} testId="world-season-country" left={world.review ? undefined : Object.fromEntries(left.map((l) => [l.country, l.games]))} />
              <h2 className="text-xs font-semibold text-zinc-500 max-sm:sr-only dark:text-zinc-400" data-testid="world-season-heading">
                {t("seasonHeading", { season: shownSeason })}
              </h2>
            </div>
            <DivisionTabs country={country} value={tab === "main" ? viewed : null} onChange={(code) => {
              setTab("main");
              setViewed(code);
            }} label={t("competitions")} testId="world-tabs" />
          </div>
          <button
            type="button"
            onClick={() => setTab((v) => (v === "main" ? "seasons" : "main"))}
            aria-pressed={tab === "seasons"}
            className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs transition max-sm:min-h-9 ${tab === "seasons" ? "border-pitch-600 bg-pitch-600 font-bold text-white shadow-sm" : "border-zinc-200 font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"}`}
            data-testid="world-path-toggle"
          >
            <Icon name="history" size={14} className="shrink-0" />
            {t("path.title", { club: me.shortName })}
          </button>
        </div>
        {tab === "seasons" ? (
          <Path world={world} locale={locale} />
        ) : (
          <div className={`world-simulator ${cupShown ? "knockout" : "league-desk"}`}>
            <header className={cupShown ? "cup-banner" : "world-league-banner"} data-testid={cupShown ? "cup-heading" : "league-heading"}>
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <Flag code={COUNTRY_FLAG[country]} width={26} />
                  <h2>{name(viewed)}</h2>
                  <span className="lp-season">{shownSeason}</span>
                </div>
                <p className="world-description" data-testid="world-note">
                  {cupShown
                    ? year !== world.year
                      ? t("pastCup", { season: shownSeason, cup: name(cupShown.code) })
                      : cupShown.season.real
                        ? t("cupFirst", { cup: t(`cups.${cupShown.code}.the`) })
                        : t("cupNew", {
                            cup: t(`cups.${cupShown.code}.the`),
                            outsiders: (() => {
                              const count = outsidersNeeded(cupShown.cup, world.divisions.filter((d) => divisionCountry(d.code) === cupCountry(cupShown.code)).reduce((n, d) => n + d.clubs.length, 0));
                              return count ? t("cupOutsiders", { count }) : "";
                            })(),
                          })
                    : year !== world.year
                      ? t("pastNote", { season: shownSeason })
                      : firstSeason
                        ? t("firstSeason")
                        : t("newSeason")}
                </p>
              </div>
              {year === world.year && competition && (
                <div className="world-progress">
                  {t("left.count", { count: competition.games })}
                  <progress aria-label={name(viewed)} value={playedShare(competition.games, competition.total)} />
                </div>
              )}
            </header>
            {cupShown ? (
              <WorldCup key={`${cupShown.code}-${world.year}`} world={world} state={cupShown} year={year} onYear={setYear} onChange={onChange} canUndo={canUndo} onUndo={onUndo} />
            ) : state ? (
              <WorldSeason
                world={world}
                state={state}
                year={year}
                onYear={setYear}
                matchday={shown}
                onMatchday={(md) => setMatchdays((m) => ({ ...m, [state.code]: md }))}
                onChange={changeShown}
                canUndo={canUndo}
                onUndo={onUndo}
                locale={locale}
              />
            ) : null}
          </div>
        )}
      </section>

      <ConfirmDialog
        open={confirming}
        danger
        title={t("newWorld.title")}
        message={t("newWorld.message")}
        confirmLabel={t("newWorld.yes")}
        cancelLabel={t("newWorld.no")}
        onCancel={() => setConfirming(false)}
        onConfirm={onReset}
        confirmTestId="world-new-confirm"
        cancelTestId="world-new-cancel"
      />
      {world.review && last && <Review open={reviewOpen} record={last} world={world} locale={locale} onKeep={() => setReviewOpen(false)} onStart={startNext} />}
    </div>
  );
}

/** The season just ended: how the visitor's club did, then one country at a time (the club's to begin with) its champions, cup finals and who went up and down; the next season starts from here. */
function Review({ open, record, world, locale, onKeep, onStart }: { open: boolean; record: SeasonRecord; world: World; locale: SiteLocale; onKeep: () => void; onStart: () => void }) {
  const t = useTranslations("World");
  // A modal over the tables (the native <dialog>: focus kept inside, Esc closes it).
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  const name = (id: TeamId) => world.clubs[id]!.name;
  // The visitor's club's season.
  const i = record.divisions.findIndex((d) => d.rows.some((r) => r[0] === world.userClub));
  const mine = i >= 0 ? record.divisions[i]! : undefined;
  const at = mine ? mine.rows.findIndex((r) => r[0] === world.userClub) : -1;
  const note = mine ? mine.rows[at]![8] : "";
  const country = mine ? divisionCountry(mine.code) : clubCountry(world.clubs[world.userClub]!);
  // The country's season as a card to share (src/lib/worldCard.ts): the club's place, the champions and who went up and down.
  // The link holds clubs by their ids in the site's data (a real club: the one the visitor picked), never by name.
  const summary = useMemo(() => summarizeSeason(world, record), [world, record]);
  const headline = mine ? resultHeadline({ club: name(world.userClub), code: mine.code, position: at + 1, note }, locale, t) : "";
  const cardPath = summary ? worldCardPath(locale, encodeWorldResult(summary)) : undefined;
  const good = note === "C" || note === "P" || note === "W";
  // The country whose champions and moves show: the visitor's club's, each season.
  const [shown, setShown] = useState<WorldCountry>(country);
  useEffect(() => setShown(country), [record.year, country]);
  const divisions = record.divisions.filter((d) => divisionCountry(d.code) === shown);
  const cups = (record.cups ?? []).filter((c) => cupCountry(c.code) === shown);
  const moves = seasonMoves(world, record).filter((m) => divisionCountry(m.upper) === shown);
  const list = (ids: TeamId[]) => (
    <ul className="space-y-1">
      {ids.map((id) => (
        <li key={id} className={`flex min-w-0 items-center gap-2 text-sm ${id === world.userClub ? "font-bold" : ""}`} title={name(id)}>
          <TeamBadge team={world.clubs[id]!} size={18} textless />
          <span className="truncate">{world.clubs[id]!.shortName}</span>
          {world.clubs[id]!.origin === "new" && <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">{t("newClub")}</span>}
        </li>
      ))}
    </ul>
  );
  const seasonLabel = worldSeasonLabel(world, record.year);
  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="world-review-title"
      onCancel={(e) => {
        e.preventDefault();
        onKeep();
      }}
      onClick={(e) => {
        // A click on the backdrop lands on the <dialog> itself.
        if (e.target === e.currentTarget) onKeep();
      }}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-xl lg:max-w-4xl overflow-hidden rounded-2xl border border-zinc-200 bg-white p-0 text-zinc-900 shadow-xl backdrop:bg-zinc-950/50 backdrop:backdrop-blur-xs open:flex open:flex-col dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
    >
      <div className="flex items-start justify-between gap-3 px-5 pt-5">
        <div className="min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-wider text-pitch-600 dark:text-pitch-500">{t("review.eyebrow")}</p>
          <h2 id="world-review-title" className="flex items-center gap-2 text-lg font-extrabold tracking-tight">
            <Icon name="trophy" size={20} className="shrink-0 text-amber-500" />
            {t("review.title", { season: seasonLabel })}
          </h2>
        </div>
        <button type="button" onClick={onKeep} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800" aria-label={t("review.close")} data-testid="world-review-close">
          <Icon name="x" size={16} />
        </button>
      </div>
      <section className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4 text-sm" data-testid="world-review" data-note={note}>
      {headline && (
        <p className={`rounded-lg p-3 text-sm font-semibold ${good ? "bg-pitch-50 text-pitch-800 dark:bg-pitch-900/40 dark:text-pitch-100" : note === "R" ? "bg-red-50 text-red-800 dark:bg-red-900/30 dark:text-red-200" : "bg-zinc-50 dark:bg-zinc-800"}`} data-testid="world-review-headline">
          {headline}
        </p>
      )}
      {(record.cups ?? [])
        .filter((c) => c.final[0] === world.userClub)
        .map((c) => (
          <p key={c.code} className="rounded-lg bg-amber-50 p-3 text-sm font-semibold text-amber-900 dark:bg-amber-900/30 dark:text-amber-100" data-testid="world-review-cup-won" data-cup={c.code}>
            {t(c.final[4] ? "review.cupWonPens" : "review.cupWon", { club: name(world.userClub), cup: t(`cups.${c.code}.the`), loser: name(c.final[1]), score: `${c.final[2]}–${c.final[3]}` })}
          </p>
        ))}
      {/* The season as a card to share (its link holds the result: src/lib/worldCard.ts). */}
      {cardPath && (
        <div className="flex flex-wrap items-center gap-3" data-testid="world-result-share">
          <ShareMenu
            path={cardPath}
            imagePath={`${cardPath}/opengraph-image`}
            title={t("card.shareTitle", { club: name(world.userClub), season: worldSeasonLabel(world, record.year) })}
            text={headline}
            league="WORLD"
            variant="inline"
            align="left"
            imageName="footsimu-my-world.png"
            content="world"
            analytics={false}
          />
          <span className="text-sm text-zinc-500">{t("card.shareNote")}</span>
        </div>
      )}
      {/* The country whose season shows below: the visitor's club's to begin with. */}
      <div className="flex">
        <CountryPicker world={world} value={shown} onChange={setShown} testId="world-review-country" />
      </div>
      <div>
        <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-zinc-500">{t("review.champions")}</h3>
        <ul className="grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
          {divisions.flatMap((d) => {
            // A league decided by finals (Argentina's): each tournament's champion (the Apertura's and the Clausura's); else the table's 1st.
            const titles = (world.winners ?? []).filter((w) => w.year === record.year && w.code === d.code && w.final && w.top[0]);
            const champions = titles.length
              ? titles.map((w) => ({ key: `${d.code}-${w.tournament ?? ""}`, label: w.tournament ? `${t(`leagues.${d.code}.name`)} · ${t(`zones.${w.tournament}`)}` : t(`leagues.${d.code}.name`), id: w.top[0]![0] }))
              : [{ key: d.code, label: t(`leagues.${d.code}.name`), id: d.rows[0]![0] }];
            return champions.map((c) => (
              <li key={c.key} className="flex items-center gap-2 text-sm" data-testid="world-review-champion" data-league={d.code}>
                <Icon name="trophy" size={14} className="shrink-0 text-amber-500" />
                <span className="shrink-0 text-zinc-500">{c.label}:</span>
                <span className={`truncate font-semibold ${c.id === world.userClub ? "text-pitch-700 dark:text-pitch-100" : ""}`}>{name(c.id)}</span>
              </li>
            ));
          })}
          {/* The cups: their winners. */}
          {cups.map((c) => (
            <li key={c.code} className="flex min-w-0 items-center gap-2 text-sm" data-testid="world-review-cup" data-cup={c.code} data-winner={c.final[0]}>
              <Icon name="trophy" size={14} className="shrink-0 text-amber-500" />
              <span className="shrink-0 text-zinc-500">{t(`cups.${c.code}.name`)}:</span>
              <span className={`truncate font-semibold ${c.final[0] === world.userClub ? "text-pitch-700 dark:text-pitch-100" : ""}`}>{name(c.final[0])}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {moves.map((m) => (
          <div key={m.upper} className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800" data-testid="world-moves" data-upper={m.upper}>
            <p className="mb-2 text-sm font-bold">{m.lower ? `${t(`leagues.${m.upper}.name`)} · ${t(`leagues.${m.lower}.name`)}` : t(`leagues.${m.upper}.name`)}</p>
            <div className="grid grid-cols-2 gap-3">
              <div className="min-w-0">
                <p className="mb-1 flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-pitch-700 dark:text-pitch-100">
                  <Icon name="arrow-up" size={13} strokeWidth={2.5} />
                  {m.lower ? t("review.up") : t("review.in_", { league: t(`leagues.${LOWER_LEAGUE[divisionCountry(m.upper)]}.the`) })}
                </p>
                {list(m.up)}
              </div>
              <div className="min-w-0">
                <p className="mb-1 flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-red-600">
                  <Icon name="arrow-down" size={13} strokeWidth={2.5} />
                  {m.lower ? t("review.down") : t("review.out_", { league: t(`leagues.${LOWER_LEAGUE[divisionCountry(m.upper)]}.the`) })}
                </p>
                {list(m.down)}
              </div>
            </div>
          </div>
        ))}
      </div>
      </section>
      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-zinc-100 px-5 py-3 dark:border-zinc-800">
        <button type="button" onClick={onKeep} className="rounded-xl border border-zinc-200 px-3.5 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800" data-testid="world-review-keep">
          {t("review.keep")}
        </button>
        <button type="button" onClick={onStart} className="flex items-center gap-1.5 rounded-xl bg-pitch-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-pitch-700" data-testid="world-start-season">
          {t("review.next")}
          <Icon name="arrow-right" size={14} strokeWidth={2.5} className="shrink-0" />
        </button>
      </div>
    </dialog>
  );
}

/** The visitor's club, season by season: its division, its place and what came of it. */
/** Each season's outcome: its icon (or a European place's colour) and tone. */
const OUTCOME_STYLE: Record<PathOutcome, { icon?: "trophy" | "arrow-up" | "arrow-down" | "target"; zone?: "championsLeague" | "europaLeague" | "conferenceLeague"; tone: string }> = {
  champions: { icon: "trophy", tone: "text-pitch-700 dark:text-pitch-100" },
  promoted: { icon: "arrow-up", tone: "text-pitch-700 dark:text-pitch-100" },
  playoffWinners: { icon: "arrow-up", tone: "text-pitch-700 dark:text-pitch-100" },
  nationalLeague: { icon: "arrow-up", tone: "text-pitch-700 dark:text-pitch-100" },
  playoffs: { icon: "target", tone: "text-sky-700 dark:text-sky-300" },
  relegated: { icon: "arrow-down", tone: "text-red-600" },
  out: { icon: "arrow-down", tone: "text-red-600" },
  championsLeague: { zone: "championsLeague", tone: "text-zinc-800 dark:text-zinc-100" },
  europaLeague: { zone: "europaLeague", tone: "text-zinc-800 dark:text-zinc-100" },
  conferenceLeague: { zone: "conferenceLeague", tone: "text-zinc-800 dark:text-zinc-100" },
  neutral: { tone: "text-zinc-500" },
};

/** The country picker: the world's countries (the one picked's flag, then the names). */
function CountryPicker({ world, value, onChange, testId, left }: { world: World; value: WorldCountry; onChange: (country: WorldCountry) => void; testId: string; /** Each country's games left this season, after its name. */ left?: Partial<Record<WorldCountry, number>> }) {
  const t = useTranslations("World");
  const countries = WORLD_COUNTRIES.filter((c) => (world.countries ?? ["ENG"]).includes(c));
  return (
    <Picker
      icon={<Flag code={COUNTRY_FLAG[value]} width={18} className="shrink-0" />}
      label={t("country")}
      value={value}
      options={countries.map((c) => ({ value: c, label: left?.[c] === undefined ? t(`countries.${c}`) : `${t(`countries.${c}`)} (${t("left.countShort", { count: left[c] })})` }))}
      onChange={(c) => onChange(c as WorldCountry)}
      testId={testId}
    />
  );
}

/**
 * Any club, season by season, the latest first: its division, its place and
 * what came of it. Picked by country (England, for now), league and club; the
 * visitor's club to begin with.
 */
function Path({ world, locale }: { world: World; locale: SiteLocale }) {
  const t = useTranslations("World");
  const [picked, setPicked] = useState(world.userClub);
  // A new world: its club again.
  useEffect(() => setPicked(world.userClub), [world.id, world.userClub]);
  const club = world.clubs[picked] ?? world.clubs[world.userClub]!;
  const steps = useMemo(() => [...clubPath(world, club.id)].reverse(), [world, club.id]);
  const clubsOf = (code: DivisionCode) =>
    [...(world.divisions.find((d) => d.code === code)?.clubs ?? [])].sort((a, b) => world.clubs[a]!.name.localeCompare(world.clubs[b]!.name, locale));
  // A club's league this season; for a season in the league below, the last one it played in (it's listed there), else its country's bottom league.
  const leagueOf = (id: TeamId): DivisionCode =>
    clubDivision(world, id) ??
    ([...clubPath(world, id)].reverse().find((s) => isDivision(s.code))?.code as DivisionCode | undefined) ??
    COUNTRY_LEAGUES[clubCountry(world.clubs[id]!)].at(-1)!;
  const league = leagueOf(club.id);
  const country = divisionCountry(league);
  const clubs = clubsOf(league);
  if (!clubs.includes(club.id)) clubs.push(club.id);
  /** Another league: the visitor's club if it's that club's league, else the league's first club. */
  const pickLeague = (code: DivisionCode) => setPicked(leagueOf(world.userClub) === code ? world.userClub : (clubsOf(code)[0] ?? club.id));
  /** Another country: its league with the visitor's club, else its top league. */
  const pickCountry = (c: WorldCountry) => pickLeague(divisionCountry(leagueOf(world.userClub)) === c ? leagueOf(world.userClub) : COUNTRY_LEAGUES[c][0]!);
  const th = "px-3 py-2 font-bold";
  return (
    <section className="lp-card space-y-3.5 p-4" data-testid="world-path">
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-zinc-100 pb-3 dark:border-zinc-800">
        <div className="min-w-0">
          <h2 className="text-sm font-extrabold text-zinc-900 dark:text-white">{t("path.title", { club: club.shortName })}</h2>
          <p className="text-[11px] text-zinc-500 dark:text-zinc-400">{t("path.note")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2" data-testid="world-path-pickers">
          <CountryPicker world={world} value={country} onChange={pickCountry} testId="world-path-country" />
          <Picker
            icon={<Icon name="trophy" size={14} className="shrink-0 text-zinc-500" />}
            label={t("path.league")}
            value={league}
            options={COUNTRY_LEAGUES[country].map((code) => ({ value: code, label: t(`leagues.${code}.name`) }))}
            onChange={(code) => pickLeague(code as DivisionCode)}
            testId="world-path-league"
          />
          <Picker
            icon={<TeamBadge team={club} size={16} textless />}
            label={t("path.club")}
            value={String(club.id)}
            options={clubs.map((id) => ({ value: String(id), label: world.clubs[id]!.name }))}
            onChange={(id) => setPicked(Number(id))}
            testId="world-path-club"
          />
        </div>
      </div>
      {steps.length === 0 ? (
        <p className="rounded-xl border border-dashed border-zinc-200 p-8 text-center text-xs font-bold text-zinc-700 dark:border-zinc-800 dark:text-zinc-300" data-testid="world-path-empty">
          {t("path.empty")}
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="lp-table">
            <thead>
              <tr>
                <th className={th}>{t("path.season")}</th>
                <th className={th}>{t("path.competition")}</th>
                <th className={`${th} text-center`}>{t("path.pos")}</th>
                <th className={`${th} text-right`}>{t("columns.note")}</th>
              </tr>
            </thead>
            <tbody>
              {steps.map((s) => {
                const style = OUTCOME_STYLE[s.outcome];
                const place = s.position === null ? "–" : ordinal(s.position, locale);
                return (
                  <tr key={s.year} data-testid="world-path-step" data-league={s.code} data-move={s.move} data-outcome={s.outcome}>
                    <td className="whitespace-nowrap px-3 py-2 font-bold tabular-nums">{worldSeasonLabel(world, s.year, (Object.keys(LOWER_LEAGUE) as WorldCountry[]).find((c) => LOWER_LEAGUE[c] === s.code) ?? divisionCountry(s.code as DivisionCode))}</td>
                    <td className="px-3 py-2">
                      <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                        <span>{t(`leagues.${s.code}.name`)}</span>
                        {s.cups.map((code) => (
                          <span
                            key={code}
                            className="inline-flex shrink-0 items-center gap-0.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-900 dark:bg-amber-900/40 dark:text-amber-100"
                            title={t("path.cupWon", { cup: t(`cups.${code}.name`) })}
                            data-testid="world-path-cup"
                            data-cup={code}
                          >
                            <Icon name="trophy" size={10} strokeWidth={2.5} />
                            {t(`cups.${code}.name`)}
                          </span>
                        ))}
                      </span>
                    </td>
                    <td className={`px-3 py-2 text-center font-extrabold tabular-nums ${s.position === 1 ? "text-amber-600" : ""}`}>{place}</td>
                    <td className="px-3 py-2">
                      <span className={`flex items-center justify-end gap-1.5 text-right font-semibold ${style.tone}`}>
                        {style.icon && <Icon name={style.icon} size={13} strokeWidth={style.icon === "trophy" || style.icon === "target" ? 2 : 2.5} className="shrink-0" />}
                        {style.zone && <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: zoneHex(style.zone) }} aria-hidden />}
                        <span className="whitespace-nowrap">{t(`path.${s.outcome}`)}</span>
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/** A thin bar of the share of a season's games played. */
function ProgressBar({ share }: { share: number }) {
  return (
    <span className="block h-1.5 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800" role="presentation">
      <span className="block h-full rounded-full bg-pitch-600 transition-[width]" style={{ width: `${Math.round(share * 100)}%` }} />
    </span>
  );
}
