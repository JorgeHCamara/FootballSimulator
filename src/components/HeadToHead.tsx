"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { BATTLES, BATTLE_SECTIONS, PLAYER_PREVIEW, battleName, battleShares, battleSides, featuredBattle, weekDeadline, type Battle, type Side } from "../config/battles.ts";
import type { PollState, PollStates } from "../config/polls.ts";
import { localCrest } from "../lib/crestImage.ts";
import { BattleShare } from "./BattleShare.tsx";
import { Flag } from "./Flag.tsx";
import { Icon } from "./Icon.tsx";
import { selectPoll, usePollHash } from "./usePollHash.ts";
import "./battles.css";
import "./playerBattles.css";

const api = "/api/polls?battles=1";
type Round = { week: number; states: PollStates };
const symbols = {
  shirt: "m8 3-6 3 2 5 3-1.5V21h10V9.5l3 1.5 2-5-6-3a4.2 4.2 0 0 1-8 0Z",
  bolt: "M13 2 3 14h8l-1 8 11-13h-9z",
  box: "m9 9 2 2 4-4M5 14l-3 5v2h20v-2l-3-5H5Zm1 0V3h12v11",
  users: "M15 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M12.5 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M16 3.4a4 4 0 0 1 0 7.2 M22 21v-2a4 4 0 0 0-3-3.9",
};

export function BattleIcon({ name, size = 18 }: { name: keyof typeof symbols; size?: number }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" width={size} height={size} className="icon" strokeWidth={2}>
    <path d={symbols[name]} />
  </svg>;
}

function colors(battle: Battle) {
  const [a, b] = battleSides(battle);
  return { "--a": a.color, "--b": b.color } as CSSProperties;
}

function Crest({ club }: { club: Side }) {
  const src = process.env.NEXT_PUBLIC_SHOW_CRESTS !== "false" && localCrest(String(club.id), 160);
  return src ? <img src={src} width={160} height={160} alt="" draggable={false} /> :
    <span aria-hidden="true" className="block font-bold" style={{ color: club.color }}>{club.name.slice(0, 3).toUpperCase()}</span>;
}

function Category({ battle }: { battle: Battle }) {
  const country = useTranslations("Countries");
  const t = useTranslations("Battles");
  return <>
    <span className="flag"><Flag code={battle.country} width={21} /></span>
    <span>{battle.kind === "players" ? country(battle.nation) : t("names." + battle.id)}</span>
  </>;
}

function Question({ battle }: { battle: Battle }) {
  const t = useTranslations("Battles");
  const question = t("questions." + battle.id);
  if (battle.kind !== "players") return question;
  const focus = t("emphasis." + battle.id);
  const [first, last] = question.split(focus);
  return <>{first}<em>{focus}</em><span>{last}</span></>;
}

export function HeadToHead() {
  const t = useTranslations("Battles");
  const p = useTranslations("Polls");
  const hash = usePollHash();
  const help = useRef<HTMLDialogElement>(null);
  const [round, setRound] = useState<Round>();
  const [minutes, setMinutes] = useState<number>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState(false);
  const preview = process.env.NODE_ENV === "development" && hash === PLAYER_PREVIEW.id;
  const [trial, setTrial] = useState<PollState>({ total: 0 });
  const ready = hash !== null && !preview;
  const selected = preview ? PLAYER_PREVIEW : BATTLES.find(b => b.id === hash);
  const section = selected ? selected.kind ?? "clubs" : hash === "clubs" ? "clubs" : "players";
  const other = section === "players" ? "clubs" : "players";
  const featured = featuredBattle(round?.week ?? 0, section);
  const opposite = featuredBattle(round?.week ?? 0, other);
  const battle = selected ?? featured;
  const more = BATTLE_SECTIONS[section].filter(b => b !== battle);
  const title = useRef<HTMLHeadingElement>(null);
  const deck = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const response = await fetch(api, { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error();
        const data: Round = await response.json();
        if (controller.signal.aborted) return;
        setRound(data);
        const date = Date.parse(response.headers.get("Date") ?? "");
        const offset = Number.isFinite(date) ? date - Date.now() : 0;
        function tick() {
          const ms = weekDeadline(data.week) - Date.now() - offset;
          if (ms <= 0) {
            setNotice(true);
            setAttempt(n => n + 1);
            return;
          }
          setMinutes(Math.ceil(ms / 60000));
          timer = setTimeout(tick, ms % 60000 || 60000);
        }
        tick();
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }
    setFailed(false);
    setMinutes(undefined);
    setRound(undefined);
    void load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [ready, attempt]);

  async function vote(clubId: number) {
    if (preview) {
      setTrial({ vote: clubId, total: 1, counts: { [clubId]: 1 } });
      return;
    }
    if (!round || pending) return;
    setPending(true);
    setNotice(false);
    try {
      const r = await fetch(api, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pollId: battle.id, clubId, week: round.week }),
      });
      if (r.status === 409) {
        setNotice(true);
        setAttempt(n => n + 1);
        return;
      }
      if (!r.ok) return p(r.status === 403 ? "cookies" : r.status === 429 ? "limit" : "failed");
      const next: Round = await r.json();
      setRound(prev => prev?.week === next.week ? next : prev);
    } catch {
      return p("failed");
    } finally {
      setPending(false);
    }
  }

  function select(id: string) {
    selectPoll(id);
    window.scrollTo({ top: 0, behavior: "instant" });
    requestAnimationFrame(() => {
      title.current?.focus({ preventScroll: true });
      if (deck.current) deck.current.scrollLeft = 0;
    });
  }

  function scroll(direction: number) {
    const row = deck.current;
    if (!row || !row.firstElementChild) return;
    const step = row.firstElementChild.getBoundingClientRect().width + parseFloat(getComputedStyle(row).columnGap);
    const end = row.scrollWidth - row.clientWidth;
    const left = direction > 0 && row.scrollLeft >= end - 2 ? 0 :
      direction < 0 && row.scrollLeft < 2 ? end : row.scrollLeft + direction * step;
    row.scrollTo({ left, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }

  return <div className="battles">
    <div className="pagehead">
      <h1><span><Icon name="swords" size={32} /></span>{t("tab")}</h1>
      <div className="tabs" role="group" aria-label={t("tab")}>
        <button aria-pressed={section === "players"} onClick={() => select("players")}>
          <BattleIcon name="shirt" size={20} />{t("players")}
        </button>
        <button aria-pressed={section === "clubs"} onClick={() => select("clubs")}>
          <Icon name="shield" size={20} />{t("clubs")}
        </button>
      </div>
      <button className="help" onClick={() => help.current?.showModal()}>
        <Icon name="circle-help" size={17} /><span>{t("help")}</span>
      </button>
    </div>
    <dialog ref={help} aria-labelledby="battle-help-title">
      <div className="dialoghead">
        <h2 id="battle-help-title">{t("help")}</h2>
        <button className="close" aria-label={t("close")} onClick={() => help.current?.close()}><Icon name="x" /></button>
      </div>
      <p>{t("howVote")}</p><p>{t("howWeek")}</p><p>{t("howShare")}</p>
    </dialog>
    {!preview && (failed ? <div className="mb-4 flex items-center gap-3 text-amber-100" role="alert">
      {p("unavailable")}<button className="underline" onClick={() => setAttempt(n => n + 1)}>{p("retry")}</button>
    </div> : notice && <p className="mb-4" role="status">{t("reset")}</p>)}
    <BattleStage key={battle.id + ":" + round?.week} battle={battle} state={preview ? trial : round?.states[battle.id]}
      preview={preview}
      featured={battle === featured} back={() => select(section)} title={title}
      time={minutes === undefined ? "…" : t("time", {
        days: Math.floor(minutes / 1440), hours: Math.floor(minutes / 60) % 24, mins: String(minutes % 60).padStart(2, "0"),
      })}
      pending={pending} vote={vote} />
    {more.length > 0 && <section className="more" aria-labelledby="more-battles">
      <div className="more-head">
        <h2 id="more-battles" className="section">{t(section === "clubs" ? "moreClubs" : "morePlayers")}</h2>
        {more.length > 1 && <div>
          <button aria-label={t("prev")} onClick={() => scroll(-1)}><Icon name="chevron-left" /></button>
          <button aria-label={t("next")} onClick={() => scroll(1)}><Icon name="chevron-right" /></button>
        </div>}
      </div>
      <div className="deck" ref={deck}>
        {more.map(b => {
          const state = round?.states[b.id];
          const [a, z] = battleSides(b);
          const players = b.kind === "players";
          return <button className={players ? "card players" : "card"} data-battle={b.id} key={b.id} style={colors(b)} onClick={() => select(b.id)}>
            {players && <img className="kits" src={b.artwork} alt="" loading="lazy" />}
            <span className="meta">
              <Category battle={b} />
              {state && <small>{state.vote !== undefined ? <><Icon name="check" size={14} />{p("voted")}</> :
                <><BattleIcon name="users" size={14} />{p("votes", { count: state.total })}</>}</small>}
            </span>
            <span className="pair">
              <span>{!players && <Crest club={a} />}<b>{a.name}</b></span><i>VS</i>
              <span>{!players && <Crest club={z} />}<b>{z.name}</b></span>
            </span>
            <span className="topic">{t("questions." + b.id)}<Icon name="arrow-right" /></span>
          </button>;
        })}
      </div>
    </section>}
    <button className="switch-section" style={colors(opposite)} onClick={() => select(other)}>
      <span className="switch-art">
        {opposite.kind === "players" ? <img className="shirts" src={opposite.artwork} alt="" loading="lazy" /> :
          <><Crest club={opposite.clubs[0]} /><Crest club={opposite.clubs[1]} /></>}
        <i>VS</i>
      </span>
      <span className="switch-copy">
        <small>{t(other)} · {t("weekly")}</small>
        <strong>{battleName(opposite)}</strong>
      </span>
      <Icon name="arrow-right" size={23} />
    </button>
    <noscript>
      {BATTLES.filter(b => b !== battle).map(b => <p key={b.id}>{battleName(b)} · {t("questions." + b.id)}</p>)}
    </noscript>
  </div>;
}

function BattleStage({ battle, state, preview, featured, back, title, time, pending, vote }: {
  battle: Battle; state?: PollState; preview: boolean; featured: boolean; back: () => void;
  title: React.RefObject<HTMLHeadingElement | null>; time: string; pending: boolean;
  vote: (id: number) => Promise<string | undefined>;
}) {
  const t = useTranslations("Battles");
  const p = useTranslations("Polls");
  const format = useFormatter();
  const [editing, setEditing] = useState(false);
  const [share, setShare] = useState(false);
  const [error, setError] = useState<string>();
  const results = state?.vote !== undefined && !editing;
  const shares = results ? battleShares(battle, state) : undefined;
  const players = battle.kind === "players";
  const captainYears = players && battle.captainYears;
  const sides = battleSides(battle);
  const count = (i: 0 | 1) => state?.counts?.[sides[i].id] ?? 0;
  const margin = count(0) - count(1);

  async function submit(id: number) {
    setError(undefined);
    const message = await vote(id);
    if (message) setError(message);
    else setEditing(false);
  }

  function team(i: 0 | 1) {
    const side = sides[i];
    const split = side.name.indexOf(" ");
    const label = <>
      {!players && <Crest club={side} />}
      <b className="name">{captainYears && split > 0
        ? <><small>{side.name.slice(0, split)}</small> {side.name.slice(split + 1)}</>
        : side.name}</b>
    </>;
    return shares ? <div className="team">
      {label}
      <div className="score">{format.number(shares[i], { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 })}</div>
      <div className="count">
        {p("votes", { count: count(i) })}
        {side.id === state?.vote && <span><Icon name="check" size={14} /><small>{t("mine")}</small></span>}
      </div>
    </div> : <button className="team" disabled={!state || pending} aria-label={t("voteFor", { club: side.name })}
      aria-description={captainYears ? `${t("captains")} · ${captainYears[i]}` : undefined}
      onClick={() => submit(side.id)}>
      {label}<span className="pick"><BattleIcon name="box" size={19} />{t("vote")}</span>
    </button>;
  }

  const theme = captainYears ? "players captains" : players ? "players" : battle.id === "el-clasico" ? "clasico" : "ordinary";
  return <section className={`stage ${theme}${results ? " result" : ""}`}
    data-battle={battle.id} style={colors(battle)} aria-labelledby="battle-question" aria-busy={pending}>
    {players && <picture>
      <source media="(max-width: 767px)" srcSet={battle.mobileArtwork} />
      <img className="kits" src={battle.artwork} alt="" fetchPriority="high" />
    </picture>}
    <div className="backdrop" />
    <div className="crestline">
      {captainYears ? <div className="ribbon"><Icon name="trophy" size={16} />{t("captains")}</div> :
        featured ? <div className="ribbon"><BattleIcon name="bolt" size={17} />{t("weekly")}</div> :
        <button className="back" onClick={back}><Icon name="chevron-left" />{t("featured")}</button>}
      {preview ? <div className="clock">{t("preview")}</div> :
        <div className="clock"><Icon name="clock" size={15} /><span>{t("ends")}</span><strong>{time}</strong></div>}
      {!results && <button className="share" onClick={() => setShare(true)} aria-label={t("shareBattle")}><Icon name="share-2" /></button>}
    </div>
    <div className="battle-title">
      <div className="derby"><Category battle={battle} /></div>
      <h2 id="battle-question" tabIndex={-1} ref={title}><Question battle={battle} /></h2>
    </div>
    <div className="face">
      {team(0)}
      <div className="middle">
        <span className="vs"><i /><b>VS</b></span>
        {state && <div className="totals"><BattleIcon name="users" size={17} /><span>{p("votes", { count: state.total })}</span></div>}
      </div>
      {team(1)}
    </div>
    {error && <p role="alert" className="mt-3">{error}</p>}
    {shares && <>
      <div className="results">
        <div className="bar"><div className={shares[0] === 1 ? "full" : undefined} style={{ width: shares[0] * 100 + "%" }} /></div>
        <div className="lead" role="status">{margin === 0 ? t("tie") :
          t("lead", { club: sides[margin > 0 ? 0 : 1].name, count: Math.abs(margin) })}</div>
      </div>
      <div className="after">
        <button className="change" onClick={() => setEditing(true)}><Icon name="rotate-ccw" size={16} />{p("change")}</button>
        <button className="lime" onClick={() => setShare(true)}><Icon name="share-2" size={16} />{t("shareResult")}</button>
      </div>
    </>}
    {share && <BattleShare battle={battle} preview={preview} state={results ? state : undefined} onClose={() => setShare(false)} />}
  </section>;
}
