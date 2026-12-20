import { SETTLED_MATCH_DAYS } from "../../src/lib/costChoices.ts";
import { isDeepStrictEqual } from "node:util";
import { parseStoredCup } from "../../src/lib/storedCup.ts";
import type { CupDraw } from "../../src/lib/cupData.ts";
import { parseStoredSeason, type StoredSeason } from "../../src/lib/storedSeason.ts";
import { cupLayouts, leagueLayouts, isCup, type Competition, unpackSeason } from "../../src/lib/seasonFiles.ts";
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

function publicationScope(previous: StoredSeason | CupDraw | undefined, next: StoredSeason | CupDraw, now: number): "correction" | "update" | undefined {
  if (!previous) return "correction";
  if (isDeepStrictEqual(previous, next)) return;
  if ("real" in previous || "real" in next) return "update";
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
  league: Competition, year: number, seed: Pair, previousText: string | undefined,
  importers: Importer[], now: number, report: (message: string) => void,
) {
  const parse = (pair: Pair) => isCup(league)
    ? parseStoredCup(league, year, pair.season, pair.overrides)
    : parseStoredSeason(league, year, pair.season, pair.overrides);
  // Always start from the data branch after bootstrap. The reviewed overrides
  // are versioned with the application and never written by a provider.
  const prior = previousText === undefined ? undefined : unpackSeason(previousText);
  const key = league.code + ":" + year;
  const additions = (cupLayouts[key] ?? leagueLayouts[key])?.reviewedAdditions;
  let source = prior?.season ?? seed.season;
  // A later draw can extend an existing publication only by explicitly
  // approved IDs. Never overwrite owned results or repair arbitrary omissions.
  if (prior && additions?.length) {
    const saved = prior.season as Document;
    const ids = new Set(saved.fixtures.map(f => f.id));
    const extra = (seed.season as Document).fixtures.filter(f => additions.includes(f.id) && !ids.has(f.id));
    if (extra.length) source = { ...saved, fixtures: [...saved.fixtures, ...extra] };
  }
  const previous = prior && source === prior.season ? parse(prior) : undefined;
  const base = { season: source, overrides: seed.overrides };
  const checked = parse(base);
  const season = base.season as Document;
  const finish = (pair: Pair, failed: boolean, incoming?: CupDraw) => {
    const next = parse(pair);
    const links = cupLayouts[key]?.homeWinnerOf;
    if (links && incoming && "real" in next) {
      // A protected result or an editorial correction can change the qualifier.
      // Never attach the provider's next-round score to a different host.
      for (const tie of incoming.real) {
        for (const leg of tie.legs) {
          if (!links[leg.id] || !leg.result) continue;
          const saved = next.real.find(t => t.legs.some(g => g.id === leg.id));
          if (saved?.homeId !== tie.homeId) throw new Error("Conflicting host for " + leg.id);
        }
      }
    }
    const changed = !prior || !isDeepStrictEqual(pair, prior);
    return { text: changed ? format(pair) : previousText!, changed, failed, scope: publicationScope(previous, next, now) };
  };
  // A completed league phase is not the end of a cup. Keep looking for
  // previously unseen draws between rounds until a final has been recorded.
  const complete = "real" in checked ? checked.real.some(t => t.round === "final")
    : !("continental" in league && league.continental) || checked.data.postseason?.some(f => f.id === leagueLayouts[key]?.finalId);
  if (complete && season.fixtures.every(f => f.score)) return finish(base, false);
  for (const importer of importers) {
    if (importer.supports && !importer.supports(league)) continue;
    try {
      const facts = await importer.fetch(league, year, report);
      // Validate the full incoming set before protecting historical scores.
      const incoming = parse({ season: { ...season, fixtures: facts }, overrides: { version: 1, code: league.code, year, deductions: {}, fixtures: [] } });
      return finish({ ...base, season: merge(season, facts, report) }, false, "real" in incoming ? incoming : undefined);
    } catch (error) {
      report(importer.name + ": " + String(error));
    }
  }
  // An outage must not prevent independently reviewed corrections. Never
  // bootstrap an ongoing competition from an old snapshot during an outage.
  if (!prior) throw new Error("No validated feed for initial publication");
  return finish(base, true);
}
