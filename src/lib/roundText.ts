/*
 * The dates "Next up" shows (src/components/NextUpRound.tsx), worked out the
 * same way on the server (the first paint, in the competition's time zone) and
 * in the browser (the visitor's own zone): no ICU zone names, so the two agree.
 */

const capitalise = (text: string) => text.charAt(0).toLocaleUpperCase() + text.slice(1);

/** A day's heading: "Saturday 6 December" ("Sábado, 6 de dezembro"). */
export const dayHeading = (iso: string, locale: string, timeZone: string) =>
  capitalise(new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", timeZone }).format(new Date(iso)));

/** A short day, for the round's dates: "Sat 6 Dec". */
export const shortDay = (iso: string, locale: string, timeZone: string) =>
  capitalise(new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", month: "short", timeZone }).format(new Date(iso)).replace(/[.,]/g, ""));

/** The round's dates: "Sat 6 Dec" for one day, else "Sat 6 Dec – Mon 8 Dec". */
export function dayRange(first: string, last: string, locale: string, timeZone: string): string {
  const a = shortDay(first, locale, timeZone);
  const b = shortDay(last, locale, timeZone);
  return a === b ? a : `${a} – ${b}`;
}
