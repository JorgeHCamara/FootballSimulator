"use client";

import { Photo, battlePhoto } from "./Photo.tsx";
import { useFormatter, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { BATTLES, BATTLE_SECTIONS, battleName, battleShares, battleSides, featuredBattle, type Battle, type Side } from "../config/battles.ts";
import type { PollState, PollStates } from "../config/polls.ts";
import { localCrest } from "../lib/crestImage.ts";
import { BattleShare } from "./BattleShare.tsx";
import { Flag } from "./Flag.tsx";
import { ClubStamp } from "./ClubStamp.tsx";
import poster from "./clubPoster.module.css";
import { Icon } from "./Icon.tsx";
import { selectPoll, usePollHash } from "./usePollHash.ts";
import { useRouter } from "../i18n/navigation.ts";
import "./battles.css";
import "./playerBattles.css";
import "./clubBattles.css";

const api = "/api/polls?battles=1";
type Round = { week: number; deadline: number; serverTime: number; states: PollStates };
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
  return src ? <img decoding="async" className={poster.sticker} src={src} width={160} height={160} alt="" draggable={false} /> :
    <span aria-hidden="true" className={poster.initials}>{club.name.slice(0, 3).toUpperCase()}</span>;
}

function Category({ battle }: { battle: Battle }) {
  const country = useTranslations("Countries");
  const t = useTranslations("Battles");
  return <>
    <span className="flag"><Flag code={battle.country} width={21} /></span>
    <span>{battle.kind === "players" ? country(battle.nation) : t("names." + battle.id)}</span>
  </>;
}

function Question({ battle, question }: { battle: Battle; question: string }) {
  const t = useTranslations("Battles");
  if (battle.kind !== "players") return question;
  const focus = t("emphasis." + battle.id);
  const [first, last] = question.split(focus);
  return <>{first}<em>{focus}</em><span>{last}</span></>;
}

// Only the clock rerenders each second. Recalculate against the server deadline
// on every tick so a suspended tab catches up instead of losing time.
function BattleClock({ endsAt, onEnd }: { endsAt?: number; onEnd: () => void }) {
  const t = useTranslations("Battles");
  const [seconds, setSeconds] = useState<number>();
  useEffect(() => {
    if (endsAt === undefined) return;
    let timer: number;
    function tick() {
      window.clearTimeout(timer);
      const remaining = endsAt! - Date.now();
      if (remaining <= 0) {
        onEnd();
        return;
      }
      setSeconds(Math.ceil(remaining / 1000));
      timer = window.setTimeout(tick, remaining % 1000 || 1000);
    }
    tick();
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [endsAt, onEnd]);
  const pad = (n: number) => String(n).padStart(2, "0");
  return <div className="clock" role="timer" aria-label={t("ends")}>
    <Icon name="clock" size={15} /><span>{t("ends")}</span>
    <strong>{seconds === undefined ? "…" : t("time", {
      days: Math.floor(seconds / 86400), hours: pad(Math.floor(seconds / 3600) % 24),
      mins: pad(Math.floor(seconds / 60) % 60), secs: pad(seconds % 60),
    })}</strong>
  </div>;
}

export function HeadToHead({ battleId }: { battleId?: string }) {
  const router = useRouter();
  const t = useTranslations("Battles");
  const p = useTranslations("Polls");
  const hash = usePollHash();
  const help = useRef<HTMLDialogElement>(null);
  const [round, setRound] = useState<Round>();
  const [endsAt, setEndsAt] = useState<number>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState(false);
  const ready = hash !== null;
  const selected = BATTLES.find(b => b.id === (battleId ?? hash));
  const section = selected ? selected.kind ?? "clubs" : hash === "clubs" ? "clubs" : "players";
  const other = section === "players" ? "clubs" : "players";
  const featured = featuredBattle(round?.week ?? 0, section);
  const opposite = featuredBattle(round?.week ?? 0, other);
  const battle = selected ?? featured;
  const more = BATTLE_SECTIONS[section].filter(b => b !== battle);
  const title = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(api, { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error();
        const data: Round = await response.json();
        if (controller.signal.aborted) return;
        if (!Number.isFinite(data.deadline)) throw new Error();
        const remaining = data.deadline - (data.serverTime ?? Date.now());
        setEndsAt(Date.now() + remaining);
        setRound(data);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }
    setFailed(false);
    setEndsAt(undefined);
    setRound(undefined);
    void load();
    return () => controller.abort();
  }, [ready, attempt]);

  const refreshRound = useCallback(() => {
    setNotice(true);
    setAttempt(n => n + 1);
  }, []);

  async function vote(clubId: number) {
    if (!round || pending) return;
    setPending(true);
    setNotice(false);
    try {
      const r = await fetch(api, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pollId: battle.id, clubId, week: round.week }),
      });
      if (r.status === 409) {
        refreshRound();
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
    if (battleId) {
      const section = id === "players" || id === "clubs";
      router.replace(section ? `/head-to-head#${id}` : `/head-to-head/${id}`, { scroll: false });
    } else {
      selectPoll(id);
    }
    window.scrollTo({ top: 0, behavior: "instant" });
    requestAnimationFrame(() => title.current?.focus({ preventScroll: true }));
  }

  return <div className="battles">
    <div className="pagehead">
      <h1><span><Icon name="swords" size={32} /></span>{t("tab")}</h1>
      {/* Both Home fragments must resolve before the weekly vote data loads. */}
      <div className="tabs" role="group" aria-label={t("tab")}>
        <button id="players" aria-pressed={section === "players"} onClick={() => select("players")}>
          <BattleIcon name="shirt" size={20} />{t("players")}
        </button>
        <button id="clubs" aria-pressed={section === "clubs"} onClick={() => select("clubs")}>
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
    {failed ? <div className="mb-4 flex items-center gap-3 text-amber-100" role="alert">
      {p("unavailable")}<button className="underline" onClick={() => setAttempt(n => n + 1)}>{p("retry")}</button>
    </div> : notice && <p className="mb-4" role="status">{t("reset")}</p>}
    <BattleStage key={battle.id + ":" + round?.week} battle={battle} state={round?.states[battle.id]}
      featured={battle === featured} back={() => select(section)} title={title}
      endsAt={endsAt} onEnd={refreshRound}
      pending={pending} vote={vote} />
    {more.length > 0 && <section className="more" aria-labelledby="more-battles">
      <div className="more-head">
        <h2 id="more-battles" className="section">{t(section === "clubs" ? "moreClubs" : "morePlayers")}</h2>
        <span>{more.length}</span>
      </div>
      <div className="battle-grid">
        {more.map(b => {
          const state = round?.states[b.id];
          const [a, z] = battleSides(b);
          const players = b.kind === "players";
          const voted = state?.vote !== undefined;
          const question = t("questions." + b.id);
          return <button className={players ? "card players" : "card clubs"} data-battle={b.id} key={b.id}
            data-voted={voted} onClick={() => select(b.id)}>
            <Photo className="poster" name={battlePhoto(b, "small")} draggable={false} />
            <span className="meta">
              <Category battle={b} />
              {voted ? <small><Icon name="check" strokeWidth={3} size={14} />{p("voted")}</small> :
                state && state.total > 0 && <small><BattleIcon name="users" size={14} />{p("votes", { count: state.total })}</small>}
            </span>
            <span className="pair">
              <span>{!players && <span className="crest-layer"><Crest club={a} /></span>}<b className={players ? undefined : poster.strip}>{a.name}</b></span>
              {players ? <i>VS</i> : <ClubStamp />}
              <span>{!players && <span className="crest-layer"><Crest club={z} /></span>}<b className={players ? undefined : poster.strip}>{z.name}</b></span>
            </span>
            <span className="topic">
              <span>{question}<span aria-hidden="true">{question}</span></span>
            </span>
          </button>;
        })}
      </div>
    </section>}
    <button className="switch-section" onClick={() => select(other)}>
      <span className="switch-art">
        <Photo className="switch-poster" name={battlePhoto(opposite, "small")} />
        {opposite.kind !== "players" && <><Crest club={opposite.clubs[0]} /><Crest club={opposite.clubs[1]} /></>}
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

function BattleStage({ battle, state, featured, back, title, endsAt, onEnd, pending, vote }: {
  battle: Battle; state?: PollState; featured: boolean; back: () => void;
  title: React.RefObject<HTMLHeadingElement | null>; endsAt?: number; onEnd: () => void; pending: boolean;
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
  const question = t("questions." + battle.id);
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
      <b className={players ? "name" : `name ${poster.strip}`}>{captainYears && split > 0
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
      aria-description={captainYears ? t("championYear", { year: String(captainYears[i]) }) : undefined}
      onClick={() => submit(side.id)}>
      {label}<span className="pick"><BattleIcon name="box" size={19} />{t("vote")}</span>
    </button>;
  }

  const theme = captainYears ? "players captains" : players ? "players" : "clubs";
  return <section className={`stage ${theme}${results ? " result" : ""}`}
    data-battle={battle.id} style={colors(battle)} aria-labelledby="battle-question" aria-busy={pending}>
    {players && <Photo name={battlePhoto(battle)} className="kits" fetchPriority="high" draggable={false} />}
    <div className="backdrop">
      {!players && <Photo name={battlePhoto(battle)} fetchPriority="high" draggable={false} />}
    </div>
    <div className="crestline">
      {featured ? <div className="ribbon"><BattleIcon name="bolt" size={17} />{t("weekly")}</div> :
        <button className="back" onClick={back}><Icon name="chevron-left" />{t("featured")}</button>}
      <BattleClock endsAt={endsAt} onEnd={onEnd} />
      {!results && <button className="share" onClick={() => setShare(true)} aria-label={t("shareBattle")}><Icon name="share-2" /></button>}
    </div>
    <div className="battle-title">
      <div className="derby"><Category battle={battle} /></div>
      <h2 id="battle-question" tabIndex={-1} ref={title}
        style={players ? undefined : { "--letters": question.length } as CSSProperties}>
        <Question battle={battle} question={question} />
      </h2>
    </div>
    <div className="face">
      {team(0)}
      <div className="middle">
        {players ? <span className="vs"><i /><b>VS</b></span> : <ClubStamp />}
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
    {share && <BattleShare battle={battle} state={results ? state : undefined} onClose={() => setShare(false)} />}
  </section>;
}
