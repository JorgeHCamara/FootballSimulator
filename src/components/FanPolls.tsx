"use client";

import { useFormatter, useLocale, useTranslations } from "next-intl";
import { IntentLink } from "./IntentLink.tsx";
import { useEffect, useRef, useState } from "react";
import { COUNTRY_NAMES } from "../config/pollList.ts";
import type { FansPoll, Poll, PollState, PollStates } from "../config/polls.ts";
import { foldText } from "../lib/competitionSearch.ts";
import { ModeHeader } from "./ModeHeader.tsx";
import { Flag } from "./Flag.tsx";
import { Icon } from "./Icon.tsx";
import { TeamBadge } from "./TeamBadge.tsx";
import { selectPoll, usePollHash } from "./usePollHash.ts";
import { UnitedPoll } from "./UnitedPoll.tsx";

export function FanPolls({ polls, standby = false }: {
  polls: Poll[]; standby?: boolean;
}) {
  const t = useTranslations("Polls");
  const country = useTranslations("Countries");
  const current = usePollHash();
  const menu = useRef<HTMLDivElement>(null);
  const single = polls.length === 1;
  const [states, setStates] = useState<PollStates>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState(false);

  function select(poll: Poll) {
    selectPoll(poll.id);
    const nav = menu.current;
    if (nav && nav.getBoundingClientRect().top < 80) nav.scrollIntoView({ block: "start" });
    const target = nav?.querySelector<HTMLButtonElement>(`.poll-questions [aria-controls="${poll.id}"]`)
      ?? nav?.querySelector<HTMLButtonElement>(`[aria-controls~="${poll.id}"]`);
    target?.focus({ preventScroll: true });
  }

  // The page is static in every language. Only this request reads the voter's cookie.
  useEffect(() => {
    if (standby) return;
    const controller = new AbortController();
    fetch("/api/polls", { cache: "no-store", signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error();
        setStates(await response.json());
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [attempt, standby]);

  async function vote(pollId: string, clubId: number) {
    setPending(true);
    try {
      const response = await fetch("/api/polls", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pollId, clubId }),
      });
      if (!response.ok) return t(response.status === 429 ? "limit" : response.status === 403 ? "cookies" : "failed");
      setStates(await response.json());
    } catch {
      return t("failed");
    } finally {
      setPending(false);
    }
  }

  // Feature the prediction on entry, keeping each existing ballot addressable by its own hash.
  const featured = polls.find(poll => poll.kind === "binary");
  const ordered = featured ? [featured, ...polls.filter(poll => poll !== featured)] : polls;
  const active = ordered.find(poll => poll.id === current) ?? ordered[0];
  if (!active) return null;
  const leagues = new Map<Poll["code"], Poll[]>();
  for (const poll of ordered) {
    const group = leagues.get(poll.code);
    if (group) group.push(poll);
    else leagues.set(poll.code, [poll]);
  }
  const questions = leagues.get(active.code)!;
  const next = ordered.find(poll => poll !== active && states?.[poll.id]?.vote === undefined);
  const question = active.kind === "binary" ? t("united.question")
    : t("question", { league: active.league, season: active.season, code: active.code });
  return (
    <div className="fan-polls">
      <ModeHeader mode="polls" image={`/poll-${active.country}.webp`}
        eyebrow={<><Icon name="messages-square" size={16} />{t("league")}</>}
        title={<>{t("first")} <span>{t("accent")}</span></>}
        description={t("intro")} />
      <div ref={menu} className="poll-nav">
        <div className="poll-toolbar">
          {single ? (
            <>
              <IntentLink className="poll-back" href="/polls">
                <Icon name="chevron-left" size={16} />{t("allPolls")}
              </IntentLink>
              <span className="poll-league"><Flag code={active.country} width={21} />{active.league}</span>
            </>
          ) : (
            <nav aria-label={t("title")} className="poll-menu">
              {[...leagues].map(([code, group]) => {
                const poll = active.code === code ? active : group[0]!;
                return (
                  <button key={code} aria-pressed={active.code === code} aria-controls={group.map(p => p.id).join(" ")}
                    onClick={() => select(poll)} title={country(COUNTRY_NAMES[poll.country])}>
                    <Flag code={poll.country} width={21} />
                    {poll.league}
                    {group.every(p => states?.[p.id]?.vote !== undefined) && <Icon name="check" size={15} strokeWidth={3} title={t("voted")} />}
                  </button>
                );
              })}
            </nav>
          )}
          <SharePoll key={active.id} id={active.id} question={question} />
        </div>
        {questions.length > 1 && (
          <nav aria-label={active.league} className="poll-questions">
            {questions.map(poll => (
              <button key={poll.id} aria-pressed={poll.id === active.id} aria-controls={poll.id} onClick={() => select(poll)}>
                <Icon name={poll.kind === "binary" ? "chart-column" : "messages-square"} size={16} />
                {poll.kind === "binary" ? t("united.tab") : t("fansTab")}
                {states?.[poll.id]?.vote !== undefined && <Icon name="check" size={14} strokeWidth={3} title={t("voted")} />}
              </button>
            ))}
          </nav>
        )}
      </div>
      {failed && (
        <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-400/10 p-4 text-sm text-amber-100">
          {t("unavailable")}
          <button className="cursor-pointer font-bold underline" onClick={() => {
            setFailed(false);
            setAttempt(n => n + 1);
          }}>{t("retry")}</button>
        </div>
      )}
      {ordered.map(poll => poll.kind === "binary" ? (
        <UnitedPoll key={poll.id} poll={poll} state={states?.[poll.id]} active={active.id === poll.id}
          pending={pending} unavailable={failed} vote={vote} next={next} select={select} />
      ) : (
        <PollCard key={poll.id} poll={poll} state={states?.[poll.id]} active={active.id === poll.id}
          pending={pending} unavailable={failed} vote={vote} next={next} select={select} />
      ))}
    </div>
  );
}

export type BallotProps<P extends Poll> = {
  poll: P;
  state?: PollState;
  active: boolean;
  pending: boolean;
  unavailable: boolean;
  vote: (pollId: string, clubId: number) => Promise<string | undefined>;
  next?: Poll;
  select: (poll: Poll) => void;
};

function PollCard({ poll, state, active, pending, unavailable, vote, next, select }: BallotProps<FansPoll>) {
  const t = useTranslations("Polls");
  const format = useFormatter();
  const [choice, setChoice] = useState<number>();
  const [editing, setEditing] = useState(false);
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const results = state?.vote !== undefined && !editing;
  const selected = poll.clubs.find(club => club.id === (results ? state.vote : choice));
  const count = (id: number) => state?.counts?.[id] ?? 0;
  const share = (id: number) => state?.total ? count(id) / state.total : 0;
  const percentage = (id: number) => format.number(share(id), { style: "percent", maximumFractionDigits: 1 });
  const ordered = results ? [...poll.clubs].sort((a, b) => count(b.id) - count(a.id)) : poll.clubs;
  const filter = foldText(query.trim());
  const matches = ordered.filter(club => foldText(`${club.name} ${club.shortName} ${club.tla}`).includes(filter));

  function reset(change: boolean) {
    setChoice(change ? state?.vote : undefined);
    setEditing(change);
    setQuery("");
    setError(undefined);
    const card = title.current?.closest("article");
    if (card?.getClientRects().length) {
      title.current?.focus({ preventScroll: true });
      if (card.getBoundingClientRect().top < 80) card.scrollIntoView({ block: "start" });
    }
  }

  async function submit() {
    if (choice === undefined || pending) return;
    setError(undefined);
    setSaving(true);
    const message = await vote(poll.id, choice);
    setSaving(false);
    if (message) setError(message);
    else reset(false);
  }

  return (
    <article id={poll.id} className="poll-card" data-active={active} data-results={results}
      aria-labelledby={poll.id + "-title"}>
      <div className="poll-board">
        <header className="poll-heading">
          <h2 ref={title} tabIndex={-1} id={poll.id + "-title"}>{t("question", { league: poll.league, season: poll.season, code: poll.code })}</h2>
          <div className="poll-tools">
            <span className="poll-count">
              {state ? <><Icon name="chart-column" size={16} />{t("votes", { count: state.total })}</> : !unavailable && t("loading")}
            </span>
            <div className="poll-search">
              <Icon name="search" size={16} />
              <input ref={search} aria-label={t("search")} placeholder={t("search")} type="search" value={query}
                onChange={e => setQuery(e.target.value)} />
              {query && (
                <button aria-label={t("clear")} onClick={() => { setQuery(""); search.current?.focus(); }}>
                  <Icon name="x" size={16} />
                </button>
              )}
            </div>
          </div>
        </header>
        {!matches.length ? (
          <p className="poll-empty" role="status">{t("empty")}</p>
        ) : results ? (
          <ol className="poll-results">
            {matches.map(club => (
              <li key={club.id} data-mine={club.id === state.vote}>
                <span className="poll-rank">{count(club.id) ? 1 + ordered.findIndex(team => count(team.id) === count(club.id)) : "–"}</span>
                <TeamBadge team={club} size={28} textless />
                <div className="poll-team">
                  <div>
                    <span title={club.name}>{club.shortName}</span>
                    {club.id === state.vote && <Icon name="check" size={16} strokeWidth={3} title={t("yourVote")} />}
                    <span className="poll-total">{t("votes", { count: count(club.id) })}</span>
                  </div>
                  <div className="poll-track">
                    <div className="poll-bar" style={{ width: `${share(club.id) * 100}%` }} />
                  </div>
                </div>
                <strong>{percentage(club.id)}</strong>
              </li>
            ))}
          </ol>
        ) : (
          <fieldset aria-labelledby={poll.id + "-title"} disabled={!state || pending} className="poll-options">
            {matches.map(club => (
              <label key={club.id} title={club.name}>
                <TeamBadge team={club} size={28} textless />
                <span>{club.shortName}</span>
                <input type="radio" name={poll.id} value={club.id} checked={choice === club.id}
                  onChange={() => { setChoice(club.id); setError(undefined); }} />
              </label>
            ))}
          </fieldset>
        )}
      </div>
      <aside className="poll-action" aria-label={t("yourVote")}>
        <div className="poll-choice" role="status" aria-atomic="true">
          <div className="poll-badge" key={selected?.id ?? "choose"}>
            {selected ? <TeamBadge team={selected} size={56} textless /> : <Icon name="shield" size={48} strokeWidth={1.4} />}
          </div>
          <div>
            <div className="poll-caption">
              {results ? <><Icon name="check" size={15} strokeWidth={3} />{t("voted")}</> : t("yourVote")}
            </div>
            <strong>{selected?.shortName ?? t("pick")}</strong>
            {results && selected && (
              <p className="poll-share-count">{percentage(selected.id)} · {t("votes", { count: count(selected.id) })}</p>
            )}
          </div>
        </div>
        {!results && <p className="poll-hint">{t("hint")}</p>}
        {error && <p className="poll-error" role="alert">{error}</p>}
        {results ? (
          <>
            <button className="poll-change" onClick={() => reset(true)}>
              <Icon name="pencil-line" size={16} />{t("change")}
            </button>
            {next && (
              <button className="poll-next" onClick={() => select(next)}>
                <span>{t("next")}</span><Flag code={next.country} width={19} />
                <b>{next.kind === "binary" ? t("united.tab") : next.league}</b><Icon name="arrow-right" size={17} />
              </button>
            )}
          </>
        ) : (
          <>
            <button disabled={!state || pending || choice === undefined || choice === state.vote} onClick={submit} className="poll-submit">
              <Icon name={saving ? "loader-circle" : "check"} size={18} />{saving ? t("saving") : t("submit")}
            </button>
            {editing && <button className="poll-cancel" disabled={pending} onClick={() => reset(false)}>{t("cancel")}</button>}
          </>
        )}
      </aside>
    </article>
  );
}

function SharePoll({ id, question }: { id: string; question: string }) {
  const locale = useLocale();
  const t = useTranslations("Polls");
  const [copied, setCopied] = useState(false);
  const [link, setLink] = useState("");
  async function share() {
    const url = `${location.origin}/${locale}/polls/share/${id}`;
    try {
      if (navigator.share) return await navigator.share({ title: question, url });
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError")) setLink(url);
    }
  }
  return (
    <div className="poll-share">
      <button onClick={share} aria-label={t("share")} title={t("share")}>
        <Icon name={copied ? "check" : "share"} size={17} /><span>{t("share")}</span>
      </button>
      {copied && <span role="status">{t("copied")}</span>}
      {link && <input autoFocus readOnly value={link} aria-label={t("copy")} onFocus={e => e.target.select()} onBlur={() => setLink("")} />}
    </div>
  );
}
