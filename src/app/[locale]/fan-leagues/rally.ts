import { rivalry } from "../../../lib/career/rivalries.ts";
import { fanCopy } from "./copy.ts";
import type { Locale } from "../../../i18n/routing.ts";
import { DAY, type FanState } from "../../../lib/fanLeagueState.ts";
import { CUPS, clubTier, cupBracket, promotionCount, promotionLimit, rank, SEASON_DAYS, type Club, type Cup, type League, type Season } from "../../../lib/fanLeagues.ts";
import { monday, nextMilestone, pointsToPass, projectedWeeklyBonus, targetGap, WEEKLY_SHARES, weeklyRanking, weekTable } from "../../../lib/fanWeeks.ts";
import { invites, type CardIntent } from "./invite.ts";
import { targetLabel, weeklyCopy, weekRange } from "./weeklyCopy.ts";

export type FanCard = {
  kind: "invite" | "rally" | "winner";
  headline: string;
  status?: string;
  snapshotMinute?: number;
  /** Current weekly position and progress, or a season or cup matchup. */
  detail?: string;
  period: string;
  message: string;
  bonus?: { amount: string; label: string; unit: string };
};

type Snapshot = Pick<FanState, "season" | "history" | "now">;
const ordinal = new Intl.PluralRules("en", { type: "ordinal" });
const suffixes: Record<string, string> = { one: "st", two: "nd", few: "rd" };
function weeklyPosition(locale: Locale, place: number, points: number, target: number) {
  const score = points.toLocaleString(locale);
  const goal = targetLabel(locale, target);
  if (locale === "pt") return `${place}º nesta semana, ${score} de ${goal} pontos da meta`;
  if (locale === "es") return `${place}.º esta semana, ${score} de ${goal} puntos de la meta`;
  const suffix = suffixes[ordinal.select(place)] ?? "th";
  return `${place}${suffix} this week, ${score} of ${goal} target`;
}
const words = {
  en: {
    points: ["point", "points"], season: "Season", until: "Ends",
    start: "Give us our first point!", defend: "Help us stay on top!", lead: "to take the lead!",
    up: "to reach promotion spots!", safe: "to get out of the drop zone!",
    ask: "Who’s got a +1 left today?", win: "We did it!", again: "Let’s do it again!",
    defendPrize: "Defend your lead", firstPrize: "Win the week", qualify: "Reach the Top 5", earned: "Bonus earned",
    weeklyCall: (gap: number, first: boolean) =>
      `${gap.toLocaleString("en")} more ${gap === 1 ? "point" : "points"} could put us in ${first ? "first place" : "the Top 5"}!`,
  },
  pt: {
    points: ["ponto", "pontos"], season: "Temporada", until: "Até",
    start: "Dê o nosso primeiro ponto!", defend: "Vamos manter a liderança!", lead: "para assumir a liderança!",
    up: "para entrar na zona de acesso!", safe: "para sair da zona de queda!",
    ask: "Quem ainda tem um +1 hoje?", win: "Conseguimos!", again: "Vamos repetir a dose!",
    defendPrize: "Defenda a liderança", firstPrize: "Vença a semana", qualify: "Entre no Top 5", earned: "Bônus conquistado",
    weeklyCall: (gap: number, first: boolean) =>
      `Com mais ${gap.toLocaleString("pt")} ${gap === 1 ? "ponto" : "pontos"}, podemos ${first ? "liderar" : "entrar no Top 5"}!`,
  },
  es: {
    points: ["punto", "puntos"], season: "Temporada", until: "Hasta",
    start: "¡Danos el primer punto!", defend: "¡Defendamos el liderato!", lead: "para ser líderes!",
    up: "para entrar en zona de ascenso!", safe: "para salir del descenso!",
    ask: "¿A quién le queda un +1 hoy?", win: "¡Lo logramos!", again: "¡Vamos a repetir!",
    defendPrize: "Defiende el liderato", firstPrize: "Gana la semana", qualify: "Entra en el Top 5", earned: "Premio ganado",
    weeklyCall: (gap: number, first: boolean) =>
      `¡Con ${gap.toLocaleString("es")} ${gap === 1 ? "punto" : "puntos"} más podríamos ${first ? "liderar" : "entrar en el Top 5"}!`,
  },
};

const cupNames: Record<Cup, string> = {
  champions: "Champions League", europa: "Europa League", conference: "Conference League",
  libertadores: "Libertadores", sudamericana: "Sudamericana",
};

function tierOf(table: Season, league: League, club: Club) {
  return clubTier(table, league.country, club.id);
}

type Race = {
  goal: "start" | "defend" | "lead" | "up" | "safe";
  points: number;
  rival: Club;
  other: number;
  period: string;
  endDay: number;
  division?: string;
};

// Domestic and knockout races can use the point difference to a single rival.
function seasonOrCup(locale: Locale, state: Snapshot, league: League, club: Club, mode: "auto" | "week" | "cup", leagues: League[], week: Season): Race | undefined {
  const { season, now } = state;
  if (mode === "week" || season.startDay === null) return;
  const { country, clubs } = league;
  const day = Math.floor(now / DAY);
  const t = words[locale];
  const date = (end: number) => new Intl.DateTimeFormat(locale, {
    month: "short", day: "numeric", timeZone: "UTC",
  }).format(end * DAY - 1);

  // Prefer a live knockout when sharing from the bracket or on its final day.
  const cup = CUPS.find(key => season.entries?.[key]?.includes(club.id));
  if (cup) {
    const live = cupBracket(season, cup, day).find(round => round.status === "live");
    const tie = live?.ties.find(match => match.home === club.id || match.away === club.id);
    if (live && tie && (mode === "cup" || live.endDay === day + 1)) {
      const home = tie.home === club.id;
      const points = home ? tie.homePoints : tie.awayPoints;
      const other = home ? tie.awayPoints : tie.homePoints;
      const rival = (home ? tie.away : tie.home)!;
      const name = locale === "pt" && cup === "sudamericana" ? "Sul-Americana" : cupNames[cup];
      return {
        points, other, rival: leagues.flatMap(l => l.clubs).find(c => c.id === rival)!,
        goal: points > other ? "defend" : "lead",
        period: name + " · " + t.until + " " + date(live.endDay), endDay: live.endDay,
      };
    }
  }
  const tier = tierOf(season, league, club);
  const order = rank(season, country, tier);
  const i = order.indexOf(club.id);
  const endDay = season.startDay + SEASON_DAYS;
  let goal: Race["goal"] = !season.points[order[0]!] ? "start" : i === 0 ? "defend" : "lead";
  let target = i === 0 ? 1 : 0;
  const relegated = promotionCount(season, country, tier + 1);
  if (goal !== "start" && i >= order.length - relegated) {
    target = order.length - relegated - 1;
    goal = "safe";
  } else if (goal !== "start" && tier > 0 && i >= promotionLimit(country)) {
    target = promotionLimit(country) - 1;
    goal = "up";
  } else if (endDay > monday(day) + 7 && week.divisions[country][tierOf(week, league, club)]!.some(id => week.points[id])) {
    return;
  }
  const rival = clubs.find(c => c.id === order[target])!;
  return {
    goal, rival, points: season.points[club.id] ?? 0, other: season.points[rival.id] ?? 0, division: league.names[tier],
    period: t.season + " " + season.number + " · " + t.until + " " + date(endDay), endDay,
  };
}

function tableTag(locale: Locale, league: League, tier: number, rows: { id: number; points: number }[], index: number, weekly: boolean) {
  const row = rows[index]!;
  // The table orders by progress towards individual targets. Require both a higher
  // position and more raw points before advertising a gap to a known rival.
  const ahead = weekly && rows.slice(0, index).filter(r => r.points > row.points && rivalry(row.id, r.id))
    .sort((a, b) => a.points - b.points)[0];
  if (ahead) {
    const name = league.clubs.find(c => c.id === ahead.id)!.shortName;
    const gap = ahead.points - row.points;
    const amount = gap.toLocaleString(locale) + " " + words[locale].points[gap === 1 ? 0 : 1];
    if (locale === "pt") return `${amount} atrás de ${name} nesta semana`;
    if (locale === "es") return `A ${amount} de ${name} esta semana`;
    return `${amount} behind ${name} this week`;
  }
  const place = index + 1;
  const country = fanCopy[locale].countries[league.country];
  const table = tier ? league.names[tier] : country;
  if (locale === "pt") return `${place}º na tabela da torcida · ${table}`;
  if (locale === "es") return `${place}.º en la tabla de la afición · ${table}`;
  return `${place}${suffixes[ordinal.select(place)] ?? "th"} in ${table}’s fan table`;
}

/** Derive every score, deadline and award from the same public standings as the game. */
export function fanCard(locale: Locale, state: Snapshot, leagues: League[], club: Club, intent?: CardIntent): FanCard | undefined {
  if (intent && ("winner" in intent || intent.rally === "week")) {
    return competitionCard(locale, state, leagues, club, intent);
  }
  const { season } = state;
  if (intent?.rally === "cup" && CUPS.some(cup => season.entries?.[cup]?.includes(club.id)
    && cupBracket(season, cup, Math.floor(state.now / DAY)).some(round => round.status === "live"
      && round.ties.some(tie => tie.home === club.id || tie.away === club.id)))) {
    return competitionCard(locale, state, leagues, club, intent);
  }
  const league = leagues.find(l => l.clubs.some(c => c.id === club.id))!;
  const tier = tierOf(season, league, club);
  const rows = rank(season, league.country, tier).map(id => ({ id, points: season.points[id] ?? 0 }));
  const index = rows.findIndex(row => row.id === club.id);
  const row = rows[index];
  if (!row) return;
  const status = tableTag(locale, league, tier, rows, index, false);
  const period = league.names[tier] + " · " + row.points.toLocaleString(locale) + " " + words[locale].points[row.points === 1 ? 0 : 1];
  const { rally, call } = invites[locale];
    return { kind: "invite", headline: rally, status, period, snapshotMinute: Math.floor(state.now / 60000),
      message: `${club.shortName} · ${status}\n${period}\n${call}` };
}

/** Contextual advice in the club panel and explicitly requested competition cards. */
export function competitionCard(locale: Locale, state: Snapshot, leagues: League[], club: Club, intent: CardIntent): FanCard | undefined {
  const league = leagues.find(l => l.clubs.some(c => c.id === club.id))!;
  const t = words[locale];
  const points = (n: number) => n.toLocaleString(locale) + " " + t.points[n === 1 ? 0 : 1];
  const callFor = (gap: number, goal: string) => (locale === "es" ? "¡" : "") + points(gap) + " " + goal;
  const deadline = (end: number) => end * DAY - state.now <= DAY ? " · 23:59 UTC" : "";
  const day = Math.floor(state.now / DAY);
  const winner = "winner" in intent;
  const start = winner ? intent.winner : monday(day);
  if (winner && (start !== monday(start) || start + 7 > day)) return;
  const table = weekTable(state, start);
  const tier = tierOf(table, league, club);
  const rows = weeklyRanking(table, league.country, tier);
  const index = rows.findIndex(row => row.id === club.id);
  const row = rows[index];
  if (!row || (winner && (index !== 0 || !row.bonus))) return;
  const status = tableTag(locale, league, tier, rows, index, true);
  const race = !winner && seasonOrCup(locale, state, league, club, intent.rally, leagues, table);
  if (race) {
    const { goal, points: score, rival, other, endDay, division } = race;
    const headline = goal === "start" || goal === "defend" ? t[goal] : callFor(other + 1 - score, t[goal]);
    const detail = goal === "start" ? division!
      : `${club.shortName} ${score.toLocaleString(locale)} – ${other.toLocaleString(locale)} ${rival.shortName}`;
    const period = race.period + deadline(endDay);
    const call = goal === "start" ? club.shortName : detail;
    const message = `${call}\n${headline} ${t.ask}\nFan Leagues · ${period}`;
    return { kind: "rally", status, headline, detail, period, message };
  }

  const award = weeklyCopy[locale];

  // The extra points can change the prize ladder. Show chasers the capped payout
  // for their own club if they close the gap while rivals stay still.
  const leading = index === 0 && row.points > 0;
  const topFive = index < WEEKLY_SHARES.length && row.points > 0;
  const rival = rows[topFive ? 0 : WEEKLY_SHARES.length - 1]!;
  const raceGap = leading ? 0 : pointsToPass(row, rival);
  const remaining = targetGap(row);
  const chaseTarget = !topFive && remaining > 0 && remaining < raceGap;
  const gap = chaseTarget ? remaining : raceGap;
  const next = leading && !winner ? nextMilestone(rows) : undefined;
  const amount = next?.bonus ?? projectedWeeklyBonus(rows, row, gap);
  const label = winner ? t.earned : next ? award.atMilestone(next.percent) : leading ? t.defendPrize
    : topFive ? t.firstPrize : chaseTarget ? award.targetReward : t.qualify;
  const bonus = { amount: "+" + amount.toLocaleString(locale), unit: award.bonusUnit(amount), label };
  const prize = `${label} · ${award.bonus(amount)}`;
  const range = weekRange(locale, start);
  if (winner) {
    const period = league.names[tier] + " · " + range;
    const headline = award.clubOfWeek;
    const message = `${t.win} ${club.shortName} · ${headline}\n${prize}\n${period}\n${t.again} #FanLeagues`;
    return { kind: "winner", status, headline, period, message, bonus };
  }

  const headline = next ? award.milestone(next.gap, next.percent) : leading ? t.defend
    : chaseTarget ? award.targetCall(gap) : t.weeklyCall(gap, topFive);
  const detail = weeklyPosition(locale, index + 1, row.points, row.target);
  const period = range + deadline(start + 7);
  const secured = !topFive && !remaining ? award.targetSecured + "\n" : "";
  const message = `${club.shortName} · ${headline}\n${detail}\n${secured}${prize}\n${t.ask}\nFan Leagues · ${period}`;
  return { kind: "rally", status, headline, detail, period, message, bonus };
}
