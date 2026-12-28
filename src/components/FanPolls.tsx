"use client";

import { useFormatter, useLocale, useTranslations } from "next-intl";
import { IntentLink } from "./IntentLink.tsx";
import { useEffect, useRef, useState } from "react";
import { COUNTRY_NAMES } from "../config/pollList.ts";
import type { Poll, PollState, PollStates } from "../config/polls.ts";
import { Flag } from "./Flag.tsx";
import { Icon } from "./Icon.tsx";
import { TeamBadge } from "./TeamBadge.tsx";

const previewSize = 5;

export function FanPolls({ polls }: { polls: Poll[] }) {
  const t = useTranslations("Polls");
  const country = useTranslations("Countries");
  const [filter, setFilter] = useState("");
  const [states, setStates] = useState<PollStates>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState(false);

  // The page is static in every language. Only this request reads the voter's cookie.
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/polls", { cache: "no-store", signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error();
        setStates(await response.json());
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [attempt]);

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

  return (
    <div className="fan-polls">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="poll-community"><Icon name="messages-square" size={16} />{t("community")}</p>
          <h1>
            {t("first")} <span>{t("accent")}</span>
          </h1>
          <p className="text-sm sm:text-base">{t("intro")}</p>
        </div>
        {polls.length === 1 ? (
          <IntentLink className="py-3 font-bold" href="/polls">{t("allPolls")} →</IntentLink>
        ) : <label className="relative flex items-center max-sm:w-full">
          <Icon name="globe" size={17} className="pointer-events-none absolute left-3" />
          <select aria-label={t("countries")} value={filter} onChange={e => {
            setFilter(e.target.value);
            if (location.hash) history.replaceState(history.state, "", location.pathname + location.search);
          }} className="min-h-11 w-full cursor-pointer appearance-none pr-10 pl-10 text-sm font-semibold">
            <option value="">{t("countries")}</option>
            {polls.map(p => <option key={p.id} value={p.country}>{country(COUNTRY_NAMES[p.country])}</option>)}
          </select>
          <Icon name="chevron-down" size={16} className="pointer-events-none absolute right-3" />
        </label>}
      </header>
      {failed && (
        <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-400/10 p-4 text-sm text-amber-100">
          {t("unavailable")}
          <button className="cursor-pointer font-bold underline" onClick={() => {
            setFailed(false);
            setAttempt(n => n + 1);
          }}>{t("retry")}</button>
        </div>
      )}
      <div className={filter || polls.length === 1 ? "mx-auto max-w-xl" : "grid items-start gap-5 md:grid-cols-2 lg:grid-cols-3"}>
        {polls.map(poll => (
          <PollCard key={poll.id} poll={poll} state={states?.[poll.id]} pending={pending}
            hidden={!!filter && filter !== poll.country} unavailable={failed} vote={vote} />
        ))}
      </div>
    </div>
  );
}

function PollCard({ poll, state, hidden, pending, unavailable, vote }: {
  poll: Poll;
  state?: PollState;
  hidden: boolean;
  pending: boolean;
  unavailable: boolean;
  vote: (pollId: string, clubId: number) => Promise<string | undefined>;
}) {
  const t = useTranslations("Polls");
  const country = useTranslations("Countries");
  const format = useFormatter();
  const [choice, setChoice] = useState<number>();
  const [expanded, setExpanded] = useState(false);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const card = useRef<HTMLElement>(null);
  const question = t("question", { league: poll.league });
  const results = state?.vote !== undefined && !editing;
  const count = (id: number) => state?.counts?.[id] ?? 0;
  const ordered = results ? [...poll.clubs].sort((a, b) => count(b.id) - count(a.id)) : poll.clubs;
  // Keep the visitor's own club visible even if it's outside the top five.
  const visible = expanded ? ordered : ordered.filter((club, index) => index < previewSize || club.id === (results ? state.vote : choice));

  function reset(change: boolean) {
    setChoice(change ? state?.vote : undefined);
    setEditing(change);
    setExpanded(false);
    setError(undefined);
    if (card.current && card.current.getBoundingClientRect().top < 64) card.current.scrollIntoView({ block: "start" });
  }

  async function submit() {
    if (choice === undefined || pending) return;
    setSaving(true);
    const message = await vote(poll.id, choice);
    setSaving(false);
    if (message) setError(message);
    else reset(false);
  }

  return (
    <article hidden={hidden} ref={card} id={poll.id} aria-labelledby={poll.id + "-title"}>
      <header className="poll-cover">
        <img src={`/poll-${poll.country}.webp`} width={880} height={352} alt="" />
        <div className="flex items-center gap-2 text-sm font-bold">
          <Flag code={poll.country} width={23} />
          {country(COUNTRY_NAMES[poll.country])}
          <span aria-live="polite">
            {results && <span className="poll-voted"><Icon name="check" size={16} />{t("voted")}</span>}
          </span>
          <SharePoll id={poll.id} question={question} />
        </div>
        <h2 id={poll.id + "-title"}>{question}</h2>
      </header>
      {results ? (
        <ul className="space-y-2">
          {visible.map(club => {
            const share = count(club.id) / state.total;
            return (
              <li key={club.id} className="flex min-h-11 items-center gap-2 text-sm">
                <TeamBadge team={club} size={26} />
                <div className="grow">
                  <div className="flex items-center gap-1 font-semibold">
                    {club.name}
                    {club.id === state.vote && <Icon name="check" size={16} title={t("yourVote")} className="shrink-0 text-(--fs-lime)" />}
                    <span className="ml-auto tabular-nums">{format.number(share, { style: "percent", maximumFractionDigits: 1 })}</span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/15">
                    <div className="poll-bar" style={{ width: `${share * 100}%` }} />
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <fieldset aria-labelledby={poll.id + "-title"} disabled={!state || pending} className="space-y-2">
          {poll.clubs.map(club => (
            <label key={club.id} hidden={!visible.includes(club)} className="flex min-h-12 items-center gap-2.5 px-3 py-2 text-sm font-semibold">
              {visible.includes(club) && <TeamBadge team={club} size={26} />}
              {club.name}
              <input className="ml-auto size-5 shrink-0" type="radio" name={poll.id} value={club.id}
                checked={choice === club.id} onChange={() => setChoice(club.id)} />
            </label>
          ))}
        </fieldset>
      )}
      <div className="mt-1 flex flex-wrap items-center justify-between text-sm font-bold">
        <button className="flex min-h-11 cursor-pointer items-center gap-1" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? t("less") : results ? t("results") : t("more")}
          <Icon name="chevron-down" className={expanded ? "rotate-180" : ""} size={16} />
        </button>
        {editing && <button className="min-h-11 cursor-pointer text-slate-200" disabled={pending} onClick={() => reset(false)}>{t("cancel")}</button>}
      </div>
      <div className={expanded && !results ? "poll-action sticky" : "poll-action"}>
        {error && <p className="mb-2 text-sm text-rose-200" role="alert">{error}</p>}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-sm text-slate-200">
            {state ? <><Icon name="chart-column" size={16} />{t("votes", { count: state.total })}</> : !unavailable && t("loading")}
          </span>
          {results ? (
            <button className="poll-change" onClick={() => reset(true)}>
              <Icon name="pencil-line" size={16} />{t("change")}
            </button>
          ) : (
            <button disabled={!state || pending || choice === undefined || choice === state.vote} onClick={submit}
              className="poll-submit">
              <Icon name={saving ? "loader-circle" : "check"} size={18} />{saving ? t("saving") : t("submit")}
            </button>
          )}
        </div>
      </div>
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
    <div className="relative ml-auto">
      <button className="grid size-11 cursor-pointer place-items-center rounded-full bg-black/65 hover:bg-black/85" onClick={share} aria-label={t("share")} title={t("share")}>
        <Icon name={copied ? "check" : "share"} size={19} />
      </button>
      {copied && <span role="status" className="absolute right-0 z-10 rounded-lg bg-slate-700 p-2 whitespace-nowrap">{t("copied")}</span>}
      {link && <input autoFocus readOnly value={link} aria-label={t("copy")} onFocus={e => e.target.select()} onBlur={() => setLink("")} className="absolute right-0 z-10 w-56 rounded-lg bg-slate-700 p-2" />}
    </div>
  );
}
