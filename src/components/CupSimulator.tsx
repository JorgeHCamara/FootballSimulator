"use client";

import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { ClientCup, ClientCupData } from "../lib/clientConfig.ts";
import { unpackStrengths } from "../lib/strengthPack.ts";
import { unpackTeams } from "../lib/teamPack.ts";
import {
  buildCup,
  clubTiers,
  clubsAlive,
  cupIds,
  cupWinner,
  isCupShootoutId,
  needsShootout,
  simulateCup,
  simulateCupRound,
  tieAggregate,
  tieWinner,
  type CupBuildOptions,
} from "../engine/cup.ts";
import { cupModelFor } from "../engine/cupModel.ts";
import type { CupMonteCarloInput } from "../engine/cupMontecarlo.ts";
import { expectedGoals, expectedGoalsNeutral, sampleLikelyScore } from "../engine/match.ts";
import { simulatePenalties } from "../engine/playoffs.ts";
import { createRng, randomSeed } from "../engine/rng.ts";
import type { Fixture, ResultMap, Score, TeamId } from "../engine/types.ts";
import { decodeResults, encodeResults } from "../lib/shareCodec.ts";
import { emptySeason, useSimStore } from "../store/simStore.ts";
import { ConfirmDialog } from "./ConfirmDialog.tsx";
import { CupChances } from "./CupChances.tsx";
import { CupRounds } from "./CupRounds.tsx";
import { TeamBadge } from "./TeamBadge.tsx";
import { Icon } from "./Icon.tsx";
import { Link } from "../i18n/navigation.ts";

/** Fewer runs than a league: every run plays up to 123 games. */
const CUP_ITERATIONS = 5_000;

interface Props {
  /** The cup as a client reads it (src/lib/clientConfig.ts: no texts in the other languages, no feed). */
  cup: ClientCup;
  /** Its data with the clubs and ratings packed by the server (clientCupData). */
  data: ClientCupData;
  /** The page's title, the cup's summary line and the data's source (server-rendered), in the command bar's first row (issue #258). */
  heading?: ReactNode;
  /** The Info & FAQ view: the whole intro, "right now", how it works and the FAQ (server-rendered). */
  info?: ReactNode;
}

/** The views, each with its address hash (#chances, #info; the fixtures are the page's own address, or #fixtures). */
type View = "fixtures" | "chances" | "info";

/** The view an address's hash asks for: the fixtures for anything else (or #info on a page without it). */
const viewOf = (hash: string, info: boolean): View => (hash === "#chances" ? "chances" : hash === "#info" && info ? "info" : "fixtures");

export function CupSimulator({ cup, data: given, heading, info }: Props) {
  const t = useTranslations("Cup");
  const ts = useTranslations("Simulator");
  const { seasonKey } = given;
  const teams = useMemo(() => unpackTeams(given.teams), [given.teams]);
  const strengths = useMemo(() => unpackStrengths(given.strengths), [given.strengths]);
  const data = useMemo(() => ({ ...given, teams, strengths }), [given, teams, strengths]);
  const [hydrated, setHydrated] = useState(false);
  const [view, setView] = useState<View>("fixtures");
  const barRef = useRef<HTMLDivElement>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const pw = useTranslations("PastWinners");

  // A view's hash (#chances from the Past Winners page's "Chances" tab, #info, #fixtures): on load, and when the address's hash changes later.
  useEffect(() => {
    const open = () => {
      if (window.location.hash) setView(viewOf(window.location.hash, Boolean(info)));
    };
    open();
    window.addEventListener("hashchange", open);
    return () => window.removeEventListener("hashchange", open);
  }, [info]);
  // Desktop: the command bar sticks under the site header; a line under it once stuck.
  useEffect(() => {
    const bar = barRef.current;
    if (!bar) return;
    const mark = () => bar.toggleAttribute("data-stuck", getComputedStyle(bar).position === "sticky" && bar.getBoundingClientRect().top <= (Number.parseFloat(getComputedStyle(bar).top) || 0) + 0.5 && window.scrollY > 0);
    mark();
    window.addEventListener("scroll", mark, { passive: true });
    return () => window.removeEventListener("scroll", mark);
  }, []);
  /** A view, with its hash in the address (none for the fixtures); the view starts under the stuck bar. */
  const pick = (next: View) => {
    setView(next);
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${window.location.search}${next === "fixtures" ? "" : `#${next}`}`);
    const bar = barRef.current;
    if (bar?.hasAttribute("data-stuck")) {
      const root = bar.parentElement!;
      const top = root.getBoundingClientRect().top + window.scrollY - (Number.parseFloat(getComputedStyle(bar).top) || 0);
      if (window.scrollY > top) window.scrollTo({ top, behavior: "instant" });
    }
  };
  /** Left and right move between the views (and pick them), Home and End jump to the ends. */
  const onTabKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const keys: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, Home: -Infinity, End: Infinity };
    const step = keys[e.key];
    if (step === undefined) return;
    const tabs = [...e.currentTarget.querySelectorAll<HTMLElement>("[role=tab]")];
    const at = tabs.findIndex((b) => b === document.activeElement);
    const next = tabs[Math.abs(step) === Infinity ? (step < 0 ? 0 : tabs.length - 1) : (at + step + tabs.length) % tabs.length];
    if (!next) return;
    e.preventDefault();
    next.focus();
    // The Past Winners tab is a link to its own page: focused, not followed.
    if (next.tagName === "BUTTON") next.click();
  };

  const season = useSimStore((s) => (hydrated ? s.seasons[seasonKey] : undefined) ?? emptySeason);
  const canUndo = useSimStore((s) => (s.history[seasonKey]?.length ?? 0) > 0);
  const { setScore, applyResults, replace, reset, undo, reconcile, redraw, syncPairings, drop } = useSimStore.getState();

  const teamMap = useMemo(() => new Map(data.teams.map((team) => [team.id, team])), [data.teams]);
  // Rounds played at the lower-division club's ground need each club's tier.
  const tiers = useMemo(
    () => clubTiers(cup, data.divisions, [...data.teams.map((team) => team.id)]),
    [cup, data.divisions, data.teams],
  );
  const buildOptions = useMemo<CupBuildOptions>(
    // Fair draws (every pairing as likely), unless a link shared before them is open: its old draw, so its scores stay on their ties.
    () => ({ entrants: data.entrants, drawSalt: season.drawSalt ?? 0, roundDates: data.roundDates, tiers, ...(season.oldDraw ? {} : { fairDraw: true }) }),
    [data.entrants, data.roundDates, season.drawSalt, season.oldDraw],
  );
  const rounds = useMemo(() => buildCup(cup, data.real, season.predictions, buildOptions), [cup, data.real, season.predictions, buildOptions]);
  const allClubs = useMemo(
    () => [...new Set([...data.real.flatMap((tie) => [tie.homeId, tie.awayId]), ...Object.values(data.entrants).flat()])],
    [data.real, data.entrants],
  );
  const model = useMemo(
    () => cupModelFor(new Map(Object.entries(data.strengths).map(([id, s]) => [Number(id), s])), allClubs, cup.outsiderTier),
    [data.strengths, allClubs, cup.outsiderTier],
  );
  // Share links cover every slot; overrides and reconciliation only the real ties.
  const slotFixtures = useMemo<Fixture[]>(() => cupIds(cup).map((id) => ({ id, matchday: 0, utcDate: "", homeId: 0, awayId: 0, result: null })), [cup]);
  const realFixtures = useMemo(() => rounds.flatMap((r) => r.ties.filter((tie) => tie.real).flatMap((tie) => [...tie.legs, tie.shootout])), [rounds]);

  // A prediction belongs to a pairing: drop it when its slot is drawn differently.
  useEffect(() => {
    if (!hydrated) return;
    const pairings: Record<number, string> = {};
    for (const round of rounds) {
      for (const tie of round.ties) {
        for (const fixture of [...tie.legs, tie.shootout]) pairings[fixture.id] = `${tie.homeId}-${tie.awayId}`;
      }
    }
    const removed = syncPairings(seasonKey, pairings);
    if (removed > 0) setNotice(t("redrawnNotice", { count: removed }));
  }, [hydrated, rounds]); // eslint-disable-line react-hooks/exhaustive-deps

  // A shoot-out score belongs to a level game: once the game has a winner
  // (score changed, dice, simulate), its shoot-out score is cleared.
  useEffect(() => {
    if (!hydrated) return;
    const stale = rounds.flatMap((r) => r.ties).filter((tie) => season.predictions[tie.shootout.id] && !needsShootout(tie, season.predictions));
    if (stale.length) drop(seasonKey, stale.map((tie) => tie.shootout.id));
  }, [hydrated, rounds, season.predictions]); // eslint-disable-line react-hooks/exhaustive-deps

  const firstOpen = useMemo(() => {
    const i = rounds.findIndex((r) => r.drawn === "pending" || r.ties.some((tie) => tieWinner(tie, season.predictions) === null));
    return i === -1 ? rounds.length - 1 : i;
  }, [rounds, season.predictions]);
  const [roundIndex, setRoundIndex] = useState(() => firstOpen);
  const round = rounds[roundIndex]!;

  // Load saved predictions, then apply a shared link (?r=…&d=…) if present.
  useEffect(() => {
    let cancelled = false;
    void Promise.resolve(useSimStore.persist.rehydrate()).then(() => {
      if (cancelled) return;
      const url = new URL(window.location.href);
      const shared = url.searchParams.get("r");
      if (shared !== null) {
        const decoded = decodeResults(slotFixtures, shared);
        const drawSalt = Number(url.searchParams.get("d") ?? 0) || 0;
        // Links shared since the fair draw say so (f=1); an older one is opened with the draw it was made with.
        const oldDraw = url.searchParams.get("f") !== "1";
        if (decoded) {
          replace(seasonKey, realFixtures, decoded, { drawSalt, oldDraw });
          setNotice(ts("sharedLoaded"));
        }
        url.searchParams.delete("r");
        url.searchParams.delete("d");
        url.searchParams.delete("f");
        window.history.replaceState(null, "", url);
      } else {
        const removed = reconcile(seasonKey, realFixtures);
        if (removed > 0) setNotice(ts("replacedNotice", { count: removed }));
      }
      setHydrated(true);
    });
    return () => {
      cancelled = true;
    };
  }, [seasonKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const simulateRound = () => {
    if (round.drawn === "pending") return;
    // Likely rolls, as for the dice; the cup chances keep the full distribution.
    applyResults(seasonKey, simulateCupRound(round, season.predictions, model, createRng(randomSeed()), { likely: true }));
    // Show the next round, which has just been drawn.
    if (roundIndex < rounds.length - 1) setRoundIndex(roundIndex + 1);
  };
  const simulateAll = () => {
    applyResults(seasonKey, simulateCup(cup, data.real, season.predictions, model, createRng(randomSeed()), buildOptions, { likely: true }));
    setRoundIndex(rounds.length - 1);
  };
  const simulateOne = (fixture: Fixture) => {
    const rng = createRng(randomSeed());
    const score = isCupShootoutId(fixture.id)
      ? simulatePenalties(rng)
      : // A likely roll (as in the leagues); clicking again gives another score from the likely set.
        sampleLikelyScore(
          fixture.neutral ? expectedGoalsNeutral(model, fixture.homeId, fixture.awayId) : expectedGoals(model, fixture.homeId, fixture.awayId),
          rng,
          model.rho ?? 0,
          season.predictions[fixture.id],
        );
    setScore(seasonKey, fixture, score);
  };
  const onScore = (fixture: Fixture, score: Score | null) => {
    if (score && fixture.result && score.home === fixture.result.home && score.away === fixture.result.away) {
      setScore(seasonKey, fixture, null);
      return;
    }
    setScore(seasonKey, fixture, score);
  };
  const share = async () => {
    const url = new URL(window.location.href);
    url.searchParams.set("r", encodeResults(slotFixtures, season.predictions));
    if (season.drawSalt) url.searchParams.set("d", String(season.drawSalt));
    else url.searchParams.delete("d");
    if (season.oldDraw) url.searchParams.delete("f");
    else url.searchParams.set("f", "1");
    try {
      await navigator.clipboard.writeText(url.toString());
    } catch {
      window.prompt(ts("share"), url.toString());
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  const onReset = () => {
    if (Object.keys(season.predictions).length === 0 && !season.drawSalt) reset(seasonKey);
    else setConfirmReset(true);
  };

  const winner = cupWinner(rounds, season.predictions);
  // Chances count predictions on real pairings only (simulated rounds are
  // redrawn every run), so "still in" and the first open round follow the same rule.
  const realIds = useMemo(() => new Set(realFixtures.map((f) => f.id)), [realFixtures]);
  const fixedReal = useMemo(
    () => Object.fromEntries(Object.entries(season.predictions).filter(([id]) => realIds.has(Number(id)))) as ResultMap,
    [season.predictions, realIds],
  );
  const chanceRounds = useMemo(() => buildCup(cup, data.real, fixedReal, buildOptions), [cup, data.real, fixedReal, buildOptions]);
  const alive = useMemo(() => [...clubsAlive(chanceRounds, fixedReal, allClubs)], [chanceRounds, fixedReal, allClubs]);
  const chancesFrom = useMemo(() => {
    const i = chanceRounds.findIndex((r) => r.drawn === "pending" || r.ties.some((tie) => tieWinner(tie, fixedReal) === null));
    return i === -1 ? chanceRounds.length - 1 : i;
  }, [chanceRounds, fixedReal]);
  const roundDecided = round.drawn !== "pending" && round.ties.every((tie) => tieWinner(tie, season.predictions) !== null);
  const anySimulated = rounds.some((r) => r.drawn === "simulated" && r.ties.length > 0);
  const monteCarloInput = useMemo<CupMonteCarloInput | null>(
    () =>
      view === "chances" && hydrated
        ? { config: cup, real: data.real, fixed: fixedReal, strengths: data.strengths, options: { entrants: data.entrants, tiers }, iterations: CUP_ITERATIONS, seed: 2026 }
        : null,
    [view, hydrated, cup, data.real, data.strengths, data.entrants, fixedReal, tiers],
  );

  // Before the chances are in, the waiting table lists the clubs still in by division, then by name.
  const aliveOrder = useMemo(
    () => [...alive].sort((a, b) => (tiers[a] ?? 99) - (tiers[b] ?? 99) || (teamMap.get(a)?.shortName ?? "").localeCompare(teamMap.get(b)?.shortName ?? "")),
    [alive, tiers, teamMap],
  );

  // The pill in the bar (issue #258): the winner once the final is decided (to the winner and the road to the final,
  // under the bracket), or the first open round's progress (to that round).
  const championRef = useRef<HTMLDivElement>(null);
  const openRound = rounds[firstOpen]!;
  const pillText =
    winner !== null
      ? t("pillWinner", { title: cup.title, year: data.season, club: teamMap.get(winner)?.shortName ?? "" })
      : `${t(`round.${openRound.config.key}`)}: ${
          openRound.drawn === "pending"
            ? t(openRound.config.bracket ? "bracketStatus" : "drawPending")
            : t("tiesDecided", { done: openRound.ties.filter((tie) => tieWinner(tie, season.predictions) !== null).length, total: openRound.ties.length })
        }`;
  const onPill = () => {
    pick("fixtures");
    setRoundIndex(winner !== null ? rounds.length - 1 : firstOpen);
    if (winner !== null) requestAnimationFrame(() => championRef.current?.scrollIntoView({ block: "center", behavior: "smooth" }));
  };

  const tabs: { view: View; label: string; icon: "calendar-days" | "chart-column" | "info" }[] = [
    { view: "fixtures", label: t("fixtures"), icon: "calendar-days" },
    { view: "chances", label: ts("chances"), icon: "chart-column" },
    ...(info ? [{ view: "info" as const, label: ts("viewInfo"), icon: "info" as const }] : []),
  ];
  const tab = (v: (typeof tabs)[number]) => (
    <button
      key={v.view}
      type="button"
      role="tab"
      id={`tab-${v.view}`}
      aria-selected={view === v.view}
      aria-controls={`view-${v.view}`}
      tabIndex={view === v.view ? 0 : -1}
      className="sim-tab"
      onClick={() => pick(v.view)}
    >
      <Icon name={v.icon} size={16} className="shrink-0" />
      {v.label}
    </button>
  );
  const viewProps = { cup, rounds, teams: teamMap, predictions: season.predictions, divisions: data.divisions, onScore, onSimulate: simulateOne };

  return (
    // The views (data-view): every view's server HTML is in the page, the others hidden by CSS (src/app/globals.css: .sim).
    <div className="sim space-y-4" data-view={view}>
      {notice && (
        <div className="flex items-center justify-between rounded-lg bg-pitch-50 px-3 py-2 text-sm text-pitch-900 dark:bg-pitch-900/40 dark:text-pitch-100" role="status">
          {notice}
          <button type="button" className="text-xs font-semibold underline" onClick={() => setNotice(null)}>
            {ts("dismiss")}
          </button>
        </div>
      )}

      {/* The command bar, stuck under the site header on a desktop: the title and the pill, then the views and the actions. */}
      <div ref={barRef} className="cup-bar">
        <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between lg:gap-4">
          <div className="min-w-0">{heading}</div>
          <button
            type="button"
            onClick={onPill}
            className={`inline-flex max-w-full items-center gap-1.5 self-start rounded-full border px-3 py-1 text-sm font-semibold lg:shrink-0 lg:self-center ${
              winner !== null
                ? "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100"
                : "border-zinc-300 bg-white text-zinc-700 hover:border-pitch-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
            }`}
            data-testid="cup-pill"
          >
            <Icon name={winner !== null ? "trophy" : "calendar-check"} size={16} className={`shrink-0 ${winner !== null ? "text-amber-500" : "text-pitch-600 dark:text-pitch-100"}`} />
            <span className="truncate">{pillText}</span>
          </button>
        </div>
        <div className="mt-2 flex flex-col gap-2 lg:flex-row lg:flex-wrap lg:items-center">
          <div className="sim-tabs no-scrollbar" role="tablist" aria-label={ts("views")} onKeyDown={onTabKey}>
            {tabs.slice(0, 2).map(tab)}
            {/* Its own page (every season's winner and runner-up); the simulator and its predictions stay as they are. Not for a cup whose Past Winners are My World's only (the Copa Argentina). */}
            {!cup.noPastWinnersPage && (
              // Its short label ("Campeones"), named in full, so the bar keeps one row in every language with New draw in it.
              <Link href={`/${cup.slug}/past-winners`} role="tab" aria-selected={false} tabIndex={-1} aria-label={pw("title")} title={pw("title")} className="sim-tab" data-testid="past-winners-tab">
                <Icon name="trophy" size={16} className="shrink-0" />
                {pw("tabShort")}
              </Link>
            )}
            {tabs.slice(2).map(tab)}
          </div>
          <div className="flex flex-wrap gap-2 lg:ml-auto lg:gap-1.5" data-testid="actions">
            <button type="button" className="sim-btn sim-btn-primary grow lg:grow-0" onClick={simulateRound} disabled={round.drawn === "pending" || roundDecided}>
              <Icon name="dices" size={16} className="shrink-0" />
              {t("simulateRound")}
            </button>
            <button type="button" className="sim-btn grow lg:grow-0" onClick={simulateAll} disabled={winner !== null}>
              <Icon name="fast-forward" size={16} className="shrink-0" />
              {t("simulateAll")}
            </button>
            {anySimulated && (
              // Desktop: its icon (named by aria-label and title), so the bar keeps one row in every language once it shows.
              <button type="button" className="sim-btn grow lg:w-9 lg:grow-0 lg:px-0" onClick={() => redraw(seasonKey)} aria-label={t("newDraw")} title={t("newDraw")} data-testid="new-draw">
                <Icon name="git-compare-arrows" size={16} className="shrink-0" />
                <span className="lg:hidden">{t("newDraw")}</span>
              </button>
            )}
            {/* Undo, Reset and Share: their icons (named by aria-label and title), so the bar keeps one row in every language. */}
            <button type="button" className="sim-btn sim-icon" onClick={() => undo(seasonKey)} disabled={!canUndo} aria-label={ts("undo")} title={ts("undo")}>
              <Icon name="undo-2" size={16} className="shrink-0" />
            </button>
            <button type="button" className="sim-btn sim-icon" onClick={onReset} aria-label={ts("reset")} title={ts("reset")}>
              <Icon name="rotate-ccw" size={16} className="shrink-0" />
            </button>
            <button type="button" className="sim-btn sim-icon" onClick={share} aria-label={copied ? ts("linkCopied") : ts("share")} title={ts("share")}>
              <Icon name={copied ? "check" : "share-2"} size={16} className="shrink-0" />
            </button>
          </div>
        </div>
      </div>

      {/* Without JavaScript, every view one under the other (the tabs can't switch). */}
      <noscript dangerouslySetInnerHTML={{ __html: "<style>.sim [data-pane]{display:block!important}.sim .sim-tabs{display:none!important}</style>" }} />
      <div data-pane="fixtures" role="tabpanel" id="view-fixtures" aria-labelledby="tab-fixtures" className="space-y-4">
        <CupRounds {...viewProps} roundIndex={roundIndex} onSelect={setRoundIndex} page />
        {/* The winner and the road to the final, under the bracket once the final is decided (the bar's pill leads here). */}
        {winner !== null && (
          <div ref={championRef}>
            <CupChampion cup={cup} rounds={rounds} winner={winner} predictions={season.predictions} teams={teamMap} season={data.season} />
          </div>
        )}
      </div>
      <div data-pane="chances" role="tabpanel" id="view-chances" aria-labelledby="tab-chances">
        <CupChances cup={cup} input={monteCarloInput} teams={teamMap} divisions={data.divisions} alive={aliveOrder} fromRound={chancesFrom} />
      </div>
      {info && (
        <div data-pane="info" role="tabpanel" id="view-info" aria-labelledby="tab-info">
          {info}
        </div>
      )}

      <ConfirmDialog
        open={confirmReset}
        danger
        title={ts("resetTitle")}
        message={ts("resetConfirm")}
        confirmLabel={ts("resetAction")}
        cancelLabel={ts("cancel")}
        onCancel={() => setConfirmReset(false)}
        onConfirm={() => {
          reset(seasonKey);
          setConfirmReset(false);
        }}
      />
    </div>
  );
}

/** The cup winner with its road to the final, once the final is decided (My World's cups use it too). */
export function CupChampion({ cup, rounds, winner, predictions, teams, season }: { cup: ClientCup; rounds: ReturnType<typeof buildCup>; winner: TeamId | null; predictions: ResultMap; teams: Map<TeamId, import("../engine/types.ts").Team>; season: string }) {
  const t = useTranslations("Cup");
  const team = winner !== null ? teams.get(winner) : undefined;
  const road = team
    ? rounds.flatMap((round) => {
        const tie = round.ties.find((x) => x.homeId === winner || x.awayId === winner);
        if (!tie) return [];
        const score = tieAggregate(tie, predictions);
        const pens = predictions[tie.shootout.id] ?? tie.shootout.result;
        const home = tie.homeId === winner;
        const opponent = teams.get(home ? tie.awayId : tie.homeId)?.shortName ?? "";
        const line = score ? `${home ? score.home : score.away}–${home ? score.away : score.home}${tie.legs.length === 2 ? ` ${t("onAggregate")}` : ""}` : "";
        const pensLine = pens && needsShootout(tie, predictions) ? ` (${Math.max(pens.home, pens.away)}–${Math.min(pens.home, pens.away)} ${t("onPenalties")})` : "";
        return [{ key: round.config.key, text: `${t(`round.${round.config.key}`)}: ${line} v ${opponent}${pensLine}` }];
      })
    : [];
  return (
    <section className="rounded-xl border border-amber-300 bg-amber-50 p-3 dark:border-amber-800 dark:bg-amber-950/40" data-testid="champion">
      <h2 className="font-bold">{t("champion", { title: cup.title, year: season })}</h2>
      {team ? (
        <>
          <p className="mt-2 flex items-center gap-2 rounded-lg bg-white px-3 py-2 dark:bg-zinc-900" data-testid="champion-team">
            <TeamBadge team={team} size={28} />
            <span className="text-lg font-semibold">{team.name}</span>
            <Icon name="trophy" size={24} className="ml-auto text-yellow-500" />
          </p>
          <p className="mt-2 text-xs font-semibold uppercase tracking-wide text-zinc-500">{t("road")}</p>
          <ul className="mt-1 grid gap-x-4 text-sm text-zinc-700 sm:grid-cols-2 dark:text-zinc-300">
            {road.map((r) => (
              <li key={r.key}>{r.text}</li>
            ))}
          </ul>
        </>
      ) : (
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">{t("championPending")}</p>
      )}
    </section>
  );
}
