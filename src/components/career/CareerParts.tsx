"use client";

import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import * as K from "../../lib/career/constants.ts";
import { neighbourLeague, levelBars, type CareerData } from "../../lib/career/data.ts";
import { points, roleOf, type TableRow } from "../../lib/career/engine.ts";
import { expectedMinutes, seasons, summary, type BlockRecord, type CareerState, type Option, type SeasonRecord } from "../../lib/career/game.ts";
import { divisionOf } from "../../lib/career/divisions.ts";
import { crestLoader } from "../../lib/crestImage.ts";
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
/** A second choice (decline, retire): outlined. Only classes the site already has (its one stylesheet doesn't grow). */
const BTN_SECOND =
  "inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-300 px-4 py-2 text-sm font-bold text-zinc-800 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-100 dark:hover:bg-zinc-800";

const SHOW_CRESTS = process.env.NEXT_PUBLIC_SHOW_CRESTS !== "false";

/**
 * A club's crest at the size drawn (ESPN's resizer, as TeamBadge asks it, src/lib/crestImage.ts), or TeamBadge's disc
 * with its code when it has none or its crest doesn't load. Its own, not TeamBadge: next/image's props would join the
 * header search's lazy chunk to this page's and split it anew on every page.
 */
function CrestBadge({ data, id, size }: { data: CareerData; id: number; size: 16 | 20 | 24 | 28 | 32 }) {
  const club = data.club.get(id);
  const [loaded, setLoaded] = useState("");
  const src = SHOW_CRESTS && club?.crest;
  const width = size === 32 ? 50 : size;
  const one = src && crestLoader({ src, width });
  const two = src && crestLoader({ src, width: width * 2 });
  return (
    <span aria-hidden style={{ width: size, height: size, position: "relative", flexShrink: 0 }}>
      <span style={{ opacity: two && loaded === two ? 0 : 1 }} className={`team-disc disc-${size} hue-${id % 10}`}>{(club?.tla ?? "?").slice(0, 3)}</span>
      {two && (
        // eslint-disable-next-line @next/next/no-img-element -- ESPN resizer or a local crest
        <img key={two} src={two} srcSet={one !== src ? `${one} 1x, ${two} 2x` : undefined} alt="" width={size} height={size}
          loading="lazy" className={`crest-${size}`} style={{ position: "absolute", inset: 0, opacity: loaded === two ? 1 : 0 }}
          onLoad={() => setLoaded(two)} onError={() => setLoaded("")} />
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

/** 1-5 filled bars, with the level said in words. */
function Bars({ count, label }: { count: number; label: string }) {
  return (
    <span className="inline-flex items-end gap-0.5" role="img" aria-label={label}>
      {[1, 2, 3, 4, 5].map((i) => (
        <span key={i} className={`rounded-sm ${i <= count ? "bg-pitch-600" : "bg-zinc-200 dark:bg-zinc-700"}`} style={{ width: 4, height: 4 + i * 2 }} />
      ))}
    </span>
  );
}

/** The player: name, position, country, age, rating and value, and his club. */
export function CareerHeader({ view, ovr }: { view: CareerView; ovr: number }) {
  const t = useTranslations("Career");
  const tc = useTranslations("Countries");
  const { state, data } = view;
  const last = state.blocks.at(-1)?.seasons.at(-1);
  const totals = summary(state);
  return (
    <section className="lp-card" aria-label={t("player")} data-testid="career-header">
      <div data-rating="">
        {t("ovr")}
        <strong key={ovr} data-testid="career-ovr">{ovr}</strong>
      </div>
      <div className="min-w-0">
        <p className="text-base font-extrabold text-zinc-900 dark:text-white">
          {state.setup.name || t("namePlaceholder")}
          {state.setup.number ? <span className="ml-1.5 font-semibold text-zinc-500 dark:text-zinc-400">{t("shirt", { number: state.setup.number })}</span> : null}
        </p>
        <p className="flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
          <SpriteFlag sprite={view.sprite} code={view.flagOf(state.setup.country)} />
          {tc(state.setup.country)} · {t(`pos.${state.setup.position}`)}
          {state.setup.foot ? ` · ${t(`footed.${state.setup.foot}`)}` : ""} · {t("age", { age: state.retired ? (last?.age ?? state.age) : state.age })}
        </p>
      </div>
      <dl className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
        <div>
          <dt className="text-zinc-500 dark:text-zinc-400">{t("value")}</dt>
          <dd className="text-lg font-extrabold tabular-nums text-zinc-900 dark:text-white" data-testid="career-value">
            {money(last?.value ?? K.VALUE_BASE, view.locale)}
          </dd>
        </div>
        {state.club !== null && (
          <div>
            <dt className="text-zinc-500 dark:text-zinc-400">{t("club")}</dt>
            <dd className="flex items-center gap-1.5 pt-1 font-bold text-zinc-900 dark:text-white">
              <CrestBadge data={data} id={state.club} size={20} />
              {clubName(data, state.club)}
              {state.parent !== null && <span className="font-normal text-zinc-500 dark:text-zinc-400">({t("onLoan")})</span>}
            </dd>
          </div>
        )}
      </dl>
      <dl data-totals="" aria-label={t("totals")}>
        <div><dt>{t("end.apps")}</dt><dd>{totals.apps}</dd></div>
        <div><dt>{t("end.goals")}</dt><dd>{totals.goals}</dd></div>
        <div><dt>{t("end.assists")}</dt><dd>{totals.assists}</dd></div>
        {K.PROFILES[K.PROFILE[state.setup.position]].cleanSheets &&
          <div><dt>{t("end.cleanSheets")}</dt><dd>{totals.cleanSheets}</dd></div>}
        <div><dt>{t("end.titles")}</dt><dd><Icon name="trophy" size={16} />{totals.titles.length}</dd></div>
      </dl>
    </section>
  );
}

/** Only the presentation runs on a timer. The full block is saved before the first frame. */
export function SeasonReveal({ view, onFinish }: { view: CareerView; onFinish: () => void }) {
  const t = useTranslations("Career");
  const { state, data } = view;
  const block = state.blocks.at(-1)!;
  const [index, setIndex] = useState(0);
  const season = block.seasons[index]!;
  const previous = block.seasons[index - 1] ?? state.blocks.at(-2)?.seasons.at(-1);
  const before = previous?.ovr ?? K.START_OVR;
  const [rating, setRating] = useState(before);
  const skip = useRef<HTMLButtonElement>(null);
  const milestone = season.title || season.promoted || season.relegated;
  const duration = milestone ? 2100 : 1450;
  const direction = season.promoted ? "up" : season.relegated ? "down" : null;
  const destination = direction && neighbourLeague(data, season.league, direction);
  const defensive = K.PROFILES[K.PROFILE[state.setup.position]].cleanSheets;

  useEffect(() => {
    skip.current?.focus({ preventScroll: true });
    skip.current?.closest("section")?.scrollIntoView({ block: "center" });
  }, []);

  useEffect(() => {
    const start = performance.now();
    let frame: number;
    function tick(now: number) {
      const progress = Math.min(1, Math.max(0, (now - start - 180) / 650));
      setRating(Math.round(before + (season.ovr - before) * (1 - (1 - progress) ** 3)));
      if (progress < 1) frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    const timer = window.setTimeout(() => {
      if (index + 1 === block.seasons.length) onFinish();
      else setIndex(index + 1);
    }, duration);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [before, season, duration, block, index, onFinish]);

  return (
    <section data-testid="career-reveal" data-outcome={direction ?? (season.title ? "title" : "normal")}
      onKeyDown={event => { if (event.key === "Escape") onFinish(); }}>
      <div data-progress="" aria-hidden="true">
        {block.seasons.map((s, i) => <span key={s.age}>
          {i <= index && <i style={{ animationDuration: i === index ? `${duration}ms` : "0ms" }} />}
        </span>)}
      </div>
      <div data-recap="" key={season.age} aria-live="polite" aria-atomic="true">
        <p>{t("age", { age: season.age })} · {data.league.get(season.league)?.name}</p>
        <div data-emblem=""><CrestBadge data={data} id={season.club} size={32} /></div>
        <h2>{clubName(data, season.club)}</h2>
        <div data-scoreline="">
          <strong>{t("finish")} #{season.place}</strong>
          <strong>{t("ovr")} <span aria-hidden>{rating}</span><span className="sr-only">{season.ovr}</span></strong>
        </div>
        <dl>
          <div><dt>{t("end.apps")}</dt><dd>{season.apps}</dd></div>
          <div><dt>{t("end.goals")}</dt><dd>{season.goals}</dd></div>
          <div><dt>{t("end.assists")}</dt><dd>{season.assists}</dd></div>
          {defensive && <div><dt>{t("end.cleanSheets")}</dt><dd>{season.cleanSheets}</dd></div>}
        </dl>
        <div data-moment="">
          {season.title && <strong><Icon name="trophy" size={20} />{t("timeline.titles", { count: 1 })}</strong>}
          {direction && <strong>
            <Icon name={season.promoted ? "trending-up" : "trending-down"} size={20} />
            {t(season.promoted ? "timeline.promoted" : "timeline.relegated")} · {destination?.name}
          </strong>}
          {!milestone && <strong>{t("value")} · {money(season.value, view.locale)}</strong>}
        </div>
      </div>
      <button ref={skip} type="button" data-testid="career-skip" onClick={onFinish}>
        {t("skip")} <Icon name="arrow-right" size={16} />
      </button>
    </section>
  );
}

/** The last decision's actual seasons, with a direct route to each league table. */
export function SeasonReport({ view }: { view: CareerView }) {
  const t = useTranslations("Career");
  const { state, data } = view;
  const block = state.blocks.at(-1)!;
  const previous = state.blocks.at(-2)?.seasons.at(-1)?.ovr ?? K.START_OVR;
  const change = block.seasons.at(-1)!.ovr - previous;
  const [expanded, setExpanded] = useState<number | null>(null);
  const id = useId();
  const selected = block.seasons.find(s => s.age === expanded);
  const defensive = K.PROFILES[K.PROFILE[state.setup.position]].cleanSheets;
  return (
    <section data-report="" className="lp-card" aria-labelledby={id}>
      <div data-mast="">
        <CrestBadge data={data} id={block.club} size={32} />
        <div>
          <p>{t("report")}</p>
          <h2 id={id}>{clubName(data, block.club)}</h2>
        </div>
        <strong data-change={Math.sign(change)}>{t("ovr")} {change > 0 ? "+" : ""}{change}</strong>
      </div>
      <div data-results="">
        <div aria-hidden="true">
          <span>{t("ageLabel")}</span>
          <span>{t("table.pos")}</span>
          <span>{t("end.apps")}</span>
          <span>{t(defensive ? "sheets" : "end.goals")}</span>
          <span>{t(defensive ? "end.goals" : "ast")}</span>
          <span>{t("ovr")}</span>
        </div>
        {block.seasons.map((s, i) => (
          <button type="button" key={s.age} data-testid="career-result" aria-expanded={expanded === s.age}
            aria-controls={id + "-table"} onClick={() => setExpanded(s.age === expanded ? null : s.age)}
            style={{ animationDelay: `${i * 80}ms` }}>
            <span>{t("age", { age: s.age })}<small>{data.league.get(s.league)?.name}</small></span>
            <span><span className="sr-only">{t("finish")} </span>#{s.place}</span>
            <span><span className="sr-only">{t("end.apps")} </span>{s.apps}</span>
            {defensive && <span><span className="sr-only">{t("end.cleanSheets")} </span>{s.cleanSheets}</span>}
            <span><span className="sr-only">{t("end.goals")} </span>{s.goals}</span>
            {!defensive && <span><span className="sr-only">{t("end.assists")} </span>{s.assists}</span>}
            <strong><span className="sr-only">{t("ovr")} </span>{s.ovr}</strong>
            <Icon name="chevron-down" className={expanded === s.age ? "rotate-180" : ""} size={14} />
            {(s.title || s.promoted || s.relegated || s.captain) && (
              <span data-honours="">
                {s.title && <b><Icon name="trophy" size={14} />{t("timeline.titles", { count: 1 })}</b>}
                {s.promoted && <b><Icon name="trending-up" size={14} />{t("timeline.promoted")}</b>}
                {s.relegated && <b data-down=""><Icon name="trending-down" size={14} />{t("timeline.relegated")}</b>}
                {s.captain && <b><Icon name="shield" size={14} />{t("timeline.captain")}</b>}
              </span>
            )}
          </button>
        ))}
      </div>
      <p data-hint=""><Icon name="table" size={14} />{t("openSeason")}</p>
      <div id={id + "-table"} data-standings="">
        {selected && <SeasonTable season={selected} data={data} />}
      </div>
    </section>
  );
}

/** A club offer: crest, club, league and country, level and rank, the role he'd expect, the title odds (the opening offers). */
function OfferCard({ view, club, loan, onPick, index }: { view: CareerView; club: number; loan: boolean; onPick: (i: number) => void; index: number }) {
  const t = useTranslations("Career");
  const tc = useTranslations("Countries");
  const { data, state } = view;
  const c = data.club.get(club)!;
  const league = data.league.get(divisionOf(data, state, club))!;
  const rank = state.rosters ? state.rosters[league.code]!.indexOf(club) + 1 : c.rank;
  const bars = levelBars(c.q);
  const minutes = expectedMinutes(data, state, club);
  const role = roleOf(minutes);
  return (
    <li>
      <button
        type="button"
        onClick={() => onPick(index)}
        className="flex h-full w-full flex-col gap-2 rounded-xl border border-zinc-200 bg-white p-3 text-left hover:border-pitch-600 dark:border-zinc-700 dark:bg-zinc-900"
        data-testid="career-offer"
      >
        <span data-club="">
          <CrestBadge data={data} id={club} size={32} />
          <span className="min-w-0">
            <span className="block truncate text-sm font-extrabold text-zinc-900 dark:text-white">{c.name}</span>
            <span className="flex items-center gap-1 text-[11px] text-zinc-500 dark:text-zinc-400">
              <SpriteFlag sprite={view.sprite} code={league.flag} />
              <span className="truncate">
                {league.name} · {tc(league.country)}
              </span>
            </span>
          </span>
        </span>
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-zinc-600 dark:text-zinc-300">
          <span className="inline-flex items-center gap-1">
            <Bars count={bars} label={t("offer.level", { bars })} />
            {t("offer.rank", { rank, count: league.clubs.length })}
          </span>
          <span className="font-semibold">{t(`role.${role}`)}</span>
          {loan && (
            <span className="inline-flex items-center gap-1">
              <Icon name="shuffle" size={12} />
              {t("loan")}
            </span>
          )}
          {state.decision?.kind === "academy" && c.odds !== undefined && <span>{t("offer.odds", { odds: c.odds })}</span>}
        </span>
        <span data-minutes="">
          <span>{t("minutes")} <strong>{Math.round(minutes * 100)}%</strong></span>
          <span><span style={{ width: `${minutes * 100}%` }} /></span>
        </span>
        <Icon name="arrow-right" size={18} />
      </button>
    </li>
  );
}

/** The current decision: its title, a line on it, its options. */
export function DecisionCard({ view, onPick }: { view: CareerView; onPick: (i: number) => void }) {
  const t = useTranslations("Career");
  const tc = useTranslations("Countries");
  const { data, state } = view;
  const decision = state.decision!;
  const current = state.club === null ? "" : clubName(data, state.club);
  const league = state.league ? data.league.get(state.league)!.name : "";
  const title = decision.kind === "event" ? t(`events.${decision.event}.title`) : t(`decision.${decision.kind}`);
  const intro =
    decision.kind === "event"
      ? t(`events.${decision.event}.text`)
      : t(`intro.${decision.kind}`, { country: tc(state.setup.country), club: current, league, age: state.age });
  const label = (option: Option): string => {
    if (option.kind === "retire") return t("option.retire");
    if (option.kind === "accept") return t(`events.${decision.event}.accept`);
    if (option.kind === "decline") return t(`events.${decision.event}.decline`);
    if (option.kind === "stay") {
      if (decision.kind === "return") return t("option.return", { club: clubName(data, state.parent!) });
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
    <section className="lp-card space-y-3 p-4" aria-labelledby="career-decision-title" data-testid="career-decision" data-kind={decision.kind}>
      <div>
        {state.blocks.length > 0 && <p data-next="">{t("nextDecision")}</p>}
        <h2 id="career-decision-title" className="lp-h2 text-base">
          {title}
        </h2>
        <p className="mt-0.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">{intro}</p>
        {decision.kind === "academy" && (
          <p className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-zinc-800 dark:text-zinc-200" data-testid="career-scout">
            <span className="inline-flex" role="img" aria-label={t("scoutStars", { stars: state.scout })}>
              {[1, 2, 3, 4, 5].map((i) => (
                <Icon key={i} name="sparkles" size={14} className={i <= state.scout ? "text-amber-500" : "text-zinc-300 dark:text-zinc-700"} />
              ))}
            </span>
            {t("scoutNote")}
          </p>
        )}
      </div>
      {clubs.length > 0 && (
        <ul data-offers="">
          {clubs.map(({ o, i }) => (
            <OfferCard key={i} view={view} club={(o as { club: number }).club} loan={Boolean((o as { loan?: boolean }).loan)} onPick={onPick} index={i} />
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        {others.map(({ o, i }) => (
          <button key={i} type="button" onClick={() => onPick(i)} className={o.kind === "decline" || o.kind === "retire" ? BTN_SECOND : BTN} data-testid={`career-option-${o.kind}`}>
            {label(o)}
          </button>
        ))}
      </div>
    </section>
  );
}

/** A season's final table: Pos, Club, P, W, D, L, GF, GA, GD, Pts (phones: Pos, Club, Pts, GD, P). */
function SeasonTable({ data, season }: { data: CareerData; season: SeasonRecord }) {
  const t = useTranslations("Career");
  const league = data.league.get(season.league);
  const cell = "px-1.5 py-1 text-right tabular-nums";
  const wide = `${cell} hidden sm:table-cell`;
  const narrow = `${cell} sm:hidden`;
  const gd = (r: TableRow) => (r[5] - r[6] > 0 ? `+${r[5] - r[6]}` : String(r[5] - r[6]));
  return (
    <table className="w-full text-xs" data-testid="career-table">
      <caption className="pb-1 text-left text-xs font-bold text-zinc-800 dark:text-zinc-200">
        {t("table.caption", { league: league?.name ?? season.league, age: season.age })}
        <span data-line="">{t("ovr")} {season.ovr} · {t("stats.apps", { count: season.apps })} · {t("stats.goals", { count: season.goals })} · {t("stats.assists", { count: season.assists })}</span>
        {league && <span data-zones="">
          {league.up > 0 && <span data-zone="up">{t("timeline.promoted")}</span>}
          {league.down > 0 && <span data-zone="down">{t("timeline.relegated")}</span>}
        </span>}
      </caption>
      <thead className="text-[11px] text-zinc-500 dark:text-zinc-400">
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
            <tr key={r[0]} className={`border-t border-zinc-100 dark:border-zinc-800 ${own ? "bg-pitch-50 font-bold dark:bg-pitch-900/40" : ""}`} {...(own ? { "data-testid": "career-table-own" } : {})}>
              <td data-zone={league && i < league.up ? "up" : league && i >= season.table.length - league.down ? "down" : undefined} className="px-1.5 py-1 tabular-nums">{i + 1}</td>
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

/** A block of the timeline: club, ages, rating, apps, goals, assists, loan and title markers, its tables in a drawer. */
function BlockRow({ data, block, selection }: { data: CareerData; block: BlockRecord; selection?: { age: number } }) {
  const t = useTranslations("Career");
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (selection !== undefined) setOpen(true);
  }, [selection]);
  const id = useId();
  const first = block.seasons[0]!;
  const last = block.seasons.at(-1)!;
  const sum = (k: "apps" | "goals" | "assists" | "cleanSheets") => block.seasons.reduce((n, s) => n + s[k], 0);
  const titles = block.seasons.filter((s) => s.title).length;
  const ages = first.age === last.age ? String(first.age) : `${first.age}-${last.age}`;
  return (
    <li className="py-2.5" data-testid="career-block">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="flex min-w-0 items-center gap-2">
          <CrestBadge data={data} id={block.club} size={24} />
          <span className="min-w-0">
            <span className="block truncate text-sm font-bold text-zinc-900 dark:text-white">{clubName(data, block.club)}</span>
            <span className="block text-[11px] text-zinc-500 dark:text-zinc-400">{t("timeline.ages", { ages, seasons: block.seasons.length })}</span>
          </span>
        </span>
        <span className="flex flex-wrap items-center gap-x-3 text-xs tabular-nums text-zinc-700 dark:text-zinc-300">
          <span>
            {t("ovr")} {last.ovr}
          </span>
          <span>{t("stats.apps", { count: sum("apps") })}</span>
          <span>{t("stats.goals", { count: sum("goals") })}</span>
          <span>{t("stats.assists", { count: sum("assists") })}</span>
          {block.loan && (
            <span className="inline-flex items-center gap-1 font-semibold">
              <Icon name="shuffle" size={12} />
              {t("loan")}
            </span>
          )}
          {titles > 0 && (
            <span className="inline-flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-400">
              <Icon name="trophy" size={12} />
              {t("timeline.titles", { count: titles })}
            </span>
          )}
          {block.seasons.some((s) => s.promoted) && (
            <span className="inline-flex items-center gap-1">
              <Icon name="trending-up" size={12} />
              {t("timeline.promoted")}
            </span>
          )}
          {block.seasons.some((s) => s.relegated) && (
            <span className="inline-flex items-center gap-1">
              <Icon name="trending-down" size={12} />
              {t("timeline.relegated")}
            </span>
          )}
          {block.seasons.some((s) => s.captain) && (
            <span className="inline-flex items-center gap-1">
              <Icon name="shield" size={12} />
              {t("timeline.captain")}
            </span>
          )}
        </span>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
          className="ml-auto inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2 py-1 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
          data-testid="career-full-table"
        >
          <Icon name="table" size={12} />
          {t("timeline.fullTable")}
          <Icon name="chevron-down" size={12} className={open ? "rotate-180" : ""} />
        </button>
      </div>
      <div id={id} hidden={!open} className="mt-2 space-y-3 overflow-x-auto">
        {open && block.seasons.map((s) => <SeasonTable key={s.age} data={data} season={s} />)}
      </div>
    </li>
  );
}

/** The most recent season is selected until the player explores an earlier year. */
export function RatingHistory({ view, onSelect }: { view: CareerView; onSelect: (age: number) => void }) {
  const t = useTranslations("Career");
  const years = seasons(view.state);
  const [index, setIndex] = useState(years.length - 1);
  const bars = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (bars.current) bars.current.scrollLeft = bars.current.scrollWidth;
  }, []);
  const year = years[index]!;
  const low = Math.min(...years.map(y => y.ovr)) - 5;
  const range = Math.max(...years.map(y => y.ovr)) - low;
  return (
    <div data-history="">
      <div>
        <strong>{t("history")}</strong>
        <span>{t("age", { age: year.age })} · {clubName(view.data, year.club)}</span>
      </div>
      <div ref={bars} data-bars="">
        {years.map((y, i) => (
          <button type="button" key={y.age} data-testid="career-year" aria-pressed={i === index} onClick={() => { setIndex(i); onSelect(y.age); }}
            aria-label={`${t("age", { age: y.age })}, ${t("ovr")} ${y.ovr}`}>
            <span style={{ height: `${100 * (y.ovr - low) / range}%` }} />
            {y.age}
          </button>
        ))}
      </div>
      <dl aria-live="polite">
        <div><dt>{t("ovr")}</dt><dd>{year.ovr}</dd></div>
        <div><dt>{t("finish")}</dt><dd>#{year.place}</dd></div>
        <div><dt>{t("end.apps")}</dt><dd>{year.apps}</dd></div>
        <div><dt>{t("end.goals")}</dt><dd>{year.goals}</dd></div>
        <div><dt>{t("end.assists")}</dt><dd>{year.assists}</dd></div>
        {K.PROFILES[K.PROFILE[view.state.setup.position]].cleanSheets &&
          <div><dt>{t("end.cleanSheets")}</dt><dd>{year.cleanSheets}</dd></div>}
      </dl>
    </div>
  );
}

export function Timeline({ view, selection }: { view: CareerView; selection?: { age: number } }) {
  const t = useTranslations("Career");
  const { state, data } = view;
  if (!state.blocks.length) return null;
  return (
    <section className="lp-card p-4" aria-labelledby="career-timeline-title">
      <h2 id="career-timeline-title" className="lp-h2">
        {t("timeline.title")}
      </h2>
      <ol className="mt-1 divide-y divide-zinc-100 dark:divide-zinc-800">
        {[...state.blocks].reverse().map((block, i) => (
          <BlockRow key={state.blocks.length - i} data={data} block={block} selection={block.seasons.some(s => s.age === selection?.age) ? selection : undefined} />
        ))}
      </ol>
    </section>
  );
}

/** The end card: peaks, totals, clubs, trophies, and a new game. */
export function EndSummary({ view, onPlayAgain }: { view: CareerView; onPlayAgain: () => void }) {
  const t = useTranslations("Career");
  const { state, data } = view;
  const s = summary(state);
  const keeper = K.PROFILES[K.PROFILE[state.setup.position]].cleanSheets;
  const stats: [string, string][] = [
    [t("end.peakOvr"), String(s.peakOvr)],
    [t("end.peakValue"), money(s.peakValue, view.locale)],
    [t("end.seasons"), String(s.seasons)],
    [t("end.apps"), String(s.apps)],
    [t("end.goals"), String(s.goals)],
    [t("end.assists"), String(s.assists)],
    ...(keeper ? [[t("end.cleanSheets"), String(s.cleanSheets)] as [string, string]] : []),
    [t("end.titles"), String(s.titles.length)],
  ];
  return (
    <section className="lp-card space-y-4 p-4" aria-labelledby="career-end-title" data-testid="career-end">
      <h2 id="career-end-title" className="lp-h2 text-base">
        {t("end.title")}
      </h2>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {stats.map(([k, v]) => (
          <div key={k} className="rounded-xl bg-zinc-50 p-2.5 dark:bg-zinc-800/60">
            <dt className="text-[11px] text-zinc-500 dark:text-zinc-400">{k}</dt>
            <dd className="text-lg font-extrabold tabular-nums text-zinc-900 dark:text-white">{v}</dd>
          </div>
        ))}
      </dl>
      <div>
        <h3 className="text-xs font-bold text-zinc-800 dark:text-zinc-200">{t("end.clubs")}</h3>
        <ul className="mt-2 grid gap-2 sm:grid-cols-3">
          {s.clubs.map((c) => (
            <li key={c.club} className="flex items-center gap-2 rounded-xl border border-zinc-200 p-2.5 dark:border-zinc-700">
              <CrestBadge data={data} id={c.club} size={28} />
              <span className="min-w-0 text-xs">
                <span className="block truncate font-bold text-zinc-900 dark:text-white">{clubName(data, c.club)}</span>
                <span className="text-zinc-500 dark:text-zinc-400">
                  {t("end.clubLine", { seasons: c.seasons, apps: c.apps, goals: c.goals })}
                  {c.loan ? ` · ${t("loan")}` : ""}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <h3 className="text-xs font-bold text-zinc-800 dark:text-zinc-200">{t("end.trophies")}</h3>
        {s.titles.length ? (
          <ul className="mt-2 space-y-1 text-xs text-zinc-700 dark:text-zinc-300">
            {s.titles.map((title) => (
              <li key={title.age} className="flex items-center gap-1.5">
                <Icon name="trophy" size={14} className="text-amber-600 dark:text-amber-400" />
                {t("end.trophy", { league: data.league.get(title.league)?.name ?? title.league, club: clubName(data, title.club), age: title.age })}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">{t("end.noTrophies")}</p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={onPlayAgain} className={BTN} data-testid="career-play-again">
          <Icon name="rotate-ccw" size={14} />
          {t("end.playAgain")}
        </button>
      </div>
    </section>
  );
}
