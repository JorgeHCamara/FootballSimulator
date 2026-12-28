"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Icon } from "../../../components/Icon.tsx";
import { FanBadge } from "./FanBadge.tsx";
import { Flag } from "../../../components/Flag.tsx";
import { foldText } from "../../../lib/competitionSearch.ts";
import { EUROPE, SOUTH_AMERICA, SEASON_DAYS, promotionLimit, rank, type Club, type Country, type Cup, type League, type Season } from "../../../lib/fanLeagues.ts";
import { DAY, useFanState, type LiveState } from "./useFanState.ts";
import { Standings } from "./Standings.tsx";
import { ContinentalCups, CUP_NAMES, CUP_ZONE, activeCup, places } from "./ContinentalCups.tsx";
import type { Locale } from "../../../i18n/routing.ts";
import type { FanCopy } from "./copy.ts";
import { InviteButton, ShareInvite } from "./ShareInvite.tsx";
import { invites } from "./invite.ts";

type Props = { t: FanCopy; locale: Locale; leagues: League[] };
type Panel = "rules" | "history" | "find" | "choose" | "countries" | "club" | "success";
type View = { country: Country; tier: 0 | 1 };

function locate(id: number, leagues: League[], season: Season) {
  const league = leagues.find(l => l.clubs.some(c => c.id === id))!;
  const tier: 0 | 1 = season.divisions[league.country][0].includes(id) ? 0 : 1;
  return { league, tier, club: league.clubs.find(c => c.id === id)! };
}

function Modal({ close, label, dismiss, children, busy }: { close: () => void; label: string; dismiss: string; children: ReactNode; busy: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.querySelector("input")?.focus();
    return () => dialog.close();
  }, []);
  return <dialog ref={ref} className="fl-modal" aria-label={label}
    onCancel={e => { e.preventDefault(); if (!busy) close(); }}
    onClick={e => { if (e.target === ref.current && !busy) close(); }}>
    <div>
      <button className="fl-close" type="button" aria-label={dismiss} disabled={busy} onClick={close}><Icon name="x" size={20} /></button>
      {children}
    </div>
  </dialog>;
}

function Countdown({ state, season = false }: { state: LiveState; season?: boolean }) {
  const { now, receivedAt } = state;
  const remaining = season && state.season.startDay !== null
    ? (state.season.startDay + SEASON_DAYS) * DAY - now
    : DAY - now % DAY;
  // Anchor both clocks to the same server response, even if a dialog opens later.
  const end = receivedAt + remaining;
  const [seconds, setSeconds] = useState(Math.ceil(remaining / 1000));
  useEffect(() => {
    const update = () => setSeconds(Math.max(0, Math.ceil((end - Date.now()) / 1000)));
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [end]);
  const days = season ? Math.floor(seconds / 86400) : 0;
  const hours = Math.floor(seconds / 3600) - days * 24;
  return <time role="timer" dateTime={`PT${seconds}S`} data-final-day={season && days === 0 || undefined}>
    {days > 0 && `${days}d `}{[hours, Math.floor(seconds / 60) % 60, seconds % 60].map(n => String(n).padStart(2, "0")).join(":")}
  </time>;
}

function NetworkLimit({ t, country, state }: { t: FanCopy; country: Country; state: LiveState }) {
  return <div className="fl-network">
    <div role="status">
      <strong><Icon name="shield" size={17} />{t.networkTitle}</strong>
      <p>{t.networkMessage.replace("{country}", t.countries[country])}</p>
    </div>
    <div className="fl-reset"><Icon name="clock" size={15} />{t.networkReset}<Countdown state={state} /></div>
  </div>;
}

function Countries({ t, leagues, active, state, select }: Omit<Props, "locale"> & {
  active?: Country; state?: LiveState; select: (country: Country) => void;
}) {
  return <div className="fl-countries" role="group" aria-label={t.country}>
    {[EUROPE, SOUTH_AMERICA].map((group, i) => <div className="fl-region" key={i}>
      <span>{i ? t.southAmerica : t.europe}</span>
      {group.map(country => {
        const league = leagues.find(l => l.country === country)!;
        const used = state?.support[country]?.today != null;
        const limited = !used && state?.networkLimited?.includes(country);
        const status = used ? t.pointGiven : limited ? t.networkTitle : undefined;
        return <button key={country} type="button" aria-label={t.countries[country]} aria-pressed={country === active}
          data-used={used || undefined} aria-description={status} title={status} onClick={() => select(country)}>
          <span className="fl-country-flag"><Flag code={league.flag} width={22} />
            {used && <Icon name="check" size={13} />}
            {limited && <Icon name="clock" size={13} />}
          </span>
          {t.countries[country]}
        </button>;
      })}
    </div>)}
  </div>;
}

function Finder({ t, leagues, season, pick, country }: Omit<Props, "locale"> & {
  season: Season; pick: (club: Club) => void; country: Country;
}) {
  const [query, setQuery] = useState("");
  const terms = foldText(query).trim().split(/\s+/);
  const sorted = [...leagues].sort((a, b) => Number(b.country === country) - Number(a.country === country));
  const matches = sorted.flatMap(league => league.clubs.filter(c => {
    const text = foldText([c.name, c.shortName, c.tla, t.countries[league.country]].join(" "));
    return terms.every(term => text.includes(term));
  }).map(club => ({ club, league })));
  return <>
    <h2 className="section-title">{leagues.length === 1 ? t.countries[country] : t.search}</h2>
    <label className="fl-field">
      <Icon name="search" size={18} />
      <input type="search" placeholder={leagues.length === 1 ? t.countryHint.replace("{country}", t.countries[country]) : t.hint}
        aria-label={t.search} value={query} onChange={e => setQuery(e.target.value)}
        onKeyDown={e => { if (e.key === "Enter" && matches.length === 1) pick(matches[0]!.club); }} />
    </label>
    <div className="fl-results" key={query}>
      {!matches.length && <p role="status">{t.empty}</p>}
      {matches.map(({ club, league }) => <button type="button" key={club.id} onClick={() => pick(club)}>
        <FanBadge team={club} size={28} />
        <span>{club.shortName}<small><Flag code={league.flag} width={15} />{league.names[season.divisions[league.country][0].includes(club.id) ? 0 : 1]}</small></span>
        <Icon name="chevron-right" size={16} />
      </button>)}
    </div>
  </>;
}

function DailyPoint({ t, state, league, open, find, share, notice }: Pick<Props, "t"> & {
  notice: ReactNode;
  league: League; state: LiveState; open: (club: Club) => void; find: () => void; share: (club: Club) => void;
}) {
  const { today = null, favorite, total = 0, streak = 0 } = state.support[league.country] ?? {};
  const last = league.clubs.find(c => c.id === (today ?? favorite));
  return <section className="fl-daily fl-panel">
    <h2 className="section-title">{t.daily}
      <span title={t.countries[league.country]}><Flag code={league.flag} width={23} /></span>
    </h2>
    {notice ?? <>
      {today !== null && last ?
        <button type="button" className="fl-backed" onClick={() => open(last)}>
          <FanBadge team={last} size={44} />
          <span><small><Icon name="check" size={15} />{t.pointGiven}</small><b>{last.shortName}</b></span>
          <strong>+1</strong>
        </button> :
        <div className="fl-ticket">
          <div><span>+1</span><strong>{t.available}</strong></div>
          <div aria-hidden="true"><span /></div>
        </div>}
      <div className="fl-buttons">
        {today !== null && last ? <InviteButton t={t} club={last} open={share} /> :
          <button type="button" className="fl-primary" onClick={find}>{t.choose} <Icon name="arrow-right" size={18} /></button>}
        {today === null && last && <button type="button" className="fl-secondary" onClick={() => open(last)}>
          <FanBadge team={last} size={18} /> {last.shortName} +1
        </button>}
      </div>
      <div className="fl-reset"><Icon name="clock" size={15} />{t.next}<Countdown state={state} /></div>
    </>}
    {total > 0 && <div className="fl-stats"><span>{t.streak}<b>{streak}</b></span><span>{t.total}<b>{total}</b></span></div>}
  </section>;
}

function SeasonGuide({ t, locale, season, now, tier, country, rules }: Pick<Props, "t" | "locale"> & View & {
  season: Season; now: number; rules: () => void;
}) {
  const start = season.startDay;
  const day = start === null ? 0 : Math.floor(now / DAY) - start + 1;
  const date = start !== null && new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", timeZone: "UTC" }).format((start + SEASON_DAYS) * DAY - 1);
  return <section className="fl-guide fl-panel">
    <h2 className="section-title">{t.season} {season.number}</h2>
    <div><b>{day === 0 ? t.starts : `${t.day} ${day} / ${SEASON_DAYS}`}</b><span>{date ? `${t.ends} ${date}` : `${SEASON_DAYS} ${t.days}`}</span></div>
    <progress max={SEASON_DAYS} value={day} aria-label={t.progress} />
    {tier === 0 ? <>
      <p data-zone="champion">{t.champion}<b>{t.first}</b></p>
      {places(country).map(({ cup, ranks }) => <p key={cup} data-zone={CUP_ZONE[cup]}>
        Fan {CUP_NAMES[cup]}<b>{ranks[0]}–{ranks.at(-1)}</b>
      </p>)}
      <p data-zone="down">{t.down}<b>{t.bottom} {promotionLimit(country)}</b></p>
    </> : <p data-zone="up">{t.up}<b>{t.top} {promotionLimit(country)}</b></p>}
    <button type="button" onClick={rules}>{t.rules} <Icon name="chevron-right" size={15} /></button>
  </section>;
}

export function FanLeagues({ t, leagues, locale, initialClubId }: Props & { initialClubId?: number }) {
  const [inviting, setInviting] = useState<Club>();
  const { state, problem, retry, sending, givePoint } = useFanState();
  const [view, setView] = useState<View>({ country: "ENG", tier: 0 });
  const [past, setPast] = useState<number>();
  const [cup, setCup] = useState<Cup>();
  const [panel, setPanel] = useState<Panel>();
  const [selected, setSelected] = useState<Club>();
  const [priorPlace, setPriorPlace] = useState<number>();
  const [fromSearch, setFromSearch] = useState<"find" | "choose">();
  const initialized = useRef(false);
  const archive = state?.history.find(s => s.number === past);
  const season = archive ?? state?.season;
  const { country, tier } = view;
  const league = leagues.find(l => l.country === country)!;
  const today = state?.support[country]?.today ?? null;
  const notice = !archive && today === null && state?.networkLimited?.includes(country)
    ? <NetworkLimit t={t} state={state} country={country} /> : null;
  const supportedClub = league.clubs.find(club => club.id === today);
  const used = Object.values(state?.support ?? {}).filter(profile => profile?.today != null).length;
  const contest = panel === "club" && selected && state && !archive && activeCup(state.season, selected.id, Math.floor(state.now / DAY));
  const selection = useMemo(() => selected && season && locate(selected.id, leagues, season), [selected, leagues, season]);

  useEffect(() => {
    if (!state) return;
    function followLink() {
      if (!state) return;
      const linked = Number(/^#club-(\d+)$/.exec(location.hash)?.[1]) || (!initialized.current && initialClubId);
      const id = linked || (!initialized.current && state.lastCountry && state.support[state.lastCountry]?.favorite);
      initialized.current = true;
      if (!id || !leagues.some(l => l.clubs.some(c => c.id === id))) return;
      const { club, tier, league } = locate(id, leagues, state.season);
      setView({ country: league.country, tier });
      if (linked) {
        setCup(undefined);
        setPast(undefined);
        setSelected(club);
        setFromSearch(undefined);
        setPanel("club");
      }
    }
    if (!initialized.current) followLink();
    window.addEventListener("hashchange", followLink);
    return () => window.removeEventListener("hashchange", followLink);
  }, [leagues, state, initialClubId]);

  function selectCountry(next: Country) {
    const favorite = state?.support[next]?.favorite;
    const tier = favorite != null && season?.divisions[next][1].includes(favorite) ? 1 : 0;
    setView({ country: next, tier });
    setCup(undefined);
    setPanel(undefined);
  }

  function open(club: Club) {
    if (!season) return;
    const { league, tier } = locate(club.id, leagues, season);
    setView({ country: league.country, tier });
    setFromSearch(panel === "find" || panel === "choose" ? panel : undefined);
    setSelected(club);
    setPanel("club");
  }
  function close() {
    setPanel(undefined);
    if (/^#club-\d+$/.test(location.hash)) history.replaceState(history.state, "", location.pathname + location.search);
  }
  function showTable() {
    setCup(undefined);
    close();
    requestAnimationFrame(() => {
      const row = document.querySelector<HTMLButtonElement>(`[data-club="${selected?.id}"] .fl-name`);
      row?.focus({ preventScroll: true });
      row?.scrollIntoView({ block: "center" });
    });
  }
  const issue = problem && <div className="fl-error" role="alert">{t[problem]}
    <button type="button" onClick={retry}><Icon name="rotate-ccw" size={15} />{t.retry}</button>
  </div>;
  const search = <button className="fl-search" type="button" disabled={!state} aria-label={t.search} onClick={() => setPanel("find")}>
    <Icon name="search" size={17} /><span>{t.search}</span>
  </button>;
  const seasonName = `${t.season} ${season?.number ?? "–"}`;
  const position = selected && season && selection
    ? rank(season, selection.league.country, selection.tier).indexOf(selected.id) + 1
    : undefined;
  const stats = selected && season && selection && <>
    <div className="fl-club-crest"><FanBadge team={selected} size={84} eager />
      {panel === "success" && <b aria-hidden="true">+1</b>}
    </div>
    <h2>{selected.shortName}</h2>
    <div className="fl-club-league"><Flag code={selection.league.flag} width={18} />{selection.league.names[selection.tier]} – {seasonName}</div>
    <div className="fl-club-stats">
      <span>{t.place}<b>
        {panel === "success" && priorPlace && priorPlace !== position && <small>#{priorPlace} <Icon name="arrow-right" size={15} /></small>}
        #{position}
      </b></span>
      <span>{t.points}<b>{(season.points[selected.id] ?? 0).toLocaleString(locale)}</b></span>
    </div>
  </>;

  return <div className="fan-leagues">
    <header className="fl-hero">
      <div className="fl-art" aria-hidden="true" />
      <div className="fl-kicker">
        <span />{seasonName}{archive && " · " + t.final}
        {state && !archive && <div className="fl-season-clock">
          <Icon name="clock" size={14} />
          {state.season.startDay === null
            ? <>{t.duration} <b>{SEASON_DAYS} {t.days}</b></>
            : <>{t.countdown} <Countdown state={state} season /></>}
        </div>}
      </div>
      <h1>Fan <span>Leagues</span></h1>
      <p>{t.slogan}</p>
      <div className="fl-tools">
        <button type="button" onClick={() => setPanel("rules")}><Icon name="circle-help" size={16} />{t.how}</button>
        <button type="button" onClick={() => setPanel("history")} disabled={!state}><Icon name="history" size={16} />{t.history}</button>
      </div>
    </header>

    <div className="fl-toolbar">
      <Countries t={t} leagues={leagues} active={cup ? undefined : country} state={archive ? undefined : state} select={selectCountry} />
      <button type="button" className="fl-country-picker" aria-haspopup="dialog" onClick={() => setPanel("countries")}>
        {cup ? <><Icon name="globe" size={17} />{t.leagues}</> : <><Flag code={league.flag} width={20} />{t.countries[country]}</>}
        <Icon name="chevron-down" size={15} />
      </button>
      <button type="button" className="fl-cup-switch" aria-pressed={!!cup} disabled={!state}
        onClick={() => setCup(cup ? undefined : places(country)[0]!.cup)}>
        <Icon name="trophy" size={17} />{t.cups}
      </button>
      {search}
    </div>
    {archive && <div className="fl-banner"><b>{seasonName} · {t.final}</b>
      <button type="button" onClick={() => setPast(undefined)}>{t.current} <Icon name="arrow-right" size={16} /></button>
    </div>}
    {!panel && issue}
    {!state && !problem && <div className="fl-loading fl-panel" role="status">{t.loading}</div>}
    {season && state && cup && <ContinentalCups key={season.number} t={t} locale={locale} cup={cup} setCup={setCup}
      leagues={leagues} state={state} season={season} archive={!!archive} open={open} />}
    {season && state && !cup && <div className="fl-grid" data-archive={!!archive}>
      <Standings t={t} locale={locale} season={season} league={league} tier={tier} today={today} limited={!!notice}
        archive={!!archive} showClub={open} setTier={tier => setView({ country, tier })} />
      {!archive && <aside>
        <DailyPoint key={country} notice={notice} share={setInviting} t={t} state={state} league={league} open={open} find={() => setPanel("choose")} />
        <SeasonGuide t={t} locale={locale} season={season} now={state.now} tier={tier} country={country} rules={() => setPanel("rules")} />
      </aside>}
    </div>}

    {panel && <Modal key={panel} close={close} busy={sending} dismiss={t.close}
      label={{ rules: t.how, history: t.history, find: t.search, choose: t.choose, countries: t.changeCountry, club: selected?.shortName ?? t.club, success: t.sent }[panel]}>
      {panel === "countries" && <>
        <h2 className="section-title">{t.changeCountry}</h2>
        {!archive && <p className="fl-used">{t.countriesUsed} <b>{used} / {leagues.length}</b></p>}
        <Countries t={t} leagues={leagues} active={cup ? undefined : country} state={archive ? undefined : state} select={selectCountry} />
      </>}
      {panel === "rules" && <div className="fl-rules">
        <h2 className="section-title">{t.how}</h2>
        <h3>{t.daily}</h3><p>{t.ruleDaily}</p>
        <h3>{t.rules}</h3><p>{t.ruleSeason.replace("{days}", String(SEASON_DAYS))}</p>
        <h3>{t.continental}</h3><p>{t.cupRule} {t.cupScoring}</p>
        <h3>{t.up} / {t.down}</h3><p>{t.ruleMoves}</p>
        <h3>{t.ties}</h3><p>{t.ruleTies}</p>
      </div>}
      {panel === "history" && state && <>
        <h2 className="section-title">{t.history}</h2>
        {!state.history.length && <p>{t.noHistory}</p>}
        <div className="fl-history">
          {[state.season, ...state.history].map(s => <button key={s.number} type="button"
            onClick={() => { setPast(s === state.season ? undefined : s.number); close(); }}>
            {t.season} {s.number} · {s === state.season ? t.current : t.final} <Icon name="chevron-right" size={15} />
          </button>)}
        </div>
      </>}
      {(panel === "find" || panel === "choose") && season &&
        <Finder t={t} leagues={panel === "choose" ? [league] : leagues} season={season} country={country} pick={open} />}
      {(panel === "club" || panel === "success") && selected && state && <div className="fl-selection" data-success={panel === "success"}>
        {fromSearch && panel === "club" && <button type="button" className="fl-back" disabled={sending} onClick={() => setPanel(fromSearch)}><Icon name="chevron-left" size={15} />{t.back}</button>}
        {panel === "success" && <div className="fl-sent" role="status"><Icon name="check" size={18} />{t.sent}</div>}
        {stats}
        {issue}
        {notice ?? (today === null && !archive && panel === "club" ? <>
          <p>{t.lock.replace("{country}", t.countries[country])}</p>
          {contest && <p className="fl-also">{t.cupNext.replace("{cup}", "Fan " + CUP_NAMES[contest])}</p>}
          <button type="button" className="fl-primary" disabled={sending} onClick={async () => {
            if (await givePoint(selected.id)) {
              setPriorPlace(position);
              setPanel("success");
            }
          }}>{sending ? t.sending : t.confirm}</button>
        </> : !archive && <>
          {supportedClub && panel !== "success" && <p>{t.supported.replace("{club}", supportedClub.shortName)}</p>}
          <div className="fl-reset"><Icon name="clock" size={15} />{t.next}<Countdown state={state} /></div>
        </>)}
        <div className="fl-buttons">
          <button type="button" className="fl-secondary" disabled={sending} onClick={showTable}>{t.table}</button>
          {!archive && <InviteButton t={t} club={selected} open={setInviting} />}
        </div>
      </div>}
    </Modal>}
    {inviting && <Modal close={() => setInviting(undefined)} busy={false} label={invites[locale].card} dismiss={t.close}>
      <ShareInvite t={t} locale={locale} club={inviting} />
    </Modal>}
  </div>;
}
