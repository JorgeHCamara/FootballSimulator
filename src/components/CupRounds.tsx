"use client";

import { useFormatter, useTranslations } from "next-intl";
import { undrawnRound, type ClientCup, type FixedSide } from "../config/cups.ts";
import type { CompetitionCode } from "../config/leagues.ts";
import { LEAGUES } from "../config/leagues.ts";
import { bracketBase, bracketLines, bracketSides, levelTieRule, needsShootout, tieAggregate, tieWinner, type CupRound, type CupTie } from "../engine/cup.ts";
import { useEffect, useRef, useState } from "react";
import type { Fixture, ResultMap, Score, Team, TeamId } from "../engine/types.ts";
import { CupBracket } from "./CupBracket.tsx";
import { MatchRow } from "./FixtureList.tsx";
import { Icon } from "./Icon.tsx";

export interface CupViewProps {
  cup: ClientCup;
  rounds: CupRound[];
  teams: Map<TeamId, Team>;
  predictions: ResultMap;
  divisions: Record<TeamId, CompetitionCode>;
  onScore: (fixture: Fixture, score: Score | null) => void;
  onSimulate: (fixture: Fixture) => void;
  /** Results to look at only (a finished My World season): no score boxes or dice, nothing to change. */
  readOnly?: boolean;
  /** Each game's kick-off date (off for My World, whose calendar has no real dates). */
  kickOff?: boolean;
  /** The draws are the competition's own (My World): a drawn round is as good as a real one, with no "simulated draw" status or note. */
  ownDraw?: boolean;
  stacked?: boolean;
  page?: boolean;
}

/**
 * Short division label for a cup club: PL, CH, L1, L2 or NL (non-league) in
 * the FA Cup, A, B or C in the Copa do Brasil (clubs outside them get no tag).
 * Every division code a cup club can have needs its `Cup.division` message,
 * or next-intl shows the raw key.
 */
export function useDivisionTag(divisions: Record<TeamId, CompetitionCode>, cup: ClientCup) {
  const t = useTranslations("Cup");
  return (id: TeamId): string | undefined => {
    if (cup.noDivisionTags) return undefined;
    const code = divisions[id];
    if (code) return t(`division.${code}`);
    return cup.tagOutsiders ? t("division.nonLeague") : undefined;
  };
}

/** A cup club's tier for its tag's colour: its league's place among the cup's feeder leagues (0 the top flight), or the outsiders' tier. */
export function divisionTier(cup: ClientCup, divisions: Record<TeamId, CompetitionCode>, id: TeamId): number {
  const tier = cup.feederLeagues.indexOf(divisions[id] as never);
  return tier >= 0 ? tier : cup.outsiderTier;
}

/** One tie as a card: its game (or both legs), the aggregate, the shoot-out when level, the winner in bold. */
export function TieCard({ cup, tie, teams, predictions, divisions, onScore, onSimulate, compact = false, readOnly = false, kickOff = true, stacked = false, page = false }: Omit<CupViewProps, "rounds"> & { tie: CupTie; compact?: boolean }) {
  const t = useTranslations("Cup");
  const tag = useDivisionTag(divisions, cup);
  const winner = tieWinner(tie, predictions);
  // Only a level tie has a shoot-out (a score left from an earlier draw is cleared by CupSimulator).
  const pens = needsShootout(tie, predictions);
  const twoLegs = tie.legs.length === 2;
  const total = twoLegs ? tieAggregate(tie, predictions) : null;
  const home = teams.get(tie.homeId);
  const away = teams.get(tie.awayId);
  if (!home || !away) return null;
  // A cup's page colours each tag by the club's tier (Jorge's mockup).
  const tierOf = (id: TeamId) => (page ? divisionTier(cup, divisions, id) : undefined);
  const tagsFor = (leg: Fixture) => {
    if (compact) return {};
    const homeTag = tag(leg.homeId);
    const awayTag = tag(leg.awayId);
    const homeTier = tierOf(leg.homeId);
    const awayTier = tierOf(leg.awayId);
    return homeTag || awayTag
      ? {
          tags: {
            ...(homeTag ? { home: homeTag, ...(homeTier !== undefined ? { homeTier } : {}) } : {}),
            ...(awayTag ? { away: awayTag, ...(awayTier !== undefined ? { awayTier } : {}) } : {}),
          },
        }
      : {};
  };
  // A fixed tie's name (the Intercontinental Cup's "Derby of the Americas").
  const tieName = cup.rounds[tie.round]?.fixedTies?.[tie.index]?.name;
  return (
    <ul
      className={`flex h-full flex-col rounded-xl border bg-white dark:bg-zinc-900 ${winner !== null ? (page ? "border-emerald-200 dark:border-emerald-900/70" : "border-pitch-300 dark:border-pitch-900") : "border-zinc-200 dark:border-zinc-800"} ${compact ? "text-sm" : ""} ${page ? "cup-tie shadow-sm hover:border-zinc-300 dark:hover:border-zinc-700" : ""}`}
      data-testid="cup-tie"
      data-round={tie.round}
      data-home={tie.homeId}
      data-away={tie.awayId}
      data-winner={winner ?? ""}
      data-legs={tie.legs.length}
      data-card={page ? (compact ? "bracket" : "faceoff") : undefined}
    >
      {tieName && (
        <li className="px-3 pt-2 text-[11px] font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-300" data-testid="tie-name">
          {t(`tieName.${tieName}`)}
        </li>
      )}
      {tie.legs.map((leg, n) => (
        <MatchRow
          key={leg.id}
          fixture={leg}
          badgeSize={page ? (compact ? 24 : 40) : 20}
          home={teams.get(leg.homeId) ?? home}
          away={teams.get(leg.awayId) ?? away}
          prediction={predictions[leg.id]}
          {...tagsFor(leg)}
          {...(twoLegs ? { label: t(n === 0 ? "firstLeg" : "secondLeg") } : {})}
          winner={winner}
          joinsNext={n === tie.legs.length - 1 ? pens || total !== null : true}
          inlineDice={!readOnly}
          disabled={readOnly}
          kickOff={kickOff}
          stacked={stacked}
          onScore={(score) => onScore(leg, score)}
          onSimulate={() => onSimulate(leg)}
        />
      ))}
      {total && (
        <li className="px-3 pb-1 text-center text-xs text-zinc-600 dark:text-zinc-300" data-testid="cup-aggregate">
          {t("aggregate", { home: home.shortName, away: away.shortName, hg: total.home, ag: total.away })}
        </li>
      )}
      {pens && (
        <ShootoutLine
          fixture={tie.shootout}
          homeName={teams.get(tie.shootout.homeId)?.name ?? home.name}
          awayName={teams.get(tie.shootout.awayId)?.name ?? away.name}
          prediction={predictions[tie.shootout.id]}
          readOnly={readOnly}
          stacked={stacked}
          onScore={(score) => onScore(tie.shootout, score)}
          onSimulate={() => onSimulate(tie.shootout)}
        />
      )}
    </ul>
  );
}

/**
 * A level game's penalty shoot-out, as one compact line under the score
 * (small boxes aligned with the score above) so a card with penalties is
 * only slightly taller than its neighbours.
 */
function ShootoutLine({ fixture, homeName, awayName, prediction, readOnly = false, stacked = false, onScore, onSimulate }: { fixture: Fixture; homeName: string; awayName: string; prediction: Score | undefined; readOnly?: boolean; stacked?: boolean; onScore: (score: Score | null) => void; onSimulate: () => void }) {
  const t = useTranslations("Simulator");
  const shown = prediction ?? fixture.result ?? null;
  const locked = readOnly || (fixture.result !== null && prediction === undefined);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({ home: shown ? String(shown.home) : "", away: shown ? String(shown.away) : "" });
  useEffect(() => {
    setDraft({ home: shown ? String(shown.home) : "", away: shown ? String(shown.away) : "" });
  }, [shown?.home, shown?.away]); // eslint-disable-line react-hooks/exhaustive-deps
  const update = (side: "home" | "away", value: string) => {
    const next = { ...draft, [side]: value.replace(/\D/g, "").slice(0, 2) };
    setDraft(next);
    const ok = (x: string) => /^\d{1,2}$/.test(x);
    if (ok(next.home) && ok(next.away)) onScore({ home: Number(next.home), away: Number(next.away) });
    else if (next.home === "" && next.away === "" && prediction) onScore(null);
  };
  const box = `h-7 w-8 rounded-md border text-center text-sm font-bold tabular-nums outline-none focus:border-pitch-500 focus:ring-2 focus:ring-pitch-500/30 ${
    prediction ? "border-pitch-500/60 bg-pitch-50 dark:bg-pitch-900/40" : "border-zinc-300 bg-white dark:border-zinc-700 dark:bg-zinc-950"
  }`;
  return (
    // A stacked card: the label on the left, the boxes on the right under the scores.
    <li className={`grid items-center gap-2 px-3 pb-2.5 ${stacked ? "grid-cols-[minmax(0,1fr)_auto_auto]" : "grid-cols-[1fr_auto_1fr]"}`} data-testid="shootout-line" data-fixture={fixture.id}>
      <span className={`${stacked ? "" : "text-right "}text-[11px] font-semibold uppercase tracking-wide text-zinc-500`}>{t("penalties")}</span>
      <span className="flex items-center gap-1">
        {readOnly ? (
          <span className="flex h-7 items-center gap-1 rounded-md bg-zinc-100 px-2.5 text-sm font-bold tabular-nums dark:bg-zinc-800">
            {shown?.home ?? "–"} <span className="text-zinc-400">–</span> {shown?.away ?? "–"}
          </span>
        ) : locked && !editing ? (
          <button type="button" title={t("editResult")} onClick={() => setEditing(true)} className="flex h-7 items-center gap-1 rounded-md bg-zinc-100 px-2.5 text-sm font-bold tabular-nums dark:bg-zinc-800">
            {shown!.home} <span className="text-zinc-400">–</span> {shown!.away}
          </button>
        ) : (
          <>
            <input type="number" inputMode="numeric" min={0} max={99} aria-label={`${t("penalties")} · ${homeName}`} className={box} value={draft.home} onChange={(e) => update("home", e.target.value)} />
            <span className="text-zinc-400">–</span>
            <input type="number" inputMode="numeric" min={0} max={99} aria-label={`${t("penalties")} · ${awayName}`} className={box} value={draft.away} onChange={(e) => update("away", e.target.value)} />
          </>
        )}
      </span>
      <span>
        {!(locked && !editing) && (
          <button type="button" onClick={onSimulate} aria-label={t("simulateMatch")} className="rounded-md p-1 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800 dark:hover:bg-zinc-800 dark:hover:text-zinc-100">
            <Icon name="dices" size={16} />
          </button>
        )}
      </span>
    </li>
  );
}

interface RoundsProps extends CupViewProps {
  roundIndex: number;
  onSelect: (index: number) => void;
}

/** A club's name for the search: lower case, without accents ("Atlético" matches "atletico"). */
const fold = (text: string) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/** Round bar (First Round … Final) and the selected round: a card grid, or the bracket from the quarter-finals. */
export function CupRounds(props: RoundsProps) {
  const { cup, rounds, roundIndex, onSelect, predictions, kickOff = true, ownDraw = false, page = false } = props;
  const t = useTranslations("Cup");
  const [undecidedOnly, setUndecidedOnly] = useState(false);
  const [query, setQuery] = useState("");
  useEffect(() => {
    setQuery("");
    setUndecidedOnly(false);
  }, [roundIndex]);
  const format = useFormatter();
  const round = rounds[roundIndex]!;
  // The closing rounds (quarter-finals on), not an early round that happens to be small (Coppa Italia's preliminary round).
  const bracketFrom = rounds.findIndex((_, i) => rounds.slice(i).every((r) => r.config.ties <= 4));
  const decided = (r: CupRound) => r.ties.filter((tie) => tieWinner(tie, predictions) !== null).length;
  // A drawn round's ties (a first round can be a tie or two short of its size: see roundTies).
  const size = (r: CupRound) => (r.drawn === "pending" ? r.config.ties : r.ties.length);

  const status = (r: CupRound) => {
    if (r.drawn === "pending") return t(undrawnRound(r.config) ? "bracketStatus" : "drawPending");
    const done = decided(r);
    if (done === size(r)) return t("roundComplete");
    return r.drawn === "simulated" && !ownDraw ? t("simulatedDraw") : `${done}/${size(r)}`;
  };
  const when = (r: CupRound) => {
    if (!kickOff) return "";
    const date = r.ties[0]?.game.utcDate;
    return date && !Number.isNaN(Date.parse(date)) ? format.dateTime(new Date(date), { day: "numeric", month: "short" }) : "";
  };

  const bracket = bracketFrom >= 0 && roundIndex >= bracketFrom;
  const grid = !bracket && !(round.drawn === "pending" && round.ties.length === 0);
  const search = fold(query.trim());
  const named = (id: TeamId) => {
    const team = props.teams.get(id);
    return team ? fold(`${team.name} ${team.shortName}`).includes(search) : false;
  };
  const shownTies = page
    ? round.ties.filter((tie) => (!undecidedOnly || tieWinner(tie, predictions) === null) && (!search || named(tie.homeId) || named(tie.awayId)))
    : round.ties;

  // Keep neighbouring winners together in fixed draws, even when some
  // games have official scores. Always derive the lines before filtering.
  const base = bracketBase(cup);
  if (page && grid && base >= 0 && roundIndex >= base && rounds[base]) {
    const lines = bracketLines(cup, rounds[base].ties);
    const line = (tie: CupTie) => lines.get(tie.homeId) ?? lines.get(tie.awayId) ?? Infinity;
    shownTies.sort((a, b) => line(a) - line(b));
  } else if (page && grid && round.ties.length > 4) {
    // In open draws keep playable ties first, independent of the user's edits.
    const played = (tie: CupTie) => Number(tieWinner(tie, {}) !== null);
    shownTies.sort((a, b) => played(a) - played(b));
  }
  const rail = useRef<HTMLDivElement>(null);
  const done = decided(round);
  const total = size(round);
  const stageLabel = t(`round.${round.config.key}`);
  const nextIndex = rounds.findIndex((r) => r.drawn === "pending" || decided(r) !== size(r));
  const onStageKey = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const keys: Record<string, number> = {
      ArrowLeft: (roundIndex + rounds.length - 1) % rounds.length,
      ArrowRight: (roundIndex + 1) % rounds.length,
      Home: 0,
      End: rounds.length - 1,
    };
    const index = keys[event.key];
    if (index === undefined) return;
    event.preventDefault();
    rail.current?.querySelectorAll<HTMLButtonElement>("[role=tab]")[index]?.focus({ preventScroll: true });
    onSelect(index);
  };
  useEffect(() => {
    const list = rail.current;
    const current = list?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!list || !current) return;
    list.scrollLeft = current.offsetLeft - (list.clientWidth - current.offsetWidth) / 2;

  }, [roundIndex]);
  return (
    <div className={page ? "cup-stage" : "space-y-3"} data-bracket={bracket}>
      {page ? (
        <div className="cup-path" data-testid="round-bar">
          <div ref={rail} className="cup-route" role="tablist" aria-label={t("rounds")} onKeyDown={onStageKey}>
            {rounds.map((r, i) => {
              const active = i === roundIndex;
              const complete = r.drawn !== "pending" && decided(r) === size(r);
              return (
                <button
                  key={r.config.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onSelect(i)}
                  className="round-step"
                  id={`stage-${r.config.key}`}
                  aria-controls="cup-stage-matches"
                  tabIndex={active ? 0 : -1}
                  data-open={i === nextIndex}
                  data-complete={complete}
                >
                  <span className="cup-node" aria-hidden="true">
                    {complete ? <Icon name="check" size={16} strokeWidth={3} /> : i === rounds.length - 1 ? <Icon name="trophy" size={16} /> : null}
                  </span>
                  <span className="cup-stage-name">
                    <strong>{t(`round.${r.config.key}`)}</strong>
                    <small>{[when(r), status(r)].filter(Boolean).join(" · ")}</small>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
      <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0" data-testid="round-bar">
        <div className="flex min-w-max gap-1 rounded-lg bg-zinc-200/70 p-1 dark:bg-zinc-800" role="tablist">
          {rounds.map((r, i) => {
            const active = i === roundIndex;
            const complete = r.drawn !== "pending" && decided(r) === size(r);
            return (
              <button
                key={r.config.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onSelect(i)}
                className={`flex min-w-[6.5rem] flex-col items-start rounded-md px-3 py-1.5 text-left ${active ? "bg-white shadow-sm dark:bg-zinc-700" : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100"}`}
              >
                <span className="text-sm font-semibold">
                  {t(`round.${r.config.key}`)}
                  {complete && <Icon name="check" size={14} strokeWidth={3} className="ml-1 inline-block align-[-2px] text-pitch-600 dark:text-pitch-100" />}
                </span>
                <span className="text-[11px] text-zinc-600 dark:text-zinc-400">{[when(r), status(r)].filter(Boolean).join(" · ")}</span>
              </button>
            );
          })}
        </div>
      </div>
      )}

      <div
        className={page ? "cup-games" : "space-y-3"}
        {...(page && { role: "tabpanel", id: "cup-stage-matches", "aria-labelledby": `stage-${round.config.key}` })}
      >
        {page && !bracket && (
          <div className="cup-round-head">
            <div className="cup-progress">
              <h2>{stageLabel}</h2>
              <span data-testid="ties-decided" aria-live="polite">
                {round.drawn === "pending" ? status(round) : t("tiesDecided", { done, total })}
              </span>
              <progress aria-label={stageLabel} max={total || 1} value={done} />
            </div>
            {grid && round.ties.length > 1 && (
              <div className="cup-filter" data-testid="tie-filter">
                <div className="lp-seg" role="group" aria-label={t("filterTies")}>
                  <button type="button" aria-pressed={!undecidedOnly} className="lp-seg-btn" onClick={() => setUndecidedOnly(false)}>
                    {t("filterAll")}
                  </button>
                  <button type="button" aria-pressed={undecidedOnly} className="lp-seg-btn" onClick={() => setUndecidedOnly(true)}>
                    {t("filterUndecided")}
                  </button>
                </div>
                <label className="relative">
                  <Icon name="search" size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400" />
                  <input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={t("searchClub")}
                    aria-label={t("searchClub")}
                    className="lp-input w-full pl-8"
                    data-testid="tie-search"
                  />
                </label>
              </div>
            )}
          </div>
        )}

        {round.config.venue && <p className="text-xs text-zinc-500">{page && <Icon name="map-pin" size={15} />}{t("atVenue", { venue: round.config.venue })}</p>}
        {levelTieRule(round.config) && (
          <p className="text-xs text-zinc-500" data-testid="level-rule">
            {page && <Icon name="info" size={15} />}
            {t(levelTieRule(round.config) === "penalties" ? (round.config.legs === 2 ? "levelPenaltiesTwoLegs" : "levelPenalties") : "levelExtraTime")}
          </p>
        )}
        {round.drawn === "simulated" && !ownDraw && round.ties.length > 0 && (
          <p className="rounded-lg bg-sky-50 px-3 py-2 text-xs text-sky-900 dark:bg-sky-900/30 dark:text-sky-100" data-testid="simulated-draw-note">
            {page && <Icon name="shuffle" size={15} />}
            {t("simulatedDrawNote")}
          </p>
        )}

        {bracket ? (
          <CupBracket {...props} rounds={rounds.slice(bracketFrom)} fullRounds={rounds} highlight={roundIndex - bracketFrom} />
        ) : round.drawn === "pending" && round.ties.length === 0 ? (
          <PendingRound cup={cup} round={round} rounds={rounds} predictions={predictions} teams={props.teams} />
        ) : (
          <div className="space-y-3" key={round.config.key}>
            {/* Equal rows: every card in the round is as tall as the tallest (e.g. one with penalties). My World: two a row at most;
                a cup's page: as many faceoffs as fit, with each card the same height on tablets and larger. */}
            <div className={page ? "cup-faceoffs" : "grid auto-rows-fr gap-3 lg:grid-cols-2"} data-testid="round-grid">
              {shownTies.map((tie) => (
                <TieCard key={tie.game.id} tie={tie} {...props} page={page} />
              ))}
            </div>
            {shownTies.length === 0 && round.ties.length > 0 && (
              <p className="rounded-xl border border-dashed border-zinc-300 px-4 py-6 text-center text-sm text-zinc-500 dark:border-zinc-700" data-testid="no-ties-match">
                {t("noTiesMatch")}
              </p>
            )}
            {round.byes && round.byes.length > 0 && (
              // A short first round's winners don't fill this draw: these clubs go through without a game until the real draw comes.
              <p className="rounded-lg border border-dashed border-zinc-300 px-3 py-2 text-sm text-zinc-600 dark:border-zinc-700 dark:text-zinc-300" data-testid="cup-byes">
                {t("byes", { clubs: round.byes.map((id) => props.teams.get(id)?.name ?? "?").join(", "), count: round.byes.length })}
              </p>
            )}
            {round.drawn === "pending" && <PendingRound cup={cup} round={round} rounds={rounds} predictions={predictions} teams={props.teams} />}
          </div>
        )}
      </div>
    </div>
  );
}

/** A round whose draw hasn't been made: who it waits for and how many clubs go in the hat. */
export function PendingRound({ cup, round, rounds, predictions, teams }: { cup: ClientCup; round: CupRound; rounds: CupRound[]; predictions: ResultMap; teams: Map<TeamId, Team> }) {
  const t = useTranslations("Cup");
  const previous = rounds[round.index - 1];
  const fixed = round.config.fixedTies;
  if (fixed) {
    // Fixed ties (the Intercontinental Cup): each tie still to be made, its sides a club or a winner still to come.
    const name = (id: TeamId) => teams.get(id)?.shortName ?? teams.get(id)?.name ?? "?";
    const winners = new Map((previous?.ties ?? []).map((tie) => [tie.index, tieWinner(tie, predictions)] as const));
    const side = (s: FixedSide): string => {
      if ("club" in s) return name(s.club);
      const winner = winners.get(s.winnerOf);
      if (winner !== undefined && winner !== null) return name(winner);
      const named = previous?.config.fixedTies?.[s.winnerOf]?.name;
      return named
        ? t("fixedWinnerOf", { tie: t(`tieName.${named}`) })
        : t("bracketWinnerOf", { round: t(`roundShort.${previous!.config.key}`), n: s.winnerOf + 1 });
    };
    const made = new Set(round.ties.map((tie) => tie.index));
    return (
      <div className="rounded-xl border border-dashed border-zinc-300 px-4 py-6 text-sm text-zinc-500 dark:border-zinc-700" data-testid="pending-round">
        <p className="text-center font-semibold text-zinc-700 dark:text-zinc-300">{t("fixedTiesAfter")}</p>
        <ul className="mt-3 space-y-2" data-testid="bracket-pairings">
          {fixed.map((tie, i) =>
            made.has(i) ? null : (
              <li key={i} className="rounded-lg bg-zinc-100 px-3 py-2 text-center text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200" data-testid="fixed-pairing">
                {tie.name && <span className="block text-[11px] font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-300">{t(`tieName.${tie.name}`)}</span>}
                {side(tie.home)} <span className="text-zinc-500 dark:text-zinc-400">{t("versus")}</span> {side(tie.away)}
              </li>
            ),
          )}
        </ul>
      </div>
    );
  }
  // Fixed bracket (Coppa Italia): the pairings are already known, only the clubs aren't.
  const sides = previous ? bracketSides(cup, rounds, round.index, predictions) : null;
  if (sides && previous) {
    const name = (id: TeamId) => teams.get(id)?.shortName ?? teams.get(id)?.name ?? "?";
    // Up to four clubs per side by name; more (a final far ahead) reads as "winner of semi-final 1".
    const side = (ids: TeamId[], i: number) => (ids.length <= 4 ? ids.map(name).join(" / ") : t("bracketWinnerOf", { round: t(`roundShort.${previous.config.key}`), n: i + 1 }));
    return (
      <div className="rounded-xl border border-dashed border-zinc-300 px-4 py-6 text-sm text-zinc-500 dark:border-zinc-700" data-testid="pending-round">
        <p className="text-center font-semibold text-zinc-700 dark:text-zinc-300">{t("bracketAfter")}</p>
        <ul className="mt-3 space-y-2" data-testid="bracket-pairings">
          {sides.map(([a, b], i) => (
            <li key={i} className="rounded-lg bg-zinc-100 px-3 py-2 text-center text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
              {side(a, 2 * i)} <span className="text-zinc-400">{t("versus")}</span> {side(b, 2 * i + 1)}
            </li>
          ))}
        </ul>
      </div>
    );
  }
  const entrants = cup.rounds[round.index]!.entrantsFrom;
  const count = round.config.ties * 2;
  // The previous round is decided but its draw can't be made here: clubs
  // entering this round are only named by the real draw.
  const waiting = previous && previous.drawn !== "pending" && previous.ties.length > 0 && previous.ties.every((tie) => tieWinner(tie, predictions) !== null);
  const leagues = (entrants ?? []).map((code) => LEAGUES.find((l) => l.code === code)?.name ?? code).join(" + ");
  return (
    <div className="rounded-xl border border-dashed border-zinc-300 px-4 py-8 text-center text-sm text-zinc-500 dark:border-zinc-700" data-testid="pending-round">
      <p className="font-semibold text-zinc-700 dark:text-zinc-300">
        {round.config.ties === 1 && previous
          ? t("finalAfter", { round: t(`round.${previous.config.key}`) })
          : waiting
            ? t("waitingRealDraw")
            : previous
              ? t("drawAfter", { round: t(`round.${previous.config.key}`) })
              : t("drawPending")}
      </p>
      {round.config.ties > 1 && (
        <p className="mt-1">
          {entrants ? t("drawClubsEntering", { count, entering: leagues ? t("entrantsFrom", { leagues }) : "" }) : t("drawClubs", { count })}
        </p>
      )}
    </div>
  );
}
