"use client";

import "./league.css";
import "./cup.css";
import "./world-simulator.css";
import "./world-hub.css";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import type { SiteLocale } from "../config/leagues.ts";
import type { TeamId } from "../engine/types.ts";
import { ordinal } from "../lib/clubText.ts";
import { WorldReview } from "./WorldReview.tsx";
import { WorldNews } from "./WorldNews.tsx";
import { worldNews } from "../lib/worldNews.ts";
import { WorldProgress } from "./WorldProgress.tsx";
import { WorldClubPage } from "./WorldClubPage.tsx";
import {
  clubCountry,
  clubDivision,
  clubPath,
  COUNTRY_FLAG,
  COUNTRY_LEAGUES,
  createWorld,
  cupCountry,
  divisionCountry,
  gamesInSeason,
  gamesLeft,
  LOWER_LEAGUE,
  playSeason,
  worldSeasonLabel,
  seasonStates,
  simulateRest,
  startNextSeason,
  worldComplete,
  FIXTURE_SEASONS,
  type DivisionCode,
  type PathOutcome,
  type StartPack,
  type World,
  type WorldCountry,
  isDivision,
} from "../lib/myWorld.ts";
import { SaveWarning } from "./SaveWarning.tsx";
import { browserStore, clearWorld, loadWorld, saveWorld } from "../lib/myWorldStorage.ts";
import { markWorldPlaying } from "./WorldPlayingFlag.tsx";
import { WorldMatchCentre } from "./WorldMatchCentre.tsx";
import { WorldSetup } from "./WorldSetup.tsx";
import { PLAY_ANCHOR } from "../lib/worldHero.ts";
import { cupGamesInSeason, cupGamesLeft, cupStates, simulateWorldCupRest, isWorldCup, outsidersNeeded, type WorldCupCode } from "../lib/worldCups.ts";
import { Flag } from "./Flag.tsx";
import { Icon } from "./Icon.tsx";
import { TeamBadge } from "./TeamBadge.tsx";
import { zoneHex } from "./zones.ts";
import { CountryPicker } from "./WorldCountryPicker.tsx";
import { WorldCup } from "./WorldCup.tsx";
import { ConfirmDialog } from "./ConfirmDialog.tsx";
import { DivisionTabs, openingMatchday, Picker, WorldSeason } from "./WorldSeason.tsx";

type View = { kind: "future" } | { kind: "loading" } | { kind: "setup"; reset?: "incompatible" | "unreadable" } | { kind: "world"; world: World; saved: boolean };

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
  const development = useTranslations("World.development");
  const [view, setView] = useState<View>({ kind: "loading" });
  // The live data a new world starts from (issue #179: read from its own address once in the browser, not the page's HTML).
  const [pack, setPack] = useState<StartPack | null>(null);
  const [packFailed, setPackFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const requireEmpty = useRef(true);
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
    if (found.reason === "future") return setView({ kind: "future" });
    requireEmpty.current = !found.world;
    setView(found.world ? { kind: "world", world: found.world, saved: true } : { kind: "setup", ...(found.reason === "incompatible" || found.reason === "unreadable" ? { reset: found.reason } : {}) });
  }, [pack]); // eslint-disable-line react-hooks/exhaustive-deps

  // A world being played: the page's hero goes (it's for visitors yet to start one); back on a reset.
  useEffect(() => {
    if (view.kind !== "loading") markWorldPlaying(view.kind === "world");
  }, [view.kind]);

  const keep = (world: World) => {
    const saved = saveWorld(browserStore(), world, requireEmpty.current);
    if (saved) requireEmpty.current = false;
    setView({ kind: "world", world, saved });
  };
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
    if (!previous || view.kind !== "world") return;
    setPast((list) => list.slice(0, -1));
    // Undo the match results, keeping the player's current news preferences.
    keep({ ...previous, newsCountries: view.world.newsCountries });
  };

  if (view.kind === "loading" || !pack) return <Loading failed={packFailed} onRetry={() => setAttempt((n) => n + 1)} />;
  if (view.kind === "future") return <p role="alert" className={card}>{development("future")}</p>;
  if (view.kind === "setup") {
    const onCreate = (league: DivisionCode, club: number, countries: WorldCountry[]) => {
      commit(createWorld(pack, { league, club, countries }));
      // The world opens at its top (below the hero): the club, its season and the ways to play it.
      requestAnimationFrame(() => (document.getElementById(PLAY_ANCHOR) ?? document.querySelector('[data-testid="my-world"]'))?.scrollIntoView({ block: "start" }));
    };
    return <WorldSetup pack={pack} locale={locale} reset={view.reset} onCreate={onCreate} />;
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
        requireEmpty.current = true;
        setPast([]);
        setView({ kind: "setup" });
      }}
    />
  );
}

function Loading({ failed, onRetry }: { failed: boolean; onRetry: () => void }) {
  const t = useTranslations("World");
  return (
    <div className="world-loading" data-testid="world-loading" role={failed ? "alert" : "status"}>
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
          <Icon name="loader-circle" size={20} className="motion-safe:animate-spin" />
          {t("loading")}
        </>
      )}
    </div>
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
  const [tab, setTab] = useState<"main" | "seasons" | "club">("main");
  const [viewed, setViewed] = useState<DivisionCode | WorldCupCode>(opening(myCountry));
  // The matchday each league's fixtures show (else its next round).
  const [matchdays, setMatchdays] = useState<Partial<Record<DivisionCode, number>>>({});
  // The season the tables and fixtures show: this one, or a finished one picked to look back at.
  const last = world.history.at(-1);
  const complete = worldComplete(world);
  const [year, setYear] = useState(world.review && last ? last.year : world.year);
  const [playing, setPlaying] = useState(false);
  const hub = useTranslations("World.matchCentre");
  const sim = useTranslations("Simulator");
  const workspace = useRef<HTMLElement>(null);
  const clubTop = useRef<HTMLElement>(null);
  const [tableRequest, setTableRequest] = useState(0);
  const [confirming, setConfirming] = useState<"reset" | "simulate" | null>(null);
  // The season's review, over the tables once the season ends ("Keep viewing tables" closes it, the header opens it again).
  const [reviewOpen, setReviewOpen] = useState(Boolean(world.review));
  const [newsIndex, setNewsIndex] = useState<number | null>(null);
  const warning = !saved && <SaveWarning mode="world" message={t("notSaved")} retry={t("retrySave")} onRetry={() => onSet(world)} />;
  // Where the visitor's club is when the season changes: its own division, on its next round, this season (while the
  // review is out, the season just finished).
  useEffect(() => {
    setTab("main");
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
  const currentItems = left.find((l) => l.country === country)?.items ?? [];
  const competition = currentItems.find((i) => i.code === viewed);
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
  const scrollToSection = (node?: Element | null) => node?.scrollIntoView({
    behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    block: "start",
  });
  const returnToClub = () => {
    clubTop.current?.focus({ preventScroll: true });
    scrollToSection(clubTop.current);
  };
  const openWorkspace = () => requestAnimationFrame(() => {
    workspace.current?.focus({ preventScroll: true });
    scrollToSection(workspace.current);
  });
  const showMine = (code: DivisionCode, day: number) => {
    setTab("main");
    setCountry(myCountry);
    setYear(world.year);
    setViewed(code);
    setMatchdays(days => ({ ...days, [code]: day }));
  };

  /** Resolve divisions in pyramid order so the play-off entrants are known, then cups.
   * Save just once, keeping the entire simulation reversible until season review. */
  const playRemaining = () => {
    setConfirming(null);
    let next = world;
    for (const s of states) if (!s.done) next = simulateRest(next, s.code);
    for (const cup of cups) if (!cup.done) next = simulateWorldCupRest(next, cup.code);
    onChange(next);
    setYear(world.year);
  };

  /** The next season, from the review: it opens at the top, on the club and its games left. */
  const startNext = () => {
    if (complete) return;
    onSet(startNextSeason(world));
    const index = world.history.length - 1;
    if (worldNews(world, index).length) setNewsIndex(index);
    else requestAnimationFrame(returnToClub);
  };
  // The fixtures stay on the matchday shown while its scores change (as on the league pages), even once it's complete.
  const shown = state ? (matchdays[state.code] ?? openingMatchday(state)) : 1;
  const changeShown = (changed: World) => {
    if (state) setMatchdays((m) => (m[state.code] === undefined ? { ...m, [state.code]: shown } : m));
    onChange(changed);
  };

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
    <div className="world-hub" data-testid="world" data-year={world.year}>
      {newsIndex === null && !(world.review && reviewOpen) && warning}
      <section ref={clubTop} tabIndex={-1} className="world-dashboard" data-testid="world-club-card">
        <header className="club-mast">
          <div className="club-id">
            <TeamBadge team={me} size={58} textless eager />
            <div>
              <div className="club-stamp">
                {t("title")} <span> / </span>
                <span data-testid="world-season-tag">
                  {t("season", { season: finished || complete ? reviewSeason : worldSeasonLabel(world, world.year, myCountry) })}
                </span>
              </div>
              <h2 data-testid="world-my-club">{me.name}</h2>
              <button type="button" className="world-club-link" data-testid="world-club-open" aria-pressed={tab === "club"}
                onClick={() => { setTab("club"); openWorkspace(); }}>
                <Icon name="shield" size={15} />{t("development.club")}<Icon name="chevron-right" size={14} />
              </button>
              <p data-testid="world-season">
                <Flag code={COUNTRY_FLAG[myCountry]} width={17} />
                {finished ? `${name(finished.code)} · ${t("standing", { position: ordinal(finished.position, locale), points: finished.points })}`
                  : myDivision ? name(myDivision) : world.nationalLeague.includes(me.id) ? t(`leagues.${LOWER_LEAGUE[myCountry]}.name`) : ""}
              </p>
            </div>
          </div>
          {!world.review && myRow && (
            <dl className="club-record" aria-label={hub("record")} aria-live="polite">
              {[
                [t("recap.position"), myRow.played ? ordinal(myRow.position, locale) : "–"],
                [t("recap.points"), myRow.points],
                [t("recap.wins"), myRow.won],
                [t("recap.draws"), myRow.drawn],
                [t("recap.losses"), myRow.lost],
              ].map(([label, value]) => (
                <div key={label}><dt>{label}</dt><dd key={value}>{value}</dd></div>
              ))}
            </dl>
          )}
          <div className="club-menu">
            {last && <button type="button" className="world-news-open" data-testid="world-news-open"
              aria-haspopup="dialog" onClick={() => setNewsIndex(world.history.length - 1)}>
              <Icon name="messages-square" size={17} />{t("news.nav")}
            </button>}
            <button type="button" className="world-history" aria-label={t("path.title", { club: me.shortName })} onClick={() => {
              setTab(tab === "seasons" ? "main" : "seasons");
              if (tab !== "seasons") openWorkspace();
            }} aria-pressed={tab === "seasons"} data-testid="world-path-toggle" title={t("path.title", { club: me.shortName })}>
              <Icon name="history" size={17} /><span>{last ? t("news.seasons") : t("path.title", { club: me.shortName })}</span>
            </button>
            <button type="button" onClick={() => setConfirming("reset")} aria-label={t("newWorld.button")} title={t("newWorld.button")} data-testid="world-new-button">
              <Icon name="rotate-ccw" size={16} />
            </button>
            {saved && <p data-testid="world-saved-note" title={t("savedNote")}><Icon name="check" size={13} />{t("hero.saved")}</p>}
          </div>
        </header>
        {world.review && (
          <div className="world-finish" data-testid="world-review-bar">
            <p><Icon name="trophy" size={20} />{t("review.title", { season: reviewSeason })}</p>
            <button type="button" onClick={() => setReviewOpen(true)} data-testid="world-review-open">{t("review.open")}</button>
            {!complete && <button type="button" onClick={startNext} className="world-cta" data-testid="world-review-next">
              {t("review.next")} <Icon name="arrow-right" size={16} />
            </button>}
            {complete && <Completion seasons={world.history.length} />}
          </div>
        )}
      </section>

      {!myDivision && me.left !== undefined && (
        <p className="lp-card flex gap-2 p-4 text-sm" role="status" data-testid="world-out">
          <Icon name="info" size={18} className="mt-0.5 shrink-0 text-pitch-700" />
          {/* A season in the league below, then back up; or (a world from before the National League) gone for good. */}
          {world.nationalLeague.includes(me.id)
            ? t("outNotice", { club: me.name, season: worldSeasonLabel(world, me.left, clubCountry(me)), ...lowerOf(clubCountry(me)) })
            : t("goneNotice", { club: me.name, season: worldSeasonLabel(world, me.left, clubCountry(me)) })}
        </p>
      )}

      <div className="world-overview" data-live={!!mine && !world.review}>
        {mine && !world.review && (
          <WorldMatchCentre key={`${world.year}-${mine.code}`} world={world} state={mine} locale={locale}
            canUndo={canUndo} onUndo={onUndo}
            onPlay={(changed, day) => {
              showMine(mine.code, day);
              onChange(changed);
            }}
            onOpen={day => {
              showMine(mine.code, day);
              setTableRequest(n => n + 1);
              openWorkspace();
            }}
          />
        )}
        <div className="world-strip" data-testid="world-strip">
          {!world.review && (
            <section className="club-season" data-testid="world-left-card">
              <div className="club-season-heading">
                <h3>{hub("season")}</h3>
                <strong data-testid="world-left-total" data-left={leftAll}>
                  {t("left.count", { count: leftAll })}
                </strong>
              </div>
              <progress value={playedShare(leftAll, totalAll)} aria-label={hub("season")} />
              {left.length > 1 && (
                <div className="world-country-rail" role="group" aria-label={t("left.allCountries")}>
                  {left.map(({ country: c, games }) => (
                    <button key={c} type="button" onClick={() => pickCountry(c)} aria-pressed={c === country}
                      title={t(`countries.${c}`)} aria-label={`${t(`countries.${c}`)} · ${t("left.count", { count: games })}`}
                      data-testid="world-left-country" data-country={c} data-left={games}>
                      <Flag code={COUNTRY_FLAG[c]} width={20} />
                      {left.length <= 2 && <b>{t(`countries.${c}`)}</b>}
                      <span>{games ? games.toLocaleString(locale) : "✓"}</span>
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}
          <div className="club-competitions">
            <h3>{hub("compete")}</h3>
            <CountryPicker world={world} value={country} onChange={pickCountry} testId="world-season-country" left={world.review ? undefined : Object.fromEntries(left.map(l => [l.country, l.games]))} />
            <h2 className="sr-only" data-testid="world-season-heading">{t("seasonHeading", { season: shownSeason })}</h2>
          </div>
          <DivisionTabs country={country} value={tab === "main" ? viewed : null}
            remaining={year === world.year && !world.review ? Object.fromEntries(currentItems.map(i => [i.code, i.games])) : undefined}
            onChange={code => {
              setTab("main");
              setViewed(code);
            }} onOpen={openWorkspace} label={t("competitions")} testId="world-tabs" />
          {!world.review && <div className="season-actions">
            {canUndo && <button type="button" onClick={onUndo} aria-label={sim("undo")} title={sim("undo")} data-testid="world-all-undo">
              <Icon name="undo-2" size={16} />
            </button>}
            {done ? (
              <button type="button" onClick={endSeason} disabled={playing} className="world-cta" data-testid="world-end-season" title={t("endSeasonNote", { season })}>
                <Icon name={playing ? "loader-circle" : "trophy"} size={17} className={playing ? "motion-safe:animate-spin" : ""} />
                {t("endSeason")}
              </button>
            ) : (
              <button type="button" onClick={() => setConfirming("simulate")} data-testid="world-fast-forward">
                <Icon name="fast-forward" size={17} />{hub("all")}
              </button>
            )}
          </div>}
        </div>
      </div>
      <section ref={workspace} tabIndex={-1} className="world-workspace" data-testid="world-tables">
        {tab === "club" ? (
          <WorldClubPage world={world} onBack={() => { setTab("main"); openWorkspace(); }} />
        ) : tab === "seasons" ? (
          <Path world={world} locale={locale} />
        ) : (
          <div className={`world-simulator ${cupShown ? "knockout" : "league-desk"}`}>
            <header className="world-event" data-testid={cupShown ? "cup-heading" : "league-heading"}>
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <Flag code={COUNTRY_FLAG[country]} width={26} />
                  <h2>{name(viewed)}</h2>
                  <span className="world-year">{shownSeason}</span>
                </div>
                <p className="world-description" data-testid="world-note">
                  {done && !world.review && year === world.year ? t("endSeasonNote", { season }) : cupShown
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
              <button type="button" className="club-return" onClick={returnToClub}><Icon name="arrow-up" size={15} />{hub("return")}</button>
              {year === world.year && competition && (
                <div className="world-progress">
                  {t("left.count", { count: competition.games })}
                  <progress aria-label={name(viewed)} value={playedShare(competition.games, competition.total)} />
                </div>
              )}
            </header>
            {state && <WorldProgress world={world} code={state.code} year={year} onNews={setNewsIndex} />}
            {cupShown ? (
              <WorldCup key={`${cupShown.code}-${world.year}`} world={world} state={cupShown} year={year} onYear={setYear} onChange={onChange} canUndo={canUndo} onUndo={onUndo} />
            ) : state ? (
              <WorldSeason
                key={tableRequest}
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
        open={!!confirming}
        danger={confirming === "reset"}
        title={confirming === "simulate" ? hub("allTitle") : t("newWorld.title")}
        message={confirming === "simulate" ? hub("allText") : t("newWorld.message")}
        confirmLabel={confirming === "simulate" ? hub("all") : t("newWorld.yes")}
        cancelLabel={confirming === "simulate" ? sim("cancel") : t("newWorld.no")}
        onCancel={() => setConfirming(null)}
        onConfirm={confirming === "simulate" ? playRemaining : onReset}
        confirmTestId={confirming === "simulate" ? "world-all-confirm" : "world-new-confirm"}
        cancelTestId={confirming === "simulate" ? "world-all-cancel" : "world-new-cancel"}
      />
      {world.review && last && <WorldReview warning={reviewOpen && warning} open={reviewOpen} record={last} world={world} locale={locale} onKeep={() => setReviewOpen(false)} onStart={startNext} />}
      {newsIndex !== null && <WorldNews world={world} index={newsIndex} warning={warning}
        onSave={newsCountries => onSet({ ...world, newsCountries })}
        onClose={() => {
          setNewsIndex(null);
          if (!world.review && newsIndex === world.history.length - 1 && year === world.year) requestAnimationFrame(returnToClub);
        }} />}
    </div>
  );
}

function Completion({ seasons }: { seasons: number }) {
  const t = useTranslations("World");
  return (
    <p className="rounded-lg bg-pitch-50 p-3 text-sm font-semibold text-pitch-900 dark:bg-pitch-900/40 dark:text-pitch-100" data-testid="world-complete">
      {t("complete", { seasons, details: FIXTURE_SEASONS })}
    </p>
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
    <section className="world-timeline" data-testid="world-path">
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-zinc-100 pb-3 dark:border-zinc-800">
        <div className="min-w-0">
          <h2><TeamBadge team={club} size={32} textless />{t("path.title", { club: club.shortName })}</h2>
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
