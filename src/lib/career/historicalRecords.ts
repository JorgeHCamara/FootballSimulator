import { seasons, type CareerState } from "./game.ts";
import { ballon, clubBook, cupBook, leagueBook, nationBook, type Benchmark } from "./recordBook.ts";

type Scope = { kind: "club"; id: number } | { kind: "league" | "cup" | "country" | "award"; id: string };
type Stat = "apps" | "goals" | "season" | "wins";

export interface HistoricalRecord {
  scope: Scope;
  stat: Stat;
  reference: Benchmark;
  total: number;
  status: "chasing" | "equal" | "broken";
  /** Seasons ending on the exact mark and above it are separate milestones. */
  equalAge?: number;
  brokenAge?: number;
  bestAge?: number;
}

export const recordKey = (scope: Scope, stat: Stat) => [scope.kind, scope.id, stat].join("-");

/** A projection of completed seasons only. Stop at the selected age in archives
 * so later honours, transfers and totals cannot leak into an earlier recap. */
export function historicalRecords(state: CareerState, throughAge = Infinity) {
  const records = new Map<string, HistoricalRecord>();
  function add(scope: Scope, stat: Stat, reference: Benchmark | undefined, amount: number, age: number) {
    if (!reference) return;
    const key = recordKey(scope, stat);
    let row = records.get(key);
    if (!row) {
      row = { scope, stat, reference, total: 0, status: "chasing" };
      records.set(key, row);
    }
    if (stat === "season") {
      if (amount <= row.total) return;
      row.total = amount;
      row.bestAge = age;
    } else {
      row.total += amount;
    }
    if (row.total > reference.value) {
      row.status = "broken";
      row.brokenAge ??= age;
    } else if (row.total === reference.value) {
      row.status = "equal";
      row.equalAge ??= age;
    }
  }

  function cup(name: string, line: { apps: number; goals: number }, age: number) {
    const book = cupBook[name];
    if (!book || !line.apps) return;
    const scope = { kind: "cup", id: name } as const;
    add(scope, "goals", book.goals, line.goals, age);
    add(scope, "apps", book.apps, line.apps, age);
    add(scope, "season", book.season, line.goals, age);
  }

  const country = state.setup.country;
  const national = nationBook[country];
  for (const year of seasons(state)) {
    const { club, age, league, international } = year;
    if (age > throughAge) break;
    const team = clubBook[club];
    // Season totals already include club cups. Loans belong to the club played for.
    if (team && year.apps) {
      for (const stat of ["goals", "apps"] as const) {
        const mark = team[stat];
        if (!mark) continue;
        const { leagueOnly } = mark;
        if (leagueOnly && leagueOnly !== "all" && leagueOnly !== league) continue;
        const line = leagueOnly ? year.leagueStats : year;
        if (line?.apps) add({ kind: "club", id: club }, stat, mark, line[stat], age);
      }
    }
    // Old saves without the competition split cannot establish a league record.
    if (year.leagueStats?.apps) add({ kind: "league", id: league }, "season", leagueBook[league], year.leagueStats.goals, age);
    for (const entry of year.cups ?? []) cup(entry.name, entry, age);
    // International totals already include finals. Count the tournament itself
    // only towards the named competition, excluding qualifying and friendlies.
    if (national) {
      add({ kind: "country", id: country }, "goals", national.goals, international?.goals ?? 0, age);
      add({ kind: "country", id: country }, "apps", national.apps, international?.apps ?? 0, age);
    }
    if (year.tournament?.cup === "world") cup("world", year.tournament, age);
    add({ kind: "award", id: "ballon" }, "wins", ballon, Number(year.awards?.some(a => a.kind === "ballon") ?? false), age);
  }
  return [...records.values()].sort((a, b) => b.total / b.reference.value - a.total / a.reference.value);
}

export function historicalMoments(state: CareerState, age: number) {
  return historicalRecords(state, age).filter(row => row.equalAge === age || row.brokenAge === age);
}
