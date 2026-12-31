import { seasonsOf } from "../../src/config/leagues.ts";
import { SETTLED_MATCH_DAYS } from "../../src/lib/costChoices.ts";
import { isDeepStrictEqual } from "node:util";
import { parseStoredCup } from "../../src/lib/storedCup.ts";
import type { CupDraw } from "../../src/lib/cupData.ts";
import { parseStoredSeason, reviewedFacts, type StoredSeason } from "../../src/lib/storedSeason.ts";
import { cupLayouts, leagueLayouts, isCup, type Competition, unpackSeason } from "../../src/lib/seasonFiles.ts";
import { cupLayout, drawRounds, seasonLayout, singleLegWinner, type DrawRegistration } from "../../src/lib/seasonLayout.ts";
import type { DrawImport, Fact, Importer } from "./importers.ts";

type Document = { draw?: DrawRegistration[]; fixtures: (Fact & { venue?: string })[] };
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
    if (fact.kickoffTbd) return old;
    if (old.kickoffTbd) return { ...fact, ...(old.venue ? { venue: old.venue } : {}) };
    if (old.status === "live" && fact.status === "scheduled" && Date.parse(fact.utcDate) === Date.parse(old.utcDate))
      return old;
    const utcDate = Date.parse(fact.utcDate) === Date.parse(old.utcDate) ? old.utcDate : fact.utcDate;
    return { ...old, utcDate, status: fact.status, ...(fact.score ? { score: fact.score } : {}),
      ...(fact.penalties ? { penalties: fact.penalties } : {}) };
  });
  return { ...base, fixtures };
}

// Validate in round order against the merged results and editorial corrections.
// A dubious draw cannot hold up score updates or change existing fixtures.
function registerDraw(competition: Competition, year: number, season: Document, overrides: unknown,
  candidates: DrawImport["candidates"], report: (message: string) => void) {
  for (const round of drawRounds(competition, year)) {
    const games = candidates.filter(g => g.round === round.key);
    if (!games.length) continue;
    games.sort((a, b) => Date.parse(a.fact.utcDate) - Date.parse(b.fact.utcDate) || a.id - b.id);
    const fixtures = new Map(season.fixtures.map(game => [game.id, game]));
    const draw = [...(season.draw ?? [])];
    const hosts = new Set<number>();
    for (const { fact, ...game } of games) {
      const matchday = round.legs === 2 && hosts.has(game.awayId) ? 2 : 1;
      hosts.add(game.homeId);
      draw.push({ ...game, matchday });
      fixtures.set(game.id, { ...fixtures.get(game.id), ...fact });
    }
    const next = { ...season, draw, fixtures: [...fixtures.values()] };
    try {
      if (isCup(competition)) parseStoredCup(competition, year, next, overrides);
      else parseStoredSeason(competition, year, next, overrides);
      season = next;
    } catch (error) {
      report("Review " + round.key + " events " + games.map(g => g.id).join(", ") + ": " + String(error));
    }
  }
  return season;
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
  // Only explicitly approved additions may be copied from a newer checkout.
  // Provider proposals follow the separate qualification checks below.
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
  const finish = (pair: Pair, failed: boolean, incoming?: Fact[]) => {
    const next = parse(pair);
    const links = cupLayouts[key]?.homeWinnerOf;
    if (links && incoming && "real" in next && isCup(league)) {
      // A protected result or an editorial correction can change the qualifier.
      // Never attach the provider's next-round score to a different host.
      const { byId } = cupLayout(league, year);
      for (const [id, source] of Object.entries(links)) {
        if (!incoming.find(g => g.id === Number(id))?.score) continue;
        const feeder = incoming.find(g => g.id === source)!;
        const host = singleLegWinner(byId.get(source)!, feeder.score, feeder.penalties);
        const saved = next.real.find(t => t.legs.some(g => g.id === Number(id)));
        if (!host || saved?.homeId !== host) throw new Error("Conflicting host for " + id);
      }
    }
    const changed = !prior || !isDeepStrictEqual(pair, prior);
    return { text: changed ? format(pair) : previousText!, changed, failed, scope: publicationScope(previous, next, now) };
  };
  // A completed league phase is not the end of a cup. Keep looking for
  // previously unseen draws between rounds until a final has been recorded.
  const complete = "real" in checked ? checked.real.some(t => t.round === "final")
    : !(("continental" in league && league.continental) || ("estadual" in league && league.estadual)) || season.draw?.some(g => g.round === "final") || checked.data.postseason?.some(f => f.id === leagueLayouts[key]?.finalId);
  if (complete && season.fixtures.every(f => f.score)) return finish(base, false);
  // Isolate bad individual rows only after a validated publication. First
  // imports and newly registered fixtures still require a complete feed.
  const saved = new Map((prior?.season as Document | undefined)?.fixtures.map(f => [f.id, f]));
  let partial: ReturnType<typeof finish> | undefined;
  for (const importer of importers) {
    if (importer.supports && !importer.supports(league)) continue;
    try {
      const draw: DrawImport | undefined = drawRounds(league, year).length ? { registered: season.draw ?? [], candidates: [] } : undefined;
      const held = new Set<number>();
      const facts = await importer.fetch(league, year, report, draw, prior ? (id, reason) => {
        const previous = saved.get(id);
        if (!previous) throw reason;
        held.add(id);
        report(importer.name + " kept stored fixture " + id + " for review (" + String(reason) + ")");
        return previous;
      } : undefined);
      if (held.size && held.size === facts.length) throw new Error("No valid incoming fixtures");
      // Validate raw facts first. Qualification depends on owned scores and
      // editorial corrections, so validate the bracket only after merging.
      const empty = { version: 1, code: league.code, year, deductions: {}, fixtures: [] };
      if (season.draw?.length) {
        const { draw: registered, ...header } = season;
        const { byId } = isCup(league) ? cupLayout(league, year, registered) : seasonLayout(league, year, registered);
        const split = isCup(league) ? league.espn.seasons === "split" : seasonsOf(league) === "split";
        const { gameFor } = reviewedFacts(league.code, year, { ...header, fixtures: facts }, empty, byId, split);
        const legs = new Set(registered.map(g => g.id));
        for (const id of byId.keys()) gameFor(id, isCup(league) || legs.has(id));
      } else {
        parse({ season: { ...season, fixtures: facts }, overrides: empty });
      }
      const merged = merge(season, facts, report);
      const updated = draw?.candidates.length
        ? registerDraw(league, year, merged, base.overrides, draw.candidates, report) : merged;
      const result = finish({ ...base, season: updated }, held.size > 0, facts);
      if (!held.size) return result;
      // Prefer a complete backup feed when available.
      partial ??= result;
    } catch (error) {
      report(importer.name + ": " + String(error));
    }
  }
  if (partial) return partial;
  // An outage must not prevent independently reviewed corrections. Never
  // bootstrap an ongoing competition from an old snapshot during an outage.
  // The FPF published its reviewed Turno Frevo schedule before activating results.
  // Only bootstrap this snapshot before kickoff. Later outages keep owned results.
  if (!prior && key === "BRPE:2027" && season.fixtures.every(g => g.status === "scheduled" && Date.parse(g.utcDate) > now)) {
    report("Using reviewed FPF schedule before the first kickoff");
    return finish(base, false);
  }
  if (!prior) throw new Error("No validated feed for initial publication");
  return finish(base, true);
}
