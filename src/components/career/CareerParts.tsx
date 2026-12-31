"use client";

import { useTranslations } from "next-intl";
import type { CSSProperties } from "react";
import { callUp } from "../../lib/career/callUp.ts";
import { nations } from "../../lib/career/national.ts";
import { Fragment, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import * as K from "../../lib/career/constants.ts";
import { clubLegacy, loyaltyOffer, moveContext, reception } from "../../lib/career/supporters.ts";
import { academyCountry } from "../../lib/career/origins.ts";
import { promotionPlaces, neighbourLeague, type CareerData } from "../../lib/career/data.ts";
import { points, roleOf, type MatchResult, type TableRow } from "../../lib/career/engine.ts";
import { contractTerm, expectedMinutes, seasons, seasonTitles, summary, type CareerState, type EventKind, type Option, type SeasonRecord } from "../../lib/career/game.ts";
import { divisionOf, leagueFixtures } from "../../lib/career/divisions.ts";
import { continentalZones, leagueFinish, type Award } from "../../lib/career/competitions.ts";
import { playerProgress, type PlayerLine } from "../../lib/career/progress.ts";
import { localCrest } from "../../lib/crestImage.ts";
import { NationalShirt, ShirtPrint } from "./ShirtPrint.tsx";
import { ActiveProject, ClubNews } from "../ClubNews.tsx";
import { Honour } from "./Honour.tsx";
import { useNationalName } from "./InternationalTournament.tsx";
import { HistoricalMoments, HistoricalRecords } from "./HistoricalRecords.tsx";
import { CareerCard } from "./CareerCard.tsx";
import { careerLegacy, legacyWeights } from "../../lib/career/legacy.ts";
import { Icon } from "../Icon.tsx";

/* FootSimu Career's screens (issue #267): the player's strip, a decision, the timeline with its tables, the end card. */

export interface CareerView {
  data: CareerData;
  state: CareerState;
  /** The flag sprite's address (/flags.svg?v=…). */
  sprite: string;
  locale: string;
  flagOf: (country: string) => string;
}

export const BTN = "inline-flex items-center justify-center gap-1.5 rounded-xl bg-pitch-600 px-4 py-2 text-sm font-bold text-white shadow-sm hover:bg-pitch-700 disabled:opacity-60";
const SHOW_CRESTS = process.env.NEXT_PUBLIC_SHOW_CRESTS !== "false";

/**
 * Show the club code until the local badge has loaded.
 */
function CrestBadge({ data, id, size }: { data: CareerData; id: number; size: 16 | 20 | 24 | 28 | 32 }) {
  const club = data.club.get(id);
  const [loaded, setLoaded] = useState("");
  const badge = SHOW_CRESTS && localCrest(club?.crest, size);
  return (
    <span aria-hidden style={{ width: size, height: size, position: "relative", flexShrink: 0 }}>
      <span style={{ opacity: badge && loaded === badge ? 0 : 1 }} className={`team-disc disc-${size} hue-${id % 10}`}>{(club?.tla ?? "?").slice(0, 3)}</span>
      {badge && (
        // eslint-disable-next-line @next/next/no-img-element -- pre-sized static badge
        <img key={badge} src={badge} alt="" width={size} height={size}
          loading="lazy" className={`crest-${size}`} style={{ position: "absolute", inset: 0, opacity: loaded === badge ? 1 : 0 }}
          onLoad={() => setLoaded(badge)} onError={() => setLoaded("")} />
      )}
    </span>
  );
}

const clubName = (data: CareerData, id: number) => data.club.get(id)?.name ?? "?";

function SpriteFlag({ sprite, code }: { sprite: string; code: string }) {
  if (!code) return null;
  return (
    <svg viewBox="0 0 30 20" width={18} height={12} preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false" className="shrink-0 rounded-[2px]">
      <use href={`${sprite}#${code}`} />
    </svg>
  );
}

const money = (value: number, locale: string) => new Intl.NumberFormat(locale, { style: "currency", currency: "EUR", notation: "compact", maximumFractionDigits: 1 }).format(value);

/** Keep club colours stable across the player card, the offers and the season list. */
const tint = (club: number | null) => club === null ? 0 : club % 8;
const grade = (ovr: number) => ovr >= 80 ? "elite" : ovr >= 70 ? "high" : "base";

export function YouthRecap({ view, years, onNext }: {
  view: CareerView; years: NonNullable<CareerState["youth"]>; onNext: () => void;
}) {
  const t = useTranslations("Career");
  const tc = useTranslations("Countries");
  const { setup, initialOvr: ovr = 55 } = view.state;
  const { country, number, position } = setup;
  const name = setup.name || t("namePlaceholder");
  const fields: (keyof PlayerLine)[] = ["apps"];
  if (K.PROFILES[K.PROFILE[position]].cleanSheets) fields.push("cleanSheets");
  if (position !== "GK") fields.push("goals", "assists");
  return (
    <section data-builder="" data-testid="career-youth" aria-labelledby="youth-title">
      <div data-kit="">
        <ShirtPrint name={name} number={number} />
        <div data-headline=""><small><Icon name="gamepad-2" size={16} />{t("academyLabel")}</small></div>
        <div data-identity="">
          <small>{t("shirt", { number })}</small>
          <strong>{name}</strong>
          <p><SpriteFlag sprite={view.sprite} code={view.flagOf(country)} />{tc(country)} · {t(`pos.${position}`)}</p>
        </div>
      </div>
      <div data-youth-results="">
        <header>
          <div><small>{t("age", { age: view.state.age })}</small><h2 id="youth-title">{t("youth.title")}</h2></div>
          <strong data-testid="youth-ovr"><small>OVR</small>{ovr}</strong>
        </header>
        <table aria-labelledby="youth-title">
          <thead><tr><th scope="col">{t("youth.team")}</th>
            {fields.map(k => <th scope="col" key={k} aria-label={t(`end.${k}`)}>
              {k === "assists" ? t("ast") : k === "cleanSheets" ? t("sheets") : t(`end.${k}`)}
            </th>)}
          </tr></thead>
          <tbody>{years.map(year => (
            <tr key={year.age}>
              <th scope="row"><b>{t("youth.group", { age: year.age + 1 })}</b> {t("age", { age: year.age })}</th>
              {fields.map(k => <td key={k}>{year[k]}</td>)}
            </tr>
          ))}</tbody>
          <tfoot><tr><th scope="row">{t("youth.total")}</th>
            {fields.map(k => <td key={k}>{years.reduce((sum, year) => sum + year[k], 0)}</td>)}
          </tr></tfoot>
        </table>
        <p>{t(ovr >= 66 ? "youth.standout" : ovr >= 61 ? "youth.strong" : "youth.ready")}</p>
        <button type="button" data-testid="youth-next" onClick={onNext}>{t("youth.next")} <Icon name="arrow-right" size={17} /></button>
      </div>
    </section>
  );
}

export function NationalTeam({ view }: { view: CareerView }) {
  const t = useTranslations("Career");
  const tc = useTranslations("Countries");
  const { country, position } = view.state.setup;
  const nation = nations[country];
  const stats = { apps: 0, goals: 0, assists: 0, cleanSheets: 0 };
  for (const { international } of seasons(view.state)) {
    if (!international) continue;
    stats.apps += international.apps;
    stats.goals += international.goals;
    stats.assists += international.assists;
    stats.cleanSheets += international.cleanSheets;
  }
  const active = stats.apps > 0 && !!nation;
  return (
    <section data-national={active} data-testid="career-national" aria-label={t("nationalTeam")}
      style={active ? { "--kit": nation.primary, "--trim": nation.accent } as CSSProperties : undefined}>
      <SpriteFlag sprite={view.sprite} code={view.flagOf(country)} />
      <div><small>{t("nationalTeam")}</small><strong>{tc(country)}</strong></div>
      <dl>
        <div><dt>{t("end.apps")}</dt><dd>{stats.apps}</dd></div>
        <div><dt>{t("end.goals")}</dt><dd>{stats.goals}</dd></div>
        {K.PROFILES[K.PROFILE[position]].cleanSheets
          ? <div><dt>{t("sheets")}</dt><dd>{stats.cleanSheets}</dd></div>
          : <div><dt>{t("ast")}</dt><dd>{stats.assists}</dd></div>}
      </dl>
    </section>
  );
}

export function CareerLedger({ view, onSeason }: { view: CareerView; onSeason: (index: number) => void }) {
  const t = useTranslations("Career");
  const { state, data } = view;
  const years = seasons(state);
  const defensive = K.PROFILES[K.PROFILE[state.setup.position]].cleanSheets;
  const rating = years.at(-1)?.ovr ?? state.initialOvr ?? K.LEGACY_START_OVR;
  return (
    <section data-ledger="" data-testid="career-ledger" aria-label={t("timeline.title")}>
      <div data-ledger-head="">
        <span>{t("ageLabel")}</span><span>{t("club")}</span><span>{t("ovr")}</span>
        <span>{t("end.apps")}</span><span>{t(defensive ? "sheets" : "end.goals")}</span><span>{t(defensive ? "end.goals" : "ast")}</span>
      </div>
      {years.map((s, i) => {
        const titles = seasonTitles(s).map(key => s.tournament?.cup === key ? t(`tournaments.${s.tournament.cup}`) : data.league.get(key)?.name ?? key);
        const label = [
          t("age", { age: s.age }), clubName(data, s.club), `${t("ovr")} ${s.ovr}`,
          t("stats.apps", { count: s.apps }), t("stats.goals", { count: s.goals }), t("stats.assists", { count: s.assists }),
          ...titles,
        ].join(", ");
        return (
          <button type="button" key={s.age} data-tint={tint(s.club)} data-old={i < years.length - 4}
            data-testid="career-line" onClick={() => onSeason(i)}
            aria-label={label}>
            <b>{s.age}</b>
            <span>
              <CrestBadge data={data} id={s.club} size={16} />
              <strong>{clubName(data, s.club)}</strong>
              {s.loan && <Icon name="shuffle" size={13} />}
              {titles.map(name => <Icon key={name} name="trophy" size={14} title={name} className="text-amber-300" />)}
              {s.promoted && <Icon name="trending-up" size={14} className="text-emerald-300" />}
              {s.relegated && <Icon name="trending-down" size={14} className="text-red-300" />}
            </span>
            <b data-grade={grade(s.ovr)}>{s.ovr}</b><span>{s.apps}</span>
            <span>{defensive ? s.cleanSheets : s.goals}</span><span>{defensive ? s.goals : s.assists}</span>
          </button>
        );
      })}
      <div data-now="" aria-current="step">
        <b>{state.age}</b><span><Icon name="clock" size={14} />{t("nextDecision")}</span>
        <b data-grade={grade(rating)}>{rating}</b>
      </div>
      {Array.from({ length: K.LAST_AGE - state.age }, (_, i) => (
        <div key={i} data-future="" aria-hidden="true"><b>{state.age + 1 + i}</b></div>
      ))}
    </section>
  );
}

/** The player: name, position, country, age, rating and value, and his club. */
export function CareerHeader({ view, ovr, onHistory }: { onHistory: () => void; view: CareerView; ovr: number }) {
  const t = useTranslations("Career");
  const tc = useTranslations("Countries");
  const { state, data } = view;
  const last = state.blocks.at(-1)?.seasons.at(-1);
  const status = state.club !== null && clubLegacy(state).clubs.get(state.club)?.status;
  const [showTotals, setShowTotals] = useState(false);
  const years = seasons(state);
  const before = years.at(-2)?.ovr ?? state.initialOvr ?? K.LEGACY_START_OVR;
  return (
    <section aria-label={t("player")} data-testid="career-header" data-tint={tint(state.club)}>
      <button type="button" onClick={onHistory} title={t("timeline.title")} data-rating="" data-grade={grade(ovr)}>
        {t("ovr")}
        <strong key={ovr} data-testid="career-ovr">{ovr}</strong>
        {last && <RatingChange before={before} after={ovr} />}
      </button>
      <button type="button" onClick={onHistory} title={t("timeline.title")} data-id-card="">
        <span>
          <small><SpriteFlag sprite={view.sprite} code={view.flagOf(state.setup.country)} />{state.setup.name || t("namePlaceholder")} {state.setup.number ? t("shirt", { number: state.setup.number }) : ""}</small>
          <strong>{state.club !== null ? <><CrestBadge data={data} id={state.club} size={24} />{clubName(data, state.club)}</> : state.decision?.kind === "free" ? t("decision.free") : tc(state.setup.country)}</strong>
          <small>{t(`pos.${state.setup.position}`)}{state.setup.foot ? ` · ${t(`footed.${state.setup.foot}`)}` : ""} · {t("age", { age: state.retired ? (last?.age ?? state.age) : state.age })}</small>
        </span>
        <span>
          {state.parent !== null && <small>{t("onLoan")}</small>}
          <small>{t("value")}</small>
          <b data-testid="career-value">{money(last?.value ?? K.VALUE_BASE, view.locale)}</b>
        </span>
      </button>
      {state.club !== null && state.until !== undefined && (
        <div data-deal="">
          {state.parent !== null && state.loanUntil !== undefined && <span>{t("loan")} · {t("term", { count: Math.max(0, state.loanUntil - state.age) })}</span>}
          <span>{state.parent !== null ? clubName(data, state.parent) : t("contract")} · {t("term", { count: Math.max(0, state.until - state.age) })}</span>
        </div>
      )}
      {last && (
        <div data-scope="">
          <button type="button" aria-pressed={!showTotals} onClick={() => setShowTotals(false)}>
            {t("seasonNumber", { number: last.age - K.START_AGE + 1 })} · {t("age", { age: last.age })}
          </button>
          <button type="button" aria-pressed={showTotals} onClick={() => setShowTotals(true)}>{t("totals")}</button>
        </div>
      )}
      {last && <PlayerStats view={view} season={showTotals ? undefined : last} />}
      {last && !showTotals && <div data-honour-row="">
        <span>{data.league.get(last.league)?.name} · #{last.place}</span>
        {status && status !== "neutral" && <span data-standing={status}>{t(`fans.status.${status}`)}</span>}
        <span><Icon name="trophy" size={16} />{t("titlesCount", { count: summary(state).titles.length })}</span>
      </div>}
    </section>
  );
}

function RatingChange({ before, after }: { before: number; after: number }) {
  const t = useTranslations("Career");
  const diff = after - before;
  return (
    <b data-delta={Math.sign(diff)} data-testid="career-delta">
      {diff !== 0 && <Icon name={diff > 0 ? "trending-up" : "trending-down"} size={16} />}
      {diff === 0 ? t("unchanged") : diff > 0 ? `+${diff}` : diff}
    </b>
  );
}

function PlayerStats({ view, season }: { view: CareerView; season?: PlayerLine }) {
  const t = useTranslations("Career");
  const stats: PlayerLine & { titles?: SeasonRecord[] } = season ?? summary(view.state);
  return (
    <dl data-totals="" data-testid={season ? "season-stats" : "career-totals"}>
      <div><dt>{t("end.apps")}</dt><dd>{stats.apps}</dd></div>
      <div><dt>{t("end.goals")}</dt><dd>{stats.goals}</dd></div>
      <div><dt>{t("end.assists")}</dt><dd>{stats.assists}</dd></div>
      {K.PROFILES[K.PROFILE[view.state.setup.position]].cleanSheets &&
        <div><dt>{t("end.cleanSheets")}</dt><dd>{stats.cleanSheets}</dd></div>}
      {stats.titles && !season && <div><dt>{t("end.titles")}</dt><dd><Icon name="trophy" size={16} />{stats.titles.length}</dd></div>}
    </dl>
  );
}

/** Read only the archived table. Later promotions can change the club's current league. */
function ClubRecord({ season }: { season: SeasonRecord }) {
  const t = useTranslations("Career");
  const row = season.table.find(r => r[0] === season.club);
  if (!row) return null;
  return (
    <dl data-record="" data-testid="club-record">
      <div><dt>{t("finish")}</dt><dd>#{season.place}/{season.table.length}</dd></div>
      <div><dt>{t("table.pts")}</dt><dd>{points(row)}</dd></div>
      <div><dt>{t("table.w")}</dt><dd>{row[2]}</dd></div>
      <div><dt>{t("table.d")}</dt><dd>{row[3]}</dd></div>
      <div><dt>{t("table.l")}</dt><dd>{row[4]}</dd></div>
      <div><dt>{t("table.gd")}</dt><dd>{row[5] - row[6]}</dd></div>
    </dl>
  );
}

function AwardName({ award, data }: { award: Award; data: CareerData }) {
  const t = useTranslations("Career");
  if (award.kind !== "scorer") return <>{t(award.kind)}</>;
  return <>{t("topScorer")} · {data.league.get(award.competition)?.name ?? award.competition} · {t("stats.goals", { count: award.goals })}</>;
}

function ManagerFeedback({ data, season }: { data: CareerData; season: SeasonRecord }) {
  const t = useTranslations("Career.manager");
  if (!season.manager) return null;
  return (
    <figure data-manager="" data-testid="manager-feedback">
      <figcaption><Icon name="message-circle" size={18} />{t("label", { club: clubName(data, season.club) })}</figcaption>
      <blockquote>{t(season.manager)}</blockquote>
    </figure>
  );
}

/** A milestone belongs to the season it was earned, even if fans turn later. */
function FanReport({ view, season, archive = false }: { view: CareerView; season: SeasonRecord; archive?: boolean }) {
  const t = useTranslations("Career");
  const { state, data } = view;
  const news = clubLegacy(state).years.get(season.age);
  const visit = reception(state, season);
  if (!news || (!news.milestone && !news.story && !visit && !(archive && news.status !== "neutral"))) return null;
  const club = clubName(data, season.club);
  return (
    <aside data-fans="" data-testid="fan-report">
      <CrestBadge data={data} id={season.club} size={28} />
      <div>
        <strong data-standing={news.status}>
          {club} · {news.status === "neutral" ? t("fans.stands") : t(`fans.status.${news.status}`)}
        </strong>
        {news.milestone && <small>{t("term", { count: news.seasons })} · {t("stats.apps", { count: news.apps })}</small>}
        {news.story && <p>{t(`fans.story.${news.story}`, { club, other: news.other ? clubName(data, news.other) : "" })}</p>}
        {visit && <p>{t(visit.hostile ? "fans.boos" : "fans.ovation", { club: clubName(data, visit.club) })}</p>}
      </div>
    </aside>
  );
}

function trophyKind(data: CareerData, key: string) {
  return data.league.has(key) && key !== "BL1" && key !== "PL" ? "league" : key;
}

function SeasonTitles({ year, data }: { year: SeasonRecord; data: CareerData }) {
  const t = useTranslations("Career");
  const country = useNationalName();
  const titles = seasonTitles(year);
  if (!titles.length) return null;
  return (
    <ul data-season-titles="" data-testid="season-titles" aria-label={t("titlesCount", { count: titles.length })}>
      {titles.map(key => {
        const international = year.tournament?.cup === key ? year.tournament : undefined;
        const cup = year.cups?.find(c => c.name === key);
        const final = international?.games.at(-1) ?? cup?.games.find(g => g.round === 2);
        return (
          <li key={key}>
            <div data-trophy=""><Honour kind={trophyKind(data, key)} /></div>
            <div data-title-name="">
              <small>{t(cup || international ? "cupWinners" : "champions")}</small>
              <strong>{international ? t(`tournaments.${international.cup}`) + " " + international.year : data.league.get(key)?.name ?? key}</strong>
            </div>
            {final && <div data-final-score="">
              <small>{t("cupFinal")}</small>
              <div>
                <span>{international ? country(international.winner) : clubName(data, year.club)}</span>
                <b>{final.gf} – {final.ga}{final.gf === final.ga && ` (${t("pens")})`}</b>
                <span>{typeof final.opponent === "string" ? country(final.opponent) : clubName(data, final.opponent)}</span>
              </div>
            </div>}
          </li>
        );
      })}
    </ul>
  );
}

function CompetitionResults({ year, view }: { year: SeasonRecord; view: CareerView }) {
  const { data } = view;
  const tc = useTranslations("Countries");
  const t = useTranslations("Career");
  const country = useNationalName();
  if (!year.leagueStats) return null;
  const finals = year.tournament;
  const last = finals?.games.at(-1);
  const stage = (round: number) => round === 0 ? t("tournaments.group") : round === 2 ? t("cupFinal") : t("lastRound", { count: round });
  const outcome = !last ? t("tournaments.out") : !year.international ? t("tournaments.missed") :
    finals?.won ? t("cupWinners") : last.round === 2 ? t("runnerUp") : stage(last.round);
  const line = (name: string, stats: PlayerLine, outcome: string, won: boolean) => (
    <span data-comp-line="">
      <span><strong>{name}</strong><small data-win={won}>{won && <Icon name="trophy" size={13} />}{outcome}</small></span>
      <b>{stats.apps}</b><b>{stats.goals}</b><b>{stats.assists}</b>
    </span>
  );
  return (
    <div data-cups="" data-testid="competition-results">
      <span data-comp-line=""><strong>{t("competitions")}</strong><span>{t("end.apps")}</span><span>{t("end.goals")}</span><span>{t("ast")}</span></span>
      {line(data.league.get(year.league)?.name ?? year.league, year.leagueStats, year.title ? t("champions") : "#" + year.place, year.title)}
      {year.cups?.map(c => {
        const won = c.winner === year.club;
        const round = c.games.at(-1)?.round;
        const outcome = won ? t("cupWinners") : round === 2 ? t("runnerUp") : round ? t("lastRound", { count: round }) : "";
        return <details key={c.name}>
          <summary>{line(c.name, c, outcome, won)}</summary>
          {c.games.map(g => {
            const result = g.leg && g.gf === g.ga ? "table.d" : g.won ? "table.w" : "table.l";
            const total = g.aggregate;
            return <Fragment key={g.round + "/" + (g.leg ?? 0)}>
              <div data-cup-game="">
                <b data-win={g.won}>{t(result)}</b>
                <CrestBadge data={data} id={g.opponent} size={16} />
                <span>{clubName(data, g.opponent)}
                  {g.leg && <small>{t(g.leg === 1 ? "firstLeg" : "secondLeg")}{g.appeared === false && <> · {t("didNotPlay")}</>}</small>}
                </span>
                <strong>{g.gf} – {g.ga} {!g.leg && g.gf === g.ga && t("pens")}</strong>
              </div>
              {total && <small data-testid="cup-aggregate">
                {t("aggregate")} {total.gf} – {total.ga}
                {total.gf === total.ga && <> ({t("pens")})</>}
                <b data-win={total.advanced}>{t(total.advanced ? "advanced" : "eliminated")}</b>
              </small>}
            </Fragment>;
          })}
          <small>{t("cupWinners")} · {clubName(data, c.winner)}</small>
        </details>;
      })}
      {year.international && <div data-callup="">
        {line(tc(view.state.setup.country), year.international, finals?.games.length ? t("tournaments.total") : t("calledUp"), false)}
      </div>}
      {finals && <details data-callup="" data-testid="career-tournament-history">
        <summary>{line(t(`tournaments.${finals.cup}`) + " " + finals.year, finals, outcome, finals.won)}</summary>
        <small>{tc(view.state.setup.country)}</small>
        {finals.games.map((g,i) => <div key={i} data-cup-game="">
          <span>{stage(g.round)}</span>
          <b data-win={g.pens ?? g.gf > g.ga}>{country(g.opponent)}</b>
          <strong>{g.gf} – {g.ga} {g.pens !== undefined && `(${t("pens")} · ${t(g.pens ? "table.w" : "table.l")})`}</strong>
        </div>)}
        {finals.winner && <small>{t("cupWinners")} · {country(finals.winner)}</small>}
      </details>}
      {year.awards?.map((award, i) => <div data-prize="" key={i}><Icon name="trophy" size={16} /><AwardName data={data} award={award} /></div>)}
    </div>
  );
}

/** Fast-forward through actual fixtures in groups, without announcing every score. */
function SeasonRun({ view, season, games, onDone }: {
  view: CareerView; season: SeasonRecord; games: MatchResult[]; onDone: () => void;
}) {
  const t = useTranslations("Career");
  const { data, state } = view;
  const [paused, setPaused] = useState(false);
  const [round, setRound] = useState(0);
  const batches = Math.ceil(games.length / 5);
  const played = Math.round(games.length * (round + 1) / batches);
  const recent = games.slice(0, played);
  const visit = useMemo(() => reception(state, season), [state, season]);
  const wins = recent.filter(m => m.gf > m.ga).length;
  const draws = recent.filter(m => m.gf === m.ga).length;
  useEffect(() => {
    if (paused) return;
    const timer = window.setTimeout(() => {
      if (round + 1 === batches) onDone();
      else setRound(round + 1);
    }, 5200 / batches);
    return () => clearTimeout(timer);
  }, [paused, round, batches, onDone]);
  return (
    <div data-testid="career-run">
      <div data-live-player="">
        <div data-team="">
          <div data-emblem=""><CrestBadge data={data} id={season.club} size={32} /></div>
          <div>
            <small>{clubName(data, season.club)} · {t(`posShort.${state.setup.position}`)}</small>
            <h3>{state.setup.name || t("namePlaceholder")}</h3>
          </div>
          <button type="button" data-testid="career-pause" onClick={() => setPaused(!paused)}>
            {t(paused ? "resumeRun" : "pauseRun")}
          </button>
        </div>
        <PlayerStats view={view} season={playerProgress(season.leagueStats ?? season, games, played)} />
      </div>
      <div data-ticker="" aria-hidden="true">
        <div data-run-head=""><span><small>{data.league.get(season.league)?.name}</small>{t("matchday")} {played} / {games.length}</span><b>{3 * wins + draws} {t("table.pts")}</b></div>
        <div data-track=""><div style={{ transform: `scaleX(${played / games.length})` }} /></div>
        <div data-scoreboard="" key={round}>
          {recent.slice(-5).map(({ opponent, gf, ga }, i) => (
            <div key={i}>
              <strong data-result={Math.sign(gf - ga)}>{t(gf > ga ? "table.w" : gf === ga ? "table.d" : "table.l")}</strong>
              <b>{gf} – {ga}</b>
              <CrestBadge data={data} id={opponent} size={20} />
              <span>{clubName(data, opponent)}</span>
            </div>
          ))}
        </div>
      </div>
      {visit && played >= visit.match && (
        <div data-fans="" role="status">
          <CrestBadge data={data} id={visit.club} size={24} />
          {t(visit.hostile ? "fans.boos" : "fans.ovation", { club: clubName(data, visit.club) })}
        </div>
      )}
      <div data-controls="">
        <button type="button" data-testid="career-show-result" onClick={onDone}>
          {t("showResult")} <Icon name="arrow-right" size={16} />
        </button>
      </div>
    </div>
  );
}

function NationalCallUp({ view, season, selection, onDone }: {
  view: CareerView; season: SeasonRecord; selection: NonNullable<ReturnType<typeof callUp>>; onDone: () => void;
}) {
  const t = useTranslations("Career");
  const tc = useTranslations("Countries");
  const { country, position, name, number } = view.state.setup;
  const { kind, debut, returning, missed, firstWorld, cup, year } = selection;
  const nation = nations[country]!;
  const yellow = country === "Brazil" || country === "Colombia" || country === "Ecuador";
  const colors = {
    "--kit": yellow ? nation.accent : nation.primary,
    "--trim": yellow ? nation.primary : nation.accent,
    "--ink": yellow ? nation.primary : "white",
  } as CSSProperties;
  const player = name || t("namePlaceholder");
  const heading = debut ? t("callUp.debut") : returning ? t("callUp.return") : t("calledUp");

  return (
    <div data-call-up={kind} style={colors} data-testid="career-call-up">
      <NationalShirt name={player.trim().split(/\s+/).at(-1)!} number={number} />
      <div data-invitation="" role="status">
        <div data-call-country=""><SpriteFlag sprite={view.sprite} code={view.flagOf(country)} />{tc(country)}</div>
        <h2>{cup ? `${t(`tournaments.${cup}`)} ${year}` : heading}</h2>
        {cup && <strong>{heading}</strong>}
        {firstWorld && <span data-first-world=""><Honour kind="world" />{t("callUp.firstWorld")}</span>}
        {returning && <p>{t("callUp.gap", { count: missed })}</p>}
        <div data-selected-player="">
          <strong>{player}</strong>
          <p>{t(`pos.${position}`)} · {clubName(view.data, season.club)} · {t("age", { age: season.age })}</p>
        </div>
        <button type="button" onClick={onDone}>{t("continue")} <Icon name="arrow-right" size={16} /></button>
      </div>
    </div>
  );
}

/** A completed season stays on screen until the player moves on. */
export function SeasonReveal({ view, highlights, onFinish }: { highlights: MatchResult[][]; view: CareerView; onFinish: () => void }) {
  const t = useTranslations("Career");
  const { state, data } = view;
  const years = seasons(state);
  const [phase, setPhase] = useState<"matches" | "call" | "recap">("matches");
  const games = phase === "matches" ? highlights[0] : undefined;
  const selection = callUp(years, state.pendingTournament);
  const selected = !!selection;
  const announcing = phase === "call" && selection;
  const season = years.at(-1)!;
  const before = years.at(-2)?.ovr ?? state.initialOvr ?? K.LEGACY_START_OVR;
  const celebrating = !games && !announcing && seasonTitles(season).length > 0;
  const direction = season.promoted ? "up" : season.relegated ? "down" : null;
  const league = data.league.get(season.league);
  const finish = leagueFinish(season.league, season.place, season.table.length, league?.down ?? 0);
  const destination = direction && neighbourLeague(data, season.league, direction);
  const panel = useRef<HTMLElement>(null);
  const showResult = useCallback(() => setPhase(selected ? "call" : "recap"), [selected]);
  const showRecap = useCallback(() => {
    if (state.pendingTournament) onFinish();
    else setPhase("recap");
  }, [state.pendingTournament, onFinish]);
  useEffect(() => {
    panel.current?.focus({ preventScroll: true });
    panel.current?.scrollIntoView({ block: celebrating ? "start" : "center" });
  }, [phase, celebrating]);

  return (
    <section ref={panel} tabIndex={-1} aria-label={t(announcing ? "nationalTeam" : "seasonStats")} data-testid="career-reveal"
      data-outcome={games || announcing ? "normal" : direction ?? (season.place === 1 ? "title" : "normal")}
      onKeyDown={event => {
        if (event.key !== "Escape") return;
        if (announcing) showRecap();
        else if (games && state.pendingTournament) showResult();
        else onFinish();
      }}>
      {!announcing && <div data-season-head="">
        <strong>{t("seasonNumber", { number: season.age - K.START_AGE + 1 })} · {t("age", { age: season.age })}</strong>
      </div>}
      {announcing ? (
        <NationalCallUp view={view} season={season} selection={announcing} onDone={showRecap} />
      ) : games ? (
        <SeasonRun key={season.age} games={games} season={season} view={view} onDone={showResult} />
      ) : (
        <>
          <div aria-live="polite" aria-atomic="true">
            <div data-recap="" key={season.age}>
              <div data-person="">
                <div>
                  <p>{t("seasonStats")}</p>
                  <h2>{state.setup.name || t("namePlaceholder")}</h2>
                  <small>{t(`pos.${state.setup.position}`)} · {money(season.value, view.locale)}</small>
                </div>
                <div data-evolution="">
                  <p>{t("ovr")}</p>
                  <div><span>{before}</span><Icon name="arrow-right" size={20} /><strong data-testid="season-ovr">{season.ovr}</strong></div>
                  <RatingChange before={before} after={season.ovr} />
                </div>
              </div>
              <SeasonTitles year={season} data={data} />
              <PlayerStats view={view} season={season} />
              <ManagerFeedback data={data} season={season} />
              <FanReport view={view} season={season} />
              <div data-team="">
                <div data-emblem=""><CrestBadge data={data} id={season.club} size={32} /></div>
                <div><small>{data.league.get(season.league)?.name}</small><h3>{clubName(data, season.club)}</h3></div>
              </div>
              <ClubRecord season={season} />
              <ClubNews career events={state.evolution?.events} completed={years.length} mine={season.club}
                final={season.age >= K.LAST_AGE} name={id => data.club.get(id)?.name}
                local={id => data.league.get(data.club.get(id)!.league)?.country === league?.country}
                milestone={id => {
                  const code = season.table.some(r => r[0] === id) ? season.league :
                    Object.keys(season.leagues ?? {}).find(k => season.leagues![k]!.table.some(r => r[0] === id));
                  if (!code) return undefined;
                  const target = divisionOf(data, state, id);
                  if (target !== code) return data.league.get(target)!.tier < data.league.get(code)!.tier ? "promoted" : "relegated";
                  const table = code === season.league ? season.table : season.leagues![code]!.table;
                  return table.slice(0, 3).some(r => r[0] === id) ? "podium" : undefined;
                }} />
              <CompetitionResults year={season} view={view} />
              <HistoricalMoments view={view} age={season.age} />
              <div data-moment="">
                {direction && <strong>
                  <Icon name={season.promoted ? "trending-up" : "trending-down"} size={18} />
                  {t(season.promoted ? "timeline.promoted" : "timeline.relegated")} · {destination?.name}
                </strong>}
                {!direction && finish.kind === "qualified" && <strong>{t("qualified", { competition: finish.competition })}</strong>}
                {!direction && !celebrating && finish.kind === "stayed" && <strong>{t("stayed", { league: league?.name ?? season.league })}</strong>}
                {!direction && !celebrating && finish.kind === "position" && <strong>{t("finish")} · #{season.place}</strong>}
                {!direction && !celebrating && finish.kind === "midTable" && <strong>{t("midTable")}</strong>}
              </div>
            </div>
          </div>
          <div data-controls="">
            <button type="button" data-testid="career-next" onClick={onFinish}>
              {t("continue")} <Icon name="arrow-right" size={16} />
            </button>
          </div>
        </>
      )}
    </section>
  );
}

export function SeasonHistory({ view, onSeason }: { view: CareerView; onSeason: (index: number) => void }) {
  const t = useTranslations("Career");
  const { state, data } = view;
  const years = seasons(state);
  const [index, select] = useState(years.length - 1);
  const selected = years[index];
  const defensive = K.PROFILES[K.PROFILE[state.setup.position]].cleanSheets;
  const id = useId();
  return (
    <section data-history="" data-seasons="" aria-labelledby={id}>
      <header>
        <h2 id={id}>{t("seasonHistory")}</h2>
        <span>{state.setup.name || t("namePlaceholder")} · {t("end.seasons")} {years.length}</span>
      </header>
      {!selected ? <p>{t("noSeasons")}</p> : (
        <div data-browser="">
          <div data-results="" aria-label={t("openSeason")} role="group">
            {years.map((s, i) => {
              const titles = seasonTitles(s);
              const delta = s.ovr - (years[i - 1]?.ovr ?? state.initialOvr ?? K.LEGACY_START_OVR);
              return (
                <button key={s.age} type="button" data-testid="career-result" data-tint={tint(s.club)}
                  aria-pressed={i === index} aria-controls={id + "-table"} onClick={() => select(i)}>
                  <span data-stamp="">
                    {t("seasonNumber", { number: i + 1 })} · {t("age", { age: s.age })}
                    <b>{t("ovr")} {s.ovr} <span data-change={Math.sign(delta)}>{delta > 0 ? "+" : ""}{delta || "–"}</span></b>
                  </span>
                  <span data-club-line="">
                    <CrestBadge data={data} id={s.club} size={32} />
                    <span><strong>{clubName(data, s.club)}</strong><small>{data.league.get(s.league)?.name ?? s.league}</small></span>
                    <b>#{s.place}</b>
                  </span>
                  <span data-season-line="">
                    <span>{t("end.apps")} <b>{s.apps}</b></span>
                    <span>{t("end.goals")} <b>{s.goals}</b></span>
                    <span>{t("ast")} <b>{s.assists}</b></span>
                    {defensive && <span>{t("sheets")} <b>{s.cleanSheets}</b></span>}
                  </span>
                  <span data-badges="">
                    {titles.length > 0 && <span><Icon name="trophy" size={14} />{t("titlesCount", { count: titles.length })}</span>}
                    {s.promoted && <span><Icon name="trending-up" size={14} />{t("timeline.promoted")}</span>}
                    {s.relegated && <span data-drop=""><Icon name="trending-down" size={14} />{t("timeline.relegated")}</span>}
                    {s.captain && <span><Icon name="shield" size={14} />{t("timeline.captain")}</span>}
                  </span>
                </button>
              );
            }).reverse()}
          </div>
          <div data-standings="" id={id + "-table"}>
            <div data-selected="">
              <strong aria-live="polite">{t("seasonNumber", { number: index + 1 })} · {clubName(data, selected.club)}</strong>
              <button type="button" onClick={() => onSeason(index)}>{t("fixtures")} <Icon name="arrow-right" size={16} /></button>
            </div>
            <SeasonTitles year={selected} data={data} />
            <CompetitionResults year={selected} view={view} />
            <HistoricalMoments view={view} age={selected.age} />
            <SeasonTable season={selected} data={data} />
          </div>
        </div>
      )}
    </section>
  );
}

export function SeasonDetail({ view, index }: { view: CareerView; index: number }) {
  const t = useTranslations("Career");
  const { state, data } = view;
  const years = seasons(state);
  const year = years[index]!;
  const tc = useTranslations("Countries");
  const [code, setCode] = useState(year.league);
  const [round, setRound] = useState("");
  const other = year.leagues?.[code];
  const table = other?.table ?? year.table;
  const fixtures = useMemo(() => other ? leagueFixtures(other) : year.fixtures, [other, year]);
  const rounds = [...new Set(fixtures?.map(f => f[0]))];
  const games = fixtures?.filter(([day, home, away]) =>
    round ? day === Number(round) : home === year.club || away === year.club);
  const homeCountry = data.league.get(year.league)?.country;
  const countries = data.countries.slice().sort((a, b) =>
    Number(b === homeCountry) - Number(a === homeCountry) || tc(a).localeCompare(tc(b), view.locale));
  return (
    <section data-history="" data-testid="season-detail">
      <div data-team="">
        <CrestBadge data={data} id={year.club} size={32} />
        <div>
          <small>{t("seasonNumber", { number: index + 1 })} · {t("age", { age: year.age })} · {data.league.get(year.league)?.name}</small>
          <h2>{state.setup.name || t("namePlaceholder")} · {clubName(data, year.club)}</h2>
        </div>
        <div data-archive-ovr="">
          <small>{t("ovr")}</small><strong>{year.ovr}</strong>
          <RatingChange before={years[index - 1]?.ovr ?? state.initialOvr ?? K.LEGACY_START_OVR} after={year.ovr} />
        </div>
      </div>
      <SeasonTitles year={year} data={data} />
      <PlayerStats view={view} season={year} />
      <ClubRecord season={year} />
      <CompetitionResults year={year} view={view} />
      <HistoricalMoments view={view} age={year.age} />
      <ManagerFeedback data={data} season={year} />
      <FanReport view={view} season={year} archive />
      <div data-competition="">
        <div data-standings="">
          {year.leagues && (
            <label data-league-picker="">
              <Icon name="globe" size={18} />
              <select data-testid="season-league" aria-label={t("leaguePicker")} value={code} onChange={e => {
                setCode(e.target.value);
                setRound(e.target.value === year.league ? "" : "1");
              }}>
                {countries.map(country => (
                  <optgroup key={country} label={tc(country)}>
                    {data.leagues.filter(l => l.country === country && (l.code === year.league || year.leagues?.[l.code])).map(l =>
                      <option key={l.code} value={l.code}>{l.name}{l.code === year.league ? " · " + t("table.you") : ""}</option>
                    )}
                  </optgroup>
                ))}
              </select>
            </label>
          )}
          <SeasonTable data={data} season={{ league: code, table, age: year.age, club: year.club, continentalFormat: year.continentalFormat }} />
        </div>
        <section data-fixtures="">
          <h3>{t("fixtures")}</h3>
          {games?.length ? <>
            <select aria-label={t("fixtures")} value={round} onChange={event => setRound(event.target.value)}>
              {!other && <option value="">{clubName(data, year.club)}</option>}
              {rounds.map(day => <option key={day} value={day}>{t("matchday")} {day}</option>)}
            </select>
            <ol key={code + round}>
              {games.map(([day, home, away, hg, ag]) => (
                <li key={day + "-" + home}>
                  <small aria-label={t("matchday")}>{day}</small>
                  <span data-own={home === year.club}>{clubName(data, home)}</span>
                  <b>{hg} – {ag}</b>
                  <span data-own={away === year.club}>{clubName(data, away)}</span>
                </li>
              ))}
            </ol>
          </> : <p>{t("missingFixtures")}</p>}
        </section>
      </div>
    </section>
  );
}

/** The role is projected. The term is the deal signed when selected. */
function OfferCard({ view, club, loan, onPick, index }: { view: CareerView; club: number; loan: boolean; onPick: (i: number) => void; index: number }) {
  const t = useTranslations("Career");
  const tc = useTranslations("Countries");
  const { data, state } = view;
  const c = data.club.get(club)!;
  const league = data.league.get(divisionOf(data, state, club))!;
  const minutes = expectedMinutes(data, state, club);
  const role = roleOf(minutes);
  const move = moveContext(state, club);
  return (
    <li data-tint={tint(club)}>
      <button type="button" onClick={() => onPick(index)} data-testid="career-offer">
        {move.warning ? (
          <>
            <small data-rival="">
              {move.warning === state.club ? t("fans.rivalClub") : t("fans.rivalOf", { club: clubName(data, move.warning) })}
            </small>
            <span className="sr-only">{t("sign")}</span>
          </>
        ) : (
          <small>{loan ? t("loan") : state.decision?.kind === "academy" ? t("academyLabel") : t("sign")}</small>
        )}
        <strong>{c.name}</strong>
        <span data-badge=""><CrestBadge data={data} id={club} size={32} /></span>
        <span data-league=""><SpriteFlag sprite={view.sprite} code={league.flag} />{league.name}<span className="sr-only">{tc(league.country)}</span></span>
        <span data-fit="">{t(`role.${role}`)}</span>
        <span data-term=""><Icon name="calendar-days" size={14} />{t("term", { count: contractTerm(state, club, loan) })}</span>
        <ActiveProject offer events={state.evolution?.events} id={club} year={(state.evolution?.seasons ?? 0) + 1} />
        {move.back && <span data-offer-news="">{t(`fans.bid.${move.back}`)}</span>}
      </button>
    </li>
  );
}

/** Describe event tradeoffs without promising an immediate rating change. */
function EventEffects({ event, accept }: { event: EventKind; accept: boolean }) {
  const t = useTranslations("Career");
  const effects: [string, boolean][] = [];
  if (event === "pain") {
    effects.push(accept ? [t("setback", { percent: Math.round(K.PAIN_RISK * 100) }), true]
      : [t("lessTime", { percent: Math.round((1 - K.REST_MINUTES) * 100) }), true]);
  } else if (accept && event === "nutrition") {
    effects.push([t("growthChance", { percent: Math.round(K.NUTRITION_GOOD * 100) }), false],
      [t("setback", { percent: Math.round((1 - K.NUTRITION_GOOD) * 100) }), true]);
  } else if (accept) {
    effects.push([t("teamBoost"), false]);
    if (event === "mentor") effects.push([t("lessTime", { percent: Math.round((1 - K.MENTOR_MINUTES) * 100) }), true]);
    if (event === "captain") effects.push([t("role.starter"), false]);
  } else {
    return <span data-effects=""><small><Icon name="equal" size={14} />{t("unchanged")}</small></span>;
  }
  return <span data-effects="">{effects.map(([text, cost]) => (
    <small key={text} data-cost={cost}><Icon name={cost ? "trending-down" : "trending-up"} size={14} />{text}</small>
  ))}</span>;
}

const eventIcons = { nutrition: "sparkles", pain: "goal", mentor: "target", captain: "shield" } as const;

/** The choice is committed before the animation starts. The marker only illustrates its result. */
export function EventReveal({ event, result, onDone }: { event: EventKind; result: "good" | "bad"; onDone: () => void }) {
  const t = useTranslations("Career");
  const good = result === "good";
  const chance = Math.round(100 * (event === "nutrition" ? K.NUTRITION_GOOD : 1 - K.PAIN_RISK));
  const positive = t(event === "nutrition" ? "growth" : "noInjury");
  const [settled, setSettled] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const card = useRef<HTMLElement>(null);
  useEffect(() => {
    card.current?.focus({ preventScroll: true });
    card.current?.scrollIntoView({ block: "nearest" });
  }, []);
  return (
    <section ref={card} tabIndex={-1} data-testid="event-reveal" data-event-result={settled ? result : "pending"}
      onKeyDown={e => { if (e.key === "Escape") settled ? onDone() : setSettled(true); }}>
      <small>{t(`events.${event}.title`)}</small>
      <div data-medallion="">
        <Icon name={settled ? good ? event === "pain" ? "check" : "trending-up" : "trending-down" : eventIcons[event]} size={38} />
      </div>
      <div data-odds="">
        <span style={{ width: chance + "%" }}>{positive} · {chance}%</span>
        <span>{t("setbackResult")} · {100 - chance}%</span>
      </div>
      <div data-meter="" aria-hidden="true">
        <span style={{ width: chance + "%" }} />
        <i style={{ left: (good ? chance / 2 : (100 + chance) / 2) + "%" }} onAnimationEnd={() => setSettled(true)} />
      </div>
      <div role="status" aria-atomic="true">
        {settled && <>
          <h3>{good ? positive : t("setbackResult")}</h3>
          <p>{t(`events.${event}.${result}`)}</p>
        </>}
      </div>
      <button type="button" onClick={() => settled ? onDone() : setSettled(true)}>
        {t(settled ? "continue" : "showOutcome")} <Icon name="arrow-right" size={16} />
      </button>
    </section>
  );
}

/** The current decision: its title, a line on it, its options. */
export function DecisionCard({ view, onPick }: { view: CareerView; onPick: (i: number) => void }) {
  const t = useTranslations("Career");
  const tc = useTranslations("Countries");
  const { data, state } = view;
  const decision = state.decision!;
  const offer = loyaltyOffer(data, state);
  const stayClub = decision.kind === "return" ? state.parent : state.club;
  const current = stayClub === null ? "" : clubName(data, stayClub);
  const league = state.league ? data.league.get(state.league)!.name : "";
  const title = decision.kind === "event" ? t(`events.${decision.event}.title`) : t(`decision.${decision.kind}`);
  const intro = decision.reason
    ? t(`contractReason.${decision.reason}`, { club: clubName(data, seasons(state).at(-1)!.club) })
    : decision.kind === "event"
      ? t(`events.${decision.event}.text`)
      : t(`intro.${decision.kind}`, { country: tc(academyCountry(state.setup.country)), club: current, league, age: state.age });
  const label = (option: Option): string => {
    if (option.kind === "retire") return t("option.retire");
    if (option.kind === "accept") return t(`events.${decision.event}.accept`);
    if (option.kind === "decline") return t(`events.${decision.event}.decline`);
    if (option.kind === "stay") {
      if (decision.kind === "renew") return t("extend", { term: t("term", { count: contractTerm(state, state.club!) }) });
      if (decision.kind === "return") return t("option.return", { club: current });
      if (decision.kind === "relegation") return t("option.stayDown", { club: current, league });
      if (decision.kind === "loan") return t("option.noLoan", { club: current });
      if (decision.kind === "continue") return t("option.next", { club: current });
      return t("option.stay", { club: current });
    }
    return "";
  };
  const clubs = decision.options.flatMap((o, i) => (o.kind === "club" ? [{ o, i }] : []));
  const others = decision.options.flatMap((o, i) => (o.kind === "club" ? [] : [{ o, i }]));
  return (
    <section aria-labelledby="career-decision-title" data-testid="career-decision" data-kind={decision.kind}>
      <div>
        <h2 id="career-decision-title" className="lp-h2 text-base">
          {title}
        </h2>
        <p className="mt-0.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">{intro}</p>
        {decision.kind === "academy" && <p className="mt-1 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">{t("continentalRules")}</p>}
      </div>
      {clubs.length > 0 && (
        <ul data-offers="">
          {clubs.map(({ o, i }) => (
            <OfferCard key={i} view={view} club={(o as { club: number }).club} loan={Boolean((o as { loan?: boolean }).loan)} onPick={onPick} index={i} />
          ))}
        </ul>
      )}
      {offer && <div data-pledge="">
        <Icon name="shield" size={18} />
        {t(`fans.bid.${offer.kind}`, { club: current, other: offer.other ? clubName(data, offer.other) : "" })}
      </div>}
      <div data-actions="" data-tint={tint(decision.kind === "return" ? state.parent : state.club)}>
        {others.map(({ o, i }) => (
          <button key={i} type="button" onClick={() => onPick(i)} data-option={o.kind} data-testid={`career-option-${o.kind}`}>
            {o.kind === "stay" && stayClub !== null && <CrestBadge data={data} id={stayClub} size={28} />}
            {decision.event && <span data-event-art="">
              <Icon name={o.kind === "decline" ? "undo-2" : eventIcons[decision.event]} size={42} />
            </span>}
            <strong>{label(o)}{o.kind === "stay" && stayClub !== null &&
              <> · {t(`role.${roleOf(expectedMinutes(data, state, stayClub))}`)}</>}</strong>
            {decision.event && <EventEffects event={decision.event} accept={o.kind === "accept"} />}
            {o.kind === "stay" && <Icon name="arrow-right" size={16} />}
          </button>
        ))}
      </div>
    </section>
  );
}

/** A season's final table: Pos, Club, P, W, D, L, GF, GA, GD, Pts (phones: Pos, Club, Pts, GD, P). */
function SeasonTable({ data, season }: { data: CareerData; season: Pick<SeasonRecord, "league" | "age" | "table" | "club" | "continentalFormat"> }) {
  const t = useTranslations("Career");
  const league = data.league.get(season.league);
  const continental = continentalZones(season.league, !season.continentalFormat);
  const promoted = promotionPlaces(data, season.table.map(row => row[0]), league?.up ?? 0);
  const zoneOf = (i: number) => {
    if (promoted.includes(season.table[i]![0])) return "up";
    if (league && i >= season.table.length - league.down) return "down";
    const place = continental.find((z) => i + 1 >= z.from && i + 1 <= z.to);
    return place ? `c${place.tone}` : undefined;
  };
  const cell = "px-1.5 py-1 text-right tabular-nums";
  const wide = `${cell} hidden sm:table-cell`;
  const narrow = `${cell} sm:hidden`;
  const gd = (r: TableRow) => (r[5] - r[6] > 0 ? `+${r[5] - r[6]}` : String(r[5] - r[6]));
  return (
    <table className="w-full text-xs" data-testid="career-table">
      <caption className="text-left font-bold">
        {t("table.caption", { league: league?.name ?? season.league, age: season.age })}
        {(league || continental.length > 0) && <span data-zones="">
          {continental.map((z) => <span key={z.name} data-zone={`c${z.tone}`}>{z.name}</span>)}
          {league && league.up > 0 && <span data-zone="up">{t("timeline.promoted")}</span>}
          {league && league.down > 0 && <span data-zone="down">{t("timeline.relegated")}</span>}
        </span>}
      </caption>
      <thead className="text-[11px]">
        <tr>
          <th scope="col" className="px-1.5 py-1 text-left">
            {t("table.pos")}
          </th>
          <th scope="col" className="px-1.5 py-1 text-left">
            {t("table.club")}
          </th>
          <th scope="col" className={wide}>
            {t("table.p")}
          </th>
          {(["w", "d", "l", "gf", "ga"] as const).map((k) => (
            <th key={k} scope="col" className={wide}>
              {t(`table.${k}`)}
            </th>
          ))}
          <th scope="col" className={wide}>
            {t("table.gd")}
          </th>
          <th scope="col" className={cell}>
            {t("table.pts")}
          </th>
          <th scope="col" className={narrow}>
            {t("table.gd")}
          </th>
          <th scope="col" className={narrow}>
            {t("table.p")}
          </th>
        </tr>
      </thead>
      <tbody>
        {season.table.map((r, i) => {
          const own = r[0] === season.club;
          return (
            <tr key={r[0]} {...(own ? { "data-testid": "career-table-own" } : {})}>
              <td data-zone={zoneOf(i)} className="px-1.5 py-1 tabular-nums">{i + 1}</td>
              <td className="px-1.5 py-1">
                <span className="flex items-center gap-1.5">
                  <CrestBadge data={data} id={r[0]} size={16} />
                  <span className="truncate">{clubName(data, r[0])}</span>
                  {own && (
                    <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-pitch-600 px-1.5 text-[10px] font-bold text-white">
                      <Icon name="map-pin" size={10} />
                      {t("table.you")}
                    </span>
                  )}
                </span>
              </td>
              <td className={wide}>{r[1]}</td>
              <td className={wide}>{r[2]}</td>
              <td className={wide}>{r[3]}</td>
              <td className={wide}>{r[4]}</td>
              <td className={wide}>{r[5]}</td>
              <td className={wide}>{r[6]}</td>
              <td className={wide}>{gd(r)}</td>
              <td className={`${cell} font-bold`}>{points(r)}</td>
              <td className={narrow}>{gd(r)}</td>
              <td className={narrow}>{r[1]}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** One season at a time, even at retirement. The graph always covers the entire career. */
export function CareerHistory({ view }: { view: CareerView }) {
  const t = useTranslations("Career");
  const { data, state } = view;
  const years = seasons(state);
  const [index, select] = useState(years.length - 1);
  const [open, setOpen] = useState(false);
  const id = useId();
  const year = years[index]!;
  if (!year) return <section data-history=""><h2>{t("totals")}</h2><PlayerStats view={view} /><p>{t("noSeasons")}</p></section>;
  const card = careerCardModel(view, t);
  const peak = Math.max(...years.map(s => s.ovr));
  const low = Math.min(...years.map(s => s.ovr)) - 3;
  const x = (i: number) => (i + 0.5) * 100 / years.length;
  const y = (s: SeasonRecord) => 88 - 74 * (s.ovr - low) / (peak - low);
  const line = years.map((s, i) => `${x(i)},${y(s)}`).join(" ");
  return (
    <section data-history="" aria-label={t("timeline.title")}>
      <h2>{state.setup.name || t("namePlaceholder")} · {t("totals")}</h2>
      <PlayerStats view={view} />
      <div data-history-share="">
        <CareerCard view={view} score={card.score} tier={card.classification} badges={card.names} />
      </div>
      <HistoricalRecords view={view} />
      <div data-chart="">
        <div><strong>{t("history")}</strong><span>{t("end.peakOvr")} <b>{peak}</b></span></div>
        <div data-plot="">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <polygon points={`${x(0)},100 ${line} ${x(years.length - 1)},100`} fill="currentColor" opacity=".12" />
            <polyline points={line} stroke="currentColor" fill="none" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
          </svg>
          {years.map((s, i) => (
            <button type="button" key={s.age} data-testid="career-year" aria-pressed={i === index} onClick={() => select(i)}
              aria-label={`${t("age", { age: s.age })}, ${clubName(data, s.club)}, ${t("ovr")} ${s.ovr}`}>
              <span style={{ top: y(s) + "%" }} />
              {(years.length <= 9 || i === 0 || i === years.length - 1 || (i % 5 === 0 && years.length - i > 3)) && <small>{s.age}</small>}
            </button>
          ))}
        </div>
      </div>
      <div data-season-nav="">
        <button type="button" data-testid="career-prev" disabled={!index} aria-label={t("previousSeason")} onClick={() => select(index - 1)}>
          <Icon name="chevron-left" size={20} />
        </button>
        <select aria-label={t("history")} value={index} onChange={e => select(Number(e.target.value))}>
          {years.map((s, i) => <option key={s.age} value={i}>{t("age", { age: s.age })} · {clubName(data, s.club)}</option>)}
        </select>
        <button type="button" data-testid="career-forward" disabled={index === years.length - 1} aria-label={t("nextReport")} onClick={() => select(index + 1)}>
          <Icon name="chevron-right" size={20} />
        </button>
      </div>
      <div data-archive="" data-testid="career-block" aria-live="polite">
        <div data-team="">
          <div data-emblem=""><CrestBadge data={data} id={year.club} size={32} /></div>
          <div><small>{data.league.get(year.league)?.name}</small><h3>{clubName(data, year.club)}</h3></div>
          <div data-archive-ovr="">
            <small>{t("ovr")}</small><strong>{year.ovr}</strong>
            <RatingChange before={years[index - 1]?.ovr ?? state.initialOvr ?? K.LEGACY_START_OVR} after={year.ovr} />
          </div>
        </div>
        <div data-honours="">
          {year.loan && <b>{t("loan")}</b>}
          {year.captain && <b>{t("timeline.captain")}</b>}
          {year.promoted && <b>{t("timeline.promoted")}</b>}
          {year.relegated && <b data-down="">{t("timeline.relegated")}</b>}
        </div>
        <SeasonTitles year={year} data={data} />
        <PlayerStats view={view} season={year} />
        <ClubRecord season={year} />
        <CompetitionResults year={year} view={view} />
        <HistoricalMoments view={view} age={year.age} />
        <ManagerFeedback data={data} season={year} />
        <FanReport view={view} season={year} archive />
      </div>
      <button type="button" data-testid="career-full-table" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        <Icon name="table" size={16} /> {t("timeline.fullTable")}
        <Icon name="chevron-down" size={16} className={open ? "rotate-180" : ""} />
      </button>
      <div id={id} hidden={!open} data-standings="">
        {open && <SeasonTable data={data} season={year} />}
      </div>
    </section>
  );
}

function TrophyCabinet({ career, data }: { career: ReturnType<typeof summary>; data: CareerData }) {
  const t = useTranslations("Career");
  const id = useId();
  const [active, setActive] = useState<string>();
  const [pinned, setPinned] = useState<string>();
  const tc = useTranslations("Countries");
  const groups = new Map<string, { name: string; kind: string; wins: string[] }>();
  const add = (key: string, name: string, kind: string, age: number, club: number | string, goals?: number) => {
    const group = groups.get(key) ?? { name, kind, wins: [] as string[] };
    const year = t("seasonNumber", { number: age - K.START_AGE + 1 });
    group.wins.push([year, t("age", { age }), typeof club === "string" ? tc(club) : clubName(data, club), goals === undefined ? "" : t("stats.goals", { count: goals })].filter(Boolean).join(" · "));
    groups.set(key, group);
  };
  for (const { league, age, club, nation } of career.titles) {
    if (nation) {
      add(league, t(`tournaments.${league}`), league, age, nation);
      continue;
    }
    const competition = data.league.get(league);
    add(league, competition?.name ?? league, trophyKind(data, league), age, club);
  }
  for (const { award, age, club } of career.awards) {
    if (award.kind === "scorer") {
      const name = data.league.get(award.competition)?.name ?? award.competition;
      add("scorer-" + award.competition, t("topScorer") + " · " + name, award.kind, age, club, award.goals);
    } else add(award.kind, t(award.kind), award.kind, age, club);
  }
  const close = () => { setActive(undefined); setPinned(undefined); };
  return (
    <div data-cabinet="" onPointerLeave={() => setActive(pinned)}
      onKeyDown={e => { if (e.key === "Escape") close(); }}
      onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) close(); }}>
      <div data-shelf="">
        {[...groups].map(([key, { name, kind, wins }], i) => (
          <button key={key} type="button" data-honour={kind} aria-label={name + " × " + wins.length}
            aria-controls={id + i} aria-expanded={active === key}
            onPointerEnter={e => { if (e.pointerType === "mouse") setActive(key); }}
            onFocus={() => setActive(key)}
            onClick={() => {
              if (pinned === key) close();
              else { setPinned(key); setActive(key); }
            }}>
            <Honour kind={kind} />
            {wins.length > 1 && <b>{wins.length}×</b>}
          </button>
        ))}
      </div>
      <div data-honours="" hidden={!!active}>
        <span>{career.titles.length ? t("titlesCount", { count: career.titles.length }) : t("end.noTrophies")}</span>
        {career.awards.length > 0 && <span>{t("awards")} · {career.awards.length}</span>}
      </div>
      {[...groups].map(([key, { name, wins }], i) => (
        <div key={key} id={id + i} hidden={active !== key} data-wins="">
          <strong>{name}</strong>
          <ul>{wins.map(win => <li key={win}>{win}</li>)}</ul>
        </div>
      ))}
    </div>
  );
}

function careerCardModel(view: CareerView, t: ReturnType<typeof useTranslations<"Career">>, fans = clubLegacy(view.state)) {
  const legacy = careerLegacy(view.data, view.state, fans);
  const names = legacy.badges.map(key => {
    const label = t(fans.distinctions.some(d => d === key) ? `fans.distinction.${key}` : `legacy.badge.${key}`);
    const id = key === "legend" ? legacy.legendClub : key === "servant" && legacy.loyalClub !== legacy.legendClub ? legacy.loyalClub : undefined;
    return id !== undefined && view.data.club.has(id) ? `${label} · ${clubName(view.data, id)}` : label;
  });
  return { ...legacy, classification: t(`legacy.tier.${legacy.tier}`), names };
}

function LegacyPanel({ view, fans }: { view: CareerView; fans: ReturnType<typeof clubLegacy> }) {
  const t = useTranslations("Career");
  const { state, data } = view;
  const { score, classification, names, points } = careerCardModel(view, t, fans);
  const last = seasons(state).at(-1)!;
  const finalClub = fans.clubs.get(last.club)!;
  return (
    <div data-legacy="" data-testid="career-legacy">
      <div data-legacy-head="">
        <div data-score-ring="">
          <svg viewBox="0 0 100 100" aria-hidden="true">
            <circle cx="50" cy="50" r="45" />
            <circle cx="50" cy="50" r="45" pathLength="100" strokeDasharray={`${score} 100`} />
          </svg>
          <strong data-testid="legacy-score">{score}</strong>
        </div>
        <div>
          <small>{t("legacy.title")}</small>
          <h3>{classification}</h3>
          {names.length > 0 && <ul data-testid="legacy-badges">{names.map(name => <li key={name}>{name}</li>)}</ul>}
        </div>
        <CareerCard view={view} score={score} tier={classification} badges={names} />
      </div>
      {finalClub.affinity >= 45 && finalClub.apps >= 35 &&
        <p>{t(finalClub.status === "legend" ? "fans.tribute" : "fans.farewell", { club: clubName(data, last.club) })}</p>}
      <details data-testid="legacy-breakdown">
        <summary>{t("legacy.breakdown")}</summary>
        <dl>{(Object.keys(points) as (keyof typeof points)[]).map(key =>
          <div key={key}>
            <dt>{t(`legacy.factor.${key}`)}<small>{t(`legacy.detail.${key}`)}</small></dt>
            <dd>{points[key]}/{legacyWeights[key]}</dd>
          </div>
        )}</dl>
      </details>
    </div>
  );
}

/** Club cards combine separate spells at the same club, in order of first appearance. */
export function EndSummary({ view, onPlayAgain }: { view: CareerView; onPlayAgain: () => void }) {
  const t = useTranslations("Career");
  const tc = useTranslations("Countries");
  const { state, data } = view;
  const career = summary(state);
  const years = seasons(state);
  const last = years.at(-1)!;
  const [page, setPage] = useState(0);
  const pages = Math.ceil(career.clubs.length / 3);
  const legacy = clubLegacy(state);
  return (
    <section data-testid="career-end" aria-labelledby="career-end-title">
      <div data-final-head="">
        <div data-final-player="">
          <div>
            <h2 id="career-end-title">{t("end.title")}</h2>
            <strong>{state.setup.name || t("namePlaceholder")}</strong>
            <small><SpriteFlag sprite={view.sprite} code={view.flagOf(state.setup.country)} />{tc(state.setup.country)} · {t(`posShort.${state.setup.position}`)} · {t("age", { age: last.age })}</small>
          </div>
          <span data-peak-value="">{t("end.peakValue")}<strong>{money(career.peakValue, view.locale)}</strong></span>
          <b data-grade={grade(career.peakOvr)}>{t("end.peakOvr")}<strong>{career.peakOvr}</strong></b>
          <PlayerStats view={view} season={career} />
        </div>
        <TrophyCabinet career={career} data={data} />
      </div>
      <NationalTeam view={view} />
      <LegacyPanel view={view} fans={legacy} />
      <HistoricalRecords view={view} />
      <div data-club-grid="" aria-live="polite">
        {career.clubs.slice(page * 3, page * 3 + 3).map(c => {
          const cleanSheets = years.reduce((n, s) => n + (s.club === c.club ? s.cleanSheets : 0), 0);
          const status = legacy.clubs.get(c.club)!.status;
          return (
            <article data-tint={tint(c.club)} key={c.club} data-testid="career-club-card">
              <span data-watermark=""><CrestBadge data={data} id={c.club} size={32} /></span>
              <span data-badge=""><CrestBadge data={data} id={c.club} size={32} /></span>
              <h3>{clubName(data, c.club)}</h3>
              <small>{t("end.seasons")} · {c.seasons}{c.loan ? ` · ${t("loan")}` : ""}</small>
              <strong data-standing={status}>{t(`fans.status.${status}`)}</strong>
              <PlayerStats view={view} season={{ apps: c.apps, goals: c.goals, assists: c.assists, cleanSheets }} />
            </article>
          );
        })}
      </div>
      <div data-end-actions="">
        {pages > 1 && <div>
          <button type="button" data-testid="career-previous-clubs" aria-label={t("previousClubs")} disabled={!page} onClick={() => setPage(page - 1)}><Icon name="chevron-left" size={18} /></button>
          {page + 1} / {pages}
          <button type="button" data-testid="career-next-clubs" aria-label={t("nextClubs")} disabled={page + 1 === pages} onClick={() => setPage(page + 1)}><Icon name="chevron-right" size={18} /></button>
        </div>}
        <button type="button" onClick={onPlayAgain} data-testid="career-play-again"><Icon name="rotate-ccw" size={14} />{t("end.playAgain")}</button>
      </div>
    </section>
  );
}
