import type { SiteLocale } from "../config/leagues.ts";
import type { Team, TeamId } from "../engine/types.ts";
import { ChanceRaceList, type ChanceRaceRow } from "./ChanceRaceList.tsx";
import { clubChancePath, type Outcome, type RaceRow } from "../lib/chancePages.ts";
import { ordinal, percent } from "../lib/clubText.ts";
import { chanceLinkRel } from "../lib/indexPolicy.ts";

/**
 * A race on a chance page: each club's chance of the outcome, likeliest first,
 * with where it stands now and a link to its own chance page. `highlight`: the
 * club the page is about.
 */
export function ChanceRace({
  rows,
  teams,
  outcome,
  link = "chance",
  color,
  lang,
  standing,
  highlight,
  compact = false,
}: {
  rows: readonly RaceRow[];
  teams: ReadonlyMap<TeamId, Team>;
  outcome: Outcome;
  /** Where a row's club links: its chance page for this outcome (the club's chance pages), or its page (the league page, #225: chance pages are noindex). */
  link?: "chance" | "club";
  color: string;
  lang: SiteLocale;
  /** "3rd · 24 pts". */
  standing: (position: string, points: number) => string;
  highlight?: TeamId;
  /** The league page's race cards (issue #257 mockup). */
  compact?: boolean;
}) {
  // Each row's text, drawn by ChanceRaceList (the same markup, a far smaller RSC payload).
  const list = rows.flatMap((r, i): ChanceRaceRow[] => {
    const team = teams.get(r.teamId);
    if (!team) return [];
    const own = r.teamId === highlight;
    const club = { id: team.id, name: team.name, tla: team.tla, ...(team.slug ? { slug: team.slug } : {}), ...(team.crest ? { crest: team.crest } : {}) };
    return [[club, team.page && !own ? (link === "club" ? team.page : clubChancePath(team.page, outcome)) : "", standing(ordinal(r.position, lang), r.points), `${Math.round(Math.max(r.chance > 0 ? 2 : 0, r.chance * 100) * 10) / 10}%`, percent(r.chance, lang), own ? 1 : 0, i + 1]];
  });
  // Links to other clubs' chance pages are nofollow while those pages are out of search (#290); club pages are not.
  return <ChanceRaceList rows={list} color={color} compact={compact} rel={link === "chance" ? chanceLinkRel() : undefined} />;
}
