"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { parseCareerData, versionOfUrl, type CareerData } from "../../lib/career/data.ts";
import type { MatchResult } from "../../lib/career/engine.ts";
import { advanceTournament, choose, currentTournament, finishTournament, expectedOvr, newCareer, seasons, seasonTitles, summary, type CareerSetup, type CareerState } from "../../lib/career/game.ts";
import { SaveWarning } from "../SaveWarning.tsx";
import { saveCareer, type SavedCareer } from "../../lib/career/save.ts";
import { careerDataForSave } from "../../lib/career/evolution.ts";
import { reconcile } from "../../lib/career/storage.ts";
import { Icon } from "../Icon.tsx";
import { InternationalTournament } from "./InternationalTournament.tsx";
import { CareerNews } from "./CareerNews.tsx";
import { careerNews } from "../../lib/career/news.ts";
import { needsNewsPicker, newsClubCountry } from "../../lib/career/newsPreferences.ts";
import { BTN, YouthRecap, NationalTeam, CareerLedger, CareerHeader, DecisionCard, EventReveal, EndSummary, CareerHistory, SeasonReveal, SeasonHistory, SeasonDetail } from "./CareerParts.tsx";

/*
 * FootSimu Career's game once it starts (issue #267), loaded only then (CareerGame imports it lazily): the clubs' data
 * file (its address: NEXT_PUBLIC_CAREER_DATA, next.config.ts), then a decision at a time, each playing its seasons at
 * once, the timeline of the blocks played (each with its seasons' full tables) and the end card.
 */

let dataPromise: Promise<CareerData> | null = null;

function loadData(url: string): Promise<CareerData> {
  dataPromise ??= fetch(url)
    .then((response) => {
      if (!response.ok) throw new Error(`career data: ${response.status}`);
      return response.text();
    })
    .then((text) => parseCareerData(text, versionOfUrl(url)))
    .catch((error: unknown) => {
      dataPromise = null;
      throw error;
    });
  return dataPromise;
}

export interface CareerCountry {
  country: string;
  flag: string;
}

/** A new career (its set-up) or a saved one. */
export type CareerStart = { setup: CareerSetup; requireEmpty: boolean } | { saved: CareerState };

export default function CareerPlay({ dataUrl, sprite, countries, start, locale, onExit }: { dataUrl: string; sprite: string; countries: CareerCountry[]; start: CareerStart; locale: string; onExit: (failed?: boolean) => void }) {
  const t = useTranslations("Career");
  const [data, setData] = useState<CareerData | null>(null);
  const [state, setState] = useState<CareerState | null>(null);
  const [error, setError] = useState(false);
  const [screen, setScreen] = useState<"play" | "seasons" | "history" | number>("play");
  const [outcome, setOutcome] = useState(false);
  const [live, setLive] = useState("");
  const gameRef = useRef<HTMLDivElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);

  const [revealing, setRevealing] = useState<MatchResult[][] | null>(null);
  const [news, setNews] = useState<"automatic" | "manual" | null>(null);
  const finish = useCallback(() => {
    setRevealing(null);
    setScreen("play");
    // A call-up may lead to an interactive tournament before the actual recap.
    if (!data || !state || state.pendingTournament) return;
    if (needsNewsPicker(data, state) || (state.news && careerNews(data, state, state.news.countries).length)) {
      setNews("automatic");
    }
  }, [data, state]);

  const requireEmpty = useRef("setup" in start && start.requireEmpty);
  const [pending, setPending] = useState<SavedCareer | null>(null);
  function persist(next: SavedCareer) {
    if (saveCareer(next, requireEmpty.current)) {
      requireEmpty.current = false;
      setPending(null);
    } else setPending(next);
  }

  function show(next: CareerState, line: string, clubs: CareerData) {
    setData(careerDataForSave(clubs, next));
    setState(next);
    const club = next.club == null ? undefined : clubs.club.get(next.club);
    const { apps, goals, assists, titles, awards } = summary(next);
    persist({ ...next, preview: {
      club: club?.name ?? "", ...(club?.crest ? { crest: club.crest } : {}),
      ovr: expectedOvr(next), apps, goals, assists, titles: titles.length, awards: awards.length,
    } });
    setLive(line);
  }

  useEffect(() => {
    if (!state || revealing || outcome || news) return;
    const frame = requestAnimationFrame(() => {
      (resultRef.current ?? gameRef.current)?.focus({ preventScroll: true });
      gameRef.current?.scrollIntoView({ block: "start" });
    });
    return () => cancelAnimationFrame(frame);
  }, [state, revealing, screen, outcome, news]);

  useEffect(() => {
    let live = true;
    loadData(dataUrl).then(
      (d) => {
        if (!live) return;
        if ("saved" in start) show(reconcile(d, start.saved), t("live.resume"), d);
        else {
          const career = newCareer(d, start.setup);
          show(career, t("live.start"), d);
        }
      },
      () => live && setError(true),
    );
    return () => {
      live = false;
    };
    // The game starts once, from what it was given.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (error)
    return (
      <section className="lp-card space-y-3 p-4" role="alert">
        <p className="text-sm text-zinc-800 dark:text-zinc-100">{t("loadError")}</p>
        <button type="button" onClick={() => onExit(true)} className={BTN}>
          {t("back")}
        </button>
      </section>
    );
  if (!data || !state)
    return (
      <p className="lp-card p-4 text-sm text-zinc-600 dark:text-zinc-400" role="status">
        {t("loading")}
      </p>
    );

  function pick(index: number) {
    if (!data || !state) return;
    const before = seasons(state).length;
    const highlights: MatchResult[][] = [];
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const next = choose(data, state, index, reduced ? undefined : highlights, "interactive");
    const played = seasons(next).slice(before);
    let line = "";
    if (next.lastEvent && played.length === 0) line = t(`events.${next.lastEvent.kind}.${next.lastEvent.accepted ? (next.lastEvent.outcome ?? "accepted") : "declined"}`);
    else if (played.length) {
      const club = data.club.get(played[0]!.club)!.name;
      const sum = (k: "apps" | "goals" | "assists") => played.reduce((n, s) => n + s[k], 0);
      const titles = played.flatMap(s => seasonTitles(s).map(key => s.tournament?.cup === key ? t(`tournaments.${s.tournament.cup}`) : data.league.get(key)?.name ?? key));
      const [from, to] = [played[0]!.age, played.at(-1)!.age];
      const ages = t("timeline.ages", { ages: from === to ? String(from) : `${from}-${to}`, seasons: played.length });
      line = t("live.block", { ages, club, apps: sum("apps"), goals: sum("goals"), assists: sum("assists"), place: played.at(-1)!.place, titles: titles.length, titleNames: titles.join(", ") });
    }
    if (next.retired) line = `${line} ${t("live.retired")}`.trim();
    setRevealing(played.length && !(reduced && next.pendingTournament) ? highlights : null);
    setOutcome(!!next.lastEvent?.outcome);
    show(next, line, data);
  }

  const view = { data, state, sprite, locale, flagOf: (country: string) => countries.find((c) => c.country === country)?.flag ?? "" };
  const warning = pending && <SaveWarning mode="career" message={t("notSaved")} retry={t("retrySave")} onRetry={() => persist(pending)} />;
  if (revealing) return <>{warning}<SeasonReveal highlights={revealing} view={view} onFinish={finish} /></>;
  const stage = currentTournament(state);
  if (stage) return <>{warning}
    <InternationalTournament setup={state.setup} stage={stage} sprite={sprite}
      onNext={() => show(advanceTournament(state), "", data)}
      onSkip={() => show(advanceTournament(state, "skip"), "", data)}
      onContinue={() => {
        setRevealing([]);
        show(finishTournament(data, state), "", data);
      }} />
  </>;
  if (state.youth && state.decision?.kind === "academy") return (
    <div ref={gameRef} tabIndex={-1} className="outline-none" data-testid="career-game">
      {warning}
      <YouthRecap view={view} years={state.youth} onNext={() => show({ ...state, youth: undefined }, t("live.start"), data)} />
    </div>
  );
  const country = newsClubCountry(data, state);
  return (
    <>
    {warning}
    {news && country && <CareerNews view={view} country={country} manual={news === "manual"}
      onSave={choice => show({ ...state, news: choice }, live, data)}
      onDone={() => setNews(null)} />}
    <div ref={gameRef} tabIndex={-1} className="outline-none" data-testid="career-game" data-board={screen === "play" && !state.retired}>
      {(state.blocks.length > 0 || screen !== "play") && (
        <div data-game-nav="">
          {(screen !== "play" || state.retired) && <button type="button" data-testid="view-play" aria-pressed={screen === "play"} onClick={() => setScreen("play")}>
            <Icon name={state.retired ? "trophy" : "play"} size={16} />{t(state.retired ? "end.title" : "nextDecision")}
          </button>}
          <button type="button" data-testid="view-seasons" aria-pressed={screen === "seasons"} onClick={() => setScreen("seasons")}>
            <Icon name="table" size={16} />{t("seasonHistory")}
          </button>
          <button type="button" data-testid="view-history" aria-pressed={screen === "history"} onClick={() => setScreen("history")}>
            <Icon name="trending-up" size={16} />{t("timeline.title")}
          </button>
          {country && screen === "play" && !state.retired && (
            <button type="button" data-testid="career-news-open" aria-haspopup="dialog" onClick={() => setNews("manual")}>
              <Icon name="messages-square" size={16} />{t("news.nav")}
            </button>
          )}
        </div>
      )}
      {typeof screen === "number" ? <SeasonDetail view={view} index={screen} />
        : screen === "seasons" ? <SeasonHistory view={view} onSeason={setScreen} />
        : screen === "history" ? <CareerHistory view={view} />
        : state.retired ? <EndSummary view={view} onPlayAgain={() => onExit()} />
        : <>
          <div data-side="">
            <CareerHeader onHistory={() => setScreen("history")} key={state.blocks.length} view={view} ovr={expectedOvr(state)} />
            <div ref={resultRef} tabIndex={-1} aria-live="polite" className={!state.lastEvent || state.lastEvent.outcome ? "sr-only" : "px-1 text-sm font-semibold text-zinc-800 outline-none dark:text-zinc-100"} data-testid="career-live">
              {!state.lastEvent?.outcome && live}
            </div>
            {outcome && state.lastEvent?.outcome
              ? <EventReveal event={state.lastEvent.kind} result={state.lastEvent.outcome} onDone={() => setOutcome(false)} />
              : <DecisionCard key={`decision-${state.step}`} view={view} onPick={pick} />}
            <NationalTeam view={view} />
          </div>
          <CareerLedger view={view} onSeason={setScreen} />
        </>}
    </div>
    </>
  );
}
