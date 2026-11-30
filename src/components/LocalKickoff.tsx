"use client";

import { useEffect, useState } from "react";
import { compactKickoff, longKickoff } from "../lib/kickoffText.ts";

interface Props {
  /** Kick-off, as an ISO time. */
  iso: string;
  locale: string;
  /** The league's time zone, the server's text's. */
  timeZone: string;
  /** "your time". */
  yourTime: string;
  /**
   * The text the server rendered (src/lib/kickoffText.ts): the first render
   * shows exactly it, so hydration never compares two engines' Intl output.
   * A string for the long form; the day and the time for the compact one.
   */
  initial: string | { day: string; time: string };
}

/**
 * A game's date and kick-off: the server's text first (the league's time, its
 * zone as a UTC offset), then, once the page runs, the visitor's own: the long
 * form adds "(your time)" when that's another zone; the compact one (the home
 * page's "Next up": two short lines, "Tue 1 Dec" and "20:00 GMT") shows the
 * visitor's zone name.
 */
export function LocalKickoff({ iso, locale, timeZone, yourTime, initial }: Props) {
  const [own, setOwn] = useState<string | null>(null);
  useEffect(() => {
    setOwn(Intl.DateTimeFormat().resolvedOptions().timeZone || timeZone);
  }, [timeZone]);
  if (typeof initial !== "string") {
    const { day, time } = own ? compactKickoff(iso, locale, own, "intl") : initial;
    return (
      <time dateTime={iso} className="contents" data-testid="match-kickoff">
        <b>{day}</b>
        <span className="block">{time}</span>
      </time>
    );
  }
  const text = !own ? initial : own === timeZone ? longKickoff(iso, locale, timeZone, "intl") : `${longKickoff(iso, locale, own, "none")} (${yourTime})`;
  return (
    <time dateTime={iso} data-testid="match-kickoff">
      {text}
    </time>
  );
}
