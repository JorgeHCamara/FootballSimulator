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
  compact?: boolean;
}

/** A game's date and kick-off: in the league's time zone first, then in the visitor's own. */
export function LocalKickoff({ iso, locale, timeZone, yourTime, compact = false }: Props) {
  const [local, setLocal] = useState<string | null>(null);
  const [own, setOwn] = useState<string | null>(null);
  useEffect(() => {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    setOwn(zone && zone !== timeZone ? zone : null);
    setLocal(zone && zone !== timeZone ? `${kickoffText(iso, locale, zone, false)} (${yourTime})` : null);
  }, [iso, locale, timeZone, yourTime]);
  if (compact) {
    // The server's paint and the browser's first render: the league's time (the same text, src/lib/kickoffText.ts); then the visitor's.
    const { day, time } = compactKickoffText(iso, locale, own ?? timeZone);
    return (
      <time dateTime={iso} className="contents" data-testid="match-kickoff">
        <b>{day}</b>
        <span className="block">{time}</span>
      </time>
    );
  }
  return (
    <time dateTime={iso} data-testid="match-kickoff">
      {/* The server's paint and the browser's first render: the same text (src/lib/kickoffText.ts). */}
      {local ?? kickoffText(iso, locale, timeZone, true)}
    </time>
  );
}
