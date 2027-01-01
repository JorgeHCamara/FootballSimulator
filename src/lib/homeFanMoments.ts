import { FAN_LEAGUES, fanClub } from "../config/fanLeagues.ts";
import { DAY, type FanState } from "./fanLeagueState.ts";
import type { FanPoint } from "./fanLeagueStore.ts";
import { clubTier, promotionLimit, rank, type Country } from "./fanLeagues.ts";
import { monday, pointsToPass, targetGap, weekTable, weeklyRanking, withWeeklyBonuses } from "./fanWeeks.ts";

type Snapshot = Pick<FanState, "season" | "history" | "now"> & { recent?: FanPoint[] };
type Change = "leader" | "promotion" | "missedPromotion" | "danger" | "safe" | "topFive" | "outOfFive" | "weeklyClimb" | "target";
type Race = "behind" | "level" | "toPromotion" | "toSafety" | "toFive" | "toTarget";

export type FanMoment = {
  id: number;
  country: Country;
  tier?: number;
  at?: number;
} & (
  | { kind: "streak"; value: number; hours: 1 | 6 | 24 }
  | { kind: Change | Race | "leading" | "weeklyPlace" | "invite"; value?: number }
);

const size = 5;
const weekly = new Set<FanMoment["kind"]>(["topFive", "outOfFive", "weeklyClimb", "weeklyPlace", "target", "toFive", "toTarget"]);
export const weeklyMoment = (moment: FanMoment) => weekly.has(moment.kind);

/**
 * Walk back only confirmed points, in commit order. Subtracting one from the
 * current total alone can't tell us who won a previous tie. The point trail
 * supplies the old tie-breaks. Stop at Monday, when awards and targets change.
 */
function changes(state: Snapshot, week: ReturnType<typeof weekTable>): FanMoment[] {
  const { season, history, now, recent } = state;
  if (!recent?.length) return [];
  const domestic = { ...season, points: { ...season.points }, last: { ...season.last } };
  const table = { ...week, points: { ...week.points }, last: { ...week.last } };
  // A bonus may be more recent than a club's previous supporter point.
  const awards = season.bonusPoints
    ? withWeeklyBonuses({ ...season, last: {}, bonusPoints: undefined }, history[0], Math.floor(now / DAY)).last
    : {};
  const splitWeek = history[0]?.weeks?.[week.startDay];
  const events: FanMoment[] = [];
  for (const { id, at, previous, weeklyPrevious } of recent) {
    const team = fanClub(String(id));
    if (!team || at < Math.max(week.startDay, season.startDay!) * DAY || at > now || domestic.last[id] !== at) break;
    const { country } = team;
    const tier = clubTier(domestic, country, id);
    const after = rank(domestic, country, tier);
    domestic.points[id] = domestic.points[id]! - 1;
    domestic.last[id] = Math.max(previous, awards[id] ?? 0);
    const before = rank(domestic, country, tier);
    const gained = (kind: Change) => events.push({ id, country, tier, kind, at });
    const lost = (kind: Change, other: number) => events.push({ id: other, country, tier, kind, at });
    if (after[0] === id && before[0] !== id && domestic.points[before[0]!]! > 0) gained("leader");
    const spots = promotionLimit(country);
    if (tier > 0 && after.indexOf(id) < spots && before.indexOf(id) >= spots) {
      gained("promotion");
      if (domestic.points[after[spots]!]! > 0) lost("missedPromotion", after[spots]!);
    }
    const cut = after.length - spots;
    if (domestic.divisions[country][tier + 1] && after.indexOf(id) < cut && before.indexOf(id) >= cut) {
      gained("safe");
      lost("danger", after[cut]!);
    }
    if (weeklyPrevious === undefined) continue;
    if (table.last[id] !== at) break;
    const mondayTier = clubTier(table, country, id);
    const rows = weeklyRanking(table, country, mondayTier);
    const row = rows.find(r => r.id === id)!;
    if (row.points === Math.ceil(row.target)) events.push({ id, country, tier: mondayTier, kind: "target", at });
    table.points[id] = row.points - 1;
    table.last[id] = Math.max(weeklyPrevious, splitWeek?.last[id] ?? 0);
    const old = weeklyRanking(table, country, mondayTier).slice(0, 5).filter(r => r.points > 0);
    const position = rows.indexOf(row);
    const prior = old.findIndex(r => r.id === id);
    if (position < 5 && prior === -1) {
      events.push({ id, country, tier: mondayTier, kind: "topFive", at });
      if (old.length === 5) events.push({ id: old[4]!.id, country, tier: mondayTier, kind: "outOfFive", at });
    } else if (position < prior) {
      events.push({ id, country, tier: mondayTier, kind: "weeklyClimb", value: position + 1, at });
    }
  }
  return events;
}

/** The public trail is newest first, with one record per accepted supporter
 * point. A club's oldest record links to the preceding point, so even when
 * the trail wraps we can tell which window totals are exact. */
function hotStreaks({ recent, now, season }: Snapshot): FanMoment[] {
  if (!recent?.length) return [];
  for (const hours of [1, 6, 24] as const) {
    const since = now - hours * 3_600_000;
    const totals = new Map<number, { count: number; previous: number }>();
    for (const { id, at, previous } of recent) {
      if (at <= since) break;
      if (at > now) continue;
      const row = totals.get(id);
      // The store verifies each season separately. The first point after
      // rollover has a zero predecessor even if the club scored yesterday.
      if (row && row.previous !== at && !(row.previous === 0 && at < season.startDay! * DAY)) break;
      totals.set(id, { count: (row?.count ?? 0) + 1, previous });
    }
    // Stable sort breaks ties by the latest point. A single point is quiet.
    const leaders = [...totals].filter(([, row]) => row.count >= 2 && row.previous <= since)
      .sort(([, a], [, b]) => b.count - a.count).slice(0, 2);
    if (leaders.length) return leaders.map(([id, row]) => {
      const { country } = fanClub(String(id))!;
      return { id, country, tier: clubTier(season, country, id), kind: "streak", value: row.count, hours };
    });
  }
  return [];
}

/** Real club invitations are the last resort, even before season one starts.
 * Never present the founding order as a live table or a zero tie as a race. */
function invitations(): FanMoment[] {
  return [2250, 819, 359, 83, 124].map(id => ({
    id, country: fanClub(String(id))!.country, kind: "invite",
  }));
}

export function homeFanMoments(state?: Snapshot): FanMoment[] {
  if (!state || state.season.startDay === null) return invitations();
  const { now, season } = state;
  const week = weekTable(state, monday(Math.floor(now / DAY)));
  const events = changes(state, week);
  const races: FanMoment[] = [];
  const standings: FanMoment[] = [];
  for (const { country } of FAN_LEAGUES) {
    for (const tier of season.divisions[country].keys()) {
      const order = rank(season, country, tier);
      const points = (i: number) => season.points[order[i]!] ?? 0;
      const race = (kind: Race, i: number, gap: number) => {
        if (points(i) && gap <= 3) races.push({ id: order[i]!, country, tier, kind, value: gap });
      };
      if (points(0)) {
        standings.push({ id: order[0]!, country, tier, kind: "leading", value: points(0) });
        const gap = points(0) - points(1);
        race(gap ? "behind" : "level", 1, gap);
        // Matching another team's total later loses the tie-break.
        const spots = promotionLimit(country);
        if (tier > 0) race("toPromotion", spots, points(spots - 1) + 1 - points(spots));
        const cut = order.length - spots;
        if (season.divisions[country][tier + 1]) race("toSafety", cut, points(cut - 1) + 1 - points(cut));
      }
      const rows = weeklyRanking(week, country, tier);
      const sixth = rows[5];
      if (sixth?.points) {
        const gap = pointsToPass(sixth, rows[4]!);
        if (gap <= 3) races.push({ id: sixth.id, country, tier, kind: "toFive", value: gap });
      }
      for (const [index, row] of rows.entries()) {
        if (!row.points) continue;
        const { id } = row;
        const gap = targetGap(row);
        if (!gap) {
          // Even without a trail, the first total at or above a fractional
          // target gives the exact crossing time. Never date a later total.
          const at = week.last[id];
          const hit = { id, country, tier, kind: "target" } as const;
          if (row.points === Math.ceil(row.target) && at && at <= now && at >= week.startDay * DAY) events.push({ ...hit, at });
          else standings.push(hit);
        } else if (gap <= 2) races.push({ id, country, tier, kind: "toTarget", value: gap });
        else if (index < 5) standings.push({ id, country, tier, kind: "weeklyPlace", value: index + 1 });
      }
    }
  }

  const latest = (a: FanMoment, b: FanMoment) => (b.at ?? 0) - (a.at ?? 0);
  const activity = (m: FanMoment) => (weeklyMoment(m) ? week : season).last[m.id] ?? 0;
  races.sort((a, b) => activity(b) - activity(a) || a.value! - b.value!);
  standings.sort((a, b) => activity(b) - activity(a));
  const result: FanMoment[] = [];
  const add = (m: FanMoment) => {
    if (result.length < size && !result.some(other => other.id === m.id)) result.push(m);
  };
  const streaks = hotStreaks(state);
  const ordered = events.sort(latest).filter(event => !streaks.some(s => s.id === event.id));
  // Separate the two streaks with the most recent change, if available.
  if (streaks[0]) add(streaks[0]);
  if (ordered[0]) add(ordered[0]);
  if (streaks[1]) add(streaks[1]);
  for (const event of ordered) {
    if (result.length === size - 1) break;
    add(event);
  }
  // Keep room for a live race when there is one. Otherwise take the fifth change.
  const race = races.find(m => !result.some(other => other.id === m.id));
  if (race) add(race);
  for (const m of [...ordered, ...races, ...standings, ...invitations()]) add(m);
  return result;
}
