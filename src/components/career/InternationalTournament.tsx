"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties } from "react";
import { PROFILE, PROFILES } from "../../lib/career/constants.ts";
import type { CareerSetup } from "../../lib/career/game.ts";
import { nations } from "../../lib/career/national.ts";
import { nationalCodes, type TournamentStage as Stage } from "../../lib/career/tournaments.ts";
import { Icon } from "../Icon.tsx";
import { Honour } from "./Honour.tsx";
import styles from "./InternationalTournament.module.css";

type Props = {
  setup: CareerSetup;
  stage: Stage;
  sprite: string;
  onNext: VoidFunction;
  onSkip: VoidFunction;
  onContinue: VoidFunction;
};

const countries = new Map(Object.entries(nationalCodes).map(([name, code]) => [code, name]));

// Reuse flags from the site header for every selectable country. Other
// qualifiers live in a separate sprite loaded only during tournaments.
function Flag({ code, sprite }: { code: string; sprite: string }) {
  const id = code === "EN" ? "gb-eng" : code === "SC" ? "gb-sct" : code.toLowerCase();
  const href = countries.has(code) ? `${sprite}#${id}` : `/tournament-flags.svg#${code}`;
  return <svg className={styles.flag} viewBox="0 0 30 20" aria-hidden="true">
    <use href={href} width={30} height={20} />
  </svg>;
}

export function useNationalName() {
  const locale = useLocale();
  const names = useMemo(() => new Intl.DisplayNames([locale], { type: "region" }), [locale]);
  const country = useTranslations("Countries");
  const t = useTranslations("Career.tournamentPlay");
  return (code: string) => {
    const name = countries.get(code);
    if (name) return country(name);
    if (code === "WA") return t("wales");
    return names.of(code) ?? code;
  };
}

function useStageName(group: string) {
  const t = useTranslations("Career");
  return (round: number) => round === 0 ? t("tournamentPlay.group", { letter: group }) :
    round === 2 ? t("cupFinal") : t(`tournamentPlay.round${round}`);
}

function TournamentTable({ stage, sprite }: Pick<Props, "stage" | "sprite">) {
  const t = useTranslations("Career");
  const country = useNationalName();
  const stageName = useStageName(stage.group);
  const rounds = [...new Set(stage.bracket.map(tie => tie.round))];
  const [view, setView] = useState(rounds.at(-1) ?? 0);
  const ties = stage.bracket.filter(tie => tie.round === view);
  // Put the player's tie in view even in the 32-team opening round.
  const own = (tie: typeof ties[number]) => tie.home === stage.team || tie.away === stage.team;
  ties.sort((a, b) => Number(own(b)) - Number(own(a)));
  return (
    <div>
      <div className={styles.sectionHead}>
        <h3>{view ? t("tournamentPlay.bracket") : stageName(0)}</h3>
        {rounds.length > 0 && <select aria-label={t("tournamentPlay.stage")} value={view}
          onChange={e => setView(Number(e.target.value))}>
          {[0, ...rounds].map(round => <option key={round} value={round}>{stageName(round)}</option>)}
        </select>}
      </div>
      {!view ? (
        <table className={styles.table} aria-label={stageName(0)}>
          <thead>
            <tr>
              <th scope="col">{t("tournamentPlay.squad")}</th>
              {(["p", "gf", "ga", "gd", "pts"] as const).map(k => <th key={k} scope="col">{t(`table.${k}`)}</th>)}
            </tr>
          </thead>
          <tbody>
            {stage.table.map((row, index) => (
              <tr key={row.code} data-own={row.code === stage.team}>
                <th scope="row"><span className={styles.team}>
                  <small>{index + 1}</small><Flag sprite={sprite} code={row.code} />{country(row.code)}
                </span></th>
                <td>{row.played}</td><td>{row.goals}</td><td>{row.goals - row.gd}</td>
                <td>{row.gd > 0 ? "+" : ""}{row.gd}</td><td>{row.pts}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <ul key={view} className={styles.ties} tabIndex={ties.length > 4 ? 0 : undefined} aria-label={stageName(view)}>
          {ties.map(tie => (
            <li key={tie.home} data-own={own(tie)}>
              <span data-winner={tie.winner === tie.home}>{country(tie.home)}<Flag code={tie.home} sprite={sprite} /></span>
              <strong>{tie.x === undefined ? t("tournamentPlay.vs") : `${tie.x} – ${tie.y}`}
                {tie.winner && tie.x === tie.y && <small>{t("pens")}
                  <span className="sr-only">{t("tournamentPlay.winner")} · {country(tie.winner)}</span>
                </small>}
              </strong>
              <span data-winner={tie.winner === tie.away}><Flag code={tie.away} sprite={sprite} />{country(tie.away)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function FixtureResult({ game }: { game: Stage["record"]["games"][number] }) {
  const t = useTranslations("Career");
  const { gf, ga, pens } = game;
  const result = pens !== undefined ? (pens ? "w" : "l") : gf === ga ? "d" : gf > ga ? "w" : "l";
  return (
    <strong>
      {pens !== undefined && <small>{t("pens")}</small>}
      {gf} – {ga}
      <b data-result={result === "w" ? 1 : result === "l" ? -1 : 0}>{t(`table.${result}`)}</b>
    </strong>
  );
}

export function InternationalTournament({ setup, stage, sprite, onNext, onSkip, onContinue }: Props) {
  const t = useTranslations("Career");
  const country = useNationalName();
  const stageName = useStageName(stage.group);
  const { team, fixtures, record, done } = stage;
  const played = record.games.length;
  const next = fixtures[played];
  const game = fixtures[Math.max(0, played - 1)]!;
  const player = game.player;
  const label = (round: number, day: number) => round ? stageName(round) : `${t("matchday")} ${day}`;
  const sheet = PROFILES[PROFILE[setup.position]].cleanSheets;
  const panel = useRef<HTMLElement>(null);
  const id = useId();
  const outcome = record.won ? t("tournamentPlay.champions") :
    game.round === 2 ? t("runnerUp") : t("tournamentPlay.eliminated");
  const title = `${t(`tournaments.${record.cup}`)} ${record.year}`;
  const kit = nations[setup.country]!;
  const colors = { "--kit": kit.primary, "--trim": kit.accent } as CSSProperties;

  useEffect(() => {
    panel.current?.focus({ preventScroll: true });
    panel.current?.scrollIntoView({ block: "start" });
  }, [played, done]);

  return (
    <section ref={panel} tabIndex={-1} aria-labelledby={id} className={styles.panel} style={colors}
      data-testid="career-tournament" data-played={played} data-done={done} data-national-code={team} data-won={record.won}>
      <div className={styles.main}>
        <header className={styles.header}>
          <Honour kind={record.cup} />
          <div><small>{t("nationalTeam")}</small><h2 id={id}>{title}</h2></div>
        </header>
        <div aria-live="polite" aria-atomic="true">
          <div className={styles.match} key={played}>
            {done && <strong className={styles.outcome}>{outcome}</strong>}
            <p className={styles.round}>{game.round ? stageName(game.round) :
              `${stageName(0)} · ${label(0, played || 1)}`}</p>
            <div className={styles.board}>
              <div><Flag code={team} sprite={sprite} />{country(team)}</div>
              <strong>{played ? `${game.gf} – ${game.ga}` : t("tournamentPlay.vs")}</strong>
              <div><Flag code={game.opponent} sprite={sprite} />{country(game.opponent)}</div>
            </div>
            {game.pens !== undefined && <b className={styles.pens}>{t(game.pens ? "tournamentPlay.winPens" : "tournamentPlay.lostPens")}</b>}
            {player && <p className={styles.line}>
              {!player.apps ? t("tournamentPlay.bench") : <>
                {t("tournamentPlay.match")} · {t("end.goals")} {player.goals} · {t("end.assists")} {player.assists}
                {sheet && ` · ${t("sheets")} ${player.cleanSheets}`}
              </>}
            </p>}
          </div>
        </div>
        <div className={styles.stats}>
          <div><strong>{setup.name || t("namePlaceholder")}</strong><small>{t("tournamentPlay.stats")}</small></div>
          <div><b>{record.apps}</b>{t("end.apps")}</div>
          <div><b>{record.goals}</b>{t("end.goals")}</div>
          <div><b>{record.assists}</b>{t("end.assists")}</div>
          {sheet && <div><b>{record.cleanSheets}</b><abbr title={t("end.cleanSheets")}>{t("sheets")}</abbr></div>}
        </div>
        <div className={styles.actions}>
          {done ? <>
            {!record.won && <p><Icon name="trophy" size={16} />{t("tournamentPlay.winner")} · {country(record.winner)}</p>}
            <button type="button" data-testid="tournament-continue" onClick={onContinue}>
              {t("continue")} <Icon name="arrow-right" size={17} />
            </button>
          </> : <>
            {played > 0 && next && <p>{t("tournamentPlay.next")} · {label(next.round, played + 1)} · {country(next.opponent)}</p>}
            <button type="button" data-testid="tournament-next" onClick={onNext}>
              <Icon name="play" size={16} />{t("tournamentPlay.simulate")}
            </button>
            <button type="button" data-testid="tournament-skip" onClick={onSkip}>
              {t("tournamentPlay.skip")}<Icon name="fast-forward" size={14} />
            </button>
          </>}
        </div>
      </div>
      <div className={styles.side}>
        <TournamentTable key={played} stage={stage} sprite={sprite} />
        <div>
          <div className={styles.sectionHead}><h3>{t("fixtures")}</h3><span>{country(team)}</span></div>
          <ol className={styles.fixtures}>
            {fixtures.map((f, i) => (
              <li key={i} data-own={i === played && !done}>
                <span>{label(f.round, i + 1)}</span>
                <span className={styles.team}><Flag code={f.opponent} sprite={sprite} />{country(f.opponent)}</span>
                {record.games[i] ? <FixtureResult game={record.games[i]} /> :
                  i === played ? <Icon name="play" size={15} /> : <span>–</span>}
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
