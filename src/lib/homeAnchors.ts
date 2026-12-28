import { COMPETITIONS } from "../config/competitions.ts";

/** The home page's competitions section, and its filter: the header's search, the tab bar and the footer go there. */
export const COMPETITIONS_ANCHOR = "competitions";
export const FILTER_INPUT_ID = "competition-filter";

/** The mobile tab bar's sections (src/components/MobileTabBar.tsx). */
export type Tab = "home" | "leagues" | "myWorld" | "career" | "fanLeagues";

const SLUGS = new Set(COMPETITIONS.map((c) => c.slug));

/** Which shortcut represents the current page, if any, given the path without its locale. */
export function tabOf(pathname: string): Tab | undefined {
  if (pathname === "/") return "home";
  if (pathname === "/my-world") return "myWorld";
  if (pathname === "/career") return "career";
  if (pathname === "/fan-leagues" || pathname.startsWith("/fan-leagues/club/")) return "fanLeagues";
  if (SLUGS.has(pathname.split("/")[1] ?? "")) return "leagues";
  return undefined;
}
