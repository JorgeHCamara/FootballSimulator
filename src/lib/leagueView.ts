/** The league simulator's views (src/components/LeagueSimulator.tsx), each with its own address hash. */
export const LEAGUE_VIEWS = ["table", "matches", "projected", "rounds", "chances", "winners", "info"] as const;
export type LeagueView = (typeof LEAGUE_VIEWS)[number];

export interface ViewOptions {
  /** The page has the projected final table. */
  projected: boolean;
  /** …and more than one entry of it, for the round-by-round grid. */
  rounds: boolean;
  /** Desktop (the fixtures rail beside the table): no Matches view of its own. */
  wide: boolean;
  /** The league's recent past winners in the page (a league with a history file, issue #257). */
  winners?: boolean;
  /** The page's intro, "right now", facts, steps and FAQ in the Info & FAQ view (issue #257). */
  info?: boolean;
}

/** Whether a view is there to show: anything else falls back to the table. */
export function viewAvailable(view: LeagueView, { projected, rounds, wide, winners = false, info = false }: ViewOptions): boolean {
  if (view === "projected") return projected;
  if (view === "rounds") return projected && rounds;
  if (view === "matches") return !wide;
  if (view === "winners") return winners;
  if (view === "info") return info;
  return true;
}

/** A race's anchor in the Chances view ("#chances-title" → "chances-title"), or undefined. */
export const chanceAnchorOf = (hash: string): string | undefined => (/^#?(chances-[a-z]+)$/.exec(hash)?.[1]);

/** The view an address's hash ("#rounds", "", "#chances", a race's "#chances-title") asks for, or the table. */
export function parseView(hash: string, options: ViewOptions): LeagueView {
  const name = chanceAnchorOf(hash) ? "chances" : hash.replace(/^#/, "");
  const view = (LEAGUE_VIEWS as readonly string[]).includes(name) ? (name as LeagueView) : "table";
  return viewAvailable(view, options) ? view : "table";
}

/** The hash for a view: none for the table (the page's own address). */
export const viewHash = (view: LeagueView): string => (view === "table" ? "" : `#${view}`);
