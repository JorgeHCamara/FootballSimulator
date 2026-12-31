"use client";

import { useFormatter, useTranslations } from "next-intl";
import { Fragment, useEffect, useState, type KeyboardEvent, type ReactNode } from "react";
import { needsShootout, seriesGames, tieOutcome, type PlayoffSide, type PlayoffTie } from "../engine/playoffs.ts";
import { GROUP_ROUND_BASE, groupOfRound, isSlotTeamId } from "../engine/split.ts";
import type { Fixture, ResultMap, Score, Team, TeamId } from "../engine/types.ts";
import { Link } from "../i18n/navigation.ts";
import { IntentLink } from "./IntentLink.tsx";
import { LinkPendingIcon } from "./LinkPendingIcon.tsx";
import { TeamBadge } from "./TeamBadge.tsx";
import { Icon } from "./Icon.tsx";
import "./fixture-board.css";

/** Value of the "Playoff" entry in the matchday selector (after the last matchday). */
export const PLAYOFF_MATCHDAY = -1;
/** Value of the "Play-out" entry (a relegation play-out beside the play-off: My World's Serie B), after it. */
export const PLAYOUT_MATCHDAY = -2;

export interface PlayoffView {
  bracket: PlayoffTie[][];
  /** Every league match has a score, so the seeding is final and legs can be edited. */
  seasonComplete: boolean;
  /** Promotion play-off: the league the winners go up to. */
  promotedTo?: string;
  /** Title play-off: the competition its winner is champion of (e.g. "MLS Cup"). */
  title?: string;
  estadual?: boolean;
  /** Short group (conference) names, for slots like "1st in the East". */
  groupNames?: string[];
  /** The winner goes on to play another league's club (Ligue 2 v Ligue 1's 16th). */
  winnerPlays?: { league: string; position: number };
  /** Not held this season (Serie B: 3rd finished far enough clear of 4th). */
  cancelled?: { position: number; over: number; points: number };
  /** A continental knockout phase, seeded from a league phase (UEFA) or a group stage (Libertadores): its own wording, and drawn pairings. */
  knockout?: "leaguePhase" | "groupStage" | "groupStageExternal";
  /** An external tournament navigator can keep the bracket in sync with the matches. */
  selectedRound?: number | null;
  onRoundChange?: (round: number) => void;
  /**
   * Seeds interleaved by zone (Argentina: 1A, 1B, 2A…): the zones' letters and
   * names, so a seed reads "1st in Zone A" and a winner "Winner 1A/8B".
   */
  zoneSlots?: { ids: string[]; names: string[] };
  /** Full zone names, for a side named by its place in a zone (Primera Nacional: "2nd in Zone A"). */
  zoneNames?: string[];
  /** The round whose winner is champion, when it isn't the last (Primera Nacional's final): the last round's winner is promoted. */
  titleRound?: number;
  /** What to call a table place that isn't this league's own (My World's Bundesliga v 2. Bundesliga play-off: "16th in the Bundesliga"), by position. */
  slotLabels?: Record<number, string>;
  /** The bracket isn't played this season, for another reason than `cancelled` (a play-out the table made unnecessary): the note to show instead. */
  cancelledNote?: string;
}

interface Props {
  roundAction?: ReactNode;
  /** Fraction of the round with a score, including real results and predictions. */
  matchdayProgress?: Record<number, number>;
  matchday: number;
  matchdays: number[];
  onMatchdayChange: (matchday: number) => void;
  fixtures: Fixture[];
  teams: Map<TeamId, Team>;
  predictions: ResultMap;
  onScore: (fixture: Fixture, score: Score | null) => void;
  onSimulate: (fixture: Fixture) => void;
  playoff?: PlayoffView;
  /** A relegation play-out beside the play-off (My World's Serie B), under its own entry after the play-off's. */
  playout?: PlayoffView;
  /** A line above the matchday's games (generated fixtures: where they come from). */
  note?: string;
  /** Names of rounds that aren't plain matchdays (a split's groups: "Championship play-offs 3"). */
  roundLabels?: Record<number, string>;
  /** A tournament can restart round numbering within the season (Clausura). */
  roundOffset?: number;
  /** Each game's preview page (odds, likely scores, what each result means), when it has one. */
  matchPage?: (fixture: Fixture) => string | undefined;
  /** The `rel` of each game's preview link: nofollow unless its page is indexable (#222). */
  matchRel?: (fixture: Fixture) => "nofollow" | undefined;
  /** Each game's kick-off time (off for My World, whose calendar has no real dates). */
  kickOff?: boolean;
  /** Results to look at only (a past My World season): no score boxes or dice, nothing to change. */
  readOnly?: boolean;
  /** The fixtures card, with actions beside each game. */
  compact?: boolean;
}

export function FixtureList(props: Props) {
  // The first game of the matchday shown still to be played, with a preview page (see MatchRow's eagerPreview).
  const nextToPlay = props.matchPage ? props.fixtures.find((f) => !f.result && props.matchPage!(f))?.id : undefined;
  const { matchday, fixtures, teams, predictions, onScore, onSimulate, playoff, playout, note, matchPage, matchRel, kickOff = true, readOnly = false, compact = false } = props;
  const t = useTranslations("Simulator");
  const format = useFormatter();
  const board = Boolean(props.roundAction);
  const canRoll = board && !readOnly && fixtures.some((f) => !isSlotTeamId(f.homeId) && (!f.result || predictions[f.id]));
  const hasPreview = board && (nextToPlay !== undefined || fixtures.some((f) => matchPage?.(f)));
  const [zone, setZone] = useState<string>();
  useEffect(() => {
    if (board && kickOff) setZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
  }, [board, kickOff]);
  // Group by the same local calendar day as the kickoff, even around midnight UTC.
  const dates = fixtures.map(f => !f.kickoffTbd && zone && Number.isFinite(Date.parse(f.utcDate))
    ? format.dateTime(new Date(f.utcDate), { weekday: "short", day: "numeric", month: "short", timeZone: zone })
    : "");
  const totals = new Map<string, { done: number; total: number }>();
  dates.forEach((date, i) => {
    if (!date) return;
    const counts = totals.get(date) ?? { done: 0, total: 0 };
    counts.total++;
    if (fixtures[i]!.result || predictions[fixtures[i]!.id]) counts.done++;
    totals.set(date, counts);
  });

  return (
    <section className={board ? "lp-card fixture-board" : compact ? "lp-card" : "rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900"}>
      <MatchdayNavigator {...props} />
      {note && (
        <p className="border-b border-zinc-100 bg-zinc-50 px-3 py-2 text-xs text-zinc-600 dark:border-zinc-800 dark:bg-zinc-800/50 dark:text-zinc-300" data-testid="fixtures-note">
          {note}
        </p>
      )}
      {matchday === PLAYOFF_MATCHDAY && playoff ? (
        <PlayoffTies {...props} playoff={playoff} />
      ) : matchday === PLAYOUT_MATCHDAY && playout ? (
        <PlayoffTies {...props} playoff={playout} />
      ) : (
        <ul className={board ? "fixture-games" : "divide-y divide-zinc-100 dark:divide-zinc-800"} onKeyDown={board ? advanceScore : undefined}>
          {fixtures.map((f, i) => (
            <Fragment key={f.id}>
            {dates[i] && dates[i] !== dates[i - 1] && (
              <li className="fixture-day">
                <Icon name="calendar-days" size={14} />
                {dates[i]}
                <span>{t("scoredGames", totals.get(dates[i]!)!)}</span>
              </li>
            )}
            <MatchRow
              // The matchday's next game to be played: its preview, the likeliest next page, is fetched while on screen.
              eagerPreview={f.id === nextToPlay}
              grouped={!!dates[i]}
              fixture={f}
              home={teams.get(f.homeId)!}
              away={teams.get(f.awayId)!}
              prediction={predictions[f.id]}
              onScore={(score) => onScore(f, score)}
              onSimulate={() => onSimulate(f)}
              // Places standing in for clubs not known yet: nothing to predict.
              disabled={readOnly || isSlotTeamId(f.homeId)}
              {...(matchPage?.(f) ? { preview: matchPage(f)! } : {})}
              {...(matchRel?.(f) ? { previewRel: matchRel(f)! } : {})}
              kickOff={kickOff}
              compact={compact}
              badgeSize={board ? 24 : 18}
            />
            </Fragment>
          ))}
        </ul>
      )}
      {(hasPreview || canRoll) && matchday >= 0 && (
        <p data-testid="fixtures-hint">
          {hasPreview && <span><Icon name="chart-column" size={14} />{t("matchPreview")}</span>}
          {canRoll && <span><Icon name="dices" size={14} />{t("simulateMatch")}</span>}
        </p>
      )}
    </section>
  );
}

/** Jump straight to another round or step through a short window, centred where possible. */
function MatchdayNavigator({ matchdays, matchday, matchdayProgress, onMatchdayChange, roundLabels, roundOffset = 0, playoff, roundAction }: Props) {
  const t = useTranslations("Simulator");
  const index = matchdays.indexOf(matchday);
  const label = (md: number) => md === PLAYOFF_MATCHDAY
    ? t(playoff?.knockout ? "knockoutPhase" : "playoffs")
    : md === PLAYOUT_MATCHDAY ? t("playOut") : roundLabels?.[md] ?? t("matchday", { number: md });
  const arrow = (offset: -1 | 1) => (
    <button
      type="button"
      className={roundAction ? "fixture-step" : "rounded-lg px-3 py-1.5 text-lg leading-none hover:bg-zinc-100 disabled:opacity-30 dark:hover:bg-zinc-800"}
      aria-label={t(offset < 0 ? "previous" : "next")}
      disabled={matchdays[index + offset] === undefined}
      onClick={() => onMatchdayChange(matchdays[index + offset]!)}
    >
      <Icon name={offset < 0 ? "chevron-left" : "chevron-right"} size={18} />
    </button>
  );
  const select = (
    <select
      className={roundAction ? "fixture-select" : "min-w-0 cursor-pointer rounded-md border border-transparent bg-white px-2 py-1 text-sm font-semibold text-zinc-900 hover:border-zinc-300 focus:border-pitch-500 focus:outline-none dark:bg-zinc-900 dark:text-zinc-100 dark:[color-scheme:dark] dark:hover:border-zinc-700"}
      value={matchday}
      onChange={(e) => onMatchdayChange(Number(e.target.value))}
      data-testid="matchday-select"
      aria-label={t("fixtures")}
    >
      {matchdays.map((md) => <option key={md} value={md} className="select-option">{label(md)}</option>)}
    </select>
  );
  if (!roundAction) return (
    <header className="flex items-center justify-between border-b border-zinc-200 px-2 py-2 dark:border-zinc-800">
      {arrow(-1)}{select}{arrow(1)}
    </header>
  );

  // Split leagues encode the group in the matchday key. Keep the strip within
  // this group, with the select and arrows still able to cross the split.
  const days = matchdays.filter((md) => md >= 0 && groupOfRound(md) === groupOfRound(matchday));
  const position = days.indexOf(matchday);
  const windowOf = (size: number) => {
    const start = Math.max(0, Math.min(position - Math.floor(size / 2), days.length - size));
    return days.slice(start, start + size);
  };
  const medium = windowOf(7);
  const small = windowOf(5);
  return (
    <header className="fixture-head">
      <div className="fixture-toolbar">
        {matchday < 0 && !playoff?.onRoundChange && <div className="fixture-back">{arrow(-1)}</div>}
        <div className="fixture-picker">
          <h2 aria-live="polite">{label(matchday)}</h2>
          <Icon name="chevron-down" size={17} />
          {select}
        </div>
        <div className="round-play">{roundAction}</div>
      </div>
      {matchday >= 0 && <div className="fixture-nav">
        {arrow(-1)}
        {windowOf(9).map((md) => {
          const percent = Math.round((matchdayProgress?.[md] ?? 0) * 100);
          return (
            <button
              key={md}
              type="button"
              className="fixture-round"
              data-size={small.includes(md) ? "sm" : medium.includes(md) ? "md" : "lg"}
              aria-pressed={md === matchday}
              aria-label={t("roundProgress", { round: label(md), percent })}
              onClick={() => onMatchdayChange(md)}
            >
              {(md - roundOffset) % GROUP_ROUND_BASE}
              {percent === 100 ? <Icon name="check" size={12} /> : percent > 0 && <i><span style={{ width: `${percent}%` }} /></i>}
            </button>
          );
        })}
        {arrow(1)}
      </div>}
    </header>
  );
}

/** Enter on a numeric keypad follows the order of the editable scores, skipping real results. */
function advanceScore(event: KeyboardEvent<HTMLElement>) {
  if (event.key !== "Enter" || !(event.target instanceof HTMLInputElement)) return;
  event.preventDefault();
  const inputs = Array.from(event.currentTarget.querySelectorAll<HTMLInputElement>("input:enabled"));
  const next = inputs[inputs.indexOf(event.target) + 1];
  if (next) next.focus();
  else event.target.blur();
}

/** Two-legged play-off ties: both legs, the rule and the aggregate once decided. */
function PlayoffTies({ playoff, teams, predictions, onScore, onSimulate, kickOff = true, readOnly = false }: Props & { playoff: PlayoffView }) {
  const t = useTranslations("Simulator");
  const { bracket, seasonComplete } = playoff;
  const lastRound = bracket.length - 1;
  // A continental knockout phase (31 ties, most over two legs) shows one round
  // at a time: the first one still open, unless another is picked.
  const [picked, setPicked] = useState<number | null>(null);
  const openRound = bracket.findIndex((round) => round.some((tie) => tieOutcome(tie, predictions) === null));
  const shownRound = (playoff.onRoundChange ? playoff.selectedRound : picked) ?? (openRound >= 0 ? openRound : lastRound);
  const rounds = playoff.knockout ? bracket.map((round, r) => ({ round, r })).filter(({ r }) => r === shownRound) : bracket.map((round, r) => ({ round, r }));

  // A side is a club once known; before that its table position (league not
  // finished) or "Semi-final winner" style text (earlier round not decided).
  /** Table positions that can fill a side: its own, or those of the earlier tie it comes from. */
  const seeds = (side: PlayoffSide): number[] => {
    if (side.from) {
      const tie = bracket[side.from.round]?.find((x) => x.index === side.from!.tie);
      return tie ? [...seeds(tie.higher), ...seeds(tie.lower)].sort((a, b) => a - b) : [];
    }
    return side.position !== null ? [side.position] : [];
  };
  const groupName = (group: number | undefined) => (group !== undefined ? playoff.groupNames?.[group] : undefined);
  const zones = playoff.zoneSlots;
  /** An interleaved seed as its zone and place within it. */
  const zoneSlot = (position: number) => (zones ? { zone: (position - 1) % zones.ids.length, place: Math.ceil(position / zones.ids.length) } : null);
  const label = (side: PlayoffSide) => {
    if (side.teamId !== null) return teams.get(side.teamId)?.shortName ?? "";
    if (!side.from && side.position !== null && playoff.slotLabels?.[side.position]) return playoff.slotLabels[side.position]!;
    // An earlier tie's loser (the final's, into the Reducido).
    if (side.from && side.lost) return t("playoffLoserOf", { round: bracket[side.from.round]![0]!.config.key });
    // A place in a zone (Primera Nacional's ties paired within the zones).
    if (!side.from && side.group !== undefined && playoff.zoneNames?.[side.group]) {
      return t("playoffZonePlace", { position: side.position ?? 0, group: playoff.zoneNames[side.group]! });
    }
    const group = groupName(side.group);
    if (zones) {
      if (side.from) {
        const possible = seeds(side).map((p) => `${zoneSlot(p)!.place}${zones.ids[zoneSlot(p)!.zone]}`);
        return possible.length <= 4 ? t("playoffSeedsWinner", { seeds: possible.join("/") }) : t("playoffWinnerOf", { round: bracket[side.from.round]![0]!.config.key });
      }
      const slot = zoneSlot(side.position ?? 1)!;
      return t("playoffZonePlace", { position: slot.place, group: zones.names[slot.zone]! });
    }
    if (side.from) {
      // Conference brackets: name the seeds that can still come through, e.g. "Winner 1/8/9 (East)".
      const possible = seeds(side);
      const winnerOf =
        group && possible.length > 1 && possible.length <= 3
          ? t("playoffSeedsWinner", { seeds: possible.join("/") })
          : t("playoffWinnerOf", { round: bracket[side.from.round]![0]!.config.key });
      return group ? `${winnerOf} (${group})` : winnerOf;
    }
    return group ? t("playoffGroupPlace", { position: side.position ?? 0, group }) : t("playoffPlace", { position: side.position ?? 0 });
  };

  const rule = (tie: PlayoffTie) => {
    const { config } = tie;
    // Before an earlier round decides it, the host is just "the higher seed".
    const higher = tie.higher.teamId === null && tie.higher.from ? t("playoffHigherSeed") : label(tie.higher);
    if (config.bestOf) return t("playoffRuleSeries", { higher });
    // A relegation play-out: the better-placed club hosts the return leg and stays up if level.
    if (config.key === "playOut") return t("playOutRule", { higher });
    if (config.levelTie === "betterPlaced") {
      if (config.legs === 2) return t("playoffRule", { higher });
      return t(config.noExtraTime ? "playoffRuleOneLegBetterPlacedNoExtraTime" : "playoffRuleOneLegBetterPlaced", { higher });
    }
    if (config.venue) return t("playoffRuleFinal", { venue: config.venue });
    if (config.neutral) return t(config.noExtraTime ? "playoffRuleNeutralPenalties" : "playoffRuleNeutral");
    if (config.legs === 2) return t(config.noExtraTime ? "playoffRuleTwoLegsPenalties" : "playoffRuleTwoLegs", { higher });
    return config.noExtraTime ? t("playoffRuleOneLegPenalties", { higher }) : t("playoffRuleOneLeg", { higher });
  };

  const scoreRow = (fixture: Fixture, label?: string, layout: { attached?: boolean; joinsNext?: boolean } = {}) => (
    <MatchRow
      key={`${fixture.id}-${fixture.homeId}-${fixture.awayId}`}
      fixture={fixture}
      home={teams.get(fixture.homeId)!}
      away={teams.get(fixture.awayId)!}
      prediction={predictions[fixture.id]}
      {...(label ? { label } : {})}
      {...layout}
      kickOff={kickOff}
      disabled={readOnly}
      onScore={(score) => onScore(fixture, score)}
      onSimulate={() => onSimulate(fixture)}
    />
  );

  return (
    <div data-testid="playoff">
      {!seasonComplete && <p className="px-3 pt-2 text-xs text-zinc-500">{t(
            playoff.knockout === "groupStageExternal"
              ? "knockoutProjectedGroupsExternal"
              : playoff.knockout === "groupStage"
                ? "knockoutProjectedGroups"
                : playoff.knockout
                  ? "knockoutProjected"
                  : "playoffProjected",
          )}</p>}
      {seasonComplete && playoff.knockout && (
        <p className="px-3 pt-2 text-xs text-zinc-500" data-testid="knockout-draw-note">
          {t("knockoutDrawNote")}
        </p>
      )}
      {playoff.cancelled && (
        <p className="px-3 py-3 text-sm text-zinc-600 dark:text-zinc-300" data-testid="playoff-cancelled">
          {t("playoffCancelled", { ...playoff.cancelled })}
        </p>
      )}
      {playoff.cancelledNote && (
        <p className="px-3 py-3 text-sm text-zinc-600 dark:text-zinc-300" data-testid="playoff-cancelled">
          {playoff.cancelledNote}
        </p>
      )}
      {playoff.knockout && !playoff.onRoundChange && (
        <div className="flex gap-1 overflow-x-auto px-3 pt-2" role="tablist" aria-label={t("knockoutPhase")} data-testid="knockout-rounds">
          {bracket.map((round, r) => (
            <button
              key={r}
              type="button"
              role="tab"
              aria-selected={r === shownRound}
              onClick={() => setPicked(r)}
              className={`whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-semibold ${r === shownRound ? "bg-pitch-600 text-white" : "bg-zinc-100 text-zinc-700 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"}`}
            >
              {t("knockoutRoundShort", { round: round[0]?.config.key ?? "" })}
            </button>
          ))}
        </div>
      )}
      {rounds.map(({ round, r }) => (
        <div key={r} data-testid="playoff-round">
          {bracket.length > 1 && (
            <h3 className="border-b border-zinc-100 bg-zinc-50 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-zinc-600 dark:border-zinc-800 dark:bg-zinc-800/50 dark:text-zinc-300">
              {t("playoffRound", { round: round[0]!.config.key })}
            </h3>
          )}
          {round.map((tie, i) => {
            const outcome = tieOutcome(tie, predictions);
            // Conference rounds: a sub-heading before each conference's ties.
            const group = groupName(tie.group);
            const groupHeading = group && round[i - 1]?.group !== tie.group;
            const known = tie.legs.length > 0;
            // Only while the tie is level (a stale shoot-out score is cleared by LeagueSimulator).
            const showShootout = tie.shootout && needsShootout(tie, predictions);
            const pens = tie.shootout ? (predictions[tie.shootout.id] ?? tie.shootout.result) : null;
            return (
              <div key={tie.index} className="border-b border-zinc-100 last:border-b-0 dark:border-zinc-800" data-testid="playoff-tie">
                {groupHeading && (
                  <p className="px-3 pt-2 text-[11px] font-semibold uppercase tracking-wide text-pitch-700 dark:text-pitch-100" data-testid="playoff-group">
                    {group}
                  </p>
                )}
                <div className="px-3 pt-3">
                  <h4 className="text-sm font-semibold">
                    {label(tie.higher)} × {label(tie.lower)}
                  </h4>
                  <p className="text-xs text-zinc-500">{rule(tie)}</p>
                </div>
                <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {!known
                    ? Array.from({ length: tie.config.legs }, (_, i) => {
                        // Two legs: lower-placed side hosts the first.
                        const [home, away] = tie.config.legs === 2 && i === 0 ? [tie.lower, tie.higher] : [tie.higher, tie.lower];
                        return <PlaceholderRow key={i} utcDate="" home={label(home)} away={label(away)} kickOff={kickOff} />;
                      })
                    : tie.config.bestOf
                      ? // A series: each game still needed, with its own shoot-out when drawn.
                        seriesGames(tie, predictions)
                          .filter((g) => g.needed)
                          .flatMap((g, n) => {
                            // A drawn game's shoot-out decides that game, so it sits right under it.
                            const pens = g.needsPenalties;
                            return [
                              scoreRow(g.game, t("playoffGame", { number: n + 1 }), { joinsNext: pens }),
                              ...(pens ? [scoreRow(g.shootout, t("playoffGamePenalties", { number: n + 1 }), { attached: true })] : []),
                            ];
                          })
                      : tie.legs.map((leg, i) =>
                          scoreRow(leg, leg.neutral && tie.config.venue ? tie.config.venue : undefined, {
                            joinsNext: Boolean(showShootout) && i === tie.legs.length - 1,
                          }),
                        )}
                  {showShootout && tie.shootout && (
                    <MatchRow
                      key={`${tie.shootout.id}-${tie.shootout.homeId}-${tie.shootout.awayId}`}
                      fixture={tie.shootout}
                      home={teams.get(tie.shootout.homeId)!}
                      away={teams.get(tie.shootout.awayId)!}
                      prediction={predictions[tie.shootout.id]}
                      label={t("penalties")}
                      attached
                      kickOff={kickOff}
                      disabled={readOnly}
                      onScore={(score) => onScore(tie.shootout!, score)}
                      onSimulate={() => onSimulate(tie.shootout!)}
                    />
                  )}
                </ul>
                {outcome && (
                  <p className="bg-pitch-50 px-3 py-2 text-sm font-medium text-pitch-900 dark:bg-pitch-900/30 dark:text-pitch-100" data-testid="playoff-result">
                    {tie.config.bestOf &&
                      t("playoffSeries", {
                        higher: label(tie.higher),
                        lower: label(tie.lower),
                        hw: outcome.higherGoals,
                        lw: outcome.lowerGoals,
                      }) + " "}
                    {tie.config.legs === 2 &&
                      t("playoffAggregate", {
                        higher: label(tie.higher),
                        lower: label(tie.lower),
                        hg: outcome.higherGoals,
                        lg: outcome.lowerGoals,
                      }) + " "}
                    {outcome.onPenalties &&
                      pens &&
                      t("playoffOnPenalties", {
                        winner: teams.get(outcome.winner)?.shortName ?? "",
                        wp: Math.max(pens.home, pens.away),
                        lp: Math.min(pens.home, pens.away),
                      }) + " "}
                    {r === (playoff.titleRound ?? lastRound) && playoff.title
                      ? t(playoff.estadual ? "statePlayoffChampion" : "playoffChampion", { winner: teams.get(outcome.winner)?.shortName ?? "", title: playoff.title }) +
                        // Champion and promoted (Primera Nacional's final).
                        (playoff.titleRound !== undefined && playoff.promotedTo
                          ? ` ${t("playoffPromoted", { winner: teams.get(outcome.winner)?.shortName ?? "", promotedTo: playoff.promotedTo })}`
                          : "")
                      : r === lastRound && playoff.winnerPlays
                        ? t("playoffToBarrage", { winner: teams.get(outcome.winner)?.shortName ?? "", ...playoff.winnerPlays })
                        : r === lastRound && playoff.promotedTo
                        ? t("playoffPromoted", { winner: teams.get(outcome.winner)?.shortName ?? "", promotedTo: playoff.promotedTo })
                        : t("playoffAdvances", { winner: teams.get(outcome.winner)?.shortName ?? "" })}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

interface RowProps {
  grouped?: boolean;
  /** Read-only (e.g. a projected play-off before the season ends). */
  disabled?: boolean;
  /** Shown above the match, after the kick-off time (e.g. "Wembley", "Penalties"). */
  label?: string;
  /**
   * Continues the game above (its penalty shoot-out): no kick-off time and no
   * divider between the two, so it reads as part of that game.
   */
  attached?: boolean;
  /** The next row is attached to this one: no divider below. */
  joinsNext?: boolean;
  /** Small pills after the club names (e.g. a cup club's division). */
  /** Each club's division tag; a cup's page also gives each its tier (0 the top flight), which colours it. */
  tags?: { home?: string; away?: string; homeTier?: number; awayTier?: number };
  /** Decided knockout game: the winner's name is bold, the loser's dimmed. */
  winner?: TeamId | null;
  /** The dice sits in the date line instead of its own line below (cup cards). */
  inlineDice?: boolean;
  /** The game's preview page: a chart button next to the dice. */
  preview?: string;
  /** Its link's rel: "nofollow" while the page is noindex. */
  previewRel?: "nofollow";
  /** Prefetch the preview as soon as it's on screen (the matchday's next game), not on intent. */
  eagerPreview?: boolean;
  /** The kick-off time above the game (else only its label, if it has one). */
  kickOff?: boolean;
  /** One club a line, its score on the right (a cup page's cards, three a row on a desktop: issue #258). */
  stacked?: boolean;
  /** The cup card sets this according to its layout. */
  badgeSize?: number;
  /** One line: the kick-off over the game, the preview and the dice beside it (a league page's card, issue #257). */
  compact?: boolean;
  fixture: Fixture;
  home: Team;
  away: Team;
  prediction: Score | undefined;
  onScore: (score: Score | null) => void;
  onSimulate: () => void;
}

/** Same rule as MatchRow's `showInputs`: no real result, a prediction, or being edited. */
const showInputsFor = (fixture: Fixture, prediction: Score | undefined, editing: boolean) => !(fixture.result !== null && prediction === undefined) || editing;

function parseGoals(text: string): number | null {
  if (!/^\d{1,2}$/.test(text)) return null;
  return Number(text);
}

/** A row's icon buttons (preview, dice): 44px on phones, 32px from tablets up. */
const actionButton = "fixture-action";

/** A club's short name, linking to its own page when it has one (prefetched on intent: a matchday puts twenty on screen). */
function TeamName({ team }: { team: Team }) {
  return team.page ? (
    <IntentLink href={team.page} className="truncate hover:underline" data-testid="club-link">
      {team.shortName}
    </IntentLink>
  ) : (
    <span className="truncate">{team.shortName}</span>
  );
}

export function MatchRow({ grouped = false, fixture, home, away, prediction, onScore, onSimulate, disabled = false, label, attached = false, joinsNext = false, tags, winner, inlineDice = false, preview, previewRel, eagerPreview = false, kickOff = true, stacked = false, badgeSize = 20, compact = false }: RowProps) {
  const side = (id: TeamId) => (winner == null ? "" : winner === id ? "font-bold" : "opacity-60");
  const t = useTranslations("Simulator");
  const shown = prediction ?? fixture.result ?? null;
  const locked = fixture.result !== null && prediction === undefined;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({ home: shown ? String(shown.home) : "", away: shown ? String(shown.away) : "" });

  // Follow external changes (simulate, undo, reset).
  useEffect(() => {
    setDraft({ home: shown ? String(shown.home) : "", away: shown ? String(shown.away) : "" });
  }, [shown?.home, shown?.away]); // eslint-disable-line react-hooks/exhaustive-deps

  const update = (side: "home" | "away", value: string) => {
    const next = { ...draft, [side]: value.replace(/\D/g, "").slice(0, 2) };
    setDraft(next);
    const h = parseGoals(next.home);
    const a = parseGoals(next.away);
    if (h !== null && a !== null) onScore({ home: h, away: a });
    else if (next.home === "" && next.away === "" && prediction) onScore(null);
  };

  const showInputs = !locked || editing;
  // The box and its tone (src/app/globals.css: .score-box, .score-set or .score-empty, whose :focus colours win over
  // their own borders, as the utilities did).
  const scoreBox = "score-box";
  const inputTone = prediction ? "score-set" : "score-empty";

  return (
    <li
      className={compact ? "flex items-center gap-2 px-3.5 py-2 max-sm:flex-wrap max-sm:gap-y-1 hover:bg-zinc-50/80 dark:hover:bg-zinc-800/40" : `px-3 ${attached ? "pt-0 pb-2.5" : "py-2.5"} ${joinsNext ? "border-b-0" : ""}`}
      data-testid="match-row"
      data-fixture={fixture.id}
      {...(attached ? { "data-attached": "true" } : {})}
    >
      {compact ? (
        <CompactGame
          badgeSize={badgeSize}
          editing={editing}
          grouped={grouped}
          fixture={fixture}
          home={home}
          away={away}
          shown={shown}
          showInputs={showInputs}
          disabled={disabled}
          draft={draft}
          tone={inputTone}
          update={update}
          edit={() => setEditing(true)}
          kickOff={kickOff}
          {...(label ? { label } : {})}
        />
      ) : (
      <>
      {(kickOff || label || inlineDice) && (
        <div className="fixture-meta mb-1 flex items-center justify-between text-[11px] text-zinc-500">
          {attached || !kickOff ? (
            <span className="font-semibold">{label}</span>
          ) : (
            <span>
              <KickOff utcDate={fixture.kickoffTbd ? "" : fixture.utcDate} />
              {label && <span className="font-semibold"> · {label}</span>}
            </span>
          )}
          {inlineDice && showInputsFor(fixture, prediction, editing) && !disabled && (
            <button
              type="button"
              onClick={onSimulate}
              aria-label={t("simulateMatch")}
              className="-my-1 rounded-md p-1 leading-none text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            >
              <Icon name="dices" size={16} />
            </button>
          )}
        </div>
      )}
      {stacked ? (
        // One club a line (badge, name, division), the score on the right: a narrow card keeps the names whole.
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
          <span className="grid min-w-0 gap-1 text-sm font-medium">
            {([home, away] as const).map((team, i) => (
              <span key={team.id} className={`flex h-7 min-w-0 items-center gap-2 ${side(team.id)}`}>
                <TeamBadge team={team} size={badgeSize} />
                <TeamName team={team} />
                {(i === 0 ? tags?.home : tags?.away) && <Tag label={(i === 0 ? tags?.home : tags?.away)!} tier={i === 0 ? tags?.homeTier : tags?.awayTier} />}
              </span>
            ))}
          </span>
          {showInputs ? (
            <span className="grid gap-1">
              {(["home", "away"] as const).map((key) => (
                <input
                  key={key}
                  type="number"
                  placeholder="–"
                  inputMode="numeric"
                  min={0}
                  max={99}
                  aria-label={t(key === "home" ? "homeGoals" : "awayGoals", { team: (key === "home" ? home : away).name })}
                  className={`${scoreBox} ${inputTone} h-7 w-9 text-sm`}
                  disabled={disabled}
                  value={draft[key]}
                  onChange={(e) => update(key, e.target.value)}
                />
              ))}
            </span>
          ) : disabled ? (
            <span className="grid w-9 gap-1 rounded-md bg-zinc-100 text-center text-sm font-bold leading-7 tabular-nums dark:bg-zinc-800" data-testid="match-score">
              <span>{shown!.home}</span>
              <span>{shown!.away}</span>
            </span>
          ) : (
            <button type="button" title={t("editResult")} onClick={() => setEditing(true)} className="grid w-9 gap-1 rounded-md bg-zinc-100 text-sm font-bold leading-7 tabular-nums dark:bg-zinc-800">
              <span>{shown!.home}</span>
              <span>{shown!.away}</span>
            </button>
          )}
        </div>
      ) : (
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        <span className={`flex min-w-0 items-center justify-end gap-2 text-right text-sm font-medium ${side(home.id)}`}>
          <TeamName team={home} />
          {tags?.home && <Tag label={tags.home} tier={tags.homeTier} />}
          <TeamBadge team={home} size={22} />
        </span>
        <span className="flex items-center gap-1">
          {showInputs ? (
            <>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={99}
                aria-label={t("homeGoals", { team: home.name })}
                className={`${scoreBox} ${inputTone}`}
                disabled={disabled}
                value={draft.home}
                onChange={(e) => update("home", e.target.value)}
              />
              <span className="text-zinc-400">–</span>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={99}
                aria-label={t("awayGoals", { team: away.name })}
                className={`${scoreBox} ${inputTone}`}
                disabled={disabled}
                value={draft.away}
                onChange={(e) => update("away", e.target.value)}
              />
            </>
          ) : disabled ? (
            // A result to look at only: not a button.
            <span className="score-shown flex h-9 items-center gap-1 rounded-md bg-zinc-100 px-3 text-base font-bold tabular-nums dark:bg-zinc-800" data-testid="match-score">
              {shown!.home} <span className="text-zinc-400">–</span> {shown!.away}
            </span>
          ) : (
            <button
              type="button"
              title={t("editResult")}
              onClick={() => setEditing(true)}
              className="score-shown flex h-9 items-center gap-1 rounded-md bg-zinc-100 px-3 text-base font-bold tabular-nums dark:bg-zinc-800"
            >
              {shown!.home} <span className="text-zinc-400">–</span> {shown!.away}
            </button>
          )}
        </span>
        <span className={`flex min-w-0 items-center gap-2 text-sm font-medium ${side(away.id)}`}>
          <TeamBadge team={away} size={22} />
          <TeamName team={away} />
          {tags?.away && <Tag label={tags.away} tier={tags.awayTier} />}
        </span>
      </div>
      )}
      </>
      )}
      {/* The game's actions: its preview page, then the dice. A full fingertip each on phones, smaller from tablets up. */}
      {(preview || (showInputs && !disabled && !inlineDice)) && (
        <div className={compact ? "flex shrink-0 items-center gap-1 max-sm:order-2 max-sm:ml-auto" : "mt-1 flex justify-end gap-2"} data-testid="match-actions">
          {preview &&
            (eagerPreview ? (
              <Link
                href={preview}
                rel={previewRel}
                // The matchday's next game: fetched in full while the button is on screen, so the page is ready when
                // it's tapped (a first visit works out the season; its "What this result means" loads after, on the page).
                prefetch
                aria-label={t("matchPreview")}
                className={compact ? "fixture-chip" : actionButton}
                data-testid="match-preview-link"
              >
                {/* A spinner from the tap until the preview shows (when it isn't prefetched yet). */}
                <LinkPendingIcon name="chart-column" />
              </Link>
            ) : (
              // The other games: fetched in full once the pointer, focus or a finger is on the button.
              <IntentLink href={preview} rel={previewRel} intentPrefetch aria-label={t("matchPreview")} className={compact ? "fixture-chip" : actionButton} data-testid="match-preview-link">
                <LinkPendingIcon name="chart-column" />
              </IntentLink>
            ))}
          {showInputs && !disabled && !inlineDice && (
            <button type="button" onClick={onSimulate} aria-label={t("simulateMatch")} className={compact ? "fixture-chip" : actionButton} data-testid="match-dice-button">
              <Icon name="dices" size={compact ? 14 : 18} />
            </button>
          )}
        </div>
      )}
    </li>
  );
}

/** On narrow boards the two teams stack, with a score beside each name. */
function CompactGame({
  badgeSize,
  editing,
  grouped,
  fixture,
  home,
  away,
  shown,
  showInputs,
  disabled,
  draft,
  tone,
  update,
  edit,
  kickOff,
  label,
}: {
  badgeSize: number;
  editing: boolean;
  grouped: boolean;
  fixture: Fixture;
  home: Team;
  away: Team;
  shown: Score | null;
  showInputs: boolean;
  disabled: boolean;
  draft: { home: string; away: string };
  tone: string;
  update: (side: "home" | "away", value: string) => void;
  edit: () => void;
  kickOff: boolean;
  label?: string;
}) {
  const t = useTranslations("Simulator");
  const box = `score-box ${tone} h-7 w-7 text-xs font-extrabold`;
  const score = shown && (
    <>
      <span>{shown.home}</span> <span className="fixture-divider text-zinc-400">:</span> <span>{shown.away}</span>
    </>
  );
  return (
    <div className="desk-game min-w-0 flex-1 max-sm:contents">
      {(kickOff || label) && (
        <div className="fixture-time mb-0.5 flex items-center gap-1.5 text-[10px] max-sm:order-1 max-sm:mb-0 max-sm:min-w-0 max-sm:flex-1 text-zinc-500 dark:text-zinc-400">
          {kickOff && <KickOff grouped={grouped} utcDate={fixture.kickoffTbd ? "" : fixture.utcDate} />}
          {label && <span className="font-semibold">{kickOff ? `· ${label}` : label}</span>}
        </div>
      )}
      {/* Phones: under the kick-off line, or (with none, as in My World) on the actions' line. */}
      <div className={`fixture-faceoff grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 text-xs ${kickOff || label ? "max-sm:order-3 max-sm:basis-full" : "max-sm:order-1 max-sm:min-w-0 max-sm:flex-1"} font-bold text-zinc-800 dark:text-zinc-100`}>
        <span className="flex min-w-0 items-center justify-end gap-1.5 text-right">
          <TeamName team={home} />
          <TeamBadge team={home} size={badgeSize} />
        </span>
        <span className="fixture-score flex items-center gap-1">
          {showInputs ? (
            (["home", "away"] as const).map((side) => (
              <Fragment key={side}>
                {side === "away" && <span className="fixture-divider text-xs font-bold text-zinc-400">:</span>}
                <input
                  type="number"
                  placeholder="–"
                  autoFocus={side === "home" && grouped && editing}
                  inputMode="numeric"
                  enterKeyHint={grouped ? "next" : undefined}
                  min={0}
                  max={99}
                  aria-label={t(side === "home" ? "homeGoals" : "awayGoals", { team: (side === "home" ? home : away).name })}
                  className={box}
                  disabled={disabled}
                  value={draft[side]}
                  onChange={(e) => update(side, e.target.value)}
                  onFocus={(e) => e.currentTarget.select()}
                />
              </Fragment>
            ))
          ) : disabled ? (
            <span className="flex h-7 items-center gap-1 rounded-lg bg-zinc-100 px-2.5 tabular-nums dark:bg-zinc-800" data-testid="match-score">
              {score}
            </span>
          ) : (
            <button type="button" title={t("editResult")} onClick={edit} className="flex h-7 items-center gap-1 rounded-lg bg-zinc-100 px-2.5 tabular-nums dark:bg-zinc-800">
              {score}
            </button>
          )}
        </span>
        <span className="flex min-w-0 items-center gap-1.5">
          <TeamBadge team={away} size={badgeSize} />
          <TeamName team={away} />
        </span>
      </div>
    </div>
  );
}

/** A small pill, e.g. a cup club's division. */
export function Tag({ label, tier }: { label: string; tier?: number | undefined }) {
  return (
    <span className="div-tag shrink-0 rounded bg-zinc-200 px-1 text-[10px] font-semibold text-zinc-600 dark:bg-zinc-700 dark:text-zinc-300" {...(tier !== undefined ? { "data-tier": Math.min(tier, 4) } : {})}>
      {label}
    </span>
  );
}

/** A play-off leg whose clubs aren't decided yet, e.g. "6th place × 3rd place". */
function PlaceholderRow({ utcDate, home, away, kickOff = true }: { utcDate: string; home: string; away: string; kickOff?: boolean }) {
  const box = "h-9 w-10 rounded-md border border-dashed border-zinc-300 dark:border-zinc-700";
  return (
    <li className="px-3 py-2.5" data-testid="playoff-placeholder">
      {kickOff && (
        <div className="mb-1 text-[11px] text-zinc-500">
          <KickOff utcDate={utcDate} />
        </div>
      )}
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-sm font-medium text-zinc-500">
        <span className="truncate text-right">{home}</span>
        <span className="flex items-center gap-1" aria-hidden>
          <span className={box} />
          <span className="text-zinc-400">–</span>
          <span className={box} />
        </span>
        <span className="truncate">{away}</span>
      </div>
    </li>
  );
}

/**
 * Kick-off in the viewer's own time zone. next-intl would otherwise use the
 * server's zone (UTC on Vercel), so the browser's zone is passed explicitly.
 * Rendered after mount so server and first client render match.
 */
function KickOff({ utcDate, grouped }: { utcDate: string; grouped?: boolean }) {
  const format = useFormatter();
  const [timeZone, setTimeZone] = useState<string | null>(null);
  useEffect(() => setTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone), []);
  if (!timeZone || Number.isNaN(Date.parse(utcDate))) return <span>&nbsp;</span>;
  return (
    <span data-testid="kickoff" data-utc={utcDate}>
      {format.dateTime(new Date(utcDate), {
        ...(!grouped ? { weekday: "short", day: "numeric", month: "short" } as const : {}),
        hour: "2-digit",
        minute: "2-digit",
        timeZone,
      })}
    </span>
  );
}
