"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { SiteLocale } from "../config/leagues.ts";
import { getCompetitionBySlug } from "../config/competitions.ts";
import { groupByDay, type RoundClub, type RoundGameData } from "../lib/roundGames.ts";
import type { MoverRowData, MoversView, NextUpView } from "../lib/nextUpView.ts";
import { unpackCrest } from "../lib/packCrest.ts";
import { dayHeading, dayRange, shortDay } from "../lib/roundText.ts";
import { CompetitionPicker } from "./CompetitionPicker.tsx";
import { Icon } from "./Icon.tsx";
import { IntentLink } from "./IntentLink.tsx";
import { LocalKickoff } from "./LocalKickoff.tsx";
import { TeamBadge } from "./TeamBadge.tsx";

/** Where the picked competition is remembered (this browser only; the page's address stays the same). */
export const PICKED_KEY = "footsimu.nextUp";

const dateLocale = (locale: string) => (locale === "en" ? "en-GB" : locale);

/** A competition's name, if the config has it. */
function nameOf(slug: string): string | undefined {
  const found = getCompetitionBySlug(slug);
  return found && (found.kind === "cup" ? found.cup : found.league).name;
}

type Loaded = { view: NextUpView } | { none: true; page: string; name: string };

/** The visitor's own time zone once the page runs (the competition's until then, as the server drew it). */
function useZone(fallback: string): string {
  const [zone, setZone] = useState<string | null>(null);
  useEffect(() => {
    setZone(Intl.DateTimeFormat().resolvedOptions().timeZone || null);
  }, []);
  return zone ?? fallback;
}

/**
 * "Next up" and "Biggest movers", one competition at a time: the server's
 * default (the page's language's featured league), or the one picked in the
 * picker (remembered in this browser), whose round is read from
 * /api/next-round (src/lib/nextRoundRoute.ts: the data cache only, kept by the
 * CDN). The fixtures by day, each row linked to its match page; on desktops
 * the movers card beside them (with the rail's ad slot), on phones below.
 */
export function NextUpHub({ initial, defaultSlug, rail }: { initial: NextUpView | null; defaultSlug: string; rail: ReactNode }) {
  const locale = useLocale() as SiteLocale;
  const t = useTranslations("NextUp");
  const [slug, setSlug] = useState(defaultSlug);
  const [loaded, setLoaded] = useState<Loaded | null>(initial ? { view: initial } : { none: true, page: `/${defaultSlug}`, name: nameOf(defaultSlug) ?? "" });
  const [loading, setLoading] = useState(false);
  const cache = useRef(new Map<string, Loaded>(initial ? [[initial.slug, { view: initial }]] : []));
  const asked = useRef(0);

  const pick = (next: string, remember = true) => {
    const name = nameOf(next);
    if (name === undefined) return;
    setSlug(next);
    if (remember) {
      try {
        if (next === defaultSlug) localStorage.removeItem(PICKED_KEY);
        else localStorage.setItem(PICKED_KEY, next);
      } catch {
        // No storage (private mode): the pick lasts as long as the page.
      }
    }
    const ask = ++asked.current;
    const kept = cache.current.get(next);
    if (kept) {
      setLoading(false);
      setLoaded(kept);
      return;
    }
    setLoading(true);
    fetch(`/api/next-round/${locale}/${next}`)
      .then((res) => (res.ok ? (res.json() as Promise<NextUpView | { none: true; page: string }>) : Promise.reject(new Error(String(res.status)))))
      .then(
        (body): Loaded => ("none" in body ? { none: true, page: body.page, name } : { view: body }),
        (): Loaded => ({ none: true, page: `/${next}`, name }),
      )
      .then((result) => {
        if ("view" in result) cache.current.set(next, result);
        if (ask !== asked.current) return;
        setLoaded(result);
        setLoading(false);
      });
  };

  // A competition picked on an earlier visit.
  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(PICKED_KEY);
    } catch {
      return;
    }
    if (saved && saved !== defaultSlug) pick(saved, false);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const view = loaded && "view" in loaded ? loaded.view : null;
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <section aria-labelledby="next-up-title" className="min-w-0" data-testid="home-next-up" data-slug={slug} aria-busy={loading}>
        <div className="nu-head">
          <div className="min-w-0">
            <p className="nu-kicker">{t("label")}</p>
            <h2 id="next-up-title" className="nu-title" aria-live="polite" data-testid="next-up-title">
              {view ? `${view.name} · ${view.round}` : loaded && "none" in loaded ? loaded.name : ""}
            </h2>
            {view && <RoundSub view={view} />}
          </div>
          <CompetitionPicker value={slug} onPick={(s) => pick(s)} />
        </div>
        <div className={loading ? "nu-loading" : undefined}>
          {view ? (
            <RoundList key={view.slug} view={view} />
          ) : (
            <div className="nu-card nu-none" data-testid="next-up-fallback">
              <p>{loading || !loaded ? t("loading") : t("noData", { competition: "none" in loaded ? loaded.name : "" })}</p>
              {loaded && "none" in loaded && !loading && (
                <IntentLink href={loaded.page} className="hub-more ml-0">
                  {t("goTo", { competition: loaded.name })}
                  <Icon name="arrow-right" size={16} />
                </IntentLink>
              )}
            </div>
          )}
        </div>
      </section>
      <aside className="flex min-w-0 flex-col gap-[18px] lg:sticky lg:top-[84px]">
        {rail}
        {view && <MoversCard view={view} />}
      </aside>
    </div>
  );
}

/** "10 matches · Sat 6 Dec – Mon 8 Dec · local kickoff times": the visitor's own days once the page runs. */
function RoundSub({ view }: { view: NextUpView }) {
  const t = useTranslations("NextUp");
  const locale = useLocale();
  const zone = useZone(view.tz);
  const first = view.games[0]?.[1];
  const last = view.games.at(-1)?.[1];
  const range = zone === view.tz && view.initial ? view.initial.range : first && last ? dayRange(first, last, dateLocale(locale), zone) : "";
  return (
    <p className="nu-sub" data-testid="next-up-sub">
      {[t("matches", { count: view.total }), range, t("localTimes")].filter(Boolean).join(" · ")}
    </p>
  );
}

function RoundList({ view }: { view: NextUpView }) {
  const t = useTranslations("NextUp");
  const locale = useLocale();
  const zone = useZone(view.tz);
  const days = useMemo(() => groupByDay(view.games, (g) => g[1], zone), [view.games, zone]);
  const [picked, setPicked] = useState<string | null>(null);
  const selected = days.some(({ day }) => day === picked) ? picked : null;
  const more = view.cup && view.total > view.games.length;
  return (
    <>
      {more && (
        <p className="nu-note" data-testid="next-up-cap">
          <span>{t("showing", { shown: view.games.length, total: view.total })}</span>
          <IntentLink href={view.page} className="hub-more ml-0" data-testid="next-up-see-all">
            {t("seeAll", { total: view.total })}
            <Icon name="arrow-right" size={16} />
          </IntentLink>
        </p>
      )}
      {days.length > 1 && (
        <div className="nu-dates" role="group" aria-label={t("filterDay")}>
          <button type="button" aria-pressed={!selected} onClick={() => setPicked(null)}>{t("allDays")}</button>
          {days.map(({ day, games }) => (
            <button key={day} type="button" aria-pressed={selected === day} onClick={() => setPicked(day)}>
              {shortDay(games[0]![1], dateLocale(locale), zone)}
            </button>
          ))}
        </div>
      )}
      <div className="nu-list">
        {days.filter(({ day }) => !selected || day === selected).map(({ day, games }) => (
          <div key={day} data-testid="next-up-day">
            <h3 className="nu-day">
              <Icon name="calendar-days" size={16} />
              <span className="min-w-0 truncate">{zone === view.tz && view.initial?.days[day] ? view.initial.days[day] : dayHeading(games[0]![1], dateLocale(locale), zone)}</span>
              <span className="nu-count">{t("matches", { count: games.length })}</span>
              {games.some((game) => game[5]) && (
                <span className="nu-labels" aria-hidden><span>{t("home")}</span><span>{t("draw")}</span><span>{t("away")}</span></span>
              )}
            </h3>
            <ol>
              {games.map((game) => (
                <GameRow key={game[0]} game={game} view={view} />
              ))}
            </ol>
          </div>
        ))}
        {more && (
          <IntentLink href={view.page} className="nu-all" data-testid="next-up-see-round">
            {t("seeAllRound", { total: view.total, round: view.round })}
            <Icon name="arrow-right" size={16} />
          </IntentLink>
        )}
      </div>
    </>
  );
}

const team = ([id, name, tla, crest]: RoundClub) => ({ id, name, shortName: name, tla, ...(crest ? { crest: unpackCrest(id, crest)! } : {}) });

function GameRow({ game, view }: { game: RoundGameData; view: NextUpView }) {
  const t = useTranslations("NextUp");
  const locale = useLocale();
  const [id, kickoff, home, away, venue, pct, href, nofollow] = game;
  const format = useMemo(() => new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 0 }), [locale]);
  const [h, d, a] = (pct ?? [0, 0, 0]).map((p) => format.format(p / 100));
  // Mirrored around "vs" from md up: "Coventry [badge] vs [badge] Ipswich" (the home club's name, then its badge;
  // .nu-home puts the badge first again on phones, where the two clubs are stacked).
  const club = (c: RoundClub, side: "home" | "away") => (
    <span className={side === "home" ? "nu-club nu-home" : "nu-club"} data-testid={`next-up-${side}`}>
      {side === "home" && <span className="nu-name">{c[1]}</span>}
      <TeamBadge team={team(c)} size={24} />
      {side === "away" && <span className="nu-name">{c[1]}</span>}
    </span>
  );
  return (
    <li data-testid="next-up-game">
      <IntentLink href={href} rel={nofollow ? "nofollow" : undefined} className="nu-row" aria-label={pct ? t("rowAria", { home: home[1], away: away[1], h: h!, d: d!, a: a! }) : `${home[1]} ${t("vs")} ${away[1]}`}>
        <span className="nu-time">
          <LocalKickoff iso={kickoff} locale={dateLocale(locale)} timeZone={view.tz} yourTime="" timeOnly initial={view.initial?.times[id]} />
        </span>
        <span className="nu-teams">
          {club(home, "home")}
          <span className="nu-vs">{t("vs")}</span>
          {club(away, "away")}
        </span>
        {venue && (
          <span className="nu-venue">
            <Icon name="map-pin" size={12} />
            <span className="truncate">{venue}</span>
          </span>
        )}
        {pct && (
          <span className="nu-prob" data-testid="next-up-odds">
            {[h, d, a].map((value, i) => (
              <span key={i} className={pct[i] === Math.max(...pct) ? "nu-best" : undefined}>{value}</span>
            ))}
          </span>
        )}
        <Icon name="chevron-right" size={18} className="nu-chev" />
      </IntentLink>
    </li>
  );
}

/** "Biggest movers" of the competition shown (a cup: its favourites to go through), with what the bar shows. */
function MoversCard({ view }: { view: NextUpView }) {
  const t = useTranslations("NextUp");
  const movers: MoversView | undefined = view.movers;
  const cup = view.cup;
  return (
    <section aria-labelledby="movers-title" className="nu-card nu-movers" data-testid="home-movers">
      <h2 id="movers-title" className="nu-mv-title">
        <Icon name={cup ? "trophy" : "trending-up"} size={18} className="text-pitch-600 dark:text-green-400" />
        {t(cup ? "cupMoversTitle" : "moversTitle")}
      </h2>
      {movers && movers.rows.length > 0 ? (
        <>
          <p className="mb-2 mt-1 text-[12.5px] text-slate-600 dark:text-zinc-400">{movers.sub}</p>
          <p className="mv-legend" data-testid="movers-legend">
            <span>
              <i className="mv-now" />
              {movers.legend[0]}
            </span>
            {movers.legend[1] && (
              <span>
                <i className="mv-before" />
                {movers.legend[1]}
              </span>
            )}
          </p>
          <ul>
            {movers.rows.map((row) => (
              <MoverRow key={row[0][0]} row={row} />
            ))}
          </ul>
          {movers.link && (
            <IntentLink href={movers.link[0]} className="nu-report" data-testid="movers-report">
              {movers.link[1]}
              <Icon name="arrow-right" size={16} />
            </IntentLink>
          )}
        </>
      ) : (
        <p className="mt-1 text-[13px] text-slate-600 dark:text-zinc-400" data-testid="movers-none">
          {t("moversNone", { competition: view.name })}
        </p>
      )}
    </section>
  );
}

function MoverRow({ row }: { row: MoverRowData }) {
  const [club, line, chip, tone, title, now, before] = row;
  return (
    <li className="mover-row" data-testid="mover-row">
      <TeamBadge team={team(club)} size={28} />
      <span className="min-w-0 flex-1">
        <b className="block truncate font-semibold text-slate-900 dark:text-white">{club[1]}</b>
        <span className="block text-xs text-slate-600 dark:text-zinc-400">{line}</span>
        <span className="mv-bar" aria-hidden>
          <span className="mv-now" style={{ width: `${now}%` }} />
          {before >= 0 && <span className="mv-before" style={{ left: `${before}%` }} />}
        </span>
      </span>
      <span className={tone > 0 ? "mover-chip mover-good" : tone < 0 ? "mover-chip mover-bad" : "mover-chip mover-even"} title={title} data-good={tone > 0}>
        {chip}
      </span>
    </li>
  );
}
