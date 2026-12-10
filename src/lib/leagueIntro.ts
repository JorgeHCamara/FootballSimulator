import type { LeagueConfig, SiteLocale, ZoneKind } from "../config/leagues.ts";
import { leagueTimeZone } from "../config/timezones.ts";
import { reallocateZones } from "../engine/berths.ts";
import { realResults } from "../engine/results.ts";
import { computeStandings } from "../engine/standings.ts";
import type { Fixture, StandingRow, Team } from "../engine/types.ts";
import { berthSetup, type BerthHolder } from "./berthHolders.ts";
import { listOf, ordinal } from "./clubText.ts";
import { competitionGender } from "./competitionNow.ts";

/*
 * A league page's short intro (#225), right under its title: who leads or won, where the places lead and who goes
 * down, in two or three plain sentences. Everything in it is worked out from the data the page already has (its
 * fixtures and results, its zones and, for the Brasileirão, the season's berths): the places and how many clubs each
 * takes are read from the zones the table itself uses (after the cup berths pass down), never written in the copy, so
 * the intro can't contradict the table. Phrasing varies between a few templates, chosen by the league's code, so 49
 * leagues don't read alike. No dashes of any kind as punctuation: periods and commas.
 *
 * Only for a league of one table (the playing format most pages have). A league of groups, a split, several
 * tournaments, a title play-off, reserve sides or a continental competition has no such sentence to say from its
 * table alone: it gets none (leagueIntro returns undefined) and keeps the page's general intro.
 */

type LeagueForIntro = Pick<LeagueConfig, "code" | "name" | "zones" | "tiebreakers"> & Partial<Pick<LeagueConfig, "groups" | "split" | "annual" | "continental" | "playoff" | "reserveTeams">>;

export interface IntroInput {
  league: LeagueForIntro;
  lang: SiteLocale;
  /** The season as the page names it ("2026", "2026/27"). */
  season: string;
  teams: readonly Team[];
  fixtures: readonly Fixture[];
  deductions?: Record<number, number>;
  /** The season's continental berths (the Brasileirão's): the places pass down the table past their holders. */
  berths?: readonly BerthHolder[];
  /** A hand-written sentence of the league's own, appended (src/data/leagueIntros.ts). */
  editorial?: string;
}

/** A league whose intro is a statement about its one table. */
export const hasIntro = (league: LeagueForIntro): boolean =>
  !league.continental && !league.groups && !league.split && !league.annual && !league.reserveTeams && !league.playoff?.title && !league.playoff?.seedFromGroups;

const WORDS: Record<SiteLocale, string[]> = {
  en: ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"],
  pt: ["zero", "um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez"],
  es: ["cero", "un", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez"],
};
/** A small count in words, a larger one in digits. Every noun it precedes is masculine (puntos, clubes, partidos), so Spanish and Portuguese 1 are "un" and "um", never "uno" before a noun. */
const word = (n: number, lang: SiteLocale) => WORDS[lang][n] ?? String(n);

/** A stable pick between templates: the same league always reads the same. */
function pick<T>(options: readonly T[], key: string): T {
  let h = 0;
  for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return options[h % options.length]!;
}

/** The competition's name with its article, and with "of" ("the Premier League", "do Brasileirão", "de La Liga"). */
function named(name: string, lang: SiteLocale) {
  const g = competitionGender(name);
  if (lang === "en") return { the: g === "none" ? name : `the ${name}`, of: g === "none" ? name : `the ${name}` };
  if (lang === "pt") return { the: g === "m" ? `o ${name}` : g === "f" ? `a ${name}` : name, of: g === "m" ? `do ${name}` : g === "f" ? `da ${name}` : `de ${name}` };
  return { the: g === "m" ? `el ${name}` : g === "f" ? `la ${name}` : name, of: g === "m" ? `del ${name}` : g === "f" ? `de la ${name}` : `de ${name}` };
}

/** "points" in the language, singular for one; a small gap in words ("three points"), a total in digits ("57 points"). */
const unit = (n: number, lang: SiteLocale) => (lang === "en" ? (n === 1 ? "point" : "points") : lang === "pt" ? (n === 1 ? "ponto" : "pontos") : n === 1 ? "punto" : "puntos");
const gapPoints = (n: number, lang: SiteLocale) => `${word(n, lang)} ${unit(n, lang)}`;

/** Where a zone's clubs go, as [one club, several clubs] predicates: "goes to the Champions League" / "go to the Champions League". */
type Predicate = readonly [string, string];
const goTo = (en: string, pt: string, es: string): Record<SiteLocale, Predicate> => ({
  en: [`goes to ${en}`, `go to ${en}`],
  pt: [`vai ${pt}`, `vão ${pt}`],
  es: [`va ${es}`, `van ${es}`],
});

const ZONE_TEXT: Partial<Record<ZoneKind, Record<SiteLocale, Predicate>>> = {
  championsLeague: goTo("the Champions League", "à Champions League", "a la Champions League"),
  championsLeagueQualifying: goTo("the Champions League qualifiers", "às eliminatórias da Champions League", "a la previa de la Champions League"),
  europaLeague: goTo("the Europa League", "à Europa League", "a la Europa League"),
  conferenceLeague: goTo("the Conference League", "à Conference League", "a la Conference League"),
  libertadores: goTo("the Copa Libertadores", "à Libertadores", "a la Libertadores"),
  libertadoresQualifying: goTo("the Libertadores qualifiers", "à pré-Libertadores", "a la previa de la Libertadores"),
  sudamericana: goTo("the Copa Sudamericana", "à Sul-Americana", "a la Sudamericana"),
  promotion: { en: ["is promoted", "are promoted"], pt: ["sobe", "sobem"], es: ["asciende", "ascienden"] },
  promotionPlayoff: goTo("the promotion play-offs", "ao playoff de acesso", "al playoff de ascenso"),
  relegationPlayoff: goTo("the relegation play-off", "ao playoff de rebaixamento", "al playoff de descenso"),
};

/** A zone followed by its qualifying round reads "straight to": the table's places that skip the qualifiers. */
const QUALIFYING_OF: Partial<Record<ZoneKind, ZoneKind>> = { championsLeague: "championsLeagueQualifying", libertadores: "libertadoresQualifying" };
const STRAIGHT: Record<SiteLocale, string> = { en: "straight ", pt: "direto ", es: "directamente " };

interface Place {
  kind: ZoneKind;
  from: number;
  to: number;
}

/** The places the table's zones give, after the cup berths pass down (as the simulator's table does), clamped to the clubs. */
function placesOf(league: LeagueForIntro, order: readonly number[], berths: readonly BerthHolder[] | undefined): Place[] {
  const setup = berthSetup(league, berths);
  const zones = setup ? reallocateZones(order, setup.zones, setup.berths, setup.rules).zones : league.zones;
  return zones.flatMap((z) => (z.from <= order.length ? [{ kind: z.kind, from: z.from, to: Math.min(z.to, order.length) }] : []));
}

/** "the top five", "6th and 7th places", "places 8th to 12th", in the language: who a zone is about. */
function subject(from: number, to: number, lang: SiteLocale): string {
  const n = to - from + 1;
  const o = (p: number) => ordinal(p, lang);
  if (from === 1 && n >= 2) return lang === "en" ? `the top ${word(n, lang)}` : lang === "pt" ? `os ${word(n, lang)} primeiros` : `los ${word(n, lang)} primeros`;
  if (n === 1) return lang === "en" ? `${o(from)} place` : lang === "pt" ? `o ${o(from)} lugar` : `el ${o(from)} puesto`;
  if (n === 2) return lang === "en" ? `${o(from)} and ${o(to)} places` : lang === "pt" ? `o ${o(from)} e o ${o(to)}` : `el ${o(from)} y el ${o(to)}`;
  return lang === "en" ? `places ${o(from)} to ${o(to)}` : lang === "pt" ? `do ${o(from)} ao ${o(to)} lugar` : `del ${o(from)} al ${o(to)} puesto`;
}

const AND: Record<SiteLocale, string> = { en: "and", pt: "e", es: "y" };

/** The sentence on where the table's top places lead, from its zones: the first two it names (none when its zones lead nowhere we name). */
function placesSentence(places: readonly Place[], lang: SiteLocale): string | undefined {
  const named_ = places.filter((p) => ZONE_TEXT[p.kind] && p.kind !== "relegation").sort((a, b) => a.from - b.from).slice(0, 2);
  if (!named_.length) return undefined;
  const clauses = named_.map((p, i) => {
    const n = p.to - p.from + 1;
    const [one, many] = ZONE_TEXT[p.kind]![lang];
    const qualifying = QUALIFYING_OF[p.kind];
    let verb = n === 1 ? one : many;
    // "go to X" with its qualifiers next: "go straight to X".
    if (qualifying && named_.some((q) => q.kind === qualifying)) {
      const lead = lang === "en" ? "go to " : lang === "pt" ? "vão " : "van ";
      const single = lang === "en" ? "goes to " : lang === "pt" ? "vai " : "va ";
      const prefix = n === 1 ? single : lead;
      // English puts it before the "to" ("go straight to X"), PT and ES after the verb ("vão direto à X").
      verb = !verb.startsWith(prefix) ? verb : lang === "en" ? `${prefix.replace(" to ", " ")}${STRAIGHT[lang]}to ${verb.slice(prefix.length)}` : `${prefix}${STRAIGHT[lang]}${verb.slice(prefix.length)}`;
    }
    const text = `${subject(p.from, p.to, lang)} ${verb}`;
    return i === 0 ? text.charAt(0).toUpperCase() + text.slice(1) : text;
  });
  const sentence = clauses.length === 1 ? clauses[0]! : clauses.slice(0, -1).join(", ") + `, ${AND[lang]} ${clauses.at(-1)!}`;
  return `${sentence}.`;
}

/** The clubs in the relegation places and how many places there are. */
function relegation(places: readonly Place[], table: readonly StandingRow[]): { rows: StandingRow[]; from: number } | undefined {
  const zones = places.filter((p) => p.kind === "relegation");
  if (!zones.length) return undefined;
  const from = Math.min(...zones.map((z) => z.from));
  const to = Math.max(...zones.map((z) => z.to));
  const rows = table.filter((r) => r.position >= from && r.position <= to);
  return rows.length ? { rows, from } : undefined;
}

const sentenceCase = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * The intro's text, or undefined where the league has none to give (another format, no fixtures or too few clubs).
 * Three states: the season over (the champion and margin, the places, who went down), under way (the leader and the
 * gap, the places, who is in the relegation places now) and not yet started (its first day, the places' sizes).
 */
export function leagueIntro(input: IntroInput): string | undefined {
  const { league, lang, season, teams, fixtures, deductions, berths, editorial } = input;
  if (!hasIntro(league) || teams.length < 4 || !fixtures.length) return undefined;
  const nameOf = new Map(teams.map((t) => [t.id, t.name]));
  const name = (id: number) => nameOf.get(id) ?? "";
  const played = fixtures.filter((f) => f.result).length;
  const left = fixtures.length - played;
  const options = { tiebreakers: league.tiebreakers, ...(deductions ? { deductions } : {}) };
  const table = computeStandings(teams, fixtures, realResults(fixtures), options);
  const order = table.map((r) => r.teamId);
  const places = placesOf(league, order, berths);
  const comp = named(league.name, lang);
  const key = `${league.code}:${lang}`;
  const sentences: (string | undefined)[] = [];
  const leader = table[0];
  const second = table[1];
  const down = relegation(places, table);

  if (played === fixtures.length) {
    // The season over.
    if (!leader || !second || !name(leader.teamId) || !name(second.teamId)) return undefined;
    const margin = leader.points - second.points;
    const champ = name(leader.teamId);
    const runner = name(second.teamId);
    const ahead = margin > 0 ? gapPoints(margin, lang) : "";
    const text = {
      en: [
        `${champ} won ${comp.the} ${season} with ${leader.points} points${margin > 0 ? `, ${ahead} ahead of runners-up ${runner}` : `, level with runners-up ${runner} and ahead on the tiebreakers`}.`,
        `${sentenceCase(comp.the)} ${season} went to ${champ} on ${leader.points} points${margin > 0 ? `, ${ahead} clear of ${runner}` : `, ahead of ${runner} on the tiebreakers`}.`,
      ],
      pt: [
        `${sentenceCase(comp.the)} ${season} teve ${champ} como campeão, com ${leader.points} pontos${margin > 0 ? `, ${gapPoints(margin, lang)} a mais que o vice-campeão ${runner}` : `, empatado com o vice-campeão ${runner} e à frente nos critérios de desempate`}.`,
        `${champ} ganhou ${comp.the} ${season} com ${leader.points} pontos${margin > 0 ? `, ${gapPoints(margin, lang)} a mais que o vice-campeão ${runner}` : `, mesmos pontos do vice-campeão ${runner}, e levou o título nos critérios de desempate`}.`,
      ],
      es: [
        `${sentenceCase(comp.the)} ${season} tuvo como campeón a ${champ}, con ${leader.points} puntos${margin > 0 ? `, ${gapPoints(margin, lang)} más que el subcampeón ${runner}` : `, igualado con el subcampeón ${runner} y por delante en los criterios de desempate`}.`,
        `${champ} ganó ${comp.the} ${season} con ${leader.points} puntos${margin > 0 ? `, ${gapPoints(margin, lang)} más que el subcampeón ${runner}` : `, los mismos que el subcampeón ${runner}, y se llevó el título por los criterios de desempate`}.`,
      ],
    }[lang];
    sentences.push(pick(text, key));
    sentences.push(placesSentence(places, lang));
    if (down && down.rows.every((r) => name(r.teamId))) {
      const list = listOf(down.rows.map((r) => name(r.teamId)), lang);
      const n = down.rows.length;
      sentences.push(lang === "en" ? `${list} were relegated.` : lang === "pt" ? (n === 1 ? `${list} desce de divisão.` : `${list} terminam rebaixados.`) : `${n === 1 ? "Desciende" : "Descienden"} ${list}.`);
    }
  } else if (played > 0) {
    // Under way.
    if (!leader || !second || !name(leader.teamId) || !name(second.teamId)) return undefined;
    const gap = leader.points - second.points;
    const lead = name(leader.teamId);
    const chaser = name(second.teamId);
    const games = (n: number) => (lang === "en" ? `${n} ${n === 1 ? "game" : "games"}` : lang === "pt" ? `${n} ${n === 1 ? "jogo" : "jogos"}` : `${n} ${n === 1 ? "partido" : "partidos"}`);
    const text = {
      en: [
        `${lead} lead ${comp.the} ${season} with ${leader.points} points${gap > 0 ? `, ${gapPoints(gap, lang)} ahead of ${chaser}` : `, level on points with ${chaser}`}, with ${games(left)} still to play.`,
        `${sentenceCase(comp.the)} ${season} has ${lead} on top with ${leader.points} points${gap > 0 ? `, ${gapPoints(gap, lang)} clear of ${chaser}` : `, level with ${chaser}`}, and ${games(left)} left.`,
      ],
      pt: [
        `${lead} lidera ${comp.the} ${season} com ${leader.points} pontos${gap > 0 ? `, ${gapPoints(gap, lang)} a mais que ${chaser}` : `, empatado com ${chaser}`}, e ainda faltam ${games(left)}.`,
        `${sentenceCase(comp.the)} ${season} tem ${lead} na frente, com ${leader.points} pontos${gap > 0 ? `, ${gapPoints(gap, lang)} a mais que ${chaser}` : `, os mesmos de ${chaser}`}, e faltam ${games(left)}.`,
      ],
      es: [
        `${lead} lidera ${comp.the} ${season} con ${leader.points} puntos${gap > 0 ? `, ${gapPoints(gap, lang)} más que ${chaser}` : `, igualado con ${chaser}`}, y faltan ${games(left)}.`,
        `${sentenceCase(comp.the)} ${season} tiene a ${lead} en lo más alto, con ${leader.points} puntos${gap > 0 ? `, ${gapPoints(gap, lang)} más que ${chaser}` : `, los mismos que ${chaser}`}, y quedan ${games(left)}.`,
      ],
    }[lang];
    sentences.push(pick(text, key));
    sentences.push(placesSentence(places, lang));
    if (down && down.rows.every((r) => name(r.teamId))) {
      const list = listOf(down.rows.map((r) => name(r.teamId)), lang);
      const n = down.rows.length;
      const safe = table.find((r) => r.position === down.from - 1);
      const best = down.rows[0]!;
      const toSafety = safe ? safe.points - best.points : undefined;
      const tail = toSafety !== undefined && toSafety >= 0 && toSafety <= 3 ? (lang === "en" ? `, ${toSafety === 0 ? "level on points with" : `${gapPoints(toSafety, lang)} short of`} safety` : lang === "pt" ? (toSafety === 0 ? ", empatados em pontos com a salvação" : `, a ${gapPoints(toSafety, lang)} da salvação`) : toSafety === 0 ? ", igualados en puntos con la salvación" : `, a ${gapPoints(toSafety, lang)} de la salvación`) : "";
      sentences.push(
        lang === "en"
          ? `${list} are in the relegation places${tail}.`
          : lang === "pt"
            ? `${list} ${n === 1 ? "está" : "estão"} na zona de rebaixamento${tail}.`
            : `${list} ${n === 1 ? "está" : "están"} en puestos de descenso${tail}.`,
      );
    }
  } else {
    // Not started.
    const first = fixtures.reduce<number>((min, f) => Math.min(min, Date.parse(f.utcDate)), Infinity);
    if (!Number.isFinite(first)) return undefined;
    const date = new Intl.DateTimeFormat(lang === "en" ? "en-GB" : lang, { day: "numeric", month: "long", timeZone: leagueTimeZone(league.code) }).format(new Date(first));
    const clubs = teams.length;
    const text = {
      en: [`${sentenceCase(comp.the)} ${season} starts on ${date}, with ${word(clubs, lang)} clubs and ${fixtures.length} games.`, `The ${season} ${league.name} season begins on ${date}: ${word(clubs, lang)} clubs, ${fixtures.length} games.`],
      pt: [`${sentenceCase(comp.the)} ${season} começa em ${date}, com ${word(clubs, lang)} clubes e ${fixtures.length} jogos.`, `A temporada ${comp.of} ${season} começa em ${date}, com ${word(clubs, lang)} clubes e ${fixtures.length} jogos.`],
      es: [`${sentenceCase(comp.the)} ${season} empieza el ${date}, con ${word(clubs, lang)} clubes y ${fixtures.length} partidos.`, `La temporada ${comp.of} ${season} empieza el ${date}, con ${word(clubs, lang)} clubes y ${fixtures.length} partidos.`],
    }[lang];
    sentences.push(pick(text, key));
    sentences.push(placesSentence(places, lang));
    if (down) {
      const n = down.rows.length;
      sentences.push(
        n === 1
          ? lang === "en" ? "The bottom club goes down." : lang === "pt" ? "O último desce." : "El último desciende."
          : lang === "en" ? `The bottom ${word(n, lang)} go down.` : lang === "pt" ? `Os ${word(n, lang)} últimos descem.` : `Los ${word(n, lang)} últimos descienden.`,
      );
    }
  }
  const text = [...sentences, editorial?.trim()].filter((s): s is string => Boolean(s)).join(" ");
  return text || undefined;
}

/**
 * A text's first sentence (the league page's hero, issue #257: the whole intro is in its Info & FAQ view): up to the
 * first full stop, question or exclamation mark that ends a word of three letters or more and is followed by a
 * capital, so "St. Pauli" or "F.C. Porto" don't end it. The whole text when it is one sentence.
 */
export function firstSentence(text: string): string {
  const end = /(?<=[^\s.]{3}[.!?])\s+(?=[\p{Lu}¿¡])/u.exec(text);
  return end ? text.slice(0, end.index) : text;
}
