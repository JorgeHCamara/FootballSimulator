import { useState } from "react";
import { useTranslations } from "next-intl";
import type { Fixture, Score, TeamId } from "../engine/types.ts";
import type { SiteLocale } from "../config/leagues.ts";
import { ordinal } from "../lib/clubText.ts";
import { setScore, simulateMatchday, type DivisionState, type World } from "../lib/myWorld.ts";
import { Icon } from "./Icon.tsx";
import { TeamBadge } from "./TeamBadge.tsx";
import "./world-match-centre.css";

interface Props {
  world: World;
  state: DivisionState;
  locale: SiteLocale;
  onPlay: (next: World, matchday: number) => void;
  onOpen: (matchday: number) => void;
  canUndo: boolean;
  onUndo: () => void;
}

function outcome(game: Fixture, result: Score, club: TeamId) {
  if (result.home === result.away) return "draw";
  return (game.homeId === club) === (result.home > result.away) ? "won" : "lost";
}

/** Follow the club through its league calendar. Only address resolved fixtures.
 * Playoffs, byes and as yet undrawn groups stay in the competition view. */
export function WorldMatchCentre({ world, state, locale, onPlay, onOpen, canUndo, onUndo }: Props) {
  const t = useTranslations("World.matchCentre");
  const sim = useTranslations("Simulator");
  const w = useTranslations("World");
  const [viewed, setViewed] = useState<Fixture["id"] | null>(null);
  const [editing, setEditing] = useState<World | null>(null);
  const custom = editing === world;
  const [resultId, setResultId] = useState<Fixture["id"] | null>(null);
  const { code, results, rows } = state;
  const me = world.userClub;
  const games = state.fixtures.filter(g => (g.homeId === me || g.awayId === me) && g.homeId > 0 && g.awayId > 0)
    .sort((a, b) => a.matchday - b.matchday);
  const open = games.filter(g => !results[g.id]);
  const next = open.find(g => state.nextRound !== null && g.matchday >= state.nextRound) ?? open[0];
  const current = games.find(g => g.id === viewed) ?? next ?? games.at(-1);
  if (!current) return null;
  const index = games.indexOf(current);
  const score = results[current.id];
  const side = (id: TeamId) => {
    const team = world.clubs[id]!;
    const row = rows.find(r => r.teamId === id);
    return (
      <div className="centre-team" data-mine={id === me}>
        <TeamBadge team={team} size={74} textless eager />
        <strong title={team.name}>{team.shortName}</strong>
        <small>{row && row.played > 0 ? `${ordinal(row.position, locale)} · ${t("points", { n: row.points })}` : team.tla}</small>
      </div>
    );
  };
  const choose = (g: Fixture) => {
    setViewed(g.id);
    setEditing(null);
    setResultId(null);
  };
  const play = (pick?: Score) => {
    setViewed(current.id);
    setEditing(null);
    setResultId(current.id);
    // One undo restores the entire matchday, including an optional score picked by the player.
    const draft = pick ? setScore(world, code, current, pick) : world;
    onPlay(simulateMatchday(draft, code, current.matchday), current.matchday);
  };
  const recent = score && resultId === current.id;
  const start = Math.max(0, Math.min(index - 2, games.length - 5));
  const hasOtherGames = custom && state.fixtures.some(g => g.matchday === current.matchday && g.id !== current.id && !results[g.id] && g.homeId > 0 && g.awayId > 0);
  const input = (name: string, team: TeamId, value?: number) => (
    <input name={name} type="text" inputMode="numeric" pattern="[0-9]{1,2}" maxLength={2}
      aria-label={t("goals", { club: world.clubs[team]!.name })} required placeholder="0" defaultValue={value}
      onFocus={e => e.currentTarget.select()} autoComplete="off" />
  );
  return (
    <section className="club-centre" data-testid="world-centre" aria-label={t("regular")}>
      <div className="centre-pitch">
        <div className="centre-top">
          <button type="button" disabled={!index} aria-label={t("previous")} onClick={() => choose(games[index - 1]!)}>
            <Icon name="chevron-left" />
          </button>
          <button type="button" className="centre-league" title={sim("table")} data-testid="world-centre-table"
            onClick={() => onOpen(current.matchday)}>
            <span>{w(`leagues.${code}.name`)} <Icon name="arrow-down" size={13} /></span>
            <span>{t("round", { n: index + 1 })}</span>
          </button>
          <button type="button" disabled={index === games.length - 1} aria-label={t("following")} onClick={() => choose(games[index + 1]!)}>
            <Icon name="chevron-right" />
          </button>
        </div>
        <form key={current.id} className="centre-match" data-enter={custom} onSubmit={event => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          play({ home: Number(data.get("home")), away: Number(data.get("away")) });
        }}>
          <div className="centre-pair">
            {side(current.homeId)}
            <div className="centre-board" aria-live="polite" aria-atomic="true">
              <small data-outcome={score ? outcome(current, score, me) : undefined}>
                {custom ? t("custom") : score ? t(outcome(current, score, me)) : next === current ? t("next") : t("upcoming")}
              </small>
              {custom ? (
                <div className="centre-inputs">
                  {input("home", current.homeId, score?.home)}
                  <span>–</span>
                  {input("away", current.awayId, score?.away)}
                </div>
              ) : score ? (
                <div className="centre-score" data-reveal={!!recent} data-testid="world-centre-score" key={`${score.home}-${score.away}`}>
                  <b>{score.home}</b><span>–</span><b>{score.away}</b>
                </div>
              ) : <strong>VS</strong>}
            </div>
            {side(current.awayId)}
          </div>
          {hasOtherGames && <p className="centre-hint">{t("hint")}</p>}
          <div className="centre-controls">
            {custom ? (
              <>
                <button key="apply" type="submit" className="centre-play" data-testid="world-centre-apply"><Icon name="check" size={18} />{t("commit")}</button>
                <button type="button" onClick={() => setEditing(null)}>{sim("cancel")}</button>
              </>
            ) : (
              <>
                {!score ? (
                  <button type="button" className="centre-play" title={t("hint")} onClick={() => play()} data-testid="world-centre-play">
                    <Icon name="play" size={17} />{t("play")}
                  </button>
                ) : next ? (
                  <button type="button" className="centre-play" onClick={() => choose(next)} data-testid="world-centre-next">
                    {t("next")} <Icon name="arrow-right" size={17} />
                  </button>
                ) : (
                  <button type="button" className="centre-play" onClick={() => onOpen(current.matchday)}>
                    {sim("table")} <Icon name="arrow-down" size={16} />
                  </button>
                )}
                <button type="button" data-testid="world-centre-custom" onClick={event => {
                  const form = event.currentTarget.form;
                  setEditing(world);
                  requestAnimationFrame(() => form?.querySelector("input")?.focus({ preventScroll: true }));
                }}>
                  <Icon name="pencil-line" size={16} />{t("custom")}
                </button>
                {canUndo && <button className="centre-undo" type="button" title={sim("undo")} aria-label={sim("undo")}
                  onClick={() => { setResultId(null); onUndo(); }} data-testid="world-centre-undo"><Icon name="undo-2" size={17} /></button>}
              </>
            )}
          </div>
        </form>
      </div>
      <div className="centre-strip" role="group" aria-label={t("regular")}>
        {games.slice(start, start + 5).map(g => {
          const rival = world.clubs[g.homeId === me ? g.awayId : g.homeId]!;
          const final = results[g.id];
          // The form strip always reads from the selected club's perspective.
          const line = final && (g.homeId === me ? `${final.home}–${final.away}` : `${final.away}–${final.home}`);
          const status = final ? outcome(g, final, me) : undefined;
          return (
            <button type="button" key={g.id} aria-pressed={g === current} onClick={() => choose(g)}
              title={rival.name} aria-label={`${t("round", { n: games.indexOf(g) + 1 })} · ${rival.name}${status ? ` · ${t(status)} ${line}` : ""}`}>
              <TeamBadge team={rival} size={23} textless />
              <span>{rival.tla}</span>
              <b data-outcome={status}>{line ?? "–"}</b>
            </button>
          );
        })}
      </div>
    </section>
  );
}
