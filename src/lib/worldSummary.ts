import { clubCountry, CUP_POOL_ID_BASE, NATIONAL_LEAGUE_ID_BASE, seasonMoves, type SeasonRecord, type World, type WorldClub } from "./myWorld.ts";
import { SAMPLE_ID_STEP, type WorldChampion, type WorldMoves, type WorldSummary } from "./worldCard.ts";
import { COUNTRY_CUPS, COUNTRY_LEAGUES, divisionCountry } from "./worldCountries.ts";

/*
 * A finished season as the country card's link has it (issues #180 and #214, src/lib/worldCard.ts): from the world and
 * the season's record, in the browser. A club goes in by its id in the site's data (`realId`), which the card names from
 * the site's list; a club that list can't name (a new club, a cup side from outside the leagues) goes in as 0 or, in
 * a list of movers, only as a count: the card shows "+N".
 */

/** A club the site's list of My World's clubs names: a real one of the leagues (the cups' outside sides are numbered between the leagues' and the National League's, and aren't on it). */
export const isListed = (club: WorldClub | undefined): club is WorldClub & { realId: number } =>
  club !== undefined && club.origin === "real" && club.realId !== undefined && !(club.id > CUP_POOL_ID_BASE && club.id <= NATIONAL_LEAGUE_ID_BASE);

/** The most clubs a block names (the rest count in "+N"). */
const NAMED_MAX = 12;
const MORE_MAX = 99;

/** The season's summary for the visitor's club's country, or undefined when the club can't be named by the site's list or the record is of a season before the cups. */
export function summarizeSeason(world: World, record: SeasonRecord): WorldSummary | undefined {
  const mine = record.divisions.find((d) => d.rows.some((r) => r[0] === world.userClub));
  const user = world.clubs[world.userClub];
  if (!mine || !isListed(user)) return undefined;
  const country = divisionCountry(mine.code);
  // The club's id in the link: its realId, which the real list never repeats; with the sample data (numbered within each
  // league) the nth of the clubs sharing a number, in the world's order, is `number + n × SAMPLE_ID_STEP`.
  const sharing = new Map<number, number[]>();
  for (const club of Object.values(world.clubs)) {
    if (isListed(club) && clubCountry(club) === country) sharing.set(club.realId, [...(sharing.get(club.realId) ?? []), club.id]);
  }
  const idOf = (id: number) => {
    const club = world.clubs[id];
    if (!isListed(club)) return 0;
    const same = (sharing.get(club.realId) ?? []).sort((a, b) => a - b);
    return club.realId + Math.max(0, same.indexOf(id)) * SAMPLE_ID_STEP;
  };
  const champions: WorldChampion[] = [];
  for (const code of COUNTRY_LEAGUES[country]) {
    const division = record.divisions.find((d) => d.code === code);
    if (!division) return undefined;
    // A league decided by finals (Argentina's): each tournament's champion, the Apertura's first; else the table's 1st.
    const titles = (world.winners ?? [])
      .filter((w) => w.year === record.year && w.code === code && w.final && w.top[0])
      .sort((a, b) => (a.tournament === "clausura" ? 1 : 0) - (b.tournament === "clausura" ? 1 : 0));
    if (titles.length === 2 && titles[0]!.tournament === "apertura" && titles[1]!.tournament === "clausura") {
      for (const w of titles) champions.push({ code, clubId: idOf(w.top[0]![0]), tournament: w.tournament! });
    } else champions.push({ code, clubId: idOf(division.rows[0]![0]) });
  }
  const cups = [];
  for (const code of COUNTRY_CUPS[country]) {
    const cup = (record.cups ?? []).find((c) => c.code === code);
    if (!cup) return undefined;
    cups.push({ code, clubId: idOf(cup.final[0]) });
  }
  const split = (ids: number[]) => {
    const named = ids.filter((id) => isListed(world.clubs[id])).map(idOf);
    const shown = named.slice(0, NAMED_MAX);
    return { ids: shown, more: Math.min(MORE_MAX, ids.length - shown.length) };
  };
  const byDivision = new Map(seasonMoves(world, record).map((m) => [m.upper, m]));
  const moves: WorldMoves[] = [];
  for (const upper of COUNTRY_LEAGUES[country]) {
    const m = byDivision.get(upper);
    if (!m) return undefined;
    const up = split(m.up);
    const down = split(m.down);
    moves.push({ upper, up: up.ids, upMore: up.more, down: down.ids, downMore: down.more });
  }
  return { country, year: record.year, clubId: idOf(world.userClub), code: mine.code, position: mine.rows.findIndex((r) => r[0] === world.userClub) + 1, champions, cups, moves };
}
