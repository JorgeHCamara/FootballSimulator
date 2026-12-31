import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import type { SiteLocale } from "../config/leagues.ts";
import type { TeamId } from "../engine/types.ts";
import { ordinal } from "../lib/clubText.ts";
import {
  clubCountry, COUNTRY_LEAGUES, cupCountry, divisionCountry, FIXTURE_SEASONS, LOWER_LEAGUE, seasonMoves,
  unpackGames, worldComplete, worldSeasonLabel, type SavedDivision, type SeasonRecord, type World, type WorldCountry,
} from "../lib/myWorld.ts";
import { encodeWorldResult, resultHeadline, worldCardPath } from "../lib/worldCard.ts";
import { summarizeSeason } from "../lib/worldSummary.ts";
import { Icon } from "./Icon.tsx";
import { ShareMenu } from "./ShareMenu.tsx";
import { TeamBadge } from "./TeamBadge.tsx";
import { CountryPicker } from "./WorldCountryPicker.tsx";
import { ProgressReview, WorldClubNews } from "./WorldProgress.tsx";
import "./world-review.css";

type ReviewProps = {
  warning: ReactNode;
  open: boolean;
  record: SeasonRecord;
  world: World;
  locale: SiteLocale;
  onKeep: () => void;
  onStart: () => void;
};

/** Each segment represents one saved league fixture, always from the player's club's perspective. */
function LeagueResults({ world, division }: { world: World; division: SavedDivision }) {
  const t = useTranslations("World.recap");
  const sim = useTranslations("Simulator");
  const games = useMemo(() => {
    if (!division.games) return [];
    return unpackGames(division.games, division.rows)
      .filter(g => g.homeId === world.userClub || g.awayId === world.userClub)
      .map(g => ({ ...g, margin: (g.home - g.away) * (g.homeId === world.userClub ? 1 : -1) }));
  }, [division, world.userClub]);
  // Use the last match as the fallback for a winless season.
  const best = useMemo(() => games.reduce((winner, game, i) =>
    game.margin > (games[winner]?.margin ?? 0) ? i : winner, -1), [games]);
  const [index, setIndex] = useState(best >= 0 ? best : games.length - 1);
  const game = games[index];
  if (!game) return null;
  const home = world.clubs[game.homeId]!;
  const away = world.clubs[game.awayId]!;
  const count = t("match", { n: index + 1, total: games.length });
  const thumb = { "--match-width": (100 / games.length) + "%" } as CSSProperties;
  const score = `${home.name} ${game.home} – ${game.away} ${away.name}`;
  return (
    <div className="recap-results" data-testid="world-review-results">
      <div className="recap-results-title">
        <h3>{t("results")}</h3>
        <span>{count}</span>
      </div>
      <div className="recap-score">
        <button type="button" disabled={index === 0} onClick={() => setIndex(index - 1)} aria-label={sim("previous")}>
          <Icon name="chevron-left" />
        </button>
        <div key={index} className="recap-pairing" aria-hidden>
          <span title={home.name}><TeamBadge team={home} size={32} textless /><b>{home.shortName}</b></span>
          <strong>{game.home} <i>–</i> {game.away}</strong>
          <span title={away.name}><TeamBadge team={away} size={32} textless /><b>{away.shortName}</b></span>
        </div>
        <button type="button" disabled={index === games.length - 1} onClick={() => setIndex(index + 1)} aria-label={sim("next")}>
          <Icon name="chevron-right" />
        </button>
      </div>
      <p className="sr-only" role="status">{count} · {score}{index === best && ` · ${t("bestWin")}`}</p>
      <div className="recap-scrubber">
        {games.map((g, i) => (
          <span key={i} aria-hidden data-current={i === index} data-outcome={Math.sign(g.margin)} />
        ))}
        <input type="range" style={thumb} min={0} max={games.length - 1} value={index} aria-label={t("results")}
          aria-valuetext={`${count} · ${score}`} onChange={event => setIndex(event.target.valueAsNumber)} />
      </div>
      <div className="recap-key">
        <span data-outcome="1">{t("wins")}</span>
        <span data-outcome="0">{t("draws")}</span>
        <span data-outcome="-1">{t("losses")}</span>
        {best >= 0 && <button type="button" aria-disabled={index === best} onClick={() => setIndex(best)}>
          <Icon name="trophy" size={13} />{t("bestWin")}
        </button>}
      </div>
    </div>
  );
}

/** League and cup titles share one roll of honour, including Argentina's separate tournament winners. */
function Honours({ world, record, country, divisions }: {
  world: World;
  record: SeasonRecord;
  country: WorldCountry;
  divisions: SavedDivision[];
}) {
  const t = useTranslations("World");
  const titles = divisions.flatMap(d => {
    const winners = (world.winners ?? []).filter(w => w.year === record.year && w.code === d.code && w.final && w.top[0]);
    const league = t(`leagues.${d.code}.name`);
    return winners.length
      ? winners.map(w => ({
          key: `${d.code}-${w.tournament ?? ""}`,
          code: d.code,
          label: w.tournament ? `${league} · ${t(`zones.${w.tournament}`)}` : league,
          id: w.top[0]![0],
        }))
      : [{ key: d.code, code: d.code, label: league, id: d.rows[0]![0] }];
  });
  const winner = (label: string, id: TeamId) => (
    <>
      <TeamBadge team={world.clubs[id]!} size={32} textless />
      <span><small>{label}:</small> <b title={world.clubs[id]!.name}>{world.clubs[id]!.name}</b></span>
      <Icon name="trophy" size={20} />
    </>
  );
  return (
    <ul className="recap-honours">
      {titles.map(({ key, code, label, id }) => (
        <li key={key} data-testid="world-review-champion" data-league={code} data-mine={id === world.userClub}>
          {winner(label, id)}
        </li>
      ))}
      {record.cups?.filter(c => cupCountry(c.code) === country).map(c => (
        <li key={c.code} data-testid="world-review-cup" data-cup={c.code} data-winner={c.final[0]} data-mine={c.final[0] === world.userClub}>
          {winner(t(`cups.${c.code}.name`), c.final[0])}
        </li>
      ))}
    </ul>
  );
}

function Moves({ world, record, country }: { world: World; record: SeasonRecord; country: WorldCountry }) {
  const t = useTranslations("World");
  const moves = seasonMoves(world, record).filter(m => divisionCountry(m.upper) === country);
  const clubs = (ids: TeamId[]) => (
    <ul>
      {ids.map(id => {
        const club = world.clubs[id]!;
        return (
          <li key={id} data-mine={id === world.userClub} title={club.name}>
            <TeamBadge team={club} size={20} textless />
            <span className="truncate">{club.shortName}</span>
            {club.origin === "new" && <small>{t("newClub")}</small>}
          </li>
        );
      })}
    </ul>
  );
  return (
    <section className="recap-moves">
      <h3>{t("recap.moves")}</h3>
      <div className="recap-leagues">
        {moves.map(m => (
          <section key={m.upper} data-testid="world-moves" data-upper={m.upper}>
            <h4>{t(`leagues.${m.upper}.name`)}{m.lower && <> · {t(`leagues.${m.lower}.name`)}</>}</h4>
            <div>
              <div>
                <p><Icon name="arrow-up" size={14} strokeWidth={3} />
                  {m.lower ? t("review.up") : t("review.in_", { league: t(`leagues.${LOWER_LEAGUE[country]}.the`) })}
                </p>
                {clubs(m.up)}
              </div>
              <div>
                <p><Icon name="arrow-down" size={14} strokeWidth={3} />
                  {m.lower ? t("review.down") : t("review.out_", { league: t(`leagues.${LOWER_LEAGUE[country]}.the`) })}
                </p>
                {clubs(m.down)}
              </div>
            </div>
          </section>
        ))}
      </div>
    </section>
  );
}

/** Keep the player's own result unchanged when switching countries in the season report. */
export function WorldReview({ warning, open, record, world, locale, onKeep, onStart }: ReviewProps) {
  const t = useTranslations("World");
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      dialog.querySelector<HTMLElement>("#world-review-title")?.focus({ preventScroll: true });
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const club = world.clubs[world.userClub]!;
  const mine = record.divisions.find(d => d.rows.some(r => r[0] === club.id));
  const at = mine?.rows.findIndex(r => r[0] === club.id) ?? -1;
  const row = mine?.rows[at];
  const note = row?.[8] ?? "";
  const country = mine ? divisionCountry(mine.code) : clubCountry(club);
  const [shown, setShown] = useState(country);
  useEffect(() => setShown(country), [record.year, country]);
  const divisions = record.divisions.filter(d => divisionCountry(d.code) === shown);
  const season = worldSeasonLabel(world, record.year);
  const complete = worldComplete(world);
  const summary = useMemo(() => summarizeSeason(world, record), [world, record]);
  const cardPath = summary ? worldCardPath(locale, encodeWorldResult(summary)) : undefined;
  const headline = mine
    ? resultHeadline({ club: club.name, code: mine.code, position: at + 1, note }, locale, t)
    : record.in.includes(club.id)
      ? t("recap.returning", { club: club.name, league: t(`leagues.${COUNTRY_LEAGUES[country].at(-1)!}.name`) })
      : "";
  const cupWins = record.cups?.filter(c => c.final[0] === club.id) ?? [];

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="world-review-title"
      onCancel={event => {
        event.preventDefault();
        onKeep();
      }}
      onClick={event => {
        if (event.target === event.currentTarget) onKeep();
      }}
      className="world-recap"
    >
      <header>
        <div>
          <p>{t("review.eyebrow")}</p>
          <h2 id="world-review-title" tabIndex={-1}>{t("review.title", { season })}</h2>
        </div>
        {cardPath && (
          <div data-testid="world-result-share" title={t("card.shareNote")}>
            <ShareMenu
              path={cardPath}
              imagePath={`${cardPath}/opengraph-image`}
              title={t("card.shareTitle", { club: club.name, season })}
              text={headline}
              league="WORLD"
              variant="inline"
              buttonClassName="recap-share"
              imageName="footsimu-my-world.png"
              content="world"
              analytics={false}
            />
          </div>
        )}
        <button type="button" onClick={onKeep} aria-label={t("review.close")} data-testid="world-review-close">
          <Icon name="x" size={18} />
        </button>
      </header>
      {warning}
      <section className="recap-scroll" data-testid="world-review" data-note={note}>
        {complete && <p className="recap-complete" data-testid="world-complete">
          {t("complete", { seasons: world.history.length, details: FIXTURE_SEASONS })}
        </p>}
        <div className="recap-lead">
          <div className="recap-club">
            <div>
              <TeamBadge team={club} size={56} textless />
              <div>
                <p>{mine ? t(`leagues.${mine.code}.name`) : t("yourClub")}</p>
                <h3>{club.name}</h3>
              </div>
            </div>
            {headline && <p data-testid="world-review-headline">{headline}</p>}
            {row && <dl>
              <div><dt>{t("recap.position")}</dt><dd>{ordinal(at + 1, locale)}</dd></div>
              <div><dt>{t("recap.points")}</dt><dd>{row[7]}</dd></div>
              <div><dt>{t("recap.wins")}</dt><dd>{row[2]}</dd></div>
              <div><dt>{t("recap.draws")}</dt><dd>{row[3]}</dd></div>
              <div><dt>{t("recap.losses")}</dt><dd>{row[4]}</dd></div>
            </dl>}
          </div>
          {mine?.games && <LeagueResults key={record.year} world={world} division={mine} />}
        </div>
        {cupWins.map(c => (
          <p key={c.code} className="recap-cup-win" data-testid="world-review-cup-won" data-cup={c.code}>
            <Icon name="trophy" size={22} />
            {t(c.final[4] ? "review.cupWonPens" : "review.cupWon", {
              club: club.name, cup: t(`cups.${c.code}.the`), loser: world.clubs[c.final[1]]!.name, score: `${c.final[2]}–${c.final[3]}`,
            })}
          </p>
        ))}
        <div className="recap-heading">
          <CountryPicker world={world} value={shown} onChange={setShown} testId="world-review-country" />
          <h3>{t("review.champions")}</h3>
        </div>
        <div className="recap-country" key={shown}>
          <Honours world={world} record={record} country={shown} divisions={divisions} />
          <WorldClubNews world={world} index={world.history.length - 1} country={shown} />
          <ProgressReview world={world} divisions={divisions} />
          <Moves world={world} record={record} country={shown} />
        </div>
      </section>
      <footer>
        <button type="button" onClick={onKeep} data-testid="world-review-keep">{t("review.keep")}</button>
        {!complete && <button type="button" onClick={onStart} data-testid="world-start-season">
          {t("review.next")}<Icon name="arrow-right" size={16} strokeWidth={2.5} />
        </button>}
      </footer>
    </dialog>
  );
}
