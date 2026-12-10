"use client";

import { useTranslations } from "next-intl";
import { useMemo, useState, type ReactNode } from "react";
import { tieWinner } from "../engine/cup.ts";
import { worldSeasonLabel, type World } from "../lib/myWorld.ts";
import { cupCountry, cupWinnersKey } from "../lib/worldCountries.ts";
import {
  pastCup,
  resetCup,
  rollCupScore,
  setCupScore,
  simulateWorldCupRest,
  simulateWorldCupRound,
  type WorldCupCode,
  type WorldCupState,
} from "../lib/worldCups.ts";
import { ConfirmDialog } from "./ConfirmDialog.tsx";
import { CupRounds } from "./CupRounds.tsx";
import { CupChampion } from "./CupChampion.tsx";
import { worldCupWinners } from "../lib/worldWinners.ts";
import { Icon } from "./Icon.tsx";
import { PastWinners } from "./PastWinners.tsx";
import { useRealWinners } from "./PastWinnersProvider.tsx";
import { SeasonPicker } from "./WorldSeason.tsx";

const noop = () => {};

/** A finished season's cup, to look back at: every round with its scores, and the winner (nothing to change). */
function PastCup({ world, year, code }: { world: World; year: number; code: WorldCupCode }) {
  const t = useTranslations("World");
  const past = useMemo(() => pastCup(world, year, code), [world, year, code]);
  const [roundIndex, setRoundIndex] = useState(() => Math.max(0, (past?.rounds?.length ?? 1) - 1));
  if (!past) return null;
  return (
    <div className="min-w-0 space-y-3.5" data-testid="world-past-cup" data-cup={code}>
      {past.rounds ? (
        <CupRounds
          cup={past.cup}
          rounds={past.rounds}
          teams={past.teams}
          predictions={{}}
          divisions={past.divisions}
          onScore={noop}
          onSimulate={noop}
          roundIndex={Math.min(roundIndex, past.rounds.length - 1)}
          onSelect={setRoundIndex}
          readOnly
          kickOff={false}
          ownDraw
          page
        />
      ) : (
        <p className="lp-card p-4 text-xs text-zinc-600 dark:text-zinc-300" data-testid="world-past-no-fixtures">
          {t("pastNoFixtures")}
        </p>
      )}
      <CupChampion cup={past.cup} rounds={past.rounds ?? []} winner={past.final[0]} predictions={{}} teams={past.teams} season={worldSeasonLabel(world, year, cupCountry(code))} />
    </div>
  );
}

/**
 * One cup's season, as on the cup pages: its rounds, every score open to
 * typing in or rolling with the dice, and the same buttons (simulate the
 * round, the rest of the cup, undo, reset). The season picker beside the
 * buttons shows a finished season's cup instead, to look back at.
 */
export function WorldCup({
  world,
  state,
  year,
  onYear,
  onChange,
  canUndo,
  onUndo,
}: {
  world: World;
  state: WorldCupState;
  /** The season shown: the one in progress (world.year) or a finished one. */
  year: number;
  onYear: (year: number) => void;
  onChange: (world: World) => void;
  canUndo: boolean;
  onUndo: () => void;
}) {
  const t = useTranslations("World");
  const tc = useTranslations("Cup");
  const sim = useTranslations("Simulator");
  const [confirmReset, setConfirmReset] = useState(false);
  // The round shown: the first still open to begin with, the next one once a round is simulated.
  const [roundIndex, setRoundIndex] = useState(() => state.nextRound ?? state.rounds.length - 1);
  const { code, cup, rounds, picks } = state;
  const shown = Math.min(roundIndex, rounds.length - 1);
  const round = rounds[shown]!;
  const roundDecided = round.drawn !== "pending" && round.ties.every((tie) => tieWinner(tie, picks) !== null);
  const picked = Object.keys(picks).length > 0;
  const actionButton = "rounded-xl border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-40 max-sm:min-h-9 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700";

  const pw = useTranslations("PastWinners");
  // Past Winners instead of the rounds: this world's finished seasons of the cup, then its real history when it has
  // one (the Copa do Brasil's, issue #270), read with the leagues' when the view first opens.
  const [winners, setWinners] = useState(false);
  const real = useRealWinners(winners);
  // The toolbar card, as the league's: the season and the view (the rounds, or Past Winners), the buttons on the right.
  const toolbar = (actions?: ReactNode) => (
    <div className="lp-card flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5" data-testid="world-toolbar">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <SeasonPicker
          world={world}
          year={year}
          country={cupCountry(code)}
          onYear={(y) => {
            // A season picked: its rounds again.
            setWinners(false);
            onYear(y);
          }}
        />
        <div className="lp-seg" role="group">
          <button type="button" aria-pressed={!winners} onClick={() => setWinners(false)} className="lp-seg-btn max-sm:min-h-8" data-testid="world-table-view">
            {tc("fixtures")}
          </button>
          <button type="button" aria-pressed={winners} onClick={() => setWinners(true)} className="lp-seg-btn max-sm:min-h-8" data-testid="world-past-winners">
            {pw("title")}
          </button>
        </div>
      </div>
      {actions}
    </div>
  );
  if (winners && !real) {
    return (
      <div className="space-y-3.5">
        {toolbar()}
        <div className="flex min-w-0 items-center gap-2 text-sm text-zinc-500" data-testid="world-winners-loading">
          <Icon name="loader-circle" size={18} className="animate-spin" />
          {t("winnersLoading")}
        </div>
      </div>
    );
  }
  if (winners && real) {
    const history = real[cupWinnersKey(code)] ?? null;
    return (
      <div className="space-y-3.5">
        {toolbar()}
        <div className="min-w-0" data-testid="world-winners" data-cup={code}>
          <PastWinners key={code} rows={worldCupWinners(world, code, history)} comingSoon={!history} />
        </div>
      </div>
    );
  }
  if (year !== world.year) {
    return (
      <div className="space-y-3.5">
        {toolbar()}
        <PastCup key={`${year}-${code}`} world={world} year={year} code={code} />
      </div>
    );
  }
  return (
    <div className="space-y-3.5">
      {toolbar(
        <div className="flex flex-wrap items-center gap-1.5" data-testid="world-actions">
          <button
            type="button"
            className="rounded-xl bg-pitch-600 px-3 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-pitch-700 disabled:cursor-not-allowed disabled:opacity-40 max-sm:min-h-9"
            onClick={() => {
              onChange(simulateWorldCupRound(world, code, shown));
              // Show the next round, which has just been drawn.
              if (shown < rounds.length - 1) setRoundIndex(shown + 1);
            }}
            disabled={round.drawn === "pending" || roundDecided}
            data-testid="world-simulate-round"
          >
            {tc("simulateRound")}
          </button>
          <button
            type="button"
            className={actionButton}
            onClick={() => {
              onChange(simulateWorldCupRest(world, code));
              setRoundIndex(rounds.length - 1);
            }}
            disabled={state.done}
            data-testid="world-simulate-rest"
          >
            {tc("simulateAll")}
          </button>
          <button type="button" className={actionButton} onClick={onUndo} disabled={!canUndo} data-testid="world-undo">
            {sim("undo")}
          </button>
          <button type="button" className={actionButton} onClick={() => setConfirmReset(true)} disabled={!picked} data-testid="world-reset-cup">
            {sim("reset")}
          </button>
        </div>,
      )}
      <div className="min-w-0 space-y-3.5" data-testid="world-cup" data-cup={code}>
        <CupRounds
          cup={cup}
          rounds={rounds}
          teams={state.teams}
          predictions={picks}
          divisions={state.divisions}
          onScore={(fixture, score) => onChange(setCupScore(world, code, fixture, score))}
          onSimulate={(fixture) => onChange(rollCupScore(world, code, fixture))}
          roundIndex={shown}
          onSelect={setRoundIndex}
          kickOff={false}
          ownDraw
          page
        />
        <CupChampion cup={cup} rounds={rounds} winner={state.winner} predictions={picks} teams={state.teams} season={worldSeasonLabel(world, world.year, cupCountry(code))} />
      </div>
      <ConfirmDialog
        open={confirmReset}
        danger
        title={t("resetCupTitle")}
        message={t(state.season.real ? "resetConfirmFirst" : "resetConfirm", { in: t(`cups.${code}.in`) })}
        confirmLabel={t("resetCupAction")}
        cancelLabel={sim("cancel")}
        onCancel={() => setConfirmReset(false)}
        onConfirm={() => {
          onChange(resetCup(world, code));
          setConfirmReset(false);
        }}
      />
    </div>
  );
}
