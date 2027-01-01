"use client";

import { Photo, battlePhoto } from "./Photo.tsx";
import { useEffect, useState } from "react";
import { battleSides, featuredBattle, type Battle, type BattleSection } from "../config/battles.ts";
import { localCrest } from "../lib/crestImage.ts";
import measurements from "../config/rivalryBadges.json";
import { ClubStamp } from "./ClubStamp.tsx";
import poster from "./clubPoster.module.css";
import { Icon } from "./Icon.tsx";
import { IntentLink } from "./IntentLink.tsx";
import styles from "./weeklyBattles.module.css";

type Metrics = { left: number; right: number; center: number; size: number };
const badges: Record<number, Metrics> = measurements;
const targetSize = 148;
const percent = (pixels: number) => pixels * 100 / 160;

function Badge({ id, offsetX }: { id: number; offsetX: number }) {
  const src = process.env.NEXT_PUBLIC_SHOW_CRESTS !== "false" && localCrest(String(id), 160);
  const metrics = badges[id];
  if (!src || !metrics) return <Icon name="shield" size={64} />;
  const scale = targetSize / metrics.size;
  const offsetY = (80 - metrics.center) * scale;
  const transform = `translate(${percent(offsetX)}%, ${percent(offsetY)}%) scale(${scale})`;
  return <img decoding="async" className={poster.sticker} src={src} width={160} height={160} loading="lazy" alt="" style={{ transform }} />;
}

type Labels = Record<BattleSection, string> & { initialWeek: number | null; title: string; weekly: string };

export function FeaturedRivalries({ initialWeek, title, weekly, ...labels }: Labels) {
  const [week, setWeek] = useState(initialWeek);
  useEffect(() => {
    let timer: number;
    const controller = new AbortController();
    let expires = 0;
    async function refresh() {
      if (document.hidden || Date.now() < expires) return;
      window.clearTimeout(timer);
      try {
        const response = await fetch("/api/polls?battles=1&clock=1", { signal: controller.signal, cache: "no-store" });
        if (!response.ok) throw new Error();
        const { week, deadline, serverTime } = await response.json();
        if (!Number.isSafeInteger(week) || !Number.isFinite(deadline)) throw new Error();
        const remaining = deadline - (serverTime ?? Date.now());
        expires = Date.now() + Math.max(1000, remaining);
        setWeek(week);
      } catch {
        expires = Date.now() + 60000;
      }
      if (!controller.signal.aborted) timer = window.setTimeout(refresh, expires - Date.now() + 100);
    }
    refresh();
    document.addEventListener("visibilitychange", refresh);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  return <article className={styles.weekly} data-testid="home-battles-mode">
    <div className={styles.heading}>
      <h3><IntentLink href="/head-to-head"><Icon name="swords" size={25} />{title}</IntentLink></h3>
      <p>{weekly}</p>
    </div>
    <div className={styles.grid}>
      {(["players", "clubs"] as const).map(section =>
        <WeeklyCard key={section} week={week} section={section} label={labels[section]} />)}
    </div>
  </article>;
}

function WeeklyCard({ week, section, label }: { week: number | null; section: BattleSection; label: string }) {
  const featured = week === null ? null : featuredBattle(week, section);
  return <IntentLink className={`${styles.battle} ${styles[section]}`} data-rivalry={featured?.id}
    data-testid={`home-${section}-cta`} href={`/head-to-head#${section}`}>
    {featured && <Photo className={styles.art} name={battlePhoto(featured, "small")} />}
    <h4>{label}</h4>
    <div className={styles.match}>
      {featured ? <Matchup featured={featured} /> : <><span /><strong>VS</strong></>}
    </div>
    <span className={styles.arrow}><Icon name="arrow-right" size={20} /></span>
  </IntentLink>;
}

function Matchup({ featured }: { featured: Battle }) {
  const [a, b] = battleSides(featured);
  if (featured.kind === "players") return <><span>{a.name}</span><strong>VS</strong><span>{b.name}</span></>;
  // Move both crests together until their scaled inner edges are equidistant from VS.
  const left = badges[a.id], right = badges[b.id];
  const offsetX = left && right
    ? ((80 - right.left) / right.size - (left.right - 80) / left.size) * targetSize / 2
    : 0;
  return <>
    <span><Badge id={a.id} offsetX={offsetX} /><b className={poster.strip}>{a.name}</b></span>
    <ClubStamp />
    <span><Badge id={b.id} offsetX={offsetX} /><b className={poster.strip}>{b.name}</b></span>
  </>;
}
