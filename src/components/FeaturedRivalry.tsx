"use client";

import { useEffect, useState } from "react";
import { battleName, battleWeek, featuredBattle, weekDeadline } from "../config/battles.ts";
import { localCrest } from "../lib/crestImage.ts";
import measurements from "../config/rivalryBadges.json";
import styles from "./gameModes.module.css";

type Metrics = { left: number; right: number; center: number; size: number };
const badges: Record<number, Metrics> = measurements;
const targetSize = 148;
const percent = (pixels: number) => pixels * 100 / 160;

function Badge({ id, name, offsetX }: { id: number; name: string; offsetX: number }) {
  const src = process.env.NEXT_PUBLIC_SHOW_CRESTS !== "false" && localCrest(String(id), 160);
  const metrics = badges[id];
  if (!src || !metrics) return <b>{name}</b>;
  const scale = targetSize / metrics.size;
  const offsetY = (80 - metrics.center) * scale;
  const transform = `translate(${percent(offsetX)}%, ${percent(offsetY)}%) scale(${scale})`;
  return <img src={src} width={160} height={160} loading="lazy" alt={name} style={{ transform }} />;
}

export function FeaturedRivalry({ initialWeek }: { initialWeek: number }) {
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
  const featured = featuredBattle(week);
  if (featured.kind === "players") return <div className={styles.battle} data-rivalry={featured.id}>
    <picture>
      <source media="(min-width: 681px)" srcSet={featured.mobileArtwork} />
      <img className={styles.back} src={featured.artwork} alt={battleName(featured)} loading="lazy" />
    </picture>
    <div className={styles.crests}><strong>VS</strong></div>
  </div>;
  const { clubs, id } = featured;
  // Move both crests together until their scaled inner edges are equidistant from VS.
  const left = badges[clubs[0].id], right = badges[clubs[1].id];
  const offsetX = left && right
    ? ((80 - right.left) / right.size - (left.right - 80) / left.size) * targetSize / 2
    : 0;
  return <div className={styles.battle} data-rivalry={id}>
    <img className={styles.back} src="/battles/clasico-mobile.webp" alt="" loading="lazy" />
    <div className={styles.crests}>
      <Badge {...clubs[0]} offsetX={offsetX} /><strong>VS</strong><Badge {...clubs[1]} offsetX={offsetX} />
    </div>
  </div>;
}
