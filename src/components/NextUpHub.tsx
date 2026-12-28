"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { SiteLocale } from "../config/leagues.ts";
import { getCompetitionBySlug } from "../config/competitions.ts";
import { groupByDay, type RoundClub, type RoundGameData } from "../lib/roundGames.ts";
import type { NextUpView } from "../lib/nextUpView.ts";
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
 * CDN). Selecting a fixture updates its preview. Movers follow the matchday.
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
    <div className="home-matchday">
      <section aria-labelledby="next-up-label next-up-title" data-testid="home-next-up" data-slug={slug} aria-busy={loading}>
        <div className="md-head">
          <h2 id="next-up-label" className="section-title">{t("label")}</h2>
          <CompetitionPicker value={slug} onPick={(s) => pick(s)} />
        </div>
        <div className="md-summary">
          <p id="next-up-title" className="md-title" aria-live="polite" data-testid="next-up-title">
            {view ? `${view.name} · ${view.round}` : loaded && "none" in loaded ? loaded.name : ""}
          </p>
          {view && <RoundSub view={view} />}
        </div>
        <div className={loading ? "nu-loading" : undefined}>
          {view ? (
            <RoundList key={view.slug} view={view} />
          ) : (
            <div className="nu-none" data-testid="next-up-fallback">
              <p>{loading || !loaded ? t("loading") : t("noData", { competition: "none" in loaded ? loaded.name : "" })}</p>
              {loaded && "none" in loaded && !loading && (
                <IntentLink href={loaded.page} className="hub-more">
                  {t("goTo", { competition: loaded.name })}
                  <Icon name="arrow-right" size={16} />
                </IntentLink>
              )}
            </div>
          )}
        </div>
      </section>
      {view && <MoversCard view={view} />}
      {rail}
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
    <p className="md-sub" data-testid="next-up-sub">
      {[t("matches", { count: view.total }), range, t("localTimes")].filter(Boolean).join(" · ")}
    </p>
  );
}

const team = ([id, name, tla, crest]: RoundClub) => ({ id, name, shortName: name, tla, ...(crest ? { crest: unpackCrest(id, crest)! } : {}) });

function RoundList({ view }: { view: NextUpView }) {
  const t = useTranslations("NextUp");
  const locale = dateLocale(useLocale());
  const zone = useZone(view.tz);
  const days = useMemo(() => groupByDay(view.games, g => g[1], zone), [view.games, zone]);
  const [match, setMatch] = useState(view.games[0]?.[0]);
  const index = Math.max(0, view.games.findIndex(g => g[0] === match));
  const game = view.games[index];
  const day = days.find(d => d.games.some(g => g[0] === match)) ?? days[0];
  const agenda = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = agenda.current;
    if (!root) return;
    for (const button of root.querySelectorAll<HTMLElement>('button[aria-pressed="true"]')) {
      const box = button.getBoundingClientRect();
      const parent = button.parentElement!;
      const bounds = parent.getBoundingClientRect();
      if (box.bottom > bounds.bottom || box.top < bounds.top) parent.scrollTop += box.top - bounds.top;
      if (box.left < bounds.left || box.right > bounds.right) parent.scrollLeft += box.left - bounds.left;
    }
  }, [match, zone]);
  const initial = zone === view.tz ? view.initial : undefined;
  if (!day || !game) return null;
  const [id, kickoff, home, away, venue, pct, href, nofollow] = game;
  const move = (offset: number) => setMatch(view.games[(index + offset + view.games.length) % view.games.length]![0]);
  const clock = (fixture: RoundGameData) => (
    <LocalKickoff iso={fixture[1]} locale={locale} timeZone={view.tz} yourTime="" timeOnly initial={view.initial?.times[fixture[0]]} />
  );
  const side = (club: RoundClub) => <div className="md-side" key={club[0]}><TeamBadge team={team(club)} size={72} /><strong>{club[1]}</strong></div>;
  return (
    <div className="md-board">
      <div className="md-stadium">
        <svg className="md-field" viewBox="0 0 560 300" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.4">
          <path d="M280 0v300M0 56h82v188H0m0-55h29v-78H0M560 56h-82v188h82m0-55h-29v-78h29" />
          <path d="M82 109a51 51 0 0 1 0 82m396 0a51 51 0 0 1 0-82" />
          <circle cx="280" cy="150" r="52" />
          <path d="M52 150h.1m228 0h.1m228 0h.1" strokeLinecap="round" strokeWidth="5" />
        </svg>
        <div className="md-controls">
          <button type="button" disabled={view.games.length < 2} aria-label={t("prevGame")} onClick={() => move(-1)}><Icon name="chevron-left" size={18} /></button>
          <span>{initial?.days[day.day] ?? dayHeading(kickoff, locale, zone)}</span>
          <button type="button" disabled={view.games.length < 2} aria-label={t("nextGame")} onClick={() => move(1)}><Icon name="chevron-right" size={18} /></button>
        </div>
        <div className="md-clash" aria-live="polite" aria-atomic="true">
          {side(home)}
          <div className="md-clock">{clock(game)}<small>{t("vs")}</small></div>
          {side(away)}
        </div>
        {venue && <div className="md-ground"><Icon name="map-pin" size={14} />{venue}</div>}
        {pct && (
          <div className="md-chances" data-testid="next-up-odds">
            {[t("home"), t("draw"), t("away")].map((label, i) => (
              <div key={label}>{label}<b>{pct[i]}%</b></div>
            ))}
            <div className="md-meter" aria-hidden>{pct.map((n,i) => <i key={i} style={{ flexGrow: n }} />)}</div>
          </div>
        )}
        <IntentLink href={href} rel={nofollow ? "nofollow" : undefined} className="md-open">
          {view.cup ? t("goTo", { competition: view.name }) : t("openGame")} <Icon name="arrow-right" size={17} />
        </IntentLink>
      </div>
      <div className="md-agenda" ref={agenda}>
        <div className="md-tabs" role="group" aria-label={t("filterDay")}>
          {days.map(d => (
            <button key={d.day} type="button" aria-pressed={d === day} onClick={() => setMatch(d.games[0]![0])}>
              {initial?.tabs[d.day] ?? shortDay(d.games[0]![1], locale, zone)} <b>{d.games.length}</b>
            </button>
          ))}
        </div>
        <div className="md-games" data-testid="next-up-day" key={day.day}>
          {day.games.map(g => (
            <button type="button" key={g[0]} aria-pressed={id === g[0]} onClick={() => setMatch(g[0])} data-testid="next-up-game">
              <span>{g[2][1]}<TeamBadge team={team(g[2])} size={26} /></span>
              {clock(g)}
              <span><TeamBadge team={team(g[3])} size={26} />{g[3][1]}</span>
            </button>
          ))}
        </div>
        <IntentLink href={view.page} className="md-round">{t("goTo", { competition: view.name })}<Icon name="arrow-right" size={15} /></IntentLink>
      </div>
    </div>
  );
}

function MoversCard({ view }: { view: NextUpView }) {
  const t = useTranslations("NextUp");
  const movers = view.movers;
  return (
    <section className="md-movers" data-testid="home-movers" aria-labelledby="movers-title">
      <div className="md-mhead">
        <div><h2 id="movers-title" className="section-title">{t(view.cup ? "cupMoversTitle" : "moversTitle")}</h2>
          <p>{movers?.rows.length ? (view.cup ? movers.legend[0] : movers.sub) : t("moversNone", { competition: view.name })}</p>
        </div>
        {movers?.link && <IntentLink className="hub-more" href={movers.link[0]} data-testid="movers-report">{movers.link[1]} <Icon name="arrow-right" size={16} /></IntentLink>}
      </div>
      {movers?.rows.length ? <ul className="md-changes">
        {movers.rows.map(([club, line, chip, tone, title, now, before]) => (
          <li key={club[0]} data-testid="mover-row" data-tone={tone}>
            <div className="md-identity">
              <TeamBadge team={team(club)} size={32} />
              <div><strong>{club[1]}</strong><small>{line.replace(/\s+\d+\s*%\s*→.*$/, "")}</small></div>
            </div>
            <div className="md-shift">
              {before >= 0 && <>{before}% <Icon name="arrow-right" size={15} /></>}
              <b>{now}%</b>
              {before >= 0 && <span title={title}><Icon name={now > before ? "trending-up" : "trending-down"} size={15} />{chip}</span>}
            </div>
          </li>
        ))}
      </ul> : null}
    </section>
  );
}
