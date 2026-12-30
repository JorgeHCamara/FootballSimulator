/*
 * A game's date and kick-off as the match page shows it (src/components/LocalKickoff.tsx):
 * "Saturday, 5 December 2026 · 20:00 GMT", in the league's time zone.
 *
 * Its zone label is FootSimu's own, from the zone's UTC offset at kick-off
 * ("GMT", "GMT+1", "GMT-3", "GMT+5:30"), not ICU's short zone name: that one
 * depends on the ICU data of whoever formats it (Node printed "20:00 GMT" for
 * en-GB and es, "20:00 GMT+0" for pt, a browser "GMT+0" for all three), so the
 * server's HTML and the browser's first render could disagree (React #418).
 * The offset is worked out from the date's own numbers, the same everywhere.
 */

const DAY_OPTIONS = { weekday: "long", day: "numeric", month: "long", year: "numeric" } as const;
const TIME_OPTIONS = { hour: "2-digit", minute: "2-digit" } as const;

/** Minutes the time zone is ahead of UTC at that moment (negative behind it): 60 for Madrid in winter, -180 for São Paulo. */
export function utcOffsetMinutes(date: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" }).formatToParts(date);
  const n = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((p) => p.type === type)!.value);
  const wall = Date.UTC(n("year"), n("month") - 1, n("day"), n("hour"), n("minute"), n("second"));
  const exact = Math.floor(date.getTime() / 1000) * 1000;
  return Math.round((wall - exact) / 60_000);
}

/** "GMT" at UTC, else "GMT+1", "GMT-3", "GMT+5:30", "GMT-3:30". */
export function zoneLabel(offsetMinutes: number): string {
  if (offsetMinutes === 0) return "GMT";
  const abs = Math.abs(offsetMinutes);
  const minutes = abs % 60;
  return `GMT${offsetMinutes > 0 ? "+" : "-"}${Math.floor(abs / 60)}${minutes ? `:${String(minutes).padStart(2, "0")}` : ""}`;
}

/**
 * "Saturday, 5 December 2026 · 20:00 GMT": the day and time in `timeZone` (the
 * runtime's own without one), with its zone label when `withZone`.
 */
export function kickoffText(iso: string, locale: string, timeZone: string | undefined, withZone: boolean): string {
  const date = new Date(iso);
  const zone = timeZone ? { timeZone } : {};
  const day = new Intl.DateTimeFormat(locale, { ...DAY_OPTIONS, ...zone }).format(date);
  const time = new Intl.DateTimeFormat(locale, { ...TIME_OPTIONS, ...zone }).format(date);
  const label = withZone ? ` ${zoneLabel(utcOffsetMinutes(date, timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone))}` : "";
  return `${day} · ${time}${label}`;
}

/**
 * The compact form (the home page's "Next up"): the day ("Tue 1 Dec") and the
 * time with FootSimu's zone label ("20:00 GMT"), in `timeZone` (the runtime's
 * own without one). No ICU zone name either, so the server's and the browser's
 * first render agree.
 */
export function compactKickoffText(iso: string, locale: string, timeZone: string | undefined): { day: string; time: string } {
  const date = new Date(iso);
  const zone = timeZone ? { timeZone } : {};
  const day = new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", month: "short", ...zone }).format(date).replace(/[.,]/g, "");
  const time = new Intl.DateTimeFormat(locale, { ...TIME_OPTIONS, ...zone }).format(date);
  return { day, time: `${time} ${zoneLabel(utcOffsetMinutes(date, timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone))}` };
}

/** Share cards have one date worldwide. Use the same calendar day as the match URL. */
export function matchCardDate(iso: string, locale: string, timeZone: string, played: boolean): string {
  return new Intl.DateTimeFormat(locale, { timeZone, weekday: played ? undefined : "short", day: "numeric", month: "short", year: "numeric" })
    .format(new Date(iso)).replace(/[.,]/g, "");
}
