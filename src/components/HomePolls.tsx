"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { COUNTRY_NAMES, POLL_LIST } from "../config/pollList.ts";
import type { PollStates } from "../config/polls.ts";
import { Flag } from "./Flag.tsx";
import { Icon } from "./Icon.tsx";
import { IntentLink } from "./IntentLink.tsx";

/** Like the game cards, keep these below-fold links out of the home page's cached payload.
 * Only request public totals when someone scrolls near the cards. Never set a voter cookie here. */
export function HomePolls() {
  const t = useTranslations("Polls");
  const country = useTranslations("Countries");
  const section = useRef<HTMLElement>(null);
  const [drawn, setDrawn] = useState(false);
  const [totals, setTotals] = useState<PollStates>({});
  useEffect(() => {
    setDrawn(true);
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
    <section ref={section} aria-labelledby="home-polls-title" data-testid="home-polls">
      {drawn && <>
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 id="home-polls-title" className="font-display text-2xl font-extrabold tracking-tight md:text-[28px]">{t("title")}</h2>
          <IntentLink href="/polls" className="flex min-h-10 shrink-0 items-center gap-1 text-sm font-bold text-pitch-700 hover:underline dark:text-emerald-300">
            {t("allPolls")} <Icon name="arrow-right" size={18} />
          </IntentLink>
        </div>
        <div className="grid gap-3 lg:grid-cols-3 lg:gap-5">
          {POLL_LIST.map(({ id, league, country: flag }) => (
            <IntentLink key={id} href={`/polls#${id}`} className="group relative isolate flex min-h-28 flex-col justify-center gap-1.5 overflow-hidden rounded-2xl border border-slate-700 bg-slate-950 px-4 py-3 text-white hover:border-emerald-400 focus-visible:outline-emerald-400 lg:min-h-40 lg:justify-between lg:py-4">
              <img src={`/poll-${flag}.webp`} loading="lazy" alt="" className="absolute inset-0 -z-20 size-full object-cover object-[72%_center] motion-safe:transition-transform motion-safe:group-hover:scale-105" />
              <span className="absolute inset-0 -z-10 bg-[linear-gradient(90deg,#071019_0%,#071019ed_35%,#0710199c_61%,transparent_90%)]" />
              <span className="flex flex-wrap items-center gap-x-2 text-sm font-bold lg:contents">
                <span className="flex items-center gap-2"><Flag code={flag} width={21} />{country(COUNTRY_NAMES[flag])}</span>
                <span className="flex min-h-4 items-center gap-1 text-xs font-medium text-slate-200 lg:order-last">
                  {totals[id] && <><Icon name="chart-column" size={14} />{t("votes", { count: totals[id].total })}</>}
                </span>
              </span>
              <h3 className="max-w-[72%] font-display text-[19px] leading-tight font-extrabold tracking-tight text-balance lg:text-xl">
                {t("question", { league })}
              </h3>
              <span className="absolute right-3 bottom-3 rounded-full bg-slate-950/70 p-1 text-emerald-300"><Icon name="chevron-right" size={18} /></span>
            </IntentLink>
          ))}
        </div>
      </>}
    </section>
  );
}
