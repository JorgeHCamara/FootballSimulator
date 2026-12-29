"use client";

import { useEffect, useState } from "react";
import { battleWeek, featuredBattle, weekDeadline } from "../config/battles.ts";
import { localCrest } from "../lib/crestImage.ts";
import styles from "./gameModes.module.css";

// Visible vertical bounds in the 160px badge files, excluding transparent margins.
const bounds: Record<number, [number, number]> = {
  86: [5,154], 83: [6,153], 360: [5,153], 364: [6,153], 5: [7,152], 16: [8,151],
  103: [6,153], 110: [7,152], 819: [7,152], 874: [7,152], 359: [4,156], 363: [4,155],
  124: [6,153], 133: [7,153], 2029: [15,144], 6273: [9,152], 1936: [3,156], 3454: [0,159],
};

function Badge({ id, name }: { id: number; name: string }) {
  const src = process.env.NEXT_PUBLIC_SHOW_CRESTS !== "false" && localCrest(String(id), 160);
  const [top, bottom] = bounds[id] ?? [0, 159];
  const scale = 148 / (bottom - top + 1);
  return src ? <img src={src} width={160} height={160} loading="lazy" alt={name}
    style={{ transform: `scale(${scale}) translateY(${(159 - top - bottom) * 50 / 160}%)` }} /> : <b>{name}</b>;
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
  const { clubs, id } = featuredBattle(week);
  return <div className={styles.battle} data-rivalry={id}>
    <img className={styles.back} src="/battles/clasico-mobile.webp" alt="" loading="lazy" />
    <div className={styles.crests}>
      <Badge {...clubs[0]} /><strong>VS</strong><Badge {...clubs[1]} />
    </div>
  </div>;
}
