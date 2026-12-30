import type { Locale } from "../../../i18n/routing.ts";
import { DAY } from "../../../lib/fanLeagueState.ts";
import { MIN_WEEKLY_BONUS, TARGET_WEEKS, WEEKLY_SHARES } from "../../../lib/fanWeeks.ts";

export function weekRange(locale: Locale, startDay: number) {
  const date = new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", timeZone: "UTC" });
  const start = new Date(startDay * DAY);
  const end = new Date((startDay + 6) * DAY);
  // formatRange adds both years around New Year, even for a month/day formatter.
  return start.getUTCFullYear() === end.getUTCFullYear()
    ? date.formatRange(start, end) : `${date.format(start)} – ${date.format(end)}`;
}

const top = WEEKLY_SHARES.length;
const en = (amount: number) => amount === 1 ? "season point" : "season points";
const pt = (amount: number) => amount === 1 ? "ponto na temporada" : "pontos na temporada";
const es = (amount: number) => amount === 1 ? "punto de temporada" : "puntos de temporada";

export const weeklyCopy = {
  en: {
    period: "Standings period",
    thisWeek: "This week",
    leader: "Weekly leader",
    clubOfWeek: "Club of the Week",
    celebrate: "Share celebration",
    lastWinner: "Last week’s winner",
    bonusUnit: en,
    bonus: (amount: number) => `+${amount.toLocaleString("en")} ${en(amount)}`,
    bonusLabel: "bonus",
    breakdown: (fans: number, bonus: number) => `${fans.toLocaleString("en")} from fans + ${bonus} bonus`,
    bonusNote: "Season totals include weekly bonuses. Fan share counts only points from supporters.",
    performance: "Performance",
    target: "Target",
    minimum: "Minimum target",
    networkCounted: "+1 season point. Your club’s weekly score stays the same.",
    projected: "Projected bonus",
    prizes: `Top ${top} bonuses`,
    firstPoint: "Give your club the first point of the week.",
    prize: `The highest percentage of target wins. The top ${top} earn season bonuses up to their own weekly scores.`,
    projections: `Your target is the higher of your club’s ${TARGET_WEEKS}-week median and this division’s minimum. You can go past 100%. Bonuses can change until Monday at 00:00 UTC.`,
    summary: "In each division, the club that reaches the highest percentage of its weekly target wins. The top 5 clubs with points earn bonus season points. If first place gets +10, the next four can get up to +7, +5, +3 and +2. Each bonus is capped at the club’s weekly score.",
    bonusHeading: "Why can my bonus change?",
    bonusRules: [
      `Your projected bonus shows what you’d earn if the week ended now. It can rise or fall even if your club stays in the same place.`,
      `The first-place bonus depends on the median weekly score in your division. Only clubs with points count. The bonus starts at ${MIN_WEEKLY_BONUS} or more, but it can’t exceed the leader’s score. Places 2 to 5 get a share of that amount.`,
      `If the first-place bonus rises from +10 to +20, second place can earn up to +14 instead of +7. A club with 12 weekly points can earn at most +12.`,
      `Bonuses become final on Monday at 00:00 UTC. They count only toward the season table.`,
    ],
  },
  pt: {
    period: "Período da classificação",
    thisWeek: "Esta semana",
    leader: "Líder da semana",
    clubOfWeek: "Clube da Semana",
    celebrate: "Compartilhar conquista",
    lastWinner: "Vencedor da semana passada",
    bonusUnit: pt,
    bonus: (amount: number) => `+${amount.toLocaleString("pt")} ${pt(amount)}`,
    bonusLabel: "bônus",
    breakdown: (fans: number, bonus: number) => `${fans.toLocaleString("pt")} da torcida + ${bonus} de bônus`,
    bonusNote: "O total da temporada inclui os bônus semanais. O percentual de apoio considera apenas os pontos da torcida.",
    performance: "Desempenho",
    target: "Meta",
    minimum: "Meta mínima",
    networkCounted: "+1 ponto na temporada. A pontuação semanal do clube continua a mesma.",
    projected: "Bônus previsto",
    prizes: `Bônus do top ${top}`,
    firstPoint: "Dê ao seu clube o primeiro ponto da semana.",
    prize: `Vence quem atingir o maior percentual da própria meta. Os ${top} primeiros ganham bônus de até o total que marcaram na semana.`,
    projections: `A meta é o maior valor entre a mediana das últimas ${TARGET_WEEKS} semanas do clube e o mínimo da divisão. Você pode superar 100%. Os bônus podem mudar até segunda às 00:00 UTC.`,
    summary: "Em cada divisão, vence o clube que atingir a maior porcentagem da própria meta semanal. Os 5 primeiros com pontos ganham bônus na temporada. Se o líder ganhar +10, os quatro seguintes podem ganhar até +7, +5, +3 e +2. O bônus de cada clube não pode superar os pontos que fez na semana.",
    bonusHeading: "Por que meu bônus pode mudar?",
    bonusRules: [
      `O bônus previsto mostra quanto seu clube ganharia se a semana terminasse agora. Ele pode subir ou cair mesmo que o clube continue na mesma posição.`,
      `O bônus do líder depende da mediana das pontuações semanais da divisão. Só entram no cálculo os clubes com pontos. O valor parte de ${MIN_WEEKLY_BONUS}, mas não pode superar a pontuação do líder. Do 2º ao 5º lugar, cada clube recebe uma parcela desse valor.`,
      `Se o bônus do líder subir de +10 para +20, o segundo colocado pode ganhar até +14 em vez de +7. Se fez 12 pontos na semana, ganha no máximo +12.`,
      `Os bônus são definidos na segunda-feira às 00:00 UTC e só contam para a classificação da temporada.`,
    ],
  },
  es: {
    period: "Período de la clasificación",
    thisWeek: "Esta semana",
    leader: "Líder semanal",
    clubOfWeek: "Club de la Semana",
    celebrate: "Compartir triunfo",
    lastWinner: "Ganador de la semana pasada",
    bonusUnit: es,
    bonus: (amount: number) => `+${amount.toLocaleString("es")} ${es(amount)}`,
    bonusLabel: "extra",
    breakdown: (fans: number, bonus: number) => `${fans.toLocaleString("es")} de la afición + ${bonus} extra`,
    bonusNote: "El total de la temporada incluye los puntos extra semanales. El porcentaje de apoyo solo cuenta los puntos de la afición.",
    performance: "Rendimiento",
    target: "Meta",
    minimum: "Meta mínima",
    networkCounted: "+1 punto de temporada. La puntuación semanal del club no cambia.",
    projected: "Extra previsto",
    prizes: `Premios del top ${top}`,
    firstPoint: "Dale a tu club el primer punto de la semana.",
    prize: `Gana quien alcance el mayor porcentaje de su meta. Los ${top} primeros reciben hasta tantos puntos extra como hayan sumado esta semana.`,
    projections: `La meta es el mayor valor entre la mediana del club en las últimas ${TARGET_WEEKS} semanas y el mínimo de la división. Puedes superar el 100 %. Los premios pueden cambiar hasta el lunes a las 00:00 UTC.`,
    summary: "En cada división gana el club que alcance el mayor porcentaje de su meta semanal. Los 5 primeros con puntos reciben puntos extra para la temporada. Si el líder gana +10, los cuatro siguientes pueden ganar hasta +7, +5, +3 y +2. Ningún club puede recibir más puntos extra de los que consiguió esa semana.",
    bonusHeading: "¿Por qué puede cambiar mi premio?",
    bonusRules: [
      `El premio previsto muestra cuánto ganaría tu club si la semana terminara ahora. Puede subir o bajar aunque tu club siga en el mismo puesto.`,
      `El premio del líder depende de la mediana de las puntuaciones semanales de la división. Solo cuentan los clubes con puntos. El premio parte de ${MIN_WEEKLY_BONUS}, pero no puede superar la puntuación del líder. Del segundo al quinto, cada club recibe una parte de esa cantidad.`,
      `Si el premio del líder sube de +10 a +20, el segundo puede ganar hasta +14 en lugar de +7. Si sumó 12 puntos esta semana, recibe como máximo +12.`,
      `Los premios se fijan el lunes a las 00:00 UTC y solo cuentan para la clasificación de la temporada.`,
    ],
  },
};

/** A club can exceed its target. Pass 125 for 125%. */
export function performanceLabel(locale: Locale, percent: number, compact = false) {
  const format = new Intl.NumberFormat(locale, {
    style: "percent",
    notation: compact ? "compact" : "standard", maximumFractionDigits: compact ? 0 : 1,
  });
  return format.format(percent / 100);
}

export function targetLabel(locale: Locale, value: number) {
  return value.toLocaleString(locale, { maximumFractionDigits: 1 });
}
