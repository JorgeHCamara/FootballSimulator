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
import { WorldToolbar } from "./WorldSeason.tsx";

const noop = () => {};

/** A finished season's cup, to look back at: every round with its scores, and the winner (nothing to change). */
function PastCup({ world, year, code }: { world: World; year: number; code: WorldCupCode }) {
  const t = useTranslations("World");
  const past = useMemo(() => pastCup(world, year, code), [world, year, code]);
  const [roundIndex, setRoundIndex] = useState(() => Math.max(0, (past?.rounds?.length ?? 1) - 1));
  if (!past) return null;
  return (
    <div className="world-cup-stage" data-testid="world-past-cup" data-cup={code}>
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
          stacked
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

  // Past Winners instead of the rounds: this world's finished seasons of the cup, then its real history when it has
  // one (the Copa do Brasil's, issue #270), read with the leagues' when the view first opens.
  const [winners, setWinners] = useState(false);
  const real = useRealWinners(winners);
  const toolbar = (actions?: ReactNode) => (
    <WorldToolbar
      world={world}
      year={year}
      country={cupCountry(code)}
      onYear={onYear}
      winners={winners}
      onWinners={setWinners}
      label={tc("fixtures")}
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
    const history = real[cupWinnersKey(code)] ?? null;
    return (
      <div className="world-competition">
        {toolbar()}
        <div className="league-desk" id="view-winners" data-testid="world-winners" data-cup={code}>
          <PastWinners key={code} rows={worldCupWinners(world, code, history)} comingSoon={!history} />
        </div>
      </div>
    );
  }
  if (year !== world.year) {
    return (
      <div className="world-competition">
        {toolbar()}
        <PastCup key={`${year}-${code}`} world={world} year={year} code={code} />
      </div>
    );
  }
  return (
    <div className="world-competition">
      {toolbar(
        <div className="world-actions" data-testid="world-actions">
          <button
            type="button"
            className="sim-btn sim-btn-primary"
            onClick={() => {
              onChange(simulateWorldCupRound(world, code, shown));
              // Show the next round, which has just been drawn.
              if (shown < rounds.length - 1) setRoundIndex(shown + 1);
            }}
            disabled={round.drawn === "pending" || roundDecided}
            data-testid="world-simulate-round"
          >
            <Icon name="dices" size={16} /> {tc("simulateRound")}
          </button>
          <button
            type="button"
            className="sim-btn"
            onClick={() => {
              onChange(simulateWorldCupRest(world, code));
              setRoundIndex(rounds.length - 1);
            }}
            disabled={state.done}
            data-testid="world-simulate-rest"
          >
            <Icon name="fast-forward" size={16} /> {tc("simulateAll")}
          </button>
          <button type="button" className="sim-btn" onClick={onUndo} disabled={!canUndo} data-testid="world-undo">
            <Icon name="undo-2" size={16} /> <span className="max-lg:sr-only">{sim("undo")}</span>
          </button>
          <button type="button" className="sim-btn" onClick={() => setConfirmReset(true)} disabled={!picked} data-testid="world-reset-cup">
            <Icon name="rotate-ccw" size={16} /> <span className="max-lg:sr-only">{sim("reset")}</span>
          </button>
        </div>,
      )}
      <div className="world-cup-stage" data-testid="world-cup" data-cup={code}>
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
          stacked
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
