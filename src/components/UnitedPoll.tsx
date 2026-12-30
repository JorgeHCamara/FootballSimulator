import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { BinaryPoll } from "../config/polls.ts";
import { localCrest } from "../lib/crestImage.ts";
import type { BallotProps } from "./FanPolls.tsx";
import { Icon } from "./Icon.tsx";
import styles from "./unitedPoll.module.css";

type Choice = BinaryPoll["options"][number];

// The two stadiums use the same focal point. Vary the angle, reach and timing of
// each spark or streamer, with the burst anchored to the point of impact.
function Burst() {
  return (
    <span className={styles.burst} aria-hidden="true">
      {Array.from({ length: 34 }, (_, i) => (
        <i key={i} style={{
          "--angle": `${i * 137.5 % 156 - 78}deg`,
          "--reach": `${20 + i * 17 % 45}cqw`,
          "--delay": `${i * 43 % 125}ms`,
        } as CSSProperties} />
      ))}
    </span>
  );
}

export function UnitedPoll({ poll, state, active, pending, unavailable, vote, next, select }: BallotProps<BinaryPoll>) {
  const t = useTranslations("Polls");
  const format = useFormatter();
  const heading = useRef<HTMLHeadingElement>(null);
  const [editing, setEditing] = useState(false);
  const [playing, setPlaying] = useState<Choice>();
  const [sending, setSending] = useState<Choice>();
  const [error, setError] = useState<string>();
  const busy = !!sending || !!playing;
  const results = state?.vote !== undefined && !editing && !busy;
  const crest = process.env.NEXT_PUBLIC_SHOW_CRESTS !== "false" && localCrest(String(poll.clubId), 160);
  const share = (id: number) => state?.total ? (state.counts?.[id] ?? 0) / state.total : 0;
  const percentage = (id: number) => format.number(share(id), { style: "percent", maximumFractionDigits: 1 });

  // Submit immediately. Only a fresh tap plays the scene, never a restored vote.
  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => setPlaying(undefined), 1080);
    return () => window.clearTimeout(timer);
  }, [playing]);

  async function choose(option: Choice) {
    if (!state || busy || pending || results || option.id === state.vote) return;
    setError(undefined);
    setSending(option);
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) setPlaying(option);
    const message = await vote(poll.id, option.id);
    setSending(undefined);
    if (message) {
      setPlaying(undefined);
      setError(message);
    } else {
      setEditing(false);
    }
  }

  function edit(value: boolean) {
    setEditing(value);
    setError(undefined);
    heading.current?.focus({ preventScroll: true });
  }

  return (
    <article id={poll.id} className={`poll-card ${styles.poll}`} data-active={active}
      data-results={results} data-scene={playing?.key} aria-labelledby={poll.id + "-title"}>
      <header className={styles.header}>
        {crest && <img src={crest} width={72} height={72} alt="" draggable={false} />}
        <div>
          <div className={styles.season}>{poll.league} <span>{poll.season}</span></div>
          <h2 id={poll.id + "-title"} ref={heading} tabIndex={-1}>{t("united.question")}</h2>
        </div>
      </header>
      <div className={styles.cards} aria-busy={busy}>
        {poll.options.map(option => {
          const { id, key } = option;
          const chosen = (playing ?? sending)?.id === id;
          const mine = !busy && state?.vote === id;
          const confirmed = mine || (chosen && !sending);
          return (
            <button key={id} type="button" data-choice={key} data-mine={mine} data-chosen={chosen}
              className={styles.card} disabled={!state || results || mine}
              aria-disabled={pending || busy || !state || results || mine}
              onClick={() => choose(option)}>
              <span className={styles.scene} aria-hidden="true" />
              {playing?.id === id && <Burst />}
              <span className={styles.copy}>
                <strong>{t(`united.${key}`)}</strong>
                <span className={styles.outcome}>{t(key === "yes" ? "united.down" : "united.up")}</span>
                {results ? (
                  <span className={styles.result}>
                    <b>{percentage(id)}</b>
                    <span>{t("votes", { count: state.counts?.[id] ?? 0 })}</span>
                  </span>
                ) : (
                  <span className={styles.cta}>
                    {confirmed ? t("yourVote") : chosen ? t("saving") : t("cardVote")}
                    <Icon name={confirmed ? "check" : chosen ? "loader-circle" : "arrow-right"} size={16} />
                  </span>
                )}
              </span>
              {results && mine && <span className={styles.mark}><Icon name="check" size={16} strokeWidth={3} />{t("yourVote")}</span>}
            </button>
          );
        })}
      </div>
      {results && (
        <div className={styles.track} aria-hidden="true">
          {poll.options.map(({ id }) => <span key={id} style={{ flexGrow: share(id) }} />)}
        </div>
      )}
      <footer className={styles.footer}>
        <span className="poll-count">
          {state ? <><Icon name="chart-column" size={16} />{t("votes", { count: state.total })}</> : !unavailable && t("loading")}
        </span>
        <span role="status" aria-atomic="true" className={results ? "sr-only" : styles.hint}>
          {sending ? t("saving") : playing ? t("voted") : results
            ? [t("voted"), ...poll.options.map(({ id, key }) => `${t(`united.${key}`)} ${percentage(id)}`)].join(". ")
            : !unavailable && t("united.hint")}
        </span>
        {error && <span role="alert" className="poll-error">{error}</span>}
        {results && (
          <button className="poll-change" onClick={() => edit(true)}>
            <Icon name="pencil-line" size={16} />{t("change")}
          </button>
        )}
        {editing && !busy && <button onClick={() => edit(false)}>{t("cancel")}</button>}
        {results && next && (
          <button className="poll-next" onClick={() => select(next)}>
            <span>{t("next")}</span>{next.code === poll.code ? t("fansTab") : next.league}<Icon name="arrow-right" size={17} />
          </button>
        )}
      </footer>
    </article>
  );
}
