"use client";

import { useEffect, useState } from "react";

interface Props {
  /** Kick-off, as an ISO time. */
  iso: string;
  locale: string;
  /** The league's time zone, used on the server and until the visitor's own clock takes over. */
  timeZone: string;
  /** "your time". */
  yourTime: string;
  /**
   * Two short lines (the home page's "Next up"): the day ("Tue 1 Dec") and the
   * time with its zone ("20:00 GMT"), the visitor's own zone once it's known.
   */
  compact?: boolean;
}

const compactParts = (iso: string, locale: string, timeZone: string | undefined) => {
  const date = new Date(iso);
  const zone = timeZone ? { timeZone } : {};
  const day = new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", month: "short", ...zone }).format(date).replace(/[.,]/g, "");
  const time = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", timeZoneName: "short", ...zone }).format(date);
  return { day, time };
};

const format = (iso: string, locale: string, timeZone: string | undefined, zoneName: boolean) => {
  const date = new Date(iso);
  const day = new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", year: "numeric", ...(timeZone ? { timeZone } : {}) }).format(date);
  const time = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", ...(timeZone ? { timeZone } : {}), ...(zoneName ? { timeZoneName: "short" } : {}) }).format(date);
  return `${day} · ${time}`;
};

/** A game's date and kick-off: in the league's time zone first, then in the visitor's own. */
export function LocalKickoff({ iso, locale, timeZone, yourTime, compact = false }: Props) {
  const [local, setLocal] = useState<string | null>(null);
  const [own, setOwn] = useState<string | null>(null);
  useEffect(() => {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    setOwn(zone && zone !== timeZone ? zone : null);
    setLocal(zone && zone !== timeZone ? `${format(iso, locale, zone, false)} (${yourTime})` : null);
  }, [iso, locale, timeZone, yourTime]);
  if (compact) {
    const { day, time } = compactParts(iso, locale, own ?? timeZone);
    return (
      <time dateTime={iso} className="contents" data-testid="match-kickoff">
        <b className="block text-sm font-bold text-slate-900 dark:text-white">{day}</b>
        <span className="block">{time}</span>
      </time>
    );
  }
  return (
    <time dateTime={iso} data-testid="match-kickoff">
      {local ?? format(iso, locale, timeZone, true)}
    </time>
  );
}
