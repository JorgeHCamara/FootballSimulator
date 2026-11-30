/*
 * A game's kick-off as text (src/components/LocalKickoff.tsx). The server's
 * text is the first thing the browser renders too (it hydrates against it), so
 * it is worked out on the server and passed down: Node's and a browser's time
 * zone data can name the same zone differently ("GMT" against "GMT+0") and
 * even spell a month differently, and any difference between the two renders
 * breaks hydration. Its zone label is the UTC offset, worked out from numbers
 * ("UTC", "UTC+1"), never Intl's zone name. The visitor's own time replaces it
 * once the page runs (after hydration, where Intl's names are safe).
 */

/** "UTC", "UTC+1", "UTC−3", "UTC+5:30": a time zone's offset at a moment, from numbers alone. */
export function utcOffsetLabel(date: Date, timeZone: string): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" })
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  );
  const local = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute));
  const minutes = Math.round((local - Math.floor(date.getTime() / 60_000) * 60_000) / 60_000);
  if (minutes === 0) return "UTC";
  const abs = Math.abs(minutes);
  const m = abs % 60;
  return `UTC${minutes > 0 ? "+" : "−"}${Math.floor(abs / 60)}${m ? `:${String(m).padStart(2, "0")}` : ""}`;
}

/** The compact form ("Next up"): the day ("Tue 1 Dec") and the time with its zone ("20:00 GMT"). */
export function compactKickoff(iso: string, locale: string, timeZone: string, zone: "offset" | "intl"): { day: string; time: string } {
  const date = new Date(iso);
  const day = new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", month: "short", timeZone }).format(date).replace(/[.,]/g, "");
  const clock = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone, ...(zone === "intl" ? { timeZoneName: "short" } : {}) }).format(date);
  return { day, time: zone === "intl" ? clock : `${clock} ${utcOffsetLabel(date, timeZone)}` };
}

/** The long form (the match page): "Saturday, 29 November 2026 · 15:00", with its zone ("offset"), Intl's ("intl") or none. */
export function longKickoff(iso: string, locale: string, timeZone: string, zone: "offset" | "intl" | "none"): string {
  const date = new Date(iso);
  const day = new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone }).format(date);
  const clock = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone, ...(zone === "intl" ? { timeZoneName: "short" } : {}) }).format(date);
  return `${day} · ${zone === "offset" ? `${clock} ${utcOffsetLabel(date, timeZone)}` : clock}`;
}
