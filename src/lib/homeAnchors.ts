import { COMPETITIONS } from "../config/competitions.ts";

/** The home page's competitions section, and its filter: the header's search, the tab bar and the footer go there. */
export const COMPETITIONS_ANCHOR = "competitions";
export const FILTER_INPUT_ID = "competition-filter";

/** The mobile tab bar's sections (src/components/MobileTabBar.tsx). */
export type Tab = "home" | "leagues" | "odds" | "myWorld" | "quiz";

const SLUGS = new Set(COMPETITIONS.map((c) => c.slug));

/** Which tab a page (its path without the locale) belongs to: none for the about, privacy and contact pages. */
export function tabOf(pathname: string): Tab | undefined {
  if (pathname === "/") return "home";
  if (pathname === "/odds" || /^\/[^/]+\/odds(\/|$)/.test(pathname)) return "odds";
  if (pathname === "/my-world") return "myWorld";
  if (pathname === "/quiz") return "quiz";
  if (SLUGS.has(pathname.split("/")[1] ?? "")) return "leagues";
  return undefined;
}
