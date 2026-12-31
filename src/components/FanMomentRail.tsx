"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { SiteLocale } from "../config/leagues.ts";
import { FanBadge } from "../app/[locale]/fan-leagues/FanBadge.tsx";
import type { Club } from "../lib/fanLeagues.ts";
import type { FanMoment } from "../lib/homeFanMoments.ts";
import { IntentLink } from "./IntentLink.tsx";
import { Icon, type IconName } from "./Icon.tsx";
import styles from "./homeFanMoments.module.css";

// The server HTML is cached. Only show ages once we know the visitor's current time.
function MomentTime({ at, locale }: { at: number; locale: SiteLocale }) {
  const [minutes, setMinutes] = useState<number>();
  useEffect(() => {
    function tick() {
      const age = Math.floor((Date.now() - at) / 60000);
      setMinutes(age);
      if (age < 360) timer = window.setTimeout(tick, 60000);
    }
    let timer: number;
    tick();
    return () => window.clearTimeout(timer);
  }, [at]);
  if (minutes === undefined || minutes < 0 || minutes >= 360) return null;
  const text = minutes === 0 ? { en: "Just now", pt: "Agora", es: "Ahora" }[locale]
    : new Intl.RelativeTimeFormat(locale, { style: "short" }).format(
      minutes < 60 ? -minutes : -Math.floor(minutes / 60), minutes < 60 ? "minute" : "hour",
    );
  return <time dateTime={new Date(at).toISOString()}>{text}</time>;
}

export type MomentCard = {
  club: Club;
  competition: string;
  kit?: string;
  accent?: string;
  rally: "auto" | "week";
  story: string;
  kind: FanMoment["kind"];
  icon: IconName;
  at?: number;
};

type RailProps = {
  locale: SiteLocale;
  title: string;
  more: string;
  prev: string;
  next: string;
  cards: MomentCard[];
};

export function FanMomentRail({ prev, next, title, more, cards, locale }: RailProps) {
  const list = useRef<HTMLOListElement>(null);
  const [edges, setEdges] = useState({ first: true, last: true });
  useEffect(() => {
    const el = list.current!;
    function sync() {
      const first = el.scrollLeft <= 1;
      const last = el.scrollLeft + el.clientWidth >= el.scrollWidth - 1;
      setEdges(old => old.first === first && old.last === last ? old : { first, last });
    }
    const observer = new ResizeObserver(sync);
    observer.observe(el);
    el.addEventListener("scroll", sync);
    return () => {
      observer.disconnect();
      el.removeEventListener("scroll", sync);
    };
  }, []);

  function move(direction: number) {
    const el = list.current!;
    const step = el.children[1]!.getBoundingClientRect().left - el.children[0]!.getBoundingClientRect().left;
    el.scrollBy({ left: direction * step });
  }

  return (
    <section aria-labelledby="fan-moments-title" data-testid="home-fan-moments" className={styles.strip}>
      <div className={styles.toolbar}>
        <div className={styles.heading}>
          <h2 id="fan-moments-title">{title}</h2>
          <IntentLink href="/fan-leagues" className={styles.all}>
            <span>{more}</span><Icon name="arrow-right" size={17} />
          </IntentLink>
        </div>
        {!(edges.first && edges.last) && (
          <div className={styles.controls}>
            <button type="button" aria-label={prev} disabled={edges.first} onClick={() => move(-1)}><Icon name="chevron-left" /></button>
            <button type="button" aria-label={next} disabled={edges.last} onClick={() => move(1)}><Icon name="chevron-right" /></button>
          </div>
        )}
      </div>
      <ol className={styles.list} ref={list}>
        {cards.map(({ club, competition, kit, accent, rally, story, kind, icon, at }) => (
          <li key={club.id} style={{ "--kit": kit, "--accent": accent } as CSSProperties}>
            <IntentLink className={styles.card} href={`/fan-leagues/club/${club.id}?rally=${rally}`} data-kind={kind}>
              <span className={styles.info}>
                <span>{competition}</span>
                {at && <MomentTime at={at} locale={locale} />}
              </span>
              <span className={styles.club}>
                <FanBadge team={club} size={40} />
                <strong>{club.shortName}</strong>
                <Icon name="chevron-right" size={16} />
              </span>
              <span className={styles.story}><Icon name={icon} size={16} strokeWidth={2.3} />{story}</span>
            </IntentLink>
          </li>
        ))}
      </ol>
    </section>
  );
}
