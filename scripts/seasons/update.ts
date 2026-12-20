import { SETTLED_MATCH_DAYS } from "../../src/lib/costChoices.ts";
import { isDeepStrictEqual } from "node:util";
import type { LeagueConfig } from "../../src/config/leagues.ts";
import { parseStoredSeason, type StoredSeason } from "../../src/lib/storedSeason.ts";
import { unpackSeason } from "../../src/lib/seasonFiles.ts";
import type { Fact, Importer } from "./importers.ts";

type Document = { fixtures: (Fact & { venue?: string })[] };
type Pair = { season: unknown; overrides: unknown };

function merge(base: Document, facts: Fact[], report: (message: string) => void) {
  const incoming = new Map(facts.map(f => [f.id, f]));
  if (incoming.size !== facts.length || incoming.size !== base.fixtures.length)
    throw new Error("Incomplete or duplicate fixture list");
  const fixtures = base.fixtures.map(old => {
    const fact = incoming.get(old.id);
    if (!fact) throw new Error("Missing fixture " + old.id);
    // A stale or conflicting response cannot erase a result already owned by
    // FootSimu. Editors resolve a genuine correction via the overrides file.
    if (old.score) {
      if (!isDeepStrictEqual(old.score, fact.score) || !isDeepStrictEqual(old.penalties, fact.penalties)) report("Review conflicting result for " + old.id + " (kept stored score)");
      return old;
    }
    if (old.status === "live" && fact.status === "scheduled" && Date.parse(fact.utcDate) === Date.parse(old.utcDate))
      return old;
    const utcDate = Date.parse(fact.utcDate) === Date.parse(old.utcDate) ? old.utcDate : fact.utcDate;
    return { ...old, utcDate, status: fact.status, ...(fact.score ? { score: fact.score } : {}),
      ...(fact.penalties ? { penalties: fact.penalties } : {}) };
  });
  return { ...base, fixtures };
}

function format(pair: Pair) {
  const { fixtures, ...header } = pair.season as Document;
  const rows = [...fixtures].sort((a, b) => a.id - b.id).map(f => "    " + JSON.stringify(f));
  return '{"season":' + JSON.stringify(header).slice(0, -1) + ',"fixtures":[\n' +
    rows.join(",\n") + '\n]},"overrides":' + JSON.stringify(pair.overrides) + '}\n';
}

function publicationScope(previous: StoredSeason | undefined, next: StoredSeason, now: number): "correction" | "update" | undefined {
  if (!previous) return "correction";
  if (isDeepStrictEqual(previous, next)) return;
  if (!isDeepStrictEqual(previous.data.deductions, next.data.deductions) ||
      !isDeepStrictEqual(previous.data.groups, next.data.groups)) return "correction";
  const games = ({ data }: StoredSeason) => (data.tournaments ?? [data]).flatMap(t => [...t.fixtures, ...(t.postseason ?? [])]);
  const byId = new Map(games(previous).map(f => [f.id, f]));
  for (const f of games(next)) {
    const old = byId.get(f.id);
    if (!old) return "correction";
    if (!isDeepStrictEqual(old, f) || previous.data.venues?.[f.id] !== next.data.venues?.[f.id]) {
      if (old.result || Math.min(Date.parse(old.utcDate), Date.parse(f.utcDate)) < now - SETTLED_MATCH_DAYS * 86400000)
        return "correction";
    }
  }
  return "update";
}

export async function updateSeason(
  league: LeagueConfig, year: number, seed: Pair, previousText: string | undefined,
  importers: Importer[], now: number, report: (message: string) => void,
) {
  const parse = (pair: Pair) => parseStoredSeason(league, year, pair.season, pair.overrides);
  // Always start from the data branch after bootstrap. The reviewed overrides
  // are versioned with the application and never written by a provider.
  const prior = previousText === undefined ? undefined : unpackSeason(previousText);
  const previous = prior && parse(prior);
  const base = { season: prior?.season ?? seed.season, overrides: seed.overrides };
  parse(base);
  const season = base.season as Document;
  const finish = (pair: Pair, failed: boolean) => {
    const next = parse(pair);
    const changed = !prior || !isDeepStrictEqual(pair, prior);
    return { text: changed ? format(pair) : previousText!, changed, failed, scope: publicationScope(previous, next, now) };
  };
  if (season.fixtures.every(f => f.score)) return finish(base, false);
  for (const importer of importers) {
    if (importer.supports && !importer.supports(league)) continue;
    try {
      const facts = await importer.fetch(league, year);
      // Validate the full incoming set before protecting historical scores.
      parse({ season: { ...season, fixtures: facts }, overrides: { version: 1, code: league.code, year, deductions: {}, fixtures: [] } });
      return finish({ ...base, season: merge(season, facts, report) }, false);
    } catch (error) {
      report(importer.name + ": " + String(error));
    }
  }
  // An outage must not prevent independently reviewed corrections. Never
  // bootstrap an ongoing competition from an old snapshot during an outage.
  if (!prior) throw new Error("No validated feed for initial publication");
  return finish(base, true);
}
