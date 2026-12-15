"use client";

import { useEffect, useState } from "react";
import { compactKickoffText, kickoffText } from "../lib/kickoffText.ts";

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
   * time with its zone ("20:00 GMT"), the visitor's own once the page runs.
   */
  compact?: boolean | "scoreboard";
  /**
   * The server's text for the first render (kickoffText, or compactKickoffText
   * when `compact`), worked out on the server and passed down: the browser's
   * first render is then exactly the server's HTML, whatever its own date names.
   * Without it, the same text is worked out here (no ICU zone name either way).
   */
  initial?: string | { day: string; time: string };
  /**
   * The time alone ("20:00"), without its day or zone (the home page's "Next
   * up", whose rows sit under their day's heading): `initial` is the server's.
   */
  timeOnly?: boolean;
}

/** "20:00 GMT+1" without its zone label. */
const bareTime = (time: string) => time.replace(/ GMT.*$/, "");

/** A game's date and kick-off: in the league's time zone first, then in the visitor's own. */
export function LocalKickoff({ iso, locale, timeZone, yourTime, compact = false, initial, timeOnly = false }: Props) {
  const [local, setLocal] = useState<string | null>(null);
  const [own, setOwn] = useState<string | null>(null);
  useEffect(() => {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    setOwn(zone && zone !== timeZone ? zone : null);
    setLocal(zone && zone !== timeZone ? `${kickoffText(iso, locale, zone, false)} (${yourTime})` : null);
  }, [iso, locale, timeZone, yourTime]);
  if (timeOnly) {
    const time = own ? bareTime(compactKickoffText(iso, locale, own).time) : typeof initial === "string" ? initial : bareTime(compactKickoffText(iso, locale, timeZone).time);
    return (
      <time dateTime={iso} data-testid="match-kickoff">
        {time}
      </time>
    );
  }
  if (compact) {
    // The server's paint and the browser's first render: the league's time (the same text, src/lib/kickoffText.ts); then the visitor's.
    const { day, time } = own ? compactKickoffText(iso, locale, own) : typeof initial === "object" ? initial : compactKickoffText(iso, locale, timeZone);
    return (
      <time dateTime={iso} className="contents" data-testid="match-kickoff">
        <b>{day}</b>
        <span className="block">
          {compact === "scoreboard" ? (
            <>{bareTime(time)} <small>{time.slice(bareTime(time).length + 1)}</small></>
          ) : time}
        </span>
      </time>
    );
  }
  return (
    <time dateTime={iso} data-testid="match-kickoff">
      {/* The server's paint and the browser's first render: the same text (src/lib/kickoffText.ts). */}
      {local ?? (typeof initial === "string" ? initial : kickoffText(iso, locale, timeZone, true))}
    </time>
  );
}
