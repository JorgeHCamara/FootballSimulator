"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { LEAGUE_POLLS, UNITED_POLL } from "../config/pollList.ts";
import type { PollStates } from "../config/polls.ts";
import { localCrest } from "../lib/crestImage.ts";
import { Flag } from "./Flag.tsx";
import { Icon } from "./Icon.tsx";
import { IntentLink } from "./IntentLink.tsx";
import styles from "./gameModes.module.css";

/** Render the links with the page. Request only public counts when the card is near the viewport. */
export function HomePolls({ title, question, prediction }: { title: string; question: string; prediction: string }) {
  const t = useTranslations("Polls");
  const section = useRef<HTMLElement>(null);
  const [totals, setTotals] = useState<PollStates>({});
  const unitedTotal = totals[UNITED_POLL.id]?.total;
  const crest = process.env.NEXT_PUBLIC_SHOW_CRESTS !== "false" && localCrest(String(UNITED_POLL.clubId), 160);
  useEffect(() => {
    const controller = new AbortController();
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      observer.disconnect();
      fetch("/api/polls?totals=1", { signal: controller.signal, credentials: "omit" })
        .then(async response => { if (response.ok) setTotals(await response.json()); })
        .catch(() => {}); // The links work without counts.
    }, { rootMargin: "300px" });
    observer.observe(section.current!);
    return () => {
      observer.disconnect();
      controller.abort();
    };
  }, []);

  return (
    <article className={styles.polls} ref={section} data-testid="home-polls-mode" aria-labelledby="home-polls-title">
      <div className={styles.feature}>
        <IntentLink className={styles.lead} href="/polls" data-testid="home-polls-cta">
          <img src="/fan-polls-cover.webp" loading="lazy" alt="" width={920} height={460} />
          <h3 id="home-polls-title">{title}<Icon name="arrow-right" className={styles.icon} /></h3>
        </IntentLink>
        <IntentLink className={styles.prediction} href={`/polls#${UNITED_POLL.id}`}>
          <span className={styles.plates} aria-hidden="true">
            <img src="/battles/united-down.webp" loading="lazy" alt="" width={1120} height={560} />
            <img src="/battles/united-up.webp" loading="lazy" alt="" width={1120} height={560} />
          </span>
          <span className={styles.competition}>
            {crest && <img src={crest} loading="lazy" alt="" width={23} height={23} />}
            {UNITED_POLL.league}
          </span>
          <strong>{prediction}</strong>
          <span className={styles.open}>
            {t("cardVote")} <Icon name="arrow-right" size={16} />
            {unitedTotal ? <small>{t("votes", { count: unitedTotal })}</small> : null}
          </span>
        </IntentLink>
      </div>
      <div className={styles.votes}>
        <p>{question}</p>
        {LEAGUE_POLLS.map(({ id, league, country }) => (
          <IntentLink className={styles.row} href={`/polls#${id}`} key={id}>
            <Flag code={country} width={25} />
            {league}
            <small>{totals[id]?.total ? t("votes", { count: totals[id].total }) : null}</small>
            <Icon name="arrow-right" className={styles.icon} />
          </IntentLink>
        ))}
      </div>
    </article>
  );
}
