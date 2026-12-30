"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { battleSides, battleWeek, featuredBattle, weekDeadline, type BattleSection } from "../config/battles.ts";
import { localCrest } from "../lib/crestImage.ts";
import measurements from "../config/rivalryBadges.json";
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
  return <img src={src} width={160} height={160} loading="lazy" alt="" style={{ transform }} />;
}

type Labels = Record<BattleSection, string> & { initialWeek: number; title: string; weekly: string };

export function FeaturedRivalries({ initialWeek, title, weekly, ...labels }: Labels) {
  const [week, setWeek] = useState(initialWeek);
  useEffect(() => {
    let timer: number;
    function refresh() {
      window.clearTimeout(timer);
      const now = Date.now();
      const current = battleWeek(now);
      setWeek(current);
      timer = window.setTimeout(refresh, weekDeadline(current) - now + 100);
    }
    refresh();
    document.addEventListener("visibilitychange", refresh);
    return () => {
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

function WeeklyCard({ week, section, label }: { week: number; section: BattleSection; label: string }) {
  const featured = featuredBattle(week, section);
  const [a, b] = battleSides(featured);
  // Move both crests together until their scaled inner edges are equidistant from VS.
  const left = badges[a.id], right = badges[b.id];
  const offsetX = left && right
    ? ((80 - right.left) / right.size - (left.right - 80) / left.size) * targetSize / 2
    : 0;
  return <IntentLink className={`${styles.battle} ${styles[section]}`} data-rivalry={featured.id}
    data-testid={`home-${section}-cta`} href={`/head-to-head#${section}`}
    style={{ "--a": a.color, "--b": b.color } as CSSProperties}>
    {featured.kind === "players" ? <img className={styles.art} src={featured.artwork} alt="" loading="lazy" /> :
      featured.id === "el-clasico" ? <img className={styles.art} src="/battles/clasico.webp" alt="" loading="lazy" /> :
      <img className={styles.stadium} src="/my-world-match.webp" alt="" loading="lazy" />}
    <h4>{label}</h4>
    <div className={styles.match}>
      <span>{featured.kind !== "players" && <Badge id={a.id} offsetX={offsetX} />}{a.name}</span>
      <strong>VS</strong>
      <span>{featured.kind !== "players" && <Badge id={b.id} offsetX={offsetX} />}{b.name}</span>
    </div>
    <span className={styles.arrow}><Icon name="arrow-right" size={20} /></span>
  </IntentLink>;
}
