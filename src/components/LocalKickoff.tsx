"use client";

import { useEffect, useState } from "react";
import { kickoffText } from "../lib/kickoffText.ts";

interface Props {
  /** Kick-off, as an ISO time. */
  iso: string;
  locale: string;
  /** The league's time zone, used on the server and until the visitor's own clock takes over. */
  timeZone: string;
  /** "your time". */
  yourTime: string;
}

/** A game's date and kick-off: in the league's time zone first, then in the visitor's own. */
export function LocalKickoff({ iso, locale, timeZone, yourTime }: Props) {
  const [local, setLocal] = useState<string | null>(null);
  useEffect(() => {
    const own = Intl.DateTimeFormat().resolvedOptions().timeZone;
    setLocal(own && own !== timeZone ? `${kickoffText(iso, locale, own, false)} (${yourTime})` : null);
  }, [iso, locale, timeZone, yourTime]);
  return (
    <time dateTime={iso} data-testid="match-kickoff">
      {/* The server's paint and the browser's first render: the same text (src/lib/kickoffText.ts). */}
      {local ?? kickoffText(iso, locale, timeZone, true)}
    </time>
  );
}
