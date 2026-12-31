import type { DrawImport, Fact, Importer } from "./importers.ts";
import { publishedSchedule } from "../../src/lib/fixtureRegistry.ts";

import { sources, fetchMatches } from "./stateFeeds.ts";

export const federationUrls = {
  ...sources,
  BRSC: "https://fcf.com.br/competicoes/2027/735/",
  BRAL: "https://fafalagoas.com.br/campeonato/alagoano-seria-a-2027",
};
type Code = "BRSC" | "BRAL";
export type Phase = "table" | "quarterFinals" | "semiFinals" | "final";
export type Match = { homeId: number; awayId: number; matchday: number; phase: Phase; fact: Fact };

// No fuzzy matching, in particular Cruzeiro in Arapiraca is not Cruzeiro in Belo Horizonte.
const clubs: Record<Code, Record<string, number>> = {
  BRSC: {
    "SANTA CATARINA": 131676, "BRUSQUE SAF": 63843, "CAMBORIÚ SAF": 900000002, "HERCÍLIO LUZ": 900000003,
    BARRA: 131708, AVAÍ: 9966, CRICIÚMA: 9971, CONCÓRDIA: 900000004, CHAPECOENSE: 9318, "MARCÍLIO DIAS": 900000005,
  },
  BRAL: {
    CRB: 9970, SPORTING: 900000006, MURICI: 900000007, CSA: 7531, PENEDENSE: 131686, ASA: 6196,
    CRUZEIRO: 900000008, CORURIPE: 900000009,
  },
};

function game(code: Code, card: string, phase: Phase, matchday: number, now: number): Match {
  const sc = code === "BRSC";
  const labels = sc ? /class="fcf-time-nome">([^<]+)</g : /class="team-name">([^<]+)</g;
  const ids = [...card.matchAll(labels)].map(m => clubs[code][m[1]!.trim().normalize().toUpperCase()]);
  const [homeId, awayId] = ids;
  if (!homeId || !awayId || homeId === awayId || ids.length !== 2) throw new Error(code + " unreviewed participants");
  const ref = sc ? /class="fcf-jogo-numero">Jogo (\d+)</ : /\/jogo\?id=1895&(?:amp;)?jogo=(\d+)"/;
  const number = Number(ref.exec(card)?.[1]);
  if (!(number > 0 && number < 1000000)) throw new Error(code + " missing match number");
  const id = (sc ? 550000000 : 560000000) + number;
  const date = /(\d{2})\/(\d{2})\/2027\s*[–•-]\s*(\d{2})[:h](\d{2})/.exec(card);
  if (!date) throw new Error("Review kickoff " + id);
  const local = "2027-" + date[2] + "-" + date[1] + "T" + date[3] + ":" + date[4];
  const time = Date.parse(local + ":00-03:00");
  if (new Date(time - 10800000).toISOString().slice(0, 16) !== local) throw new Error("Invalid kickoff " + id);
  const utcDate = new Date(time).toISOString().slice(0, 16) + "Z";
  const fact: Fact = { id, utcDate, status: "scheduled" };
  if (sc) {
    const status = /^([\w-]+)/.exec(card)?.[1];
    const goals = [...card.matchAll(/class="fcf-gol">(\d+)</g)].map(m => Number(m[1]));
    if (status === "realizado" && goals.length === 2) {
      fact.status = "finished";
      fact.score = { home: goals[0]!, away: goals[1]! };
      const pens = /class="fcf-placar-pen">\((\d+)\s*×\s*(\d+) pen\)/i.exec(card);
      if (pens) fact.penalties = { home: Number(pens[1]), away: Number(pens[2]) };
      else if (card.includes("fcf-placar-pen")) throw new Error("Review penalties " + id);
    } else if (status === "adiado") fact.status = "postponed";
    else if (status !== "agendado" || goals.length) throw new Error("Review FCF status " + id);
  } else {
    const result = /class="match-vs[^"]*">([^<]*)</.exec(card)?.[1]?.trim();
    const goals = result?.match(/^(\d+)\s*[X×]\s*(\d+)$/i);
    // FAF's match list has no full-time flag. Never lock a score during normal playing time.
    if (goals && now >= time + 3 * 3600000) {
      fact.status = "finished";
      fact.score = { home: Number(goals[1]), away: Number(goals[2]) };
    } else if (goals) fact.status = "live";
    else if (result !== "-") throw new Error("Review FAF score " + id);
  }
  return { homeId, awayId, matchday, phase, fact };
}

export function catarinense(html: string, now = Date.now()): Match[] {
  const matches: Match[] = [];
  for (const block of html.split('data-fase-nome="').slice(1)) {
    const stage = block.split('"')[0]!.trim().toUpperCase();
    if (/TERCEIR|3[ºª]|REBAIX/.test(stage)) continue;
    for (const section of block.split('data-rodada-nome="').slice(1)) {
      const round = section.split('"')[0]!.trim().toUpperCase();
      if (/TERCEIR|3[ºª] LUGAR/.test(round)) continue;
      const phase = /SEMIFINA/.test(stage + round) ? "semiFinals" :
        /^FINA/.test(stage) || /^FINA/.test(round) ? "final" : "table";
      for (const card of section.split('class="fcf-jogo-card fcf-jogo--').slice(1))
        matches.push(game("BRSC", card, phase, parseInt(round, 10), now));
    }
  }
  return matches;
}

export function alagoano(html: string, phase: Phase, now = Date.now()): Match[] {
  const matches: Match[] = [];
  let matchday = 0;
  for (const m of html.matchAll(/<h5[^>]*>\s*(\d+)ª Rodada|<article class="match-item[^"]*">([\s\S]*?)<\/article>/gi)) {
    if (m[1]) matchday = Number(m[1]);
    else matches.push(game("BRAL", m[2]!, phase, matchday, now));
  }
  return matches;
}

async function page(url: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error(url + " HTTP " + response.status);
  return response.text();
}

async function fafPages() {
  const base = federationUrls.BRAL;
  const html = await page(base);
  const links = [...html.matchAll(/href="\?ID=1895&(?:amp;)?fase=(\d+)">\s*([^<]+)</g)];
  const matches: Match[] = [];
  for (const [, id, title] of links) {
    const label = title!.trim().toUpperCase();
    const phase = label === "PRIMEIRA FASE" ? "table" : /^SEMIFINA/.test(label) ? "semiFinals" : /^FINA/.test(label) ? "final" : undefined;
    if (phase) matches.push(...alagoano(links.length === 1 ? html : await page(base + "?ID=1895&fase=" + id), phase));
  }
  return matches;
}

export function federationFacts(code: keyof typeof federationUrls, matches: Match[], draw?: DrawImport) {
  const schedule = publishedSchedule(code + ":2027")!;
  const facts: Fact[] = [];
  const seen = new Set<number>();
  for (const { homeId, awayId, phase, fact } of matches) {
    const id = fact.id;
    if (seen.has(id)) throw new Error("Duplicate federation game " + id);
    seen.add(id);
    const registered = phase === "table" ? schedule.byId.get(id) : draw?.registered.find(r => r.id === id);
    if (registered) {
      if (registered.homeId !== homeId || registered.awayId !== awayId ||
          ("round" in registered && registered.round !== phase)) throw new Error("Changed pairing " + id);
      facts.push(fact);
    } else if (phase !== "table" && draw && !schedule.byId.has(id)) {
      draw.candidates.push({ id, homeId, awayId, round: phase, fact });
    } else throw new Error("Unknown fixture " + id);
  }
  if (facts.length !== schedule.byId.size + (draw?.registered.length ?? 0)) throw new Error("Incomplete " + code + " schedule");
  return facts;
}

export const federationImporter: Importer = {
  name: "Brazilian state federations",
  supports: league => Object.hasOwn(federationUrls, league.code),
  async fetch(league, year, _report, draw) {
    if (year !== 2027 || !Object.hasOwn(federationUrls, league.code)) throw new Error("Unreviewed federation season");
    const code = league.code as keyof typeof federationUrls;
    const matches = code === "BRSC" ? catarinense(await page(federationUrls.BRSC)) :
      code === "BRAL" ? await fafPages() : await fetchMatches(code);
    return federationFacts(code, matches, draw);
  },
};
