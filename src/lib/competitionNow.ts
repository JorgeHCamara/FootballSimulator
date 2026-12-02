import type { CupConfig, CupRoundKey } from "../config/cups.ts";
import type { LeagueConfig } from "../config/leagues.ts";
import type { RealCupTie } from "../engine/cup.ts";
import { realResults } from "../engine/results.ts";
import { computeStandings } from "../engine/standings.ts";
import type { Fixture, FormResult, Team, TeamId } from "../engine/types.ts";
import type { OddsSnapshot } from "./snapshots.ts";
import { listOf } from "./clubText.ts";

/*
 * "{Competition} right now" (src/components/CompetitionNow.tsx): what a league or cup page can say about the
 * season so far, worked out only from the data the page already has (its fixtures and results, its latest odds
 * snapshot, the cup's real draw). Every value is the source's own number; a line without its data is left out,
 * never filled with a placeholder.
 */

export interface LeagueNow {
  /** A continental competition (its games aren't "league games"). */
  continental: boolean;
  /** League games played and left (the season's fixtures as listed). */
  played: number;
  total: number;
  /** The table's top three, when it is one table and games have been played. */
  top?: { teamId: TeamId; points: number; played: number; form: FormResult[] }[];
  /** Each separate table's leader (MLS conferences, Libertadores groups), by the config's group order. */
  groupLeaders?: { group: string; teamId: TeamId; points: number }[];
  /** The clubs in the relegation places now (one table only). */
  relegationZone?: { from: number; to: number; teamIds: TeamId[] };
  /** The next matchday: its number, its games left, and up to three between the clubs highest in the table. */
  next?: { matchday: number; games: number; key: { homeId: TeamId; awayId: TeamId }[] };
  /** The latest odds snapshot's title and relegation chances (top three each, above zero), after its round. */
  odds?: { round: number; iterations: number; title: { teamId: TeamId; chance: number }[]; relegation: { teamId: TeamId; chance: number }[] };
}

const byChance = (snapshot: OddsSnapshot, kind: "title" | "relegation") =>
  Object.entries(snapshot.teams)
    .flatMap(([id, t]) => (t.chances[kind] !== undefined && t.chances[kind]! > 0 ? [{ teamId: Number(id), chance: t.chances[kind]! }] : []))
    .sort((a, b) => b.chance - a.chance || a.teamId - b.teamId)
    .slice(0, 3);

/** A league's season so far, from its fixtures (results included) and, where it has one, its latest odds snapshot. */
export function leagueNow({
  league,
  teams,
  fixtures,
  groups,
  deductions,
  snapshot,
}: {
  league: Pick<LeagueConfig, "tiebreakers" | "zones" | "groups" | "split" | "continental">;
  teams: readonly Team[];
  fixtures: readonly Fixture[];
  groups?: { id: string; teamIds: number[] }[];
  deductions?: Record<number, number>;
  snapshot?: OddsSnapshot;
}): LeagueNow | undefined {
  if (!fixtures.length || !teams.length) return undefined;
  const played = fixtures.filter((f) => f.result).length;
  const now: LeagueNow = { continental: Boolean(league.continental), played, total: fixtures.length };
  const results = realResults(fixtures);
  const options = { tiebreakers: league.tiebreakers, ...(deductions ? { deductions } : {}) };
  // One table (not a split league, whose second phase counts differently): its top three and relegation places.
  const separate = league.groups?.length && groups?.length;
  const table = !separate && !league.split && played > 0 ? computeStandings(teams, fixtures, results, options) : undefined;
  if (table?.length) {
    now.top = table.slice(0, 3).map((r) => ({ teamId: r.teamId, points: r.points, played: r.played, form: r.form }));
    const zone = league.zones.find((z) => z.kind === "relegation");
    if (zone) now.relegationZone = { from: zone.from, to: zone.to, teamIds: table.filter((r) => r.position >= zone.from && r.position <= zone.to).map((r) => r.teamId) };
  }
  if (separate && played > 0) {
    now.groupLeaders = (league.groups ?? []).flatMap((g) => {
      const ids = new Set(groups!.find((m) => m.id === g.id)?.teamIds ?? []);
      const rows = computeStandings(
        teams.filter((t) => ids.has(t.id)),
        fixtures.filter((f) => ids.has(f.homeId) && ids.has(f.awayId)),
        results,
        options,
      );
      return rows[0] && rows[0].played > 0 ? [{ group: g.id, teamId: rows[0].teamId, points: rows[0].points }] : [];
    });
  }
  const unplayed = fixtures.filter((f) => !f.result);
  if (unplayed.length) {
    const matchday = Math.min(...unplayed.map((f) => f.matchday));
    const games = unplayed.filter((f) => f.matchday === matchday);
    const place = new Map((table ?? []).map((r) => [r.teamId, r.position]));
    const key = table
      ? [...games]
          .sort((a, b) => (place.get(a.homeId) ?? 99) + (place.get(a.awayId) ?? 99) - ((place.get(b.homeId) ?? 99) + (place.get(b.awayId) ?? 99)) || a.id - b.id)
          .slice(0, 3)
          .map((f) => ({ homeId: f.homeId, awayId: f.awayId }))
      : [];
    now.next = { matchday, games: games.length, key };
  }
  if (snapshot) {
    const title = byChance(snapshot, "title");
    const relegation = byChance(snapshot, "relegation");
    if (title.length || relegation.length) now.odds = { round: snapshot.round, iterations: snapshot.iterations, title, relegation };
  }
  return now;
}

export interface CupNow {
  /** The latest round of the real draw, its ties and how many are decided (every leg played). */
  round: CupRoundKey;
  ties: number;
  played: number;
  /** The round after it, if any, and whether its draw is in. */
  next?: { round: CupRoundKey; drawn: boolean };
}

/** A cup's progress so far, from its real draw (no tie made up). */
export function cupNow(cup: Pick<CupConfig, "rounds">, real: readonly RealCupTie[]): CupNow | undefined {
  const order = cup.rounds.map((r) => r.key);
  const drawn = order.filter((key) => real.some((t) => t.round === key));
  const round = drawn.at(-1);
  if (!round) return undefined;
  const ties = real.filter((t) => t.round === round);
  const played = ties.filter((t) => t.legs.length > 0 && t.legs.every((g) => g.result)).length;
  const after = order[order.indexOf(round) + 1];
  return { round, ties: ties.length, played, ...(after ? { next: { round: after, drawn: false } } : {}) };
}

/** A translator (next-intl's, or createTranslator's in tests) for the "Now" messages. */
type Translate = (key: string, values?: Record<string, string | number>) => string;

export interface NowFormat {
  /** A club's name by its id ("" for an unknown one: its line is then left out). */
  name: (id: TeamId) => string;
  ordinal: (n: number) => string;
  percent: (share: number) => string;
  /** Numbers in the page's language ("10,000", "10.000"). */
  number: (n: number) => string;
  /** A round as the rest of the site names it ("Matchday 12", "Rodada 12", "Jornada 12": Simulator.matchday). */
  matchday: (n: number) => string;
}

/**
 * How a competition's name takes an article in Portuguese and Spanish (the messages' {g} select): "f" (a/la
 * Premier League, a/la Copa do Brasil: nearly every name, a league or a cup), "m" (o/el Brasileirão), "none" when
 * the name has its own (La Liga). English uses it only for "the".
 */
export function competitionGender(name: string): "m" | "f" | "none" {
  if (/^La /.test(name)) return "none";
  if (/^Brasileirão/.test(name)) return "m";
  return "f";
}

/** The section's lines for a league, in order; each only when its data is there. */
export function leagueNowLines(now: LeagueNow, t: Translate, f: NowFormat): string[] {
  const lines: string[] = [];
  const named = <T extends { teamId: TeamId }>(list: readonly T[]) => list.filter((x) => f.name(x.teamId));
  const leader = now.top?.[0];
  // The top three, the leader first; a table with fewer named clubs says just who leads.
  if (now.top && named(now.top).length === 3) lines.push(t("top", { list: now.top.map((r) => t("pointsShort", { club: f.name(r.teamId), points: r.points })).join(", ") }));
  else if (leader && f.name(leader.teamId)) lines.push(t("leader", { club: f.name(leader.teamId), points: leader.points, played: leader.played }));
  if (leader && f.name(leader.teamId) && leader.form.length) {
    const count = (r: FormResult) => leader.form.filter((x) => x === r).length;
    lines.push(t("form", { club: f.name(leader.teamId), count: leader.form.length, wins: count("W"), draws: count("D"), losses: count("L") }));
  }
  lines.push(t(now.continental ? "gamesContinental" : "games", { played: now.played, total: now.total, left: now.total - now.played }));
  if (now.next) {
    lines.push(t("next", { matchday: f.matchday(now.next.matchday), games: now.next.games }));
    const key = now.next.key.filter((g) => f.name(g.homeId) && f.name(g.awayId));
    if (key.length) lines.push(t("key", { list: key.map((g) => t("versus", { home: f.name(g.homeId), away: f.name(g.awayId) })).join(", ") }));
  }
  if (now.groupLeaders?.length) lines.push(t("groupLeaders", { list: named(now.groupLeaders).map((g) => t("groupLeader", { group: g.group, club: f.name(g.teamId), points: g.points })).join(", ") }));
  if (now.relegationZone?.teamIds.length) {
    const clubs = now.relegationZone.teamIds.map(f.name).filter(Boolean);
    if (clubs.length) lines.push(t("relegation", { from: f.ordinal(now.relegationZone.from), to: f.ordinal(now.relegationZone.to), clubs: clubs.join(", ") }));
  }
  if (now.odds) {
    const list = (xs: { teamId: TeamId; chance: number }[]) => named(xs).map((x) => t("chance", { club: f.name(x.teamId), p: f.percent(x.chance) })).join(", ");
    if (named(now.odds.title).length) lines.push(t("titleOdds", { matchday: f.matchday(now.odds.round), iterations: f.number(now.odds.iterations), list: list(now.odds.title) }));
    if (named(now.odds.relegation).length) lines.push(t("relegationOdds", { list: list(now.odds.relegation) }));
  }
  return lines;
}

/** The section's lines for a cup: its round and the next one's draw. */
export function cupNowLines(now: CupNow, t: Translate, round: (key: CupRoundKey) => string): string[] {
  return [t("cupRound", { round: round(now.round), played: now.played, ties: now.ties }), ...(now.next ? [t("cupNext", { round: round(now.next.round) })] : [])];
}

/** FAQ items worked out from the same data (and shown on the page, so the FAQ's structured data matches it). */
export function nowFaq(
  input: { league?: LeagueNow; cup?: CupNow },
  values: { competition: string; season: string; g: "m" | "f" | "none" },
  t: Translate,
  f: NowFormat,
  round: (key: CupRoundKey) => string,
): { q: string; a: string }[] {
  const items: { q: string; a: string }[] = [];
  const now = input.league;
  if (now) {
    const favourite = now.odds?.title[0];
    const leader = now.top?.[0];
    if (favourite && f.name(favourite.teamId))
      items.push({ q: t("faq.qFavourite", values), a: t("faq.aFavouriteOdds", { club: f.name(favourite.teamId), p: f.percent(favourite.chance), matchday: f.matchday(now.odds!.round), iterations: f.number(now.odds!.iterations) }) });
    else if (leader && f.name(leader.teamId)) items.push({ q: t("faq.qFavourite", values), a: t("faq.aFavouriteTable", { club: f.name(leader.teamId), points: leader.points, played: leader.played }) });
    items.push({ q: t("faq.qLeft", values), a: t(now.continental ? "faq.aLeftContinental" : "faq.aLeft", { left: now.total - now.played, total: now.total, played: now.played }) });
    const zone = now.relegationZone;
    const clubs = zone?.teamIds.map(f.name).filter(Boolean) ?? [];
    if (zone && clubs.length) items.push({ q: t("faq.qRelegation", values), a: t("faq.aRelegation", { from: f.ordinal(zone.from), to: f.ordinal(zone.to), clubs: clubs.join(", ") }) });
  }
  if (input.cup) items.push({ q: t("faq.qCupRound", values), a: t("faq.aCupRound", { round: round(input.cup.round), played: input.cup.played, ties: input.cup.ties }) });
  return items;
}

/** Where a continental zone leads, by its kind. */
const CONTINENTAL_BY_ZONE: Partial<Record<string, string>> = {
  championsLeague: "UCL",
  championsLeagueQualifying: "UCL",
  europaLeague: "UEL",
  conferenceLeague: "UECL",
  libertadores: "LIB",
  libertadoresQualifying: "LIB",
  sudamericana: "SUD",
};

type Linkable = { code: string; slug: string; name: string; country: string; continental?: unknown; zones?: readonly { kind: string }[]; groups?: readonly { zones?: readonly { kind: string }[] }[] };
const zoneKinds = (c: Linkable) => [...(c.zones ?? []), ...(c.groups ?? []).flatMap((g) => g.zones ?? [])].map((z) => z.kind);

/**
 * Other competitions a page links to, from the config: the same country's leagues and cups (a league's cups and
 * second tier, a cup's leagues); for a domestic league, the continental competitions its places lead to; for a
 * continental one, the domestic leagues whose places lead to it.
 */
export function relatedCompetitions<C extends Linkable>(competition: C, all: readonly C[]): { country: C[]; continental: C[]; feeders: C[] } {
  const country = competition.continental ? [] : all.filter((c) => c.code !== competition.code && !c.continental && c.country === competition.country);
  const leadsTo = new Set(zoneKinds(competition).flatMap((k) => CONTINENTAL_BY_ZONE[k] ?? []));
  const continental = competition.continental ? [] : all.filter((c) => leadsTo.has(c.code));
  const feeders = competition.continental ? all.filter((c) => !c.continental && zoneKinds(c).some((k) => CONTINENTAL_BY_ZONE[k] === competition.code)) : [];
  return { country, continental, feeders };
}

/**
 * A cup round's name with its article, to open a sentence's list ("the semi-finals", "as oitavas de final",
 * "los octavos de final"): in Portuguese every round's name is feminine (fase, oitavas, quartas, semifinais,
 * final), plural when it ends in -s; in Spanish octavos, cuartos and dieciseisavos are masculine, the others
 * (ronda, eliminatoria, semifinales, final) feminine.
 */
export function withArticle(name: string, lang: "en" | "pt" | "es"): string {
  const plural = pluralName(name);
  if (lang === "pt") return `${plural ? "as" : "a"} ${name}`;
  if (lang === "es") return `${/^(octavos|cuartos|dieciseisavos|treintaidosavos)/.test(name) ? "los" : plural ? "las" : "la"} ${name}`;
  return `the ${name}`;
}
/** A round's name is plural when its first word is ("oitavas de final", "semifinales", "semi-finals"). */
const pluralName = (name: string) => /s$/.test(name.split(" ")[0]!);

/** The verb's number for a list of rounds ("are played", "têm", "se juegan"): plural for two or more, or one plural name. */
export const roundsCount = (names: readonly string[]) => (names.length > 1 || (names[0] !== undefined && pluralName(names[0])) ? 2 : 1);

export const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * The cup paragraph's two-legged rounds: their names with their articles, as one capitalized list to open a
 * sentence, and the verb's number, worked out from the bare names (before any article: "the semi-finals" is
 * plural, as "semi-finals" is). The component builds the sentence from exactly this.
 */
export function twoLegRounds(names: readonly string[], lang: "en" | "pt" | "es"): { rounds: string; count: number } | undefined {
  if (!names.length) return undefined;
  const bare = names.map((n) => n.toLowerCase());
  return { rounds: capitalize(listOf(bare.map((n) => withArticle(n, lang)), lang)), count: roundsCount(bare) };
}
