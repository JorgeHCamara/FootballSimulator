"use client";

import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { SiteLocale } from "../config/leagues.ts";
import { playoffCancelled } from "../engine/playoffs.ts";
import type { Fixture, ResultMap, Score, Team, TeamId } from "../engine/types.ts";
import { ordinal } from "../lib/clubText.ts";
import {
  bracketOpen,
  COUNTRY_CUPS,
  COUNTRY_LEAGUES,
  divisionCountry,
  divisionState,
  pastDivision,
  playoffConfigOf,
  playoutOf,
  pyramidPlayoffOf,
  resetDivision,
  rollScore,
  worldSeasonLabel,
  setScore,
  simulateMatchday,
  simulatePlayoffs,
  simulateRest,
  type DivisionCode,
  type DivisionState,
  type World,
  type WorldCountry,
} from "../lib/myWorld.ts";
import { isWorldCup, type WorldCupCode } from "../lib/worldCups.ts";
import { TOURNAMENT_ROUNDS } from "../lib/worldZones.ts";
import { worldWinners } from "../lib/worldWinners.ts";
import { isSplitDivision, serieCFinalZones, serieCFormat, serieCTables, type SerieCPhase } from "../lib/worldSerieC.ts";
import { groupOfRound, GROUP_ROUND_BASE } from "../engine/split.ts";
import { ConfirmDialog } from "./ConfirmDialog.tsx";
import { WorldFixtures } from "./WorldFixtures.tsx";
import { PLAYOFF_MATCHDAY, PLAYOUT_MATCHDAY } from "./FixtureList.tsx";
import { Icon } from "./Icon.tsx";
import { PastWinners } from "./PastWinners.tsx";
import { useRealWinners } from "./PastWinnersProvider.tsx";
import { PromotedClubs } from "./PromotedClubs.tsx";
import { rowsWithForm, WorldTable } from "./WorldTable.tsx";
import { ZoneColumns, zoneStageShown } from "./WorldZones.tsx";

/** A country's competitions as tabs: one button per league, then its cups. */
export function DivisionTabs({ country, value, onChange, label, testId, remaining, onOpen }: {
  onOpen: () => void;
  country: WorldCountry;
  value: DivisionCode | WorldCupCode | null;
  onChange: (code: DivisionCode | WorldCupCode) => void;
  label: string;
  testId: string;
  remaining?: Partial<Record<DivisionCode | WorldCupCode, number>>;
}) {
  const t = useTranslations("World");
  const codes = [...COUNTRY_LEAGUES[country], ...COUNTRY_CUPS[country]];
  const strip = useRef<HTMLDivElement>(null);
  return (
    <div ref={strip} role="tablist" aria-label={label} className="world-divisions" data-testid={testId} data-country={country}>
      {codes.map((code) => {
        const count = remaining?.[code];
        const description = count === undefined ? undefined : t("left.count", { count });
        return (
          <button
            key={code}
            type="button"
            role="tab"
            aria-selected={value === code}
            tabIndex={value === code || (!value && code === codes[0]) ? 0 : -1}
            onKeyDown={(event) => {
              const at = codes.indexOf(code);
              const target = {
                ArrowDown: (at + 1) % codes.length,
                ArrowUp: (at + codes.length - 1) % codes.length,
                ArrowRight: (at + 1) % codes.length,
                ArrowLeft: (at + codes.length - 1) % codes.length,
                Home: 0, End: codes.length - 1,
              }[event.key];
              if (target === undefined) return;
              event.preventDefault();
              strip.current?.querySelectorAll("button")[target]?.focus();
              onChange(codes[target]!);
            }}
            aria-description={description}
            title={description}
            onClick={() => { onChange(code); onOpen(); }}
            data-league={code}
            data-testid={count !== undefined ? "world-left" : undefined}
            data-left={count}
          >
            <Icon name={isWorldCup(code) ? "trophy" : "table-2"} size={15} />
            {t(isWorldCup(code) ? `cups.${code}.name` : `leagues.${code}.name`)}
          </button>
        );
      })}
    </div>
  );
}

/** Série C's round names: "Group A, round 1" for the second phase's (its keys from GROUP_ROUND_BASE). */
function splitRounds(t: ReturnType<typeof useTranslations<"World">>, matchdays: readonly number[], year: number, code: DivisionCode): Record<number, string> | undefined {
  if (!isSplitDivision(code)) return undefined;
  const two = serieCFormat(year).groups === 2;
  const labels: Record<number, string> = {};
  for (const md of matchdays) {
    const g = groupOfRound(md);
    if (g === null) continue;
    labels[md] = t("serieC.round", { group: t(two ? "serieC.promotionGroup" : "serieC.group", { group: String.fromCharCode(65 + g) }), round: md % GROUP_ROUND_BASE });
  }
  return labels;
}

/** Série C's tables in progress: the first phase (one table or two groups), then the second phase's groups. */
function SerieCTables({ split, results, code, world }: { split: SerieCPhase; results: ResultMap; code: DivisionCode; world: World }) {
  const t = useTranslations("World");
  const letter = (g: number | null) => String.fromCharCode(65 + (g ?? 0));
  return (
    <div className="space-y-4" data-testid="world-split-tables">
      {serieCTables(split).map((table) => (
        <WorldTable
          key={`${table.kind}-${table.group}`}
          rows={rowsWithForm(table.rows, table.kind === "second" ? split.secondFixtures : split.firstFixtures, results)}
          code={code}
          clubs={world.clubs}
          highlight={world.userClub}
          final={false}
          testId={table.kind === "first" ? "world-table" : "world-group-table"}
          zones={table.zones}
          title={
            table.kind === "first"
              ? t("serieC.firstStage")
              : table.kind === "firstGroup"
                ? t("serieC.group", { group: letter(table.group) })
                : t(split.format.groups === 2 ? "serieC.promotionGroup" : "serieC.group", { group: letter(table.group) })
          }
        />
      ))}
      {!split.members && <p className="text-xs text-zinc-500" data-testid="world-split-note">{t(split.format.groups === 2 ? "serieC.secondPendingGroups" : "serieC.secondPending")}</p>}
    </div>
  );
}

/** The matchday a division's fixtures open on: its next round; once the league is complete, the play-off, or the play-out (Serie B) once the play-off has no game left; else its last matchday. */
export function openingMatchday(state: DivisionState): number {
  if (state.nextRound !== null) {
    if (!state.leagueComplete) return state.nextRound;
    const playoffLeft = state.playoff !== undefined && (!state.playoffKnown || bracketOpen(state.bracket, state.picks));
    return state.playout !== undefined && !playoffLeft && bracketOpen(state.playoutBracket, state.picks) ? PLAYOUT_MATCHDAY : PLAYOFF_MATCHDAY;
  }
  return state.playoff ? PLAYOFF_MATCHDAY : state.playout ? PLAYOUT_MATCHDAY : (state.fixtures.at(-1)?.matchday ?? 1);
}

/** Shared navigation for live and archived competitions. Only the live view has simulation actions. */
export function WorldToolbar({ world, year, country, onYear, winners, onWinners, label, actions, league }: {
  world: World;
  year: number;
  country: WorldCountry;
  onYear: (year: number) => void;
  winners: boolean;
  onWinners: (visible: boolean) => void;
  label: string;
  actions: ReactNode;
  league?: boolean;
}) {
  const pw = useTranslations("PastWinners");
  const sim = useTranslations("Simulator");
  const [atFixtures, setAtFixtures] = useState(false);
  useEffect(() => {
    const target = document.getElementById("fixtures");
    if (!league || winners || !target) return;
    const compact = window.matchMedia("(max-width: 1023.98px)");
    const observer = new IntersectionObserver(([entry]) => {
      setAtFixtures(compact.matches && !!entry?.isIntersecting);
    }, { rootMargin: "-175px 0px -35% 0px" });
    observer.observe(target);
    const sync = () => {
      observer.unobserve(target);
      observer.observe(target);
    };
    compact.addEventListener("change", sync);
    return () => {
      compact.removeEventListener("change", sync);
      observer.disconnect();
    };
  }, [league, winners, year]);
  return (
    <div className="world-toolbar" data-testid="world-toolbar">
      <SeasonPicker world={world} year={year} country={country} onYear={(y) => {
        onWinners(false);
        onYear(y);
      }} />
      <div className="world-views" role="group">
        <button type="button" aria-pressed={!winners && !atFixtures} onClick={() => { onWinners(false); document.querySelector(".world-grid, .world-cup-stage")?.scrollIntoView(); }} className="sim-tab" data-testid="world-table-view">
          <Icon name={league ? "table-2" : "calendar-check"} size={16} /> {label}
        </button>
        {league && !winners && <button type="button" className="sim-tab lg:hidden" aria-pressed={atFixtures} onClick={() => document.getElementById("fixtures")?.scrollIntoView()}><Icon name="calendar-days" size={16} /> {sim("jumpFixtures")}</button>}
        <button type="button" aria-pressed={winners} title={pw("title")} onClick={() => onWinners(true)} className="sim-tab" data-testid="world-past-winners">
          <Icon name="trophy" size={16} /> <span>{pw("title")}</span>
        </button>
      </div>
      {actions}
    </div>
  );
}

/** A picker in the style of the page's buttons: an icon, then a select (labelled for screen readers). */
export function Picker({
  icon,
  label,
  value,
  options,
  onChange,
  testId,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  options: { value: string; label: string; disabled?: boolean }[];
  onChange: (value: string) => void;
  testId: string;
}) {
  return (
    <label className="flex min-w-0 items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-100 pl-2.5 pr-1 text-xs font-bold focus-within:ring-2 focus-within:ring-pitch-500/40 dark:border-zinc-700 dark:bg-zinc-800">
      {icon}
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 min-w-0 flex-1 cursor-pointer bg-transparent pr-1 font-bold text-zinc-900 focus:outline-none sm:h-8 dark:text-zinc-100 dark:[color-scheme:dark]"
        data-testid={testId}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value} disabled={o.disabled} className="select-option">
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

/** The season picker: this season, then every finished one, newest first. */
function SeasonPicker({ world, year, onYear, country }: { world: World; year: number; onYear: (year: number) => void; /** The country shown: its leagues' or cup's season labels. */ country?: WorldCountry }) {
  const t = useTranslations("World");
  return (
    <Picker
      icon={<>
        <Icon name="calendar-days" size={14} className="shrink-0 text-zinc-500 max-sm:hidden" />
        <span aria-hidden className="min-[1140px]:hidden">{worldSeasonLabel(world, year, country)}</span>
        <Icon name="chevron-down" size={14} className="min-[1140px]:hidden" />
      </>}
      label={t("seasonSelect")}
      value={String(year)}
      options={[
        // While a season's review is out, the next season hasn't started: only the finished ones.
        ...(world.review ? [] : [{ value: String(world.year), label: t("seasonCurrent", { season: worldSeasonLabel(world, world.year, country) }) }]),
        ...[...world.history].reverse().map((s) => ({ value: String(s.year), label: worldSeasonLabel(world, s.year, country) })),
      ]}
      onChange={(y) => onYear(Number(y))}
      testId="world-season-select"
    />
  );
}

/** A finished season's league, to look back at: its final table, its play-off final, and every result (nothing to change). */
function PastSeason({ world, year, code }: { world: World; year: number; code: DivisionCode }) {
  const t = useTranslations("World");
  const past = useMemo(() => pastDivision(world, year, code), [world, year, code]);
  const [matchday, setMatchday] = useState(1);
  const [playoffStage, setPlayoffStage] = useState<number | null>(null);
  const teams = useMemo(() => new Map<TeamId, Team>((past?.teams ?? []).map((team) => [team.id, team])), [past]);
  if (!past) return null;
  // Argentina's zone leagues: each tournament's zone tables and play-off, rebuilt from the saved season.
  if (past.zones && past.fixtures) {
    return (
      <ZoneColumns
        world={world}
        year={year}
        code={code}
        season={past.zones}
        fixtures={past.fixtures}
        teams={teams}
        picks={{}}
        matchday={matchday}
        onMatchday={setMatchday}
        readOnly
        onScore={() => {}}
        onSimulate={() => {}}
        playoffStage={playoffStage}
        onPlayoffStage={setPlayoffStage}
      />
    );
  }
  const playoff = playoffConfigOf(code);
  const matchdays = [...new Set((past.fixtures ?? []).map((f) => f.matchday))]
    .sort((a, b) => a - b)
    .concat(past.bracket.length ? [PLAYOFF_MATCHDAY] : [])
    .concat(past.playout.length ? [PLAYOUT_MATCHDAY] : []);
  const final = past.final;
  return (
    <>
      <div className="min-w-0 space-y-2 lg:col-start-1 lg:row-start-1">
        <WorldTable
          rows={past.rows}
          code={code}
          clubs={world.clubs}
          highlight={world.userClub}
          final
          testId="world-past-table"
          {...(isSplitDivision(code) ? { zones: serieCFinalZones(year, past.rows.length), title: t("serieC.classification") } : {})}
        />
        {final && (
          <p className="flex items-center gap-2 text-sm text-zinc-600 dark:text-zinc-400" data-testid="world-past-final">
            <Icon name="trophy" size={16} className="shrink-0 text-amber-500" />
            {t("review.final", {
              winner: world.clubs[final[0]]!.name,
              loser: world.clubs[final[1]]!.name,
              score: final[4] ? t("review.penalties", { score: `${final[2]}–${final[3]}` }) : `${final[2]}–${final[3]}`,
            })}
          </p>
        )}
      </div>
      <div className="min-w-0 lg:col-start-2 lg:row-start-1" id="fixtures" data-testid="world-fixtures">
        {past.fixtures ? (
          <WorldFixtures
            matchday={matchday}
            matchdays={matchdays}
            onMatchdayChange={setMatchday}
            {...(splitRounds(t, matchdays, year, code) ? { roundLabels: splitRounds(t, matchdays, year, code)! } : {})}
            fixtures={past.fixtures}
            teams={teams}
            predictions={{}}
            onScore={() => {}}
            onSimulate={() => {}}
            readOnly
            {...(playoff && past.bracket.length
              ? { playoff: { bracket: past.bracket, seasonComplete: true, ...(playoff.promotedTo ? { promotedTo: playoff.promotedTo } : {}) } }
              : {})}
            {...(past.playout.length ? { playout: { bracket: past.playout, seasonComplete: true } } : {})}
          />
        ) : (
          <p className="lp-card p-4 text-xs text-zinc-600 dark:text-zinc-300" data-testid="world-past-no-fixtures">
            {t("pastNoFixtures")}
          </p>
        )}
      </div>
    </>
  );
}

/**
 * One league's season, as on the league pages: its table and its fixtures
 * matchday by matchday, every score open to typing in or rolling with the
 * dice, and the same buttons (simulate the matchday, the rest of the season,
 * undo, reset). No match previews: the games are the world's own. The season
 * picker beside the buttons shows a finished season instead, to look back at.
 */
export function WorldSeason({
  world,
  state,
  year,
  onYear,
  matchday,
  onMatchday,
  onChange,
  canUndo,
  onUndo,
  locale,
}: {
  world: World;
  state: DivisionState;
  locale: SiteLocale;
  /** The season shown: the one in progress (world.year) or a finished one. */
  year: number;
  onYear: (year: number) => void;
  matchday: number;
  onMatchday: (matchday: number) => void;
  onChange: (world: World) => void;
  canUndo: boolean;
  onUndo: () => void;
}) {
  const t = useTranslations("World");
  const sim = useTranslations("Simulator");
  const [confirmReset, setConfirmReset] = useState(false);
  // A zone league (Argentina's): the tournament whose play-off shows, when the fixtures are on the play-off.
  const [playoffStage, setPlayoffStage] = useState<number | null>(null);
  // Past Winners instead of the table and fixtures: the league's real history with this world's finished seasons on top.
  const [winners, setWinners] = useState(false);
  // Read when the view first opens (issue #179: a static file, not the page's HTML).
  const real = useRealWinners(winners);
  const { code, picks } = state;
  const [realTable, setRealTable] = useState(false);
  // Only the opening season can be compared with an imported real table.
  const compare = !!world.divisions.find((d) => d.code === code)?.games && !state.zones && !state.split;
  const standings = useMemo(() => compare && realTable ? divisionState(resetDivision(world, code), code) : state, [world, code, state, compare, realTable]);
  const playoff = state.playoff;
  // A pyramid play-off's places before its clubs are known: "16th in the Bundesliga" v "3rd in the 2. Bundesliga".
  const tie = pyramidPlayoffOf(code);
  const slotLabels = tie?.lower === code ? { [tie.upperPlace]: `${ordinal(tie.upperPlace, locale)} ${t(`leagues.${tie.upper}.in`)}`, [tie.lowerPlace]: `${ordinal(tie.lowerPlace, locale)} ${t(`leagues.${code}.in`)}` } : undefined;
  // No play-off when the table makes it unnecessary (Serie B's 3rd more than 14 points clear of 4th): that club goes up directly.
  const playoffOff = Boolean(playoff && state.playoffKnown && playoffCancelled(playoff, state.playoffRows));
  // The relegation play-out (Serie B's 16th v 17th), and the note when the table has made it unnecessary.
  const playoutRule = playoutOf(code);
  const clubAt = (place: number) => world.clubs[state.rows.find((r) => r.position === place)?.teamId ?? -1]?.name ?? "";
  const playoutNote = state.playoutCancelled && playoutRule ? t("playOutCancelled", { lower: clubAt(playoutRule.places[1]), upper: clubAt(playoutRule.places[0]), gap: playoutRule.gap }) : undefined;
  // The league's clubs, and a pyramid play-off's club from the division above (the Bundesliga's 16th in the 2. Bundesliga's tie).
  const teams = useMemo(() => {
    const map = new Map<TeamId, Team>(state.teams.map((team) => [team.id, team]));
    for (const r of state.playoffRows) {
      const c = world.clubs[r.teamId];
      if (c && !map.has(r.teamId)) map.set(r.teamId, { id: c.id, name: c.name, shortName: c.shortName, tla: c.tla, ...(c.crest ? { crest: c.crest } : {}) });
    }
    // Série C's second phase before its groups are known: places standing in for the clubs ("1st", "2nd in Group A").
    for (const [id, slot] of state.split?.slots ?? []) {
      const place = ordinal(slot.place, locale);
      const name = slot.group === null ? place : t("serieC.slot", { place, group: String.fromCharCode(65 + slot.group) });
      map.set(id, { id, name, shortName: name, tla: "" });
    }
    return map;
  }, [state.teams, state.playoffRows, state.split, world.clubs, locale, t]);
  const matchdays = useMemo(
    () =>
      [...new Set(state.fixtures.map((f) => f.matchday))]
        .sort((a, b) => a - b)
        .concat(playoff ? [PLAYOFF_MATCHDAY] : [])
        .concat(state.playout ? [PLAYOUT_MATCHDAY] : []),
    [state.fixtures, playoff, state.playout],
  );
  const onPlayoff = matchday === PLAYOFF_MATCHDAY;
  const onPlayout = matchday === PLAYOUT_MATCHDAY;
  // A zone league's tournament on show (its play-off is the one "Simulate matchday" plays there).
  const zoneStage = state.zones ? state.zones.stages[zoneStageShown(state.zones, code, matchday, playoffStage)]! : undefined;
  const roundComplete = !onPlayoff && !onPlayout && !state.fixtures.some((f) => f.matchday === matchday && !state.results[f.id] && f.homeId > 0 && f.awayId > 0);
  const next = openingMatchday(state);
  const jumpNext = roundComplete && !state.done && next !== matchday;
  const nextLabel = next === PLAYOFF_MATCHDAY
    ? sim("playoffs")
    : next === PLAYOUT_MATCHDAY
      ? sim("playOut")
      : state.zones?.stages.length === 2 && next > TOURNAMENT_ROUNDS
        ? t("zones.round", { round: next - TOURNAMENT_ROUNDS })
        : splitRounds(t, [next], world.year, code)?.[next] ?? sim("matchday", { number: next });
  const picked = Object.keys(picks).length > 0;

  const onScore = (fixture: Fixture, score: Score | null) => onChange(setScore(world, code, fixture, score));

  const toolbar = (actions?: ReactNode) => (
    <WorldToolbar
      world={world}
      year={year}
      country={divisionCountry(code)}
      onYear={onYear}
      winners={winners}
      onWinners={setWinners}
      label={sim("table")}
      league
      actions={actions}
    />
  );
  if (winners && !real) {
    return (
      <div className="world-competition">
        {toolbar()}
        <div className="world-loading" role="status" data-testid="world-winners-loading">
          <Icon name="loader-circle" size={18} className="motion-safe:animate-spin" />
          {t("winnersLoading")}
        </div>
      </div>
    );
  }
  if (winners && real) {
    const rows = worldWinners(world, code, real[code] ?? null);
    return (
      <div className="world-competition">
        {toolbar()}
        <div className="league-desk" id="view-winners" data-testid="world-winners">
          <PastWinners key={code} rows={rows} comingSoon={!real[code]} />
        </div>
      </div>
    );
  }
  if (year !== world.year) {
    return (
      <div className="world-competition">
        {toolbar()}
        <div className="world-grid">
          <PastSeason key={`${year}-${code}`} world={world} year={year} code={code} />
        </div>
      </div>
    );
  }
  // Argentina's zone leagues: the zones' tables and a tournament's fixtures and play-off (src/components/WorldZones.tsx).
  const zoneColumns = state.zones ? (
    <ZoneColumns
      key={code}
      world={world}
      year={world.year}
      code={code}
      season={state.zones}
      fixtures={state.fixtures}
      teams={teams}
      picks={picks}
      matchday={matchday}
      onMatchday={onMatchday}
      readOnly={false}
      onScore={onScore}
      onSimulate={(fixture) => onChange(rollScore(world, code, fixture))}
      playoffStage={playoffStage}
      onPlayoffStage={setPlayoffStage}
    />
  ) : null;
  const actions = (
    <div className="world-actions" data-testid="world-actions">
      <button
        type="button"
        className="sim-btn sim-btn-primary"
        onClick={() => {
          if (jumpNext) {
            setPlayoffStage(null);
            onMatchday(next);
            return;
          }
          onChange(onPlayoff || onPlayout ? simulatePlayoffs(world, code, undefined, zoneStage?.index) : simulateMatchday(world, code, matchday));
        }}
        disabled={(roundComplete && !jumpNext) || (onPlayoff && (zoneStage ? !zoneStage.complete || zoneStage.decided : !state.playoffKnown)) || (onPlayout && !state.leagueComplete) || state.done}
        data-testid="world-simulate-matchday"
      >
        <Icon name={jumpNext ? "arrow-right" : "dices"} size={17} /> {jumpNext ? nextLabel : sim("simulateMatchday")}
      </button>
      <button type="button" className="sim-btn" onClick={() => onChange(simulateRest(world, code))} disabled={state.done} data-testid="world-simulate-rest">
        <Icon name="fast-forward" size={16} /> {sim("simulateRestShort")}
      </button>
      <button type="button" className="sim-btn" onClick={onUndo} disabled={!canUndo} data-testid="world-undo">
        <Icon name="undo-2" size={16} /> <span className="max-lg:sr-only">{sim("undo")}</span>
      </button>
      <button type="button" className="sim-btn" onClick={() => setConfirmReset(true)} disabled={!picked} data-testid="world-reset-league">
        <Icon name="rotate-ccw" size={16} /> <span className="max-lg:sr-only">{sim("reset")}</span>
      </button>
    </div>
  );
  return (
    <div className="world-competition">
      {toolbar(actions)}
      <div className="world-grid">
        {zoneColumns}
        {!zoneColumns && (
          <div className="min-w-0 space-y-3.5 lg:col-start-1 lg:row-start-1">
            {state.split ? (
              <SerieCTables split={state.split} results={state.results} code={code} world={world} />
            ) : (
              <WorldTable
                key={code}
                rows={rowsWithForm(standings.rows, standings.fixtures, standings.results)}
                {...(compare ? { comparison: { active: realTable, toggle: setRealTable } } : {})}
                code={code}
                clubs={world.clubs}
                highlight={world.userClub}
                final={false}
                testId="world-table"
              />
            )}
            {playoff?.promotedTo && (
              <PromotedClubs
                bracket={state.bracket}
                rows={state.eligibleRows}
                teams={teams}
                predictions={picks}
                seasonComplete={state.playoffKnown}
                directPromotion={playoff.directPromotion ?? []}
                promotedTo={playoff.promotedTo}
                nextSeason={worldSeasonLabel(world, world.year + 1, divisionCountry(code))}
                cancelled={playoffOff}
                {...(playoff.directIfClear ? { clearPosition: playoff.directIfClear.position } : {})}
              />
            )}
          </div>
        )}
        {!zoneColumns && (
          <div className="min-w-0 lg:col-start-2 lg:row-start-1" id="fixtures" data-testid="world-fixtures">
            <WorldFixtures
              matchday={matchday}
              matchdays={matchdays}
              onMatchdayChange={onMatchday}
              {...(splitRounds(t, matchdays, world.year, code) ? { roundLabels: splitRounds(t, matchdays, world.year, code)! } : {})}
              fixtures={state.fixtures}
              results={state.results}
              teams={teams}
              predictions={picks}
              onScore={onScore}
              onSimulate={(fixture) => onChange(rollScore(world, code, fixture))}
              {...(playoff
                ? {
                    playoff: {
                      bracket: state.bracket,
                      seasonComplete: state.playoffKnown,
                      ...(playoff.promotedTo ? { promotedTo: playoff.promotedTo } : {}),
                      ...(slotLabels ? { slotLabels } : {}),
                      ...(playoffOff && playoff.directIfClear ? { cancelled: playoff.directIfClear } : {}),
                    },
                  }
                : {})}
              {...(state.playout
                ? { playout: { bracket: state.playoutBracket, seasonComplete: state.leagueComplete, ...(playoutNote ? { cancelledNote: playoutNote } : {}) } }
                : {})}
            />
          </div>
        )}
        <ConfirmDialog
          open={confirmReset}
          danger
          title={t("resetTitle", { league: t(`leagues.${code}.name`) })}
          message={t(world.divisions.some((d) => d.code === code && d.games) ? "resetConfirmFirst" : "resetConfirm", { in: t(`leagues.${code}.in`) })}
          confirmLabel={t("resetAction")}
          cancelLabel={sim("cancel")}
          onCancel={() => setConfirmReset(false)}
          onConfirm={() => {
            onChange(resetDivision(world, code));
            setConfirmReset(false);
          }}
        />
      </div>
    </div>
  );
}
