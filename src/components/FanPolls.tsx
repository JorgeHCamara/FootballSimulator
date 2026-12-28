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
    <div className="fan-polls text-white">
      <div className="flex flex-wrap items-end justify-between gap-3 py-5 md:py-7">
        <div>
          <p className="stadium-live">{t("community")}</p>
          <h1 className="mt-2 font-display text-[38px] leading-none font-extrabold tracking-[-0.045em] sm:text-6xl">
            {t("first")} <span className="text-[#23f58a]">{t("accent")}</span>
          </h1>
          <p className="mt-2 text-sm text-slate-100 sm:text-lg">{t("intro")}</p>
        </div>
        {polls.length === 1 ? (
          <IntentLink className="py-3 font-bold text-emerald-300" href="/polls">{t("allPolls")} →</IntentLink>
        ) : <label className="relative flex items-center">
          <Icon name="globe" size={17} className="pointer-events-none absolute left-3" />
          <select aria-label={t("countries")} value={filter} onChange={e => {
            setFilter(e.target.value);
            if (location.hash) history.replaceState(history.state, "", location.pathname + location.search);
          }} className="min-h-10 cursor-pointer appearance-none rounded-xl border border-white/50 bg-slate-950/60 pr-9 pl-10 text-sm font-semibold">
            <option value="">{t("countries")}</option>
            {polls.map(p => <option key={p.id} value={p.country}>{country(COUNTRY_NAMES[p.country])}</option>)}
          </select>
          <Icon name="chevron-down" size={16} className="pointer-events-none absolute right-3" />
        </label>}
      </div>
      {failed && (
        <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-900 p-4 text-sm">
          {t("unavailable")}
          <button className="cursor-pointer font-bold text-emerald-300 underline" onClick={() => {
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
      <div className="flex items-center gap-2 text-sm font-semibold">
        <Flag code={poll.country} width={23} />
        {country(COUNTRY_NAMES[poll.country])}
        <span className="text-slate-400">·</span>
        <span aria-live="polite">
          {results ? <span className="flex items-center gap-1 text-emerald-300"><Icon name="check" size={16} />{t("voted")}</span>
            : <span className="text-slate-300">2026/27</span>}
        </span>
        <SharePoll id={poll.id} question={question} />
      </div>
      <h2 id={poll.id + "-title"} className="mt-2 mb-4 font-display text-[22px] leading-[1.16] font-extrabold tracking-tight text-balance lg:max-xl:min-h-[3.48em]">{question}</h2>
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
                    {club.id === state.vote && <Icon name="check" size={16} title={t("yourVote")} className="shrink-0 text-emerald-300" />}
                    <span className="ml-auto tabular-nums">{format.number(share, { style: "percent", maximumFractionDigits: 1 })}</span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/15">
                    <div className="h-full rounded-full bg-[#29f592]" style={{ width: `${share * 100}%` }} />
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <fieldset aria-labelledby={poll.id + "-title"} disabled={!state || pending} className="space-y-2">
          {poll.clubs.map(club => (
            <label key={club.id} hidden={!visible.includes(club)} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-2.5 py-1.5 text-sm font-semibold hover:bg-white/10 has-checked:border-emerald-300 has-checked:bg-emerald-400/15 has-focus-visible:outline-2">
              {visible.includes(club) && <TeamBadge team={club} size={26} />}
              {club.name}
              <input className="ml-auto size-5 shrink-0 cursor-pointer accent-[#23f58a]" type="radio" name={poll.id} value={club.id}
                checked={choice === club.id} onChange={() => setChoice(club.id)} />
            </label>
          ))}
        </fieldset>
      )}
      <div className="mt-1 flex flex-wrap items-center justify-between text-sm font-bold">
        <button className="flex min-h-11 cursor-pointer items-center gap-1 text-emerald-300" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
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
            <button className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-white/60 px-4 text-sm font-bold hover:bg-white/10" onClick={() => reset(true)}>
              <Icon name="pencil-line" size={16} />{t("change")}
            </button>
          ) : (
            <button disabled={!state || pending || choice === undefined || choice === state.vote} onClick={submit}
              className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl bg-[#23f58a] px-5 text-sm font-bold text-slate-950 hover:brightness-110 disabled:cursor-default disabled:opacity-55">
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
      <button className="grid size-10 cursor-pointer place-items-center rounded-lg hover:bg-white/10" onClick={share} aria-label={t("share")} title={t("share")}>
        <Icon name={copied ? "check" : "share"} size={19} />
      </button>
      {copied && <span role="status" className="absolute right-0 z-10 rounded-lg bg-slate-700 p-2 whitespace-nowrap">{t("copied")}</span>}
      {link && <input autoFocus readOnly value={link} aria-label={t("copy")} onFocus={e => e.target.select()} onBlur={() => setLink("")} className="absolute right-0 z-10 w-56 rounded-lg bg-slate-700 p-2" />}
    </div>
  );
}
