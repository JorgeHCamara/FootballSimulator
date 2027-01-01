"use client";

import "./league.css";

import { useLocale, useTranslations } from "next-intl";
import { reallocateZones } from "../engine/berths.ts";
import { berthSetup, type BerthHolder } from "../lib/berthHolders.ts";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { SiteLocale } from "../config/leagues.ts";
import type { ClientLeague } from "../lib/clientConfig.ts";
import { unpackTeams, type TeamsInput } from "../lib/teamPack.ts";
import { unpackFixtures, type FixtureInput } from "../lib/fixturePack.ts";
import { expectedGoals, expectedGoalsNeutral, sampleLikelyScore, simulateFixtures } from "../engine/match.ts";
import type { MonteCarloInput } from "../engine/montecarlo.ts";
import { buildLeagueModel, DOMESTIC_PRIOR_GAMES, matchParamOptions, NO_DATA_PRIOR, ratingHalfLife, type MatchParams, type TeamStrength } from "../engine/ratings.ts";
import {
  buildBracket,
  isShootoutId,
  needsShootout,
  playoffCancelled,
  playoffIds,
  seedByGroupPlace,
  seriesGames,
  simulatePenalties,
  simulatePlayoff,
  tieIds,
  tieOutcome,
} from "../engine/playoffs.ts";
import { effectiveResults, realResults } from "../engine/results.ts";
import { createRng, randomSeed } from "../engine/rng.ts";
import {
  buildSplitPhase,
  groupOfRound,
  groupPlaces,
  isSlotTeamId,
  placedGroups,
  slotTeamId,
  splitFixtures,
  splitGroupTable,
  splitGroupsFrom,
} from "../engine/split.ts";
import { computeStandings, sortFixtures } from "../engine/standings.ts";
import type { Fixture, ResultMap, Score, StandingRow, Team } from "../engine/types.ts";
import { seasonRatingNoise } from "../lib/seasonNoise.ts";
import { decodeResults, encodeResults } from "../lib/shareCodec.ts";
import { canGenerateSplit, shareCardSupported, shareFixtureList, splitRoundOf } from "../lib/splitSetup.ts";
import { ShareMenu } from "./ShareMenu.tsx";
import { Link } from "../i18n/navigation.ts";
import { emptySeason, useSimStore } from "../store/simStore.ts";
import { ConfirmDialog } from "./ConfirmDialog.tsx";
import { FixtureList, PLAYOFF_MATCHDAY } from "./FixtureList.tsx";
import { ITERATIONS, ProbabilityGrid, type GridLinks } from "./ProbabilityGrid.tsx";
import { PlayoffChampion } from "./PlayoffChampion.tsx";
import { PromotedClubs } from "./PromotedClubs.tsx";
import { SeasonProgress, seasonProgress } from "./SeasonProgress.tsx";
import { SimulatorMasthead } from "./SimulatorMasthead.tsx";
import { TournamentPath, TournamentStages } from "./TournamentStages.tsx";
import { StandingsTable } from "./StandingsTable.tsx";
import { matchPath, matchSlug } from "../lib/matchSlug.ts";
import { chanceAnchorOf, parseView, viewHash, type LeagueView } from "../lib/leagueView.ts";
import { Icon, type IconName } from "./Icon.tsx";

interface Props {
  /** The league as a client reads it (src/lib/clientConfig.ts: no texts in the other languages, no feed). */
  league: ClientLeague;
  /** As objects, or packed by the server (src/lib/teamPack.ts: one table, the common addresses said once). */
  teams: TeamsInput;
  /** As objects, or packed by the server (src/lib/fixturePack.ts: a page carries far fewer bytes). */
  fixtures: FixtureInput;
  seasonKey: string;
  /** Season label, e.g. "2026"; the play-off promotes to the next one. */
  season: string;
  /** Real post-season games from the feed (play-off legs once known). */
  postseason?: Fixture[];
  /** Clubs of each separate table (MLS conferences), matching `league.groups`. */
  groups?: { id: string; teamIds: number[] }[];
  /** Starting ratings (continental competitions: from each club's domestic league). */
  priorStrengths?: Record<number, TeamStrength>;
  /** Clubs joining the knockout phase from another competition, with their records there (see `seedFromGroups.external`). */
  externalSeeds?: StandingRow[];
  /**
   * Clubs already in the competition of the first zone by another route
   * (Argentina's annual table: the tournament champions, already in the
   * Libertadores). They show in that zone and its places pass down.
   */
  qualifiedElsewhere?: number[];
  /** Note under the table for `qualifiedElsewhere`, e.g. who the champions are. */
  qualifiedNote?: string;
  /**
   * The season's continental berths won outside the table (the Brasileirão's Copa do Brasil finalists and
   * Libertadores champion, issue #195), with the competitions' names for the note: the places move with them
   * (src/engine/berths.ts), on the table as it stands and in every simulated season.
   */
  berths?: { holders: BerthHolder[]; names: { cup?: string; continental: string } };
  /** Points deducted by the league (ESPN's standings), by club. */
  deductions?: Record<number, number>;
  /** A split league: its first phase's games, by the feed's stage tag. */
  firstPhaseIds?: number[];
  /**
   * A shared prediction shown read-only (the share page): these scores in
   * place of the visitor's own, which stay untouched; no editing.
   */
  scenario?: ResultMap;
  /** The league's match parameters (rho, home splits), from the priors. */
  matchParams?: MatchParams;
  /** Order of clubs level on every criterion the site counts (Série C: by cards), for the table. */
  fallbackOrder?: number[];
  /** The league's Past Winners page (leagues with a history file): the last tab, a link to its own page. */
  pastWinners?: { href: string; label: string };
  /** The games whose match pages are indexable (src/lib/indexPolicy.ts: indexedMatchIds); the rest are linked nofollow. */
  indexedMatches?: readonly number[];
  /**
   * The projected final table, rendered by the server (src/components/ProjectedSection.tsx: projectedSlot), shown in
   * the Projected and Round by round views; `rounds` when it has a round-by-round grid.
   */
  projected?: { node: ReactNode; rounds: boolean };
  /**
   * Every club's chance of each outcome from the shared outlook, rendered by the server (src/components/ChanceRaces.tsx),
   * shown in the Chances view under the visitor's own chances; each race has its own anchor (#chances-title).
   */
  chances?: ReactNode;
  /** The chances table's links (src/components/ProbabilityGrid.tsx): each club's chance pages, the latest odds report. */
  gridLinks?: GridLinks;
  /** A new season's games not published yet (LeagueData.unscheduled, packed): in the chances only, never shown. */
  unscheduled?: FixtureInput;
  /**
   * The league's recent past winners, rendered by the server (issue #257): the Past Winners view, in place of the link
   * to its own page (which keeps the whole history, and the canonical address for it).
   */
  winners?: { node: ReactNode; label: string; short?: string };
  /** The page's full intro, "right now", facts, steps and FAQ, rendered by the server: the Info & FAQ view (issue #257). */
  info?: ReactNode;
  /** The initial leader and links are server rendered. Results update the summary in place. */
  heading?: ReactNode;
  heroSummary?: string;
  resources?: ReactNode;
}

/** Desktop: the fixtures beside the table (no Matches view), the actions in the sticky bar. */
const WIDE = "(min-width: 1024px)";
/** Keep hash navigation and the sticky actions aligned with the responsive site header. */
const headerHeight = () => Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--header-height")) || 0;

/** The group switch's entry for a split's first phase (not a group id). */
const REGULAR_TAB = "regular";

/** "2026" → "2027", "2026/27" → "2027/28". */
function nextSeasonLabel(season: string): string {
  const single = /^(\d{4})$/.exec(season);
  if (single) return String(Number(single[1]) + 1);
  const split = /^(\d{4})\/(\d{2})$/.exec(season);
  if (split) return `${Number(split[1]) + 1}/${String((Number(split[2]) + 1) % 100).padStart(2, "0")}`;
  return "";
}

export function LeagueSimulator({
  league,
  teams: givenTeams,
  fixtures: givenFixtures,
  seasonKey,
  season: seasonLabel,
  postseason,
  groups,
  priorStrengths,
  externalSeeds,
  qualifiedElsewhere,
  qualifiedNote,
  berths,
  deductions,
  firstPhaseIds,
  scenario,
  matchParams,
  fallbackOrder,
  pastWinners,
  indexedMatches,
  projected,
  chances,
  gridLinks,
  unscheduled: givenUnscheduled,
  winners,
  info,
  heading,
  heroSummary,
  resources,
}: Props) {
  // The same objects whichever way they came (unpacked once).
  const teams = useMemo(() => unpackTeams(givenTeams), [givenTeams]);
  const fixtures = useMemo(() => unpackFixtures(givenFixtures), [givenFixtures]);
  const unscheduled = useMemo(() => (givenUnscheduled ? unpackFixtures(givenUnscheduled) : []), [givenUnscheduled]);
  const t = useTranslations("Simulator");
  const lang = useLocale() as SiteLocale;
  const readOnly = scenario !== undefined;
  const page = Boolean(info || (league.estadual && heading));
  const [hydrated, setHydrated] = useState(readOnly);
  // The view shown (src/lib/leagueView.ts), kept in the address's hash: the table first (the server's HTML), then
  // the address's own (#chances from the Past Winners page, #projected, #rounds, #matches) once loaded.
  const [view, setView] = useState<LeagueView>("table");
  const tab = view === "chances" ? "chances" : "table";
  const [notice, setNotice] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const panesRef = useRef<HTMLDivElement>(null);
  const actionsRef = useRef<HTMLDivElement>(null);
  const tabsRef = useRef<HTMLDivElement>(null);
  /** A view picked by the visitor (not the address on load): the page then moves so it starts under the bar. */
  const picked = useRef(false);
  const viewOptions = (wide: boolean) => ({ projected: Boolean(projected), rounds: Boolean(projected?.rounds), wide, winners: Boolean(winners), info: Boolean(info) });

  const pick = (next: LeagueView) => {
    picked.current = true;
    setView(next);
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${window.location.search}${viewHash(next)}`);
  };

  /**
   * To a race in the Chances view (#chances-title): its heading 12px under the sticky bar, measured now (the bar's
   * height changes with the width and the language: its tabs and actions wrap to two rows), not a fixed margin.
   * Once there, measured again: anything that moved (the bar sticking, fonts) is corrected.
   */
  const toRace = (anchor: string) => {
    const race = document.getElementById(anchor);
    const bar = barRef.current;
    if (!race || !bar) return;
    const heading = race.querySelector("h3") ?? race;
    // Where the bar's bottom is once stuck: its sticky top (under the site header) and its height.
    const stuckBottom = () => (Number.parseFloat(getComputedStyle(bar).top) || headerHeight()) + bar.offsetHeight;
    window.scrollTo({ top: Math.max(0, heading.getBoundingClientRect().top + window.scrollY - stuckBottom() - 12), behavior: "instant" });
    requestAnimationFrame(() => {
      const covered = Math.max(stuckBottom(), bar.getBoundingClientRect().bottom) + 12 - heading.getBoundingClientRect().top;
      if (Math.abs(covered) > 1) window.scrollBy({ top: -covered, behavior: "instant" });
    });
  };

  useEffect(() => {
    const wide = window.matchMedia(WIDE);
    const fromHash = () => {
      const next = parseView(window.location.hash, viewOptions(wide.matches));
      setView(next);
      // A race's anchor (#chances-title, from a chip or an old chance page's address): to it once its view shows.
      const anchor = chanceAnchorOf(window.location.hash);
      if (next === "chances" && anchor) requestAnimationFrame(() => requestAnimationFrame(() => toRace(anchor)));
    };
    fromHash();
    // A phone turned into a desktop (a wider window): no Matches view there, the fixtures are beside the table.
    const widen = () => {
      if (wide.matches && parseView(window.location.hash, viewOptions(false)) === "matches") pick("table");
    };
    // A round picked in the round-by-round grid (src/components/ProjectedTable.tsx): its table, in the Projected view.
    const toProjected = () => {
      if (parseView(window.location.hash, viewOptions(wide.matches)) === "rounds") pick("projected");
    };
    window.addEventListener("hashchange", fromHash);
    wide.addEventListener("change", widen);
    window.addEventListener("projected-round", toProjected);
    return () => {
      window.removeEventListener("hashchange", fromHash);
      wide.removeEventListener("change", widen);
      window.removeEventListener("projected-round", toProjected);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // After a switch while the bar is stuck: the view starts right under it (at once, never an animated scroll).
  // Phones: the picked pill scrolled into its row.
  useLayoutEffect(() => {
    if (!picked.current) return;
    picked.current = false;
    const tabs = tabsRef.current;
    const pill = tabs?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (tabs && pill && tabs.scrollWidth > tabs.clientWidth) {
      const left = pill.offsetLeft - tabs.offsetLeft;
      if (left < tabs.scrollLeft || left + pill.offsetWidth > tabs.scrollLeft + tabs.clientWidth) tabs.scrollLeft = left - 16;
    }
    const panes = panesRef.current?.getBoundingClientRect().top;
    const bar = barRef.current?.getBoundingClientRect().bottom;
    if (panes !== undefined && bar !== undefined && panes < bar) window.scrollBy({ top: panes - bar, behavior: "instant" });
  }, [view]);

  // The bar's height sets where the fixtures rail sticks (desktop); scrolling marks the bar as stuck, and moves the
  // phones' action bar away once the simulator is above it (never over the ad, the facts, the FAQ or the footer).
  useEffect(() => {
    const root = rootRef.current;
    const bar = barRef.current;
    if (!root || !bar) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const headerBottom = headerHeight();
      const top = bar.getBoundingClientRect().top;
      bar.toggleAttribute("data-stuck", top <= headerBottom + 0.5 && root.getBoundingClientRect().top < top);
      const actions = actionsRef.current;
      if (actions) {
        const below = window.innerHeight - actions.getBoundingClientRect().height - (Number.parseFloat(getComputedStyle(actions).bottom) || 0);
        actions.toggleAttribute("data-away", root.getBoundingClientRect().bottom < below);
      }
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    const sized = new ResizeObserver(() => {
      root.style.setProperty("--rail-top", `${headerHeight() + bar.offsetHeight + 16}px`);
      schedule();
    });
    sized.observe(bar);
    sized.observe(root);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    update();
    return () => {
      sized.disconnect();
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      cancelAnimationFrame(frame);
    };
  }, []);

  const stored = useSimStore((s) => (hydrated && !readOnly ? s.seasons[seasonKey] : undefined) ?? emptySeason);
  const shared = useMemo(() => (scenario ? { predictions: scenario, overrides: [] } : null), [scenario]);
  const season = shared ?? stored;
  const canUndo = useSimStore((s) => (s.history[seasonKey]?.length ?? 0) > 0);
  const { setScore, applyResults, replace, reset, undo, reconcile, drop } = useSimStore.getState();

  const teamMap = useMemo(() => new Map(teams.map((tm) => [tm.id, tm])), [teams]);
  // Each real league game's preview page (not a generated split game or a play-off leg: they have none), and only for the
  // next round to be played (#225): a played or far-off round's games show as plain text, the preview pages being noindex.
  const matchPage = useMemo(() => {
    const real = new Set(fixtures.map((f) => f.id));
    const unplayed = fixtures.filter((f) => !f.result);
    // The round of the earliest unplayed kick-off (a postponed game with its old matchday doesn't hold the links back).
    const nextRound = [...unplayed].sort((x, y) => Date.parse(x.utcDate) - Date.parse(y.utcDate) || x.id - y.id)[0]?.matchday;
    return (f: Fixture) => {
      if (league.estadual || !real.has(f.id) || f.matchday !== nextRound) return undefined;
      const slug = matchSlug(league, f, teamMap.get(f.homeId), teamMap.get(f.awayId));
      return slug ? matchPath(league, slug) : undefined;
    };
  }, [fixtures, league, teamMap]);
  const matchRel = useMemo(() => {
    const follow = new Set(indexedMatches);
    return (f: Fixture) => (follow.has(f.id) ? undefined : ("nofollow" as const));
  }, [indexedMatches]);
  const real = useMemo(() => realResults(fixtures), [fixtures]);
  // Ratings come from real results only: predictions shouldn't change how good a team is.
  const model = useMemo(
    () =>
      buildLeagueModel(teams, fixtures, real, {
        // Domestic leagues: last season's ratings count for a good part of the season.
        // and a club the priors file doesn't know starts below average.
        ...(league.continental ? {} : { priorGames: league.ratingPriorGames ?? DOMESTIC_PRIOR_GAMES, missingPrior: NO_DATA_PRIOR, halfLife: ratingHalfLife(league) }),
        ...matchParamOptions(matchParams),
        ...(priorStrengths ? { priorStrengths: new Map(Object.entries(priorStrengths).map(([id, st]) => [Number(id), st])) } : {}),
      }),
    [teams, fixtures, real, priorStrengths, league, matchParams], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const baseOptions = useMemo(
    () => ({ tiebreakers: league.tiebreakers, ...(deductions ? { deductions } : {}), ...(fallbackOrder ? { fallbackOrder } : {}) }),
    [league.tiebreakers, deductions, fallbackOrder],
  );

  // A split league (Greece's play-offs, Ecuador's final stage, Scotland's last
  // five rounds). Until the split's real games are published they're
  // generated from the first phase's table once it is complete.
  const splitConfig = league.split;
  const lastReal = useMemo(() => sortFixtures(fixtures).at(-1), [fixtures]);
  const realGroups = league.groups && groups?.length ? groups : undefined;
  const canGenerate = useMemo(() => canGenerateSplit(league, fixtures, teams, groups), [league, fixtures, teams, groups]);
  // The last round of the first phase (see splitRoundOf).
  const splitRound = useMemo(() => splitRoundOf(league, fixtures, groups), [league, fixtures, groups]);
  // Groups as new tables (Greece, Ecuador): the regular season, then each
  // group with its own games and rounds. Scotland's table carries on instead.
  const phased = Boolean(splitConfig && league.groups && (realGroups || canGenerate || splitConfig.afterRound !== undefined));
  const standingsOptions = useMemo(
    () =>
      splitConfig && (splitConfig.afterRound !== undefined || canGenerate || phased)
        ? { ...baseOptions, split: { afterRound: splitRound, groups: splitConfig.groups, ...(phased ? { separate: true } : {}) } }
        : baseOptions,
    [baseOptions, splitConfig, canGenerate, phased, splitRound],
  );
  const phaseFor = useCallback((predictions: ResultMap) =>
      phased && splitConfig
        ? buildSplitPhase({
            teams,
            fixtures,
            results: { ...realResults(fixtures), ...predictions },
            groups: splitConfig.groups,
            afterRound: splitRound,
            ...(realGroups ? { realGroups: (league.groups ?? []).map((g) => realGroups.find((m) => m.id === g.id)?.teamIds ?? []) } : {}),
            ...(firstPhaseIds ? { firstPhaseIds } : {}),
            options: baseOptions,
          })
        : null,
    [phased, splitConfig, teams, fixtures, splitRound, realGroups, league.groups, baseOptions, firstPhaseIds],
  );
  const actualPhase = useMemo(() => phaseFor({}), [phaseFor]);
  const phase = useMemo(
    () => Object.keys(season.predictions).length ? phaseFor(season.predictions) : actualPhase,
    [actualPhase, phaseFor, season.predictions],
  );
  // Scotland: the split's rounds, generated once the first phase is complete.
  const extraRounds = useMemo(() => {
    if (phased || !canGenerate || !splitConfig || !lastReal) return null;
    const results = effectiveResults(fixtures, season.predictions);
    if (!fixtures.every((f) => results[f.id])) return null;
    const groupTeams = splitGroupsFrom(computeStandings(teams, fixtures, results, { ...baseOptions, includeForm: false }), splitConfig.groups);
    return splitFixtures(groupTeams, splitConfig.groups, splitRound, lastReal.utcDate);
  }, [phased, canGenerate, splitConfig, lastReal, fixtures, season.predictions, teams, baseOptions, splitRound]);
  const allFixtures = useMemo(
    () =>
      phase ? (phase.members ? [...phase.firstPhase, ...phase.groupFixtures.flat()] : phase.firstPhase) : extraRounds ? [...fixtures, ...extraRounds] : fixtures,
    [phase, extraRounds, fixtures],
  );
  const ordered = useMemo(() => sortFixtures(allFixtures), [allFixtures]);
  /** Stand-in games between places ("1st v 2nd") until the groups' clubs are known. */
  const slotFixtures = useMemo(() => (phase && !phase.members ? sortFixtures(phase.groupFixtures.flat()) : []), [phase]);
  /** Stand-in clubs for those places. */
  const slotTeams = useMemo(
    () =>
      phase && !phase.members
        ? teams.map((_, i) => ({ id: slotTeamId(i + 1), name: t("slotName", { place: i + 1 }), shortName: t("slotShort", { place: i + 1 }), tla: String(i + 1) }))
        : [],
    [phase, teams, t],
  );
  const displayTeams = useMemo(() => (slotTeams.length ? new Map([...teamMap, ...slotTeams.map((s) => [s.id, s] as const)]) : teamMap), [teamMap, slotTeams]);

  // Leagues split into separate tables (MLS conferences) show one at a time;
  // a split's groups from the start, with places standing in for the clubs
  // until the first phase is complete.
  const groupTabs = useMemo(() => {
    let place = 0;
    // Named places (Série C: 1st, 4th, 5th and 8th…) stand in as themselves.
    const named = splitConfig && placedGroups(splitConfig.groups) ? groupPlaces(splitConfig.groups, teams.length) : null;
    return (league.groups ?? []).flatMap((g, i) => {
      const size = splitConfig?.groups[i]?.size ?? 0;
      const slots = named ? (named[i] ?? []).map(slotTeamId) : Array.from({ length: i === (league.groups ?? []).length - 1 ? teams.length - place : size }, () => slotTeamId(++place));
      const teamIds = phase ? (phase.members?.[i] ?? slots) : groups?.find((m) => m.id === g.id)?.teamIds;
      return teamIds ? [{ id: g.id, index: i, name: g.name[lang], shortName: g.shortName[lang], teamIds, ...(g.zones ? { zones: g.zones } : {}) }] : [];
    });
  }, [league.groups, groups, phase, splitConfig, teams.length, lang]);
  const [groupId, setGroupId] = useState<string | null>(null);
  const known = Boolean(phase?.members);
  // The first phase's own table comes first; shown until the groups are known.
  const regularTab = phase
    ? {
        id: REGULAR_TAB,
        name: splitConfig?.firstPhaseName?.[lang] ?? t("regularSeason"),
        shortName: splitConfig?.firstPhaseShortName?.[lang] ?? t("regularSeasonShort"),
      }
    : null;
  const selectedId = groupId ?? (phase && !known ? REGULAR_TAB : groupTabs[0]?.id);
  const showRegular = Boolean(regularTab) && selectedId === REGULAR_TAB && tab === "table";
  // In the chances: before the groups are known, the whole season; after, each group.
  const overallChances = Boolean(phase && !known && tab === "chances");
  const group = showRegular || overallChances ? undefined : (groupTabs.find((g) => g.id === selectedId) ?? groupTabs[0]);
  const slotGroup = Boolean(phase && !known && group);
  // A group with its own zones (Ecuador's final stage) shows and simulates
  // those; the first phase, where each place leads.
  const tableLeague = useMemo(
    () => (showRegular || !group ? { ...league, groups: undefined } : group.zones ? { ...league, zones: group.zones } : league),
    [league, group, showRegular],
  );
  const chancesLeague = useMemo(
    () => (overallChances && splitConfig?.finalZones ? { ...league, zones: splitConfig.finalZones, groups: undefined } : tableLeague),
    [overallChances, splitConfig, league, tableLeague],
  );
  const groupTableOptions = useMemo(() => ({ tiebreakers: splitConfig?.groupTiebreakers ?? league.tiebreakers }), [splitConfig, league.tiebreakers]);

  const effective = useMemo(() => effectiveResults(allFixtures, season.predictions), [allFixtures, season.predictions]);
  const tableTeams = useMemo(
    () => (group ? group.teamIds.flatMap((id) => displayTeams.get(id) ?? []) : teams),
    [group, displayTeams, teams],
  );
  const rows = useMemo(() => {
    if (phase && showRegular) return computeStandings(teams, phase.firstPhase, effective, baseOptions);
    if (phase && group) {
      if (slotGroup) return computeStandings(tableTeams, [], {}, { tiebreakers: league.tiebreakers, fallbackOrder: group.teamIds });
      return splitGroupTable(phase, group.index, teams, effective, groupTableOptions);
    }
    return computeStandings(tableTeams, ordered, effective, standingsOptions);
  }, [phase, showRegular, group, slotGroup, teams, tableTeams, ordered, effective, baseOptions, standingsOptions, groupTableOptions, league.tiebreakers]);
  // Comparing standings must never alter the results used to seed brackets or save predictions.
  const [comparison, setComparison] = useState<ResultMap | null>(null);
  const actualRows = useMemo(() => {
    if (readOnly || slotGroup) return undefined;
    if (!Object.keys(season.predictions).length) return rows;
    const actual = realResults(fixtures);
    if (actualPhase && showRegular) return computeStandings(teams, actualPhase.firstPhase, actual, baseOptions);
    if (actualPhase && group) {
      if (!actualPhase.members) return undefined;
      return splitGroupTable(actualPhase, group.index, teams, actual, groupTableOptions);
    }
    return computeStandings(tableTeams, fixtures, actual, standingsOptions);
  }, [readOnly, slotGroup, rows, season.predictions, fixtures, actualPhase, showRegular, teams, group, baseOptions, groupTableOptions, tableTeams, standingsOptions]);
  const comparing = !!actualRows && comparison === season.predictions;
  const visibleRows = comparing ? actualRows : rows;
  const visiblePhase = comparing ? actualPhase : phase;
  /**
   * The first phase's table once the groups are known: each club in the zone
   * of the group it went into (ESPN's groups can differ from the table when
   * postponed games were played after the cut).
   */
  const zoneByTeam = useMemo(() => {
    // Named places (Série C): the groups are the table's own places, its zones say where they lead.
    if (!visiblePhase?.members || !showRegular || placedGroups(splitConfig?.groups ?? [])) return undefined;
    return new Map(visiblePhase.members.flatMap((ids, g) => (league.zones[g] ? ids.map((id) => [id, league.zones[g]!] as const) : [])));
  }, [visiblePhase, showRegular, league.zones]);
  /** A group's points carried over from the first phase, shown beside the total. */
  const carried = visiblePhase?.members && group ? visiblePhase.startPoints[group.index] : undefined;

  // Reserve sides (Eerste Divisie's "Jong" teams) can't go up: promotion places
  // and play-off seeds count first teams only, renumbered 1, 2, 3…
  const reserveNames = league.reserveTeams;
  const qualified = useMemo(() => new Set(qualifiedElsewhere ?? []), [qualifiedElsewhere]);
  // Clubs whose places pass down: reserve sides, and clubs qualified by another route.
  const passesDown = Boolean(reserveNames) || qualified.size > 0;
  const isReserve = (id: number) => (reserveNames?.some((start) => teamMap.get(id)?.name.startsWith(start)) ?? false) || qualified.has(id);
  const firstTeams = (table: StandingRow[]) =>
    passesDown ? table.filter((r) => !isReserve(r.teamId)).map((r, i) => ({ ...r, position: i + 1 })) : table;
  const playoffRows = useMemo(() => firstTeams(rows), [rows, qualified]); // eslint-disable-line react-hooks/exhaustive-deps
  // The season's berths (issue #195): the table's places after them, each holder marked, and a note saying who and why.
  const berthInput = useMemo(() => (groupTabs.length || phase ? undefined : berthSetup(league, berths?.holders)), [league, berths, groupTabs.length, phase]);
  const moved = useMemo(
    () => (berthInput && !showRegular ? reallocateZones(visibleRows.map((r) => r.teamId), berthInput.zones, berthInput.berths, berthInput.rules) : undefined),
    [berthInput, visibleRows, showRegular],
  );
  const berthZones = useMemo(
    () => (moved ? new Map([...moved.zoneOf].map(([id, kind]) => [id, moved.zones.find((z) => z.kind === kind) ?? league.zones.find((z) => z.kind === kind)!] as const)) : undefined),
    [moved, league.zones],
  );
  const holders = useMemo(() => new Set(berths?.holders.map((h) => h.teamId) ?? []), [berths]);
  const berthNote = useMemo(() => {
    if (!moved || !berths) return undefined;
    const name = (id: number) => teamMap.get(id)?.name ?? "";
    const reason = (r: BerthHolder["reason"]) =>
      r === "continentalChampion" ? t("berthChampion", { competition: berths.names.continental }) : t(r === "cupWinner" ? "berthCupWinner" : "berthCupFinalist", { cup: berths.names.cup ?? "" });
    const clubs = (ids: number[]) =>
      ids.map((id) => t("berthClub", { club: name(id), reasons: berths.holders.filter((h) => h.teamId === id).map((h) => reason(h.reason)).join(", ") })).join("; ");
    const held = new Set(moved.held);
    const inNow = [...holders].filter((id) => !held.has(id));
    return [
      ...(inNow.length ? [t("berthNote", { competition: berths.names.continental, clubs: clubs(inNow) })] : []),
      ...(held.size ? [t("berthHeld", { competition: berths.names.continental, clubs: clubs([...held]) })] : []),
    ].join(" ");
  }, [moved, berths, holders, teamMap, t]);
  /** Position that decides each club's zone (none for a reserve side or a club qualified elsewhere). */
  const zonePositions = useMemo(() => {
    if (!passesDown) return undefined;
    const ranked = firstTeams(visibleRows);
    return new Map(visibleRows.map(r => [r.teamId, ranked.find(p => p.teamId === r.teamId)?.position ?? null]));
  }, [passesDown, visibleRows, qualified, reserveNames, teamMap]);

  // Play-offs across separate tables (MLS Cup) are seeded from every group's
  // table, plus the overall table for games between the groups' winners.
  const tablesFor = (results: ResultMap, split = phase) => {
    const overall = firstTeams(computeStandings(teams, ordered, results, standingsOptions));
    if (!groupTabs.length) return { overall, groups: undefined };
    // A split's groups (Série C): each its own table of its own games.
    const groupTables = split?.members
      ? split.members.map((_, g) => splitGroupTable(split, g, teams, results, groupTableOptions))
      : groupTabs.map((g) => computeStandings(g.teamIds.flatMap((id) => teamMap.get(id) ?? []), ordered, results, standingsOptions));
    // A knockout seeded from the group places (Libertadores): one ranking, winners first
    // (Série C: by campaign, the first phase's record too).
    const seeding = league.playoff?.seedFromGroups;
    if (seeding) {
      const campaign = seeding.campaign && split ? computeStandings(teams, split.firstPhase, results, baseOptions) : undefined;
      // The group tables too, for ties paired by place within the zones (Primera Nacional's Reducido).
      return { overall: seedByGroupPlace(groupTables, externalSeeds, seeding.places, seeding.interleave, campaign), groups: groupTables };
    }
    return { overall, groups: groupTables };
  };

  // Promotion play-off (Série B, Championship): seeded from the table once every
  // league match has a score, then round by round from the results entered.
  const playoff = league.playoff;
  const legIds = useMemo(() => (playoff ? playoffIds(playoff) : []), [playoff]);
  // The share codec only needs the ids, which don't depend on who qualifies.
  const shareFixtures = useMemo<Fixture[]>(() => shareFixtureList(league, fixtures, teams, groups), [league, fixtures, teams, groups]);
  const seasonComplete = useMemo(() => allFixtures.every((f) => effective[f.id]), [allFixtures, effective]);
  // Serie B: no play-off when 3rd finishes far enough clear of 4th.
  const cancelled = Boolean(playoff && seasonComplete && playoffCancelled(playoff, playoffRows));
  const bracketOptions = useMemo(
    () => ({
      afterMatchday: ordered.at(-1)?.matchday ?? 0,
      afterDate: ordered.at(-1)?.utcDate ?? "",
      ...(postseason ? { real: postseason } : {}),
    }),
    [ordered, postseason],
  );
  const bracket = useMemo(() => {
    if (!playoff) return [];
    if (!groupTabs.length) return buildBracket(playoffRows, playoff, season.predictions, { ...bracketOptions, seasonComplete });
    const { overall, groups: groupTables } = tablesFor(effective);
    return buildBracket(overall, playoff, season.predictions, { ...bracketOptions, seasonComplete, ...(groupTables ? { groups: groupTables } : {}) });
  }, [playoffRows, playoff, season.predictions, bracketOptions, seasonComplete, groupTabs, effective]); // eslint-disable-line react-hooks/exhaustive-deps

  // Play-off scores belong to one pairing: when a tie's clubs change (a league or
  // earlier-round result was edited), its scores are dropped. All of them go if
  // the league is no longer complete.
  const pairings = new Map(bracket.flat().map((tie) => [`${tie.round}-${tie.index}`, `${tie.higher.teamId}-${tie.lower.teamId}`]));
  const pairingKey = seasonComplete ? [...pairings.values()].join(",") : null;
  const lastPairings = useRef<{ clubs: Map<string, string>; scores: ResultMap } | null>(null);
  useEffect(() => {
    if (!hydrated || !playoff || readOnly) return;
    if (!seasonComplete) {
      drop(seasonKey, legIds);
    } else if (lastPairings.current) {
      const stale = bracket
        .flat()
        .filter((tie) => lastPairings.current!.clubs.get(`${tie.round}-${tie.index}`) !== pairings.get(`${tie.round}-${tie.index}`))
        .flatMap((tie) => tieIds(tie.round, tie.index, tie.config))
        // A single action can fill several rounds. Keep scores just generated with their
        // new pairings, and undo snapshots. Only scores carried over unchanged are stale.
        .filter((id) => season.predictions[id] && season.predictions[id] === lastPairings.current!.scores[id]);
      if (stale.length) drop(seasonKey, stale);
    }
    lastPairings.current = seasonComplete ? { clubs: pairings, scores: season.predictions } : null;
  }, [hydrated, pairingKey, season.predictions]); // eslint-disable-line react-hooks/exhaustive-deps

  // A shoot-out score belongs to a level tie (or, in a series, a drawn game):
  // once it has a winner without penalties, the shoot-out score is cleared.
  useEffect(() => {
    if (!hydrated || !playoff || readOnly) return;
    const stale = bracket.flat().flatMap((tie) =>
      tie.config.bestOf
        ? seriesGames(tie, season.predictions).filter((g) => season.predictions[g.shootout.id] && !g.needsPenalties).map((g) => g.shootout.id)
        : tie.shootout && season.predictions[tie.shootout.id] && !needsShootout(tie, season.predictions)
          ? [tie.shootout.id]
          : [],
    );
    if (stale.length) drop(seasonKey, stale);
  }, [hydrated, bracket, season.predictions]); // eslint-disable-line react-hooks/exhaustive-deps

  // The play-off is listed as one more entry after the last matchday.
  const matchdays = useMemo(
    () => [...new Set([...ordered, ...slotFixtures].map((f) => f.matchday))].sort((a, b) => a - b).concat(playoff ? [PLAYOFF_MATCHDAY] : []),
    [ordered, slotFixtures, playoff],
  );
  const [matchday, setMatchday] = useState(() => {
    const next = ordered.find((f) => !f.result);
    return next?.matchday ?? matchdays.at(-1) ?? 1;
  });
  const onPlayoff = matchday === PLAYOFF_MATCHDAY;
  const [pickedStage, setPickedStage] = useState<number | null>(null);
  const [lastDay, setLastDay] = useState(matchday);
  const continental = Boolean(page && league.continental && bracket.length);
  const progress = useMemo(() => seasonProgress(ordered, slotFixtures, effective), [ordered, slotFixtures, effective]);
  const stages = useMemo(() => continental ? bracket.map((round) => ({
    key: round[0]?.config.key ?? "",
    played: round.filter((tie) => tieOutcome(tie, season.predictions)).length,
    total: round.length,
  })) : [], [continental, bracket, season.predictions]);
  const firstOpen = stages.findIndex((stage) => stage.played !== stage.total);
  const selectedStage = pickedStage ?? (firstOpen >= 0 ? firstOpen : stages.length - 1);
  const opening = t(playoff?.seedFromGroups ? "groupStage" : "leagueStage");
  const showPath = continental && onPlayoff;
  const showBracket = showPath && seasonComplete;
  const chooseDay = (day: number) => {
    if (day === PLAYOFF_MATCHDAY && !onPlayoff) setLastDay(matchday);
    if (day !== PLAYOFF_MATCHDAY) setPickedStage(null);
    setMatchday(day);
  };
  const selectStage = (index: number) => {
    if (index < 0) {
      if (onPlayoff) chooseDay(lastDay !== PLAYOFF_MATCHDAY ? lastDay : ordered.at(-1)?.matchday ?? 1);
    } else {
      setPickedStage(index);
      chooseDay(PLAYOFF_MATCHDAY);
    }
    if (!window.matchMedia(WIDE).matches && view !== "matches") pick("matches");
  };
  const nextDay = matchdays.find((md) => md > matchday && (progress.matchdays[md] ?? 1) < 1)
    ?? matchdays.find((md) => (progress.matchdays[md] ?? 1) < 1);
  const matchdayFixtures = useMemo(() => [...ordered, ...slotFixtures].filter((f) => f.matchday === matchday), [ordered, slotFixtures, matchday]);
  /** Rounds of a split's groups: "Championship play-offs 3". */
  const roundLabels = useMemo(
    () =>
      phase
        ? Object.fromEntries(
            matchdays.flatMap((md) => {
              const g = groupOfRound(md);
              return g === null ? [] : [[md, t("groupRound", { group: league.groups?.[g]?.name[lang] ?? "", number: md % 1000 })]];
            }),
          )
        : undefined,
    [phase, matchdays, league.groups, lang, t],
  );
  const slotRound = matchdayFixtures.length > 0 && matchdayFixtures.every((f) => isSlotTeamId(f.homeId));
  /** Picking a table shows its fixtures: its next round with a game to play, else its last. */
  const pickTable = (id: string) => {
    setGroupId(id);
    if (!phase) return;
    const g = id === REGULAR_TAB ? null : groupTabs.find((x) => x.id === id)?.index ?? null;
    const own = [...ordered, ...slotFixtures].filter((f) => groupOfRound(f.matchday) === g);
    const next = own.find((f) => !effective[f.id]) ?? own.at(-1);
    if (next) setMatchday(next.matchday);
  };

  // Load saved predictions, then apply a shared link (?r=...) if present.
  useEffect(() => {
    if (readOnly) return;
    let cancelled = false;
    void Promise.resolve(useSimStore.persist.rehydrate()).then(() => {
      if (cancelled) return;
      const url = new URL(window.location.href);
      const shared = url.searchParams.get("r");
      if (shared !== null) {
        const decoded = decodeResults(shareFixtures, shared);
        if (decoded) {
          replace(seasonKey, fixtures, decoded);
          setNotice(t("sharedLoaded"));
        }
        url.searchParams.delete("r");
        window.history.replaceState(null, "", url);
      } else {
        const removed = reconcile(seasonKey, fixtures);
        if (removed > 0) setNotice(t("replacedNotice", { count: removed }));
      }
      setHydrated(true);
    });
    return () => {
      cancelled = true;
    };
  }, [fixtures, seasonKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // The buttons fill in likely rolls (realistic scores, never long shots);
  // the chances keep drawing from the full score distribution.
  const simulate = (targets: readonly Fixture[]) =>
    applyResults(seasonKey, simulateFixtures(targets, effective, model, createRng(randomSeed()), { likely: true }));

  /** Rest of the league and, where there is one, the whole promotion play-off in one step. */
  const simulateRest = () => {
    const rng = createRng(randomSeed());
    const leagueResults = simulateFixtures(ordered, effective, model, rng, { likely: true });
    // Then the split's games, from the table the first phase ends with.
    if (canGenerate && splitConfig && lastReal && (phase ? !phase.members : !extraRounds)) {
      const all = { ...effective, ...leagueResults };
      const groupTeams = splitGroupsFrom(computeStandings(teams, fixtures, all, { ...baseOptions, includeForm: false }), splitConfig.groups);
      Object.assign(leagueResults, simulateFixtures(splitFixtures(groupTeams, splitConfig.groups, splitRound, lastReal.utcDate), season.predictions, model, rng, { likely: true }));
    }
    if (!playoff) return applyResults(seasonKey, leagueResults);
    const all = { ...effective, ...leagueResults };
    const { overall, groups: groupTables } = tablesFor(all);
    const playoffResults = simulatePlayoff(overall, playoff, { ...season.predictions, ...all }, model, rng, {
      ...bracketOptions,
      ...(groupTables ? { groups: groupTables } : {}),
      likely: true,
    });
    applyResults(seasonKey, { ...leagueResults, ...playoffResults });
    if (continental && (view === "table" || view === "matches")) selectStage(stages.length - 1);
  };

  // The real season is over (Série C 2026): it can be played again from the
  // first game, its real results the starting point no more. Every game gets a
  // likely roll from the ratings (which stay those of the real results), then
  // a split's groups and the play-off follow from the new table, real games or
  // not. One step, undoable; any score can still be changed by hand after.
  const seasonOver = !league.continental && !league.annual && fixtures.length > 0 && fixtures.every((f) => f.result) && (!splitConfig || Boolean(phase));
  // Nothing is left for "Simulate rest" to play (#226): the season is over and no play-off game is still to come. Its
  // button goes then, and "Replay season" keeps the row on one line; a replay makes the season simulable again.
  // (A tie with no clubs yet, or a leg without a score, is play-off still to play; a played-out bracket, or none, is not.)
  const playoffToPlay = bracket.some((round) => round.some((tie) => tie.legs.length === 0 || tie.legs.some((leg) => !(effective[leg.id] ?? leg.result))));
  const nothingToSimulate = seasonOver && !playoffToPlay;
  const finished = page && !seasonOver && seasonComplete && progress.done === progress.total && progress.total > 0
    && (!playoff || cancelled || (bracket.length > 0 && bracket.every((round) => round.every((tie) => tieOutcome(tie, season.predictions)))));
  const replaySeason = () => {
    const rng = createRng(randomSeed());
    const results = simulateFixtures(phase ? phase.firstPhase : fixtures, {}, model, rng, { likely: true });
    let replayed = phase;
    if (phase && splitConfig) {
      replayed = buildSplitPhase({
        teams,
        fixtures,
        results,
        groups: splitConfig.groups,
        afterRound: splitRound,
        ...(realGroups ? { realGroups: (league.groups ?? []).map((g) => realGroups.find((m) => m.id === g.id)?.teamIds ?? []) } : {}),
        ...(firstPhaseIds ? { firstPhaseIds } : {}),
        options: baseOptions,
      });
      Object.assign(results, simulateFixtures(replayed.groupFixtures.flat(), results, model, rng, { likely: true }));
    }
    if (playoff) {
      const { overall, groups: groupTables } = tablesFor(results, replayed);
      // Without the real play-off games: they are played again too.
      Object.assign(
        results,
        simulatePlayoff(overall, playoff, results, model, rng, {
          afterMatchday: bracketOptions.afterMatchday,
          afterDate: bracketOptions.afterDate,
          ...(groupTables ? { groups: groupTables } : {}),
          likely: true,
        }),
      );
    }
    // The play-off's new pairings come with their own scores: none to drop as stale.
    lastPairings.current = null;
    replace(seasonKey, fixtures, results);
  };

  const simulateWholePlayoff = () => {
    if (!playoff) return;
    const { overall, groups: groupTables } = groupTabs.length ? tablesFor(effective) : { overall: playoffRows, groups: undefined };
    applyResults(
      seasonKey,
      simulatePlayoff(overall, playoff, season.predictions, model, createRng(randomSeed()), {
        ...bracketOptions,
        ...(groupTables ? { groups: groupTables } : {}),
        likely: true,
      }),
    );
  };

  const simulateOne = (fixture: Fixture) => {
    const rng = createRng(randomSeed());
    const score = isShootoutId(fixture.id)
      ? simulatePenalties(rng)
      : // A likely roll; clicking again gives another score from the likely set.
        sampleLikelyScore(
          fixture.neutral ? expectedGoalsNeutral(model, fixture.homeId, fixture.awayId) : expectedGoals(model, fixture.homeId, fixture.awayId),
          rng,
          model.rho ?? 0,
          season.predictions[fixture.id],
        );
    setScore(seasonKey, fixture, score);
  };

  const onScore = (fixture: Fixture, score: Score | null) => {
    // Typing the real score back in is the same as not overriding it.
    if (score && fixture.result && score.home === fixture.result.home && score.away === fixture.result.away) {
      setScore(seasonKey, fixture, null);
      return;
    }
    setScore(seasonKey, fixture, score);
  };

  // Sharing: the predictions go in the link itself (nothing is stored). A
  // league with one table opens a share page with its own card; others
  // (conferences, annual tables, continental) their league page (?r=).
  const shareCode = useMemo(() => encodeResults(shareFixtures, season.predictions), [shareFixtures, season.predictions]);
  const cardSupported = shareCardSupported(league);
  const sharePath = cardSupported ? `/${lang}/${league.slug}/share/${shareCode}` : `/${lang}/${league.slug}?r=${shareCode}`;
  const shareProps = {
    path: sharePath,
    imagePath: cardSupported ? `${sharePath}/opengraph-image` : `/${lang}/${league.slug}/opengraph-image`,
    title: t("shareTitle", { league: league.name, season: seasonLabel }),
    text: t("shareText", { league: league.name, season: seasonLabel }),
    league: league.code,
  };

  const [confirmReset, setConfirmReset] = useState(false);
  const onReset = () => {
    if (Object.keys(season.predictions).length === 0) reset(seasonKey);
    else setConfirmReset(true);
  };

  const ratingNoise = seasonRatingNoise(league);
  const monteCarloInput = useMemo<MonteCarloInput | null>(
    () =>
      tab === "chances" && hydrated
        ? {
            teams,
            // A new season shown from its first round: the games it still owes too (issue #177).
            fixtures: unscheduled.length ? [...allFixtures, ...unscheduled] : allFixtures,
            fixed: effective,
            model,
            standings: standingsOptions,
            // The knockout phase makes each continental run several times slower, so half as many (as for cups).
            iterations: league.continental || playoff?.seedFromGroups || (playoff?.title && (!league.groups || league.estadual)) ? ITERATIONS / 2 : ITERATIONS,
            seed: 2026,
            // A split's groups once known: each its own games, from its carried points.
            ...(phase?.members
              ? {
                  groups: phase.members,
                  groupFixtures: phase.groupFixtures,
                  groupStandings: phase.members.map((_, g) => ({
                    ...groupTableOptions,
                    startPoints: phase.startPoints[g] ?? {},
                    fallbackOrder: phase.firstTable.map((r) => r.teamId),
                  })),
                }
              : !phase && groupTabs.length
                ? { groups: groupTabs.map((g) => g.teamIds) }
                : {}),
            // Not yet: each run generates them from its own table.
            ...(canGenerate && splitConfig && lastReal && (phase ? !phase.members : !extraRounds)
              ? { project: { afterRound: splitRound, afterDate: lastReal.utcDate, groups: splitConfig.groups } }
              : {}),
            ...(qualifiedElsewhere?.length ? { passDown: qualifiedElsewhere } : {}),
            // Each run's places after the season's berths (issue #195).
            ...(berthInput ? { berths: berthInput } : {}),
            // The ratings are estimates: as the server's outlook (club pages, snapshots), domestic leagues only.
            ...(ratingNoise ? { ratingNoise } : {}),
            // Continental competitions: the chance of winning it takes the knockout phase too.
            // Also a title play-off seeded from groups (Argentina): the chance of winning the tournament.
            // and a title play-off of a single table (Colombia).
            ...((league.continental || playoff?.seedFromGroups || (playoff?.title && (!league.groups || league.estadual))) && playoff
              ? {
                  playoff: {
                    config: playoff,
                    options: bracketOptions,
                    ...(externalSeeds ? { external: externalSeeds } : {}),
                    ...(playoff.seedFromGroups?.campaign && phase?.members ? { campaign: phase.firstTable } : {}),
                    // A split's groups all played (Série C): the final's clubs are settled, so its predicted legs stand.
                    ...((phase?.members || league.estadual) && seasonComplete
                      ? { known: Object.fromEntries(legIds.flatMap((id) => (season.predictions[id] ? [[id, season.predictions[id]!]] : []))) }
                      : {}),
                  },
                }
              : {}),
          }
        : null,
    [tab, hydrated, teams, allFixtures, unscheduled, effective, model, standingsOptions, groupTabs, league.continental, playoff, bracketOptions, externalSeeds, qualifiedElsewhere, canGenerate, phase, extraRounds, splitConfig, lastReal, splitRound, groupTableOptions, ratingNoise, seasonComplete, legIds, season.predictions, berthInput], // eslint-disable-line react-hooks/exhaustive-deps
  );

  // The views, in order: Matches on phones only (desktop has the fixtures beside the table), then Past winners' link.
  // A short label (phones and desktops up to 1535px) where the full one would crowd the bar (#193, #257).
  const shortOf = (label: string, short?: string) => (short && short !== label ? { short } : {});
  const views: { view: LeagueView; label: string; icon: IconName; short?: string }[] = [
    { view: "table", label: t("table"), icon: "table-2", ...shortOf(t("table"), t("tableShort")) },
    ...(readOnly ? [] : [{ view: "matches" as const, label: t("viewMatches"), icon: "pencil-line" as const }]),
    ...(projected ? [{ view: "projected" as const, label: t("viewProjected"), icon: "flag" as const }] : []),
    ...(projected?.rounds ? [{ view: "rounds" as const, label: t("viewRounds"), icon: "history" as const, short: t("viewRoundsShort") }] : []),
    { view: "chances", label: t("chances"), icon: "chart-column" },
    // In the page (issue #257): the recent seasons, and the page's text and FAQ.
    // A league page names these two in full (issue #257): the rounds label is the one shortened below 1280px.
    ...(winners ? [{ view: "winners" as const, label: winners.label, icon: "trophy" as const, ...(page ? {} : shortOf(winners.label, winners.short)) }] : []),
    ...(info ? [{ view: "info" as const, label: t("viewInfo"), icon: "info" as const, ...(page ? {} : shortOf(t("viewInfo"), t("viewInfoShort"))) }] : []),
  ];
  /** Left and right move between the views (and pick them), Home and End jump to the ends. */
  const onTabKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const keys: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, Home: -Infinity, End: Infinity };
    const step = keys[e.key];
    if (step === undefined) return;
    const shown = [...e.currentTarget.querySelectorAll<HTMLButtonElement>("button[role=tab]")].filter((b) => b.offsetParent !== null);
    const at = shown.findIndex((b) => b === document.activeElement);
    const next = shown[Math.abs(step) === Infinity ? (step < 0 ? 0 : shown.length - 1) : (at + step + shown.length) % shown.length];
    if (!next) return;
    e.preventDefault();
    next.focus();
    next.click();
  };

  const groupSwitch = (groupTabs.length > 1 || regularTab) && !overallChances && (
    <div
      className="mb-3 flex w-fit max-w-full overflow-x-auto rounded-lg bg-zinc-200/70 p-1 dark:bg-zinc-800"
      role="group"
      aria-label={t(groupTabs.length > 4 ? "group" : "conference")}
      data-testid="group-switch"
    >
      {[...(regularTab && tab === "table" ? [regularTab] : []), ...groupTabs].map((g) => {
        const selected = g.id === REGULAR_TAB ? showRegular : g.id === group?.id;
        // Many groups (Libertadores A–H): the selected one by name, the others by letter.
        const label = groupTabs.length > 4 && !selected ? g.id : g.name;
        return (
          <button
            key={g.id}
            type="button"
            aria-pressed={selected}
            aria-label={g.name}
            title={g.name}
            className={`whitespace-nowrap rounded-md ${phase ? "px-2 sm:px-3" : "px-3"} py-1.5 text-sm font-semibold ${selected ? "bg-white shadow-sm dark:bg-zinc-700" : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100"}`}
            onClick={() => pickTable(g.id)}
          >
            {/* A split's tables: short names on phones ("Title"), in full from tablets up. */}
            {phase ? (
              <>
                <span className="sm:hidden">{g.shortName}</span>
                <span className="hidden sm:inline">{g.name}</span>
              </>
            ) : (
              label
            )}
          </button>
        );
      })}
    </div>
  );
  const simulateRestButton = (className = "") => (
    <button type="button" className={`sim-btn season-action ${className}`} onClick={simulateRest} disabled={!hydrated} aria-label={t("simulateRest")} title={t("simulateRest")}>
      <Icon name="fast-forward" size={16} className="shrink-0" />
      <span className="truncate">{t("simulateRestShort")}</span>
    </button>
  );
  // A league page's desktop bar names it (issue #257); the phones' button under the table stays an icon.
  const resetButton = (className = "", labelled = false) => (
    <button type="button" className={`sim-btn ${labelled ? "" : "sim-icon"} ${className}`} onClick={onReset} aria-label={t("reset")} title={t("reset")}>
      <Icon name="rotate-ccw" size={16} className="shrink-0" />
      {labelled && <span className="sim-act-label">{t("reset")}</span>}
    </button>
  );

  // Its icon alone on desktops where the labelled bar would wrap (globals.css: .sim-act-label), named all the same.
  const actionLabel = (label: string) => (page ? <span className="sim-act-label max-lg:hidden">{label}</span> : null);
  // Once the current round is full, the same control advances to the next playable one.
  const finishedDay = !onPlayoff && progress.matchdays[matchday] === 1;
  const advance = finishedDay && nextDay !== undefined;
  const toPlayoff = finishedDay && nextDay === undefined && playoff && !cancelled && playoffToPlay;
  const fillOpening = showPath && !seasonComplete;
  const playRound = () => {
    if (advance) chooseDay(nextDay);
    else if (toPlayoff) chooseDay(PLAYOFF_MATCHDAY);
    else if (fillOpening) simulate(ordered);
    else if (onPlayoff) {
      simulateWholePlayoff();
      if (continental) setPickedStage(stages.length - 1);
    } else simulate(matchdayFixtures);
  };
  const playLabel = advance ? roundLabels?.[nextDay] ?? t("matchday", { number: nextDay })
    : toPlayoff ? t(continental ? "knockoutPhase" : "playoffs")
    : fillOpening ? t("finishStage", { stage: opening.toLocaleLowerCase(lang) })
    : showPath ? t("simulateKnockout")
    : t("simulateMatchday");
  const roundAction = (
    <button
      type="button"
      className="sim-btn sim-btn-primary"
      onClick={playRound}
      disabled={!hydrated || (onPlayoff && !seasonComplete && !fillOpening) || slotRound || (finishedDay && !advance && !toPlayoff) || (showPath && firstOpen === -1)}
    >
      <Icon name={advance || toPlayoff ? "arrow-right" : "dices"} size={16} className="shrink-0" />
      <span className="truncate">{playLabel}</span>
    </button>
  );
  const touch = useRef<{ x: number; y: number } | null>(null);
  const playoffResults = (
    <>
      {!comparing && playoff?.title && bracket.length > 0 && (
        <PlayoffChampion
          // The title round's winner (Primera Nacional: the final, before the Reducido).
          bracket={playoff.titleRound !== undefined ? bracket.slice(0, playoff.titleRound + 1) : bracket}
          teams={teamMap}
          predictions={season.predictions}
          seasonComplete={seasonComplete}
          title={playoff.title}
          estadual={Boolean(league.estadual)}
          season={seasonLabel}
          {...(league.continental ? { knockout: playoff.seedFromGroups ? ("groupStage" as const) : ("leaguePhase" as const) } : {})}
        />
      )}
      {!comparing && playoff?.promotedTo && (bracket.length > 0 || cancelled) && (
        <PromotedClubs
          bracket={bracket}
          cancelled={cancelled}
          {...(playoff.directIfClear ? { clearPosition: playoff.directIfClear.position } : {})}
          {...(playoff.winnerPlays ? { winnerPlays: playoff.winnerPlays } : {})}
          rows={playoffRows}
          teams={teamMap}
          predictions={season.predictions}
          seasonComplete={seasonComplete}
          directPromotion={playoff.directPromotion ?? []}
          {...(playoff.titleRound !== undefined ? { titleRound: playoff.titleRound } : {})}
          promotedTo={playoff.promotedTo}
          nextSeason={nextSeasonLabel(seasonLabel)}
        />
      )}
    </>
  );
  const bar = (
    <div ref={barRef} className={`sim-bar ${page ? "lp-bar" : ""}`}>
      <div ref={tabsRef} className={`sim-tabs no-scrollbar ${page ? "lp-tabs" : ""}`} role="tablist" aria-label={t("views")} onKeyDown={onTabKey}>
        {views.map((v) => (
          <button
            key={v.view}
            type="button"
            role="tab"
            id={`tab-${v.view}`}
            aria-selected={view === v.view}
            aria-controls={v.view === "rounds" ? "view-projected" : v.view === "matches" ? "fixtures" : `view-${v.view}`}
            tabIndex={view === v.view ? 0 : -1}
            {...(v.short ? { "aria-label": v.label } : {})}
            className={`sim-tab ${v.view === "matches" ? "lg:hidden" : ""}`}
            {...(v.view === "winners" ? { "data-testid": "past-winners-tab" } : {})}
            onClick={() => pick(v.view)}
          >
            <Icon name={v.icon} size={16} className="shrink-0" />
            {v.short ? (
              <>
                {/* The short label where the bar is tight (#193): on phones and desktops up to 1535px, or up to 1279px on a
                    league page (issue #257: the mockup's full labels from 1280px, Undo, Reset and Share by their icons
                    in Portuguese and Spanish). */}
                <span className={page ? "xl:hidden" : "2xl:hidden"}>{v.short}</span>
                <span className={page ? "max-xl:hidden" : "max-2xl:hidden"}>{v.label}</span>
              </>
            ) : (
              v.label
            )}
          </button>
        ))}
        {pastWinners && !winners && (
          // Its own page (every season's champion, runner-up and third place); the simulator and its predictions stay as they are.
          <Link href={pastWinners.href} role="tab" aria-selected={false} className="sim-tab" data-testid="past-winners-tab">
            <Icon name="trophy" size={16} className="shrink-0" />
            {pastWinners.label}
          </Link>
        )}
      </div>
      {!readOnly && (
        <div ref={actionsRef} className="sim-actions" data-testid="actions" data-finished={finished || undefined}>
          {!finished && <div className={view === "table" ? "round-action" : "contents"}>{roundAction}</div>}
          {/* A finished season: no Rest of season (nothing to play), Replay season in its place. A season over with a play-off still
              to come keeps it, on phones under the table. */}
          {!finished && !nothingToSimulate && simulateRestButton(seasonOver ? "max-lg:hidden" : "")}
          {seasonOver && (
            <button type="button" className="sim-btn season-action" onClick={replaySeason} disabled={!hydrated} title={t("replaySeasonNote")} data-testid="replay-season">
              <Icon name="rotate-ccw" size={16} className="shrink-0" />
              <span className="truncate">{t("replaySeason")}</span>
            </button>
          )}
          <button type="button" className={`sim-btn ${page ? "sim-undo" : "sim-icon"}`} onClick={() => undo(seasonKey)} disabled={!canUndo} aria-label={t("undo")} title={t("undo")}>
            <Icon name="undo-2" size={16} className="shrink-0" />
            {actionLabel(t("undo"))}
          </button>
          {resetButton(finished ? "" : "max-lg:hidden", page)}
          <div className={finished ? "share-action" : "share-action max-lg:hidden"}>
            {page ? (
              <ShareMenu {...shareProps} variant="inline" buttonClassName="sim-btn" />
            ) : (
              <ShareMenu {...shareProps} variant="inline" iconOnly />
            )}
          </div>
        </div>
      )}
    </div>
  );

  const first = visibleRows[0];
  const finalTie = bracket.at(-1)?.[0];
  const winnerId = continental && seasonComplete && finalTie
    ? tieOutcome(finalTie, season.predictions)?.winner : undefined;
  const winner = winnerId !== undefined ? displayTeams.get(winnerId) : null;
  const simulated = !comparing && Object.keys(season.predictions).length > 0;
  const summary = !simulated ? heroSummary
    : winner ? t("playoffChampion", { winner: winner.name, title: league.name })
    : first && !slotGroup ? [
      t("mySimulation"),
      t("leaderPoints", { club: displayTeams.get(first.teamId)?.shortName ?? "", points: first.points }),
      progress.total > progress.done && t("gamesLeft", { count: progress.total - progress.done }),
    ].filter(Boolean).join(" · ") : t("mySimulation");
  const meter = showBracket
    ? <SeasonProgress label={t("knockoutPhase")} done={stages.reduce((sum, r) => sum + r.played, 0)} total={stages.reduce((sum, r) => sum + r.total, 0)} knockout />
    : <SeasonProgress label={comparing ? t("mySimulation") : continental ? opening : t("seasonProgress")} done={progress.done} total={progress.total} />;

  return (
    // The views (data-view): every view's server HTML is in the page, the others hidden by CSS (src/app/globals.css: .sim).
    <div ref={rootRef} className={`sim ${readOnly ? "" : "league-desk"} ${readOnly ? "" : "max-lg:pb-[72px]"}`} data-view={view} {...(page ? { "data-layout": "page" } : {})}>
      {notice && (
        <div className="mb-4 flex items-center justify-between rounded-lg bg-pitch-50 px-3 py-2 text-sm text-pitch-900 dark:bg-pitch-900/40 dark:text-pitch-100" role="status">
          {notice}
          <button type="button" className="text-xs font-semibold underline" onClick={() => setNotice(null)}>
            {t("dismiss")}
          </button>
        </div>
      )}

      {page && <SimulatorMasthead variant={league.continental ? "cup" : "league"} heading={(
        <>
          {heading}
          {summary && <span className="mast-summary" data-testid="hero-summary" data-complete={(finished && simulated) || undefined}>
            {finished && simulated && <Icon name="check" size={16} />}{summary}
          </span>}
          {resources}
        </>
      )} status={meter} />}
      {bar}
      {continental && (view === "table" || view === "matches") && (
        <TournamentStages opening={opening} stages={stages} complete={seasonComplete}
          current={onPlayoff ? selectedStage : -1} select={selectStage} />
      )}

      {/* Without JavaScript, every view one under the other (the tabs can't switch). */}
      <noscript dangerouslySetInnerHTML={{ __html: "<style>.sim [data-pane]{display:block!important}.sim .sim-tabs{display:none!important}</style>" }} />
      <div
        onTouchStart={event => {
          const point = event.touches[0];
          touch.current = page && (view === "table" || view === "matches") && point && event.touches.length === 1 && !window.matchMedia(WIDE).matches &&
            !(event.target as Element).closest("input, select, button, a, .lp-seg, .no-scrollbar, .overflow-x-auto, .path-grid")
            ? { x: point.clientX, y: point.clientY } : null;
        }}
        onTouchEnd={event => {
          const start = touch.current;
          touch.current = null;
          const end = event.changedTouches[0];
          if (!start || !end || event.touches.length) return;
          const dx = end.clientX - start.x;
          if (Math.abs(dx) > 75 && Math.abs(end.clientY - start.y) < 45) {
            if (dx < 0 && view === "table") pick("matches");
            if (dx > 0 && view === "matches") pick("table");
          }
        }}
        data-knockout={showBracket || undefined}
        className="sim-grid grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_400px] lg:items-start">
        <div ref={panesRef} className={`min-w-0 ${readOnly ? "lg:col-span-2" : ""}`}>
          <div data-pane="table chances">{groupSwitch}</div>
          <div id="view-table" role="tabpanel" aria-labelledby="tab-table" data-pane="table">
            {showBracket && (
              <div className="path-overview">
                {playoffResults}
                <TournamentPath bracket={bracket} teams={displayTeams} results={season.predictions}
                  active={selectedStage} select={selectStage} />
              </div>
            )}
            <StandingsTable
              compact={!readOnly}
              league={tableLeague}
              rows={visibleRows}
              {...(actualRows ? { comparison: { rows: actualRows, active: comparing, toggle: (real: boolean) => setComparison(real ? season.predictions : null) } } : {})}
              teams={displayTeams}
              {...(carried ? { carried } : {})}
              {...(berthZones ? { zoneByTeam: berthZones } : zoneByTeam ? { zoneByTeam } : {})}
              {...(slotGroup ? { note: t("slotNote", { phase: (regularTab?.name ?? "").toLowerCase() }) } : {})}
              {...(zonePositions ? { zonePositions } : {})}
              {...(berthNote ? { qualified: holders, qualifiedNote: berthNote } : {
                ...(qualified.size ? { qualified } : {}),
                ...(qualifiedNote ? { qualifiedNote } : {}),
              })}
              {...(deductions && !group ? { deductions } : {})}
            />
            {!showBracket && playoffResults}
            {/* Phones: Reset and sharing right under the table, in the page's flow (never over the table or an ad). */}
            {!readOnly && !finished && (
              // The share bar on a line of its own when it doesn't fit beside them (a narrow phone, a finished season).
              <div className="mt-3 flex flex-wrap gap-2 lg:hidden">
                {resetButton("h-11 w-11 shrink-0")}
                {seasonOver && !nothingToSimulate && simulateRestButton("h-11")}
                <div className="min-w-0 flex-1 basis-[270px]">
                  <ShareMenu {...shareProps} variant="bar" />
                </div>
              </div>
            )}
          </div>
          {projected && (
            <div id="view-projected" role="tabpanel" aria-labelledby={view === "rounds" ? "tab-rounds" : "tab-projected"} data-pane="projected rounds">
              {projected.node}
            </div>
          )}
          <div id="view-chances" role="tabpanel" aria-labelledby="tab-chances" data-pane="chances" className={chances ? "chances-layout" : "space-y-4"}>
            {chances}
            {/* Worked out in the browser, only while it's open. */}
            {view === "chances" && <ProbabilityGrid card={page} league={chancesLeague} input={monteCarloInput} rows={rows} teams={teamMap} {...(gridLinks ? { links: gridLinks } : {})} />}
          </div>
          {winners && (
            <div id="view-winners" role="tabpanel" aria-labelledby="tab-winners" data-pane="winners">
              {winners.node}
            </div>
          )}
          {info && (
            <div id="view-info" role="tabpanel" aria-labelledby="tab-info" data-pane="info">
              {info}
            </div>
          )}
        </div>

        {!readOnly && (
          // On desktop the fixtures sit beside the table or tournament path.
          // Phones: the Matches view.
          <div id="fixtures" role="tabpanel" aria-labelledby="tab-matches" className="sim-rail" data-testid="fixtures">
            <FixtureList
              compact
              roundAction={roundAction}
              matchdayProgress={progress.matchdays}
              matchday={matchday}
              matchdays={matchdays}
              onMatchdayChange={chooseDay}
              fixtures={matchdayFixtures}
              teams={displayTeams}
              matchPage={matchPage}
              matchRel={matchRel}
              {...(roundLabels ? { roundLabels } : {})}
              predictions={season.predictions}
              onScore={onScore}
              onSimulate={simulateOne}
              {...(slotRound
                ? { note: t("slotNote", { phase: (regularTab?.name ?? "").toLowerCase() }) }
                : (phase?.generated || extraRounds) && matchday > splitRound && matchday !== PLAYOFF_MATCHDAY
                  ? { note: t("projectedSplitNote", { round: splitRound }) }
                  : {})}
              {...(playoff
                ? {
                    playoff: {
                      bracket,
                      seasonComplete,
                      ...(continental ? { selectedRound: selectedStage, onRoundChange: selectStage } : {}),
                      ...(playoff.promotedTo ? { promotedTo: playoff.promotedTo } : {}),
                      ...(playoff.title ? { title: playoff.title, estadual: Boolean(league.estadual) } : {}),
                      ...(playoff.winnerPlays ? { winnerPlays: playoff.winnerPlays } : {}),
                      ...(cancelled && playoff.directIfClear ? { cancelled: playoff.directIfClear } : {}),
                      groupNames: (league.groups ?? []).map((g) => g.shortName[lang]),
                      ...(playoff.titleRound !== undefined ? { titleRound: playoff.titleRound } : {}),
                      // Sides named by their place in a zone (ties paired within the zones).
                      ...(playoff.rounds.some((r) => r.zonePairs) ? { zoneNames: (league.groups ?? []).map((g) => g.name[lang]) } : {}),
                      ...(playoff.seedFromGroups?.interleave
                        ? { zoneSlots: { ids: (league.groups ?? []).map((g) => g.id), names: (league.groups ?? []).map((g) => g.name[lang]) } }
                        : {}),
                      ...(league.continental
                        ? { knockout: playoff.seedFromGroups ? (playoff.seedFromGroups.external ? "groupStageExternal" : "groupStage") : "leaguePhase" }
                        : {}),
                    },
                  }
                : {})}
            />
          </div>
        )}
      </div>
      <ConfirmDialog
        open={confirmReset}
        danger
        title={t("resetTitle")}
        message={t("resetConfirm")}
        confirmLabel={t("resetAction")}
        cancelLabel={t("cancel")}
        onCancel={() => setConfirmReset(false)}
        onConfirm={() => {
          reset(seasonKey);
          if (showPath) chooseDay(lastDay !== PLAYOFF_MATCHDAY ? lastDay : ordered[0]?.matchday ?? 1);
          setConfirmReset(false);
        }}
      />
    </div>
  );
}
