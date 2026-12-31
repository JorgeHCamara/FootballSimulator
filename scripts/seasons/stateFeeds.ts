import type { Match, Phase } from "./federations.ts";
import type { Fact } from "./importers.ts";

const ce = "https://www.futebolcearense.com.br/2023/api/v2/?route=";
export const sources = {
  BRPR: "https://federacaopr.com.br/campeonato/profissional/2027/103/",
  BRBA: "https://www.fbf.org.br/competicoes/1/2027/465",
  BRCE: ce + "games-byRound&phase=796&championship=439&orderBy=data_hora&relation=homeTeam,awayTeam,round,referee,stadium,broadcastingStation",
  BRPE: "https://fpf-pe.com.br/pt/competicoes/jogos.php?q=1904",
  BRGO: "https://www.fgf.esp.br/pt/competicoes/jogos.php?q=1907",
};
type Code = keyof typeof sources;
const clubs: Record<Code, Record<string, number>> = {
  BRPR: {
    "SÃO JOSEENSE": 900000010, CASCAVEL: 900000011, PARANAVAÍ: 900000012, "FOZ DO IGUACU SAF": 900000013,
    "PARANÁ CLUBE": 3453, LONDRINA: 17333, MARINGÁ: 17715, ATHLETICO: 3458, CIANORTE: 4909,
    AZURIZ: 21384, CORITIBA: 3456, OPERÁRIO: 18187,
  },
  BRBA: {
    ECV: 3457, ECB: 9967, JAC: 17713, JUA: 18191, POR: 131673, GAL: 900000014,
    JEQ: 900000015, FLU: 900000016, FFC: 900000017, SSA: 900000018,
  },
  BRCE: {
    41: 9969, 40: 6272, 92: 35322, 66: 22561, 198: 21865, 43: 10983,
    45: 900000019, 49: 900000020, 42: 900000021, 64: 900000022,
  },
  BRPE: {
    20010: 7635, 35768: 900000031, 35760: 900000032, 59116: 131681, 21797: 900000033,
    20039: 4929, 20023: 7633, 20112: 900000034, 55531: 20896, 20330: 900000035,
  },
  BRGO: {
    "VILA NOVA": 9973, ANÁPOLIS: 18424, "ATLÉTICO GOIANIENSE SAF": 10357, GOIÁS: 3395,
    "AGRO ESPORTE SAF": 900000023, "RIO VERDE": 900000024, APARECIDENSE: 900000025, "ANAPOLINA S.A.F.": 900000026,
    GOIATUBA: 900000027, CRAC: 900000028, GOIANESIA: 900000029, JATAIENSE: 900000030,
  },
};

function match(code: Code, phase: Phase, matchday: number, ref: number, names: string[],
  local: string, goals: string[], now: number, tbd = false): Match {
  const [homeId, awayId] = names.map(n => clubs[code][n.trim().normalize().toUpperCase()]);
  if (!homeId || !awayId || homeId === awayId || names.length !== 2) throw new Error(code + " unknown clubs " + names);
  if (!Number.isInteger(ref) || ref <= 0 || ref >= 10000000) throw new Error(code + " bad match number");
  const id = { BRPR: 57, BRBA: 58, BRCE: 59, BRGO: 60, BRPE: 61 }[code] * 10000000 + ref;
  const time = Date.parse(local + ":00-03:00");
  if (!local.startsWith("2027-") || new Date(time - 10800000).toISOString().slice(0, 16) !== local)
    throw new Error("Invalid date " + id);
  const fact: Fact = { id, utcDate: new Date(time).toISOString().slice(0, 16) + "Z", status: "scheduled" };
  if (tbd) fact.kickoffTbd = true;
  if (goals.length !== 2 || goals.some(g => g !== "") && (tbd || !goals.every(g => /^\d+$/.test(g))))
    throw new Error("Review score " + id);
  if (goals[0]) {
    if (now < time) throw new Error("Premature score " + id);
    if (now < time + 10800000) fact.status = "live";
    else {
      fact.status = "finished";
      fact.score = { home: Number(goals[0]), away: Number(goals[1]) };
    }
  }
  return { homeId, awayId, phase, matchday, fact };
}

export function paranaense(html: string, now = Date.now()) {
  const games: Match[] = [];
  // The carousel repeats the same knockout cards under multiple filters.
  const seen = new Map<number, Match>();
  for (const block of html.split('data-rodada="').slice(1)) {
    for (const [, stage, ref, card] of block.matchAll(/data-fase-key="([^"]+)">\s*<a href="[^"]+\/jogo\/(\d+)\/" class="zabmcbf-carousel-jogo-link">([\s\S]*?)<\/a>/g)) {
      const phase = stage === "primeira-fase" ? "table" : stage!.startsWith("quartas") ? "quarterFinals" :
        stage!.startsWith("semi") ? "semiFinals" : stage === "final" ? "final" : undefined;
      if (!phase) continue;
      const names = [...card!.matchAll(/time-nome">([^<]+)</g)].map(m => m[1]!);
      const local = /data-datetime="([^"]+)"/.exec(card!)?.[1]?.replace(" ", "T") ?? "";
      const result = /placar-numero">\s*(\d+)\s*x\s*(\d+)\s*</i.exec(card!);
      const goals = result ? result.slice(1) : /placar-vs">x</i.test(card!) ? ["", ""] : [];
      const game = match("BRPR", phase, parseInt(block, 10), Number(ref), names, local, goals, now);
      const prior = seen.get(game.fact.id);
      if (prior) {
        if (prior.homeId !== game.homeId || prior.awayId !== game.awayId || prior.phase !== game.phase ||
            JSON.stringify(prior.fact) !== JSON.stringify(game.fact)) throw new Error("Conflicting FPF cards " + ref);
        continue;
      }
      seen.set(game.fact.id, game);
      games.push(game);
    }
  }
  return games;
}

// FBF publishes the pairing before assigning a kickoff. These round dates
// only sort the simulator. Never display them as confirmed kickoffs.
const bahiaDates = ["01-23", "01-30", "02-06", "02-13", "02-21"];
export function baiano(html: string, phase: Phase = "table", now = Date.now()) {
  const games: Match[] = [];
  let day = 0;
  for (const card of html.split(/(Rodada \d+<\/h4>|hora-card-jogo">)/)) {
    if (card.startsWith("Rodada ")) day = parseInt(card.slice(7), 10);
    if (!card.includes("hora-confronto-card")) continue;
    const names = [...card.matchAll(/time-confronto"[^>]*>([^<]+)</g)].map(m => m[1]!);
    const ref = Number(/jogo\/detalhes\/(\d+)/.exec(card)?.[1]);
    const d = /(\d\d)\/(\d\d)\/2027\s+(\d\d:\d\d)/.exec(card);
    const tbd = phase === "table" && (d?.[3] === "00:00" || (!d && card.includes("DATA A DEFINIR")));
    const local = d ? "2027-" + d[2] + "-" + d[1] + "T" + d[3] : tbd ? "2027-" + bahiaDates[day - 5] + "T12:00" : "";
    const box = card.split('hora-confronto-card"')[1]!.split("</div>")[0]!;
    const scores = [...box.matchAll(/<span style="[^"]*">\s*([^<]*?)\s*<\/span>/g)].map(m => m[1]!);
    games.push(match("BRBA", phase, day, ref, names, local, scores, now, tbd));
  }
  return games;
}

type Game = {
  id: number; homeTeam: { id: number }; awayTeam: { id: number }; dateTime: string;
  homeScore: number | null; awayScore: number | null;
  penaltyShootoutHomeScore: number | null; penaltyShootoutAwayScore: number | null;
};
export function cearense(rows: { round: { round: string }; games: Game[] }[], phase: Phase = "table", now = Date.now()) {
  return rows.flatMap(row => row.games.map(g => {
    const game = match("BRCE", phase, parseInt(row.round.round, 10), g.id, [String(g.homeTeam.id), String(g.awayTeam.id)],
      g.dateTime.slice(0, 16).replace(" ", "T"), [g.homeScore, g.awayScore].map(n => String(n ?? "")), now);
    if (game.fact.score && (g.penaltyShootoutHomeScore || g.penaltyShootoutAwayScore))
      game.fact.penalties = { home: Number(g.penaltyShootoutHomeScore), away: Number(g.penaltyShootoutAwayScore) };
    return game;
  }));
}

// Last two rounds of the FGF detailed table, pending their appearance on
// the scores page. Give these pairs permanent IDs independent of kickoff.
const lateRounds = [
  ["APARECIDENSE", "CRAC"], ["GOIÁS", "RIO VERDE"], ["ANAPOLINA S.A.F.", "ANÁPOLIS"],
  ["ATLÉTICO GOIANIENSE SAF", "VILA NOVA"], ["GOIATUBA", "GOIANESIA"], ["JATAIENSE", "AGRO ESPORTE SAF"],
  ["AGRO ESPORTE SAF", "GOIÁS"], ["ANÁPOLIS", "APARECIDENSE"], ["CRAC", "ANAPOLINA S.A.F."],
  ["GOIANESIA", "ATLÉTICO GOIANIENSE SAF"], ["RIO VERDE", "JATAIENSE"], ["VILA NOVA", "GOIATUBA"],
];

export function goiano(html: string, phase: Phase = "table", now = Date.now(), table = html) {
  // FGF omits the away image's alt text. Resolve it from the same club's home card.
  const labels = new Map([...table.matchAll(/escudo_clubes\/([^"]+)"[^>]*alt="([^"]+)"/g)].map(m => [m[1]!, m[2]!]));
  const pending = phase === "table" ? lateRounds.map((names, i) => match("BRGO", phase, i < 6 ? 7 : 8, 9000000 + i,
    names, i < 6 ? "2027-01-30T12:00" : "2027-02-06T16:00", ["", ""], now, i < 6)) : [];
  const games: Match[] = [];
  for (const round of html.split('title-rodada">').slice(1)) {
    for (const card of round.split('position-relative pr-jogos">').slice(1)) {
      const ref = Number(/jogo.php\?id=1907&(?:amp;)?jogo=(\d+)/.exec(card)?.[1]);
      const names = [...card.matchAll(/escudo_clubes\/([^"]+)"/g)].map(m => labels.get(m[1]!) ?? "");
      const goals = [...card.matchAll(/<span class="text-(?:end|start)">([^<]*)</g)].map(m => m[1]!.trim());
      const d = /(\d\d)\/(\d\d) - (\d\d)h(\d\d)/.exec(card);
      if (!d) throw new Error("Review FGF kickoff " + ref);
      const game = match("BRGO", phase, parseInt(round, 10), ref, names,
        "2027-" + d[2] + "-" + d[1] + "T" + d[3] + ":" + d[4], goals, now);
      const idx = pending.findIndex(p => p.homeId === game.homeId && p.awayId === game.awayId);
      if (idx >= 0) game.fact.id = pending.splice(idx, 1)[0]!.fact.id;
      games.push(game);
    }
  }
  return games.concat(pending);
}

// FPF table revision 02 (28 December) supersedes four times in the initial cards.
// Match only the superseded values so later rescheduling still flows through.
const revisedKickoffs: Record<number, [string, string]> = {
  61183: ["2027-01-02T19:00", "2027-01-03T20:30"],
  61186: ["2027-01-03T20:30", "2027-01-03T17:00"],
  61187: ["2027-01-06T18:30", "2027-01-06T16:00"],
  61196: ["2027-01-10T20:00", "2027-01-10T17:00"],
};

// The FPF identifies clubs by CBF number in its match-card crest URLs.
// Match IDs remain stable when the federation changes the time or venue.
export function pernambucano(cards: string, phase: Phase = "table", now = Date.now()) {
  const games: Match[] = [];
  for (const block of cards.split('title-rodada">').slice(1)) {
    for (const card of block.split('position-relative pr-jogos">').slice(1)) {
      const ref = Number(/jogo\.php\?id=1904&(?:amp;)?jogo=(\d+)/.exec(card)?.[1]);
      const names = [...card.matchAll(/\/clubes\/(\d+)\/escudo\./g)].map(m => m[1]!);
      const goals = [...card.matchAll(/<span class="text-(?:end|start)">([^<]*)</g)].map(m => m[1]!.trim());
      const d = /(\d\d)\/(\d\d) - (\d\d)h(\d\d)/.exec(card);
      if (!d) throw new Error("Review FPF kickoff " + ref);
      const local = "2027-" + d[2] + "-" + d[1] + "T" + d[3] + ":" + d[4];
      const revision = revisedKickoffs[ref];
      games.push(match("BRPE", phase, parseInt(block, 10), ref, names,
        revision && revision[0] === local ? revision[1] : local, goals, now));
    }
  }
  if (phase === "table" && games.length !== 45) throw new Error("Incomplete FPF Turno Frevo");
  return games;
}

async function frevo() {
  const games: Match[] = [];
  for (const [id, phase] of [[4662, "table"], [4663, "quarterFinals"], [4664, "semiFinals"], [4665, "final"]] as const) {
    const body = new URLSearchParams({ idcampeonato: "1904", idfase: String(id), rodada: "1" });
    const response = await page("https://fpf-pe.com.br/pt/competicoes/jogos_ajax_ver2.php", body);
    const cards = JSON.parse(response).html;
    // Future rounds can be empty. federationFacts still requires every registered game.
    const round = pernambucano(cards, phase);
    games.push(...round);
    if (round.some(g => !g.fact.score) || !round.length) break;
  }
  return games;
}

async function page(url: string, body?: URLSearchParams) {
  const res = await fetch(url, { signal: AbortSignal.timeout(20000), ...(body ? { method: "POST", body } : {}) });
  if (!res.ok) throw new Error(url + " HTTP " + res.status);
  return res.text();
}

export async function fetchMatches(code: Code) {
  if (code === "BRPE") return frevo();
  const url = sources[code];
  const html = await page(url);
  if (code === "BRPR") return paranaense(html);
  if (code === "BRCE") {
    const games = cearense(JSON.parse(html));
    for (const [id, phase] of [[799, "semiFinals"], [801, "final"]] as const) {
      const rows = JSON.parse(await page(url.replace("phase=796", "phase=" + id)));
      games.push(...cearense(rows, phase));
    }
    return games;
  }
  if (code === "BRBA") {
    const games = baiano(html);
    for (const [, id, label] of html.matchAll(/competicoes\/1\/2027\/(\d+)"[^>]*>Fase \d+ - ([^<]+)/g)) {
      const phase = /^Semifinal/i.test(label!) ? "semiFinals" : /^Final/i.test(label!) ? "final" : undefined;
      if (phase) games.push(...baiano(await page(url.replace("/465", "/" + id)), phase));
    }
    return games;
  }
  const games: Match[] = [];
  let firstPhase = "";
  const phases: Record<string, Phase> = {
    "1ª Fase / Turno Único": "table", "2ª Fase": "quarterFinals", "3ª Fase": "semiFinals", "Fase Final": "final",
  };
  for (const [, id, label] of html.matchAll(/data-id="1907" data-fase="(\d+)" data-rodada="\d+">([^<]+)</g)) {
    const phase = phases[label!.trim()];
    if (!phase) continue;
    const body = new URLSearchParams({ idcampeonato: "1907", idfase: id!, rodada: "1" });
    const response = await page("https://www.fgf.esp.br/pt/competicoes/jogos_ajax_ver3.php", body);
    const cards = JSON.parse(response).html;
    if (phase === "table") firstPhase = cards;
    games.push(...goiano(cards, phase, Date.now(), firstPhase));
  }
  return games;
}
