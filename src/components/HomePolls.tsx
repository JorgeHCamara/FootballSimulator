"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { POLL_LIST } from "../config/pollList.ts";
import type { PollStates } from "../config/polls.ts";
import { Flag } from "./Flag.tsx";
import { Icon } from "./Icon.tsx";
import { IntentLink } from "./IntentLink.tsx";
import styles from "./gameModes.module.css";

/** Render the links with the page. Request only public counts when the card is near the viewport. */
export function HomePolls({ title, question }: { title: string; question: string }) {
  const t = useTranslations("Polls");
  const section = useRef<HTMLElement>(null);
  const [totals, setTotals] = useState<PollStates>({});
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
      <IntentLink className={styles.lead} href="/polls" data-testid="home-polls-cta">
        <img src="/fan-polls-cover.webp" loading="lazy" alt="" width={920} height={460} />
        <h3 id="home-polls-title">{title}<Icon name="arrow-right" className={styles.icon} /></h3>
        <p>{question}</p>
      </IntentLink>
      <div className={styles.votes}>
        {POLL_LIST.map(({ id, league, country }) => (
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
