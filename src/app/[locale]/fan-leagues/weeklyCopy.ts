import type { Locale } from "../../../i18n/routing.ts";
import { DAY } from "../../../lib/fanLeagueState.ts";
import { MIN_WEEKLY_BONUS, MIN_WEEKLY_TARGET, TARGET_FLOOR_PERCENT, TARGET_WEEKS, WEEKLY_SHARES } from "../../../lib/fanWeeks.ts";

export function weekRange(locale: Locale, startDay: number) {
  const date = new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", timeZone: "UTC" });
  const start = new Date(startDay * DAY);
  const end = new Date((startDay + 6) * DAY);
  // formatRange adds both years around New Year, even for a month/day formatter.
  return start.getUTCFullYear() === end.getUTCFullYear()
    ? date.formatRange(start, end) : `${date.format(start)} – ${date.format(end)}`;
}

const shares = WEEKLY_SHARES.map(share => share + "%").join(", ");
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
    networkCounted: "+1 season point. Your network already gave this club its weekly point today.",
    projected: "Projected bonus",
    prizes: `Top ${top} bonuses`,
    firstPoint: "Give your club the first point of the week.",
    prize: `The highest percentage of target wins. The top ${top} earn season bonuses up to their own weekly scores.`,
    projections: `Your target is the higher of your club’s ${TARGET_WEEKS}-week median and this division’s minimum. You can go past 100%. Bonuses can change until Monday at 00:00 UTC.`,
    rule: [
      `Clubs rank by the percentage of their own target they reach. If the target is 8, scoring 10 points puts you at 125%. There’s no upper limit. Only first place wins Club of the Week.`,
      `Each public IP address can add one weekly point per club per day. Further points still count toward the season and any active cup tie.`,
      `Every Monday at 00:00 UTC we set each club’s target to its median weekly score over the last ${TARGET_WEEKS} completed weeks, subject to a division minimum. We use the weeks available, including zero scores and earlier seasons.`,
      `To set the minimum, take the median of those club medians in Monday’s division. Include only clubs that scored during that period. Take ${TARGET_FLOOR_PERCENT}% of the result and round up, with a minimum of ${MIN_WEEKLY_TARGET} points even with no history.`,
      `Exact ties go to the club that reached the percentage first, then to Monday’s starting order. Clubs keep Monday’s division all week.`,
      `The top ${top} clubs with weekly points earn season bonuses. Start with the median of this week’s positive scores. Raise it to ${MIN_WEEKLY_BONUS} if lower, then cap it at the winner’s weekly score.`,
      `From first to fifth, award ${shares} of that base, rounded to the nearest point. Each club earns at least one point, up to its own weekly score and the bonus for the place above.`,
      `Bonuses become final on Monday at 00:00 UTC and count toward the season in progress at the end of Sunday. They never count toward weekly standings or cups.`,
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
    networkCounted: "+1 ponto na temporada. Sua rede já deu a este clube o ponto de hoje na tabela semanal.",
    projected: "Bônus previsto",
    prizes: `Bônus do top ${top}`,
    firstPoint: "Dê ao seu clube o primeiro ponto da semana.",
    prize: `Vence quem atingir o maior percentual da própria meta. Os ${top} primeiros ganham bônus de até o total que marcaram na semana.`,
    projections: `A meta é o maior valor entre a mediana das últimas ${TARGET_WEEKS} semanas do clube e o mínimo da divisão. Você pode superar 100%. Os bônus podem mudar até segunda às 00:00 UTC.`,
    rule: [
      `A classificação depende do percentual da meta que cada clube alcança. Por exemplo, 10 pontos para uma meta de 8 valem 125%. Não há limite. Só o primeiro colocado ganha o título de Clube da Semana.`,
      `Cada IP público pode dar um ponto por clube por dia na tabela semanal. Os demais pontos continuam valendo para a temporada e para qualquer confronto de copa em andamento.`,
      `Toda segunda-feira às 00:00 UTC, fixamos a meta de cada clube pela mediana dos pontos das últimas ${TARGET_WEEKS} semanas completas, respeitando o mínimo da divisão. Usamos as semanas disponíveis, inclusive as sem pontos e as de temporadas anteriores.`,
      `Para definir o mínimo, calculamos a mediana dessas medianas entre os clubes da divisão na segunda-feira. Só entram os clubes que pontuaram no período. Usamos ${TARGET_FLOOR_PERCENT}% do resultado, arredondado para cima, com mínimo de ${MIN_WEEKLY_TARGET} pontos mesmo sem histórico.`,
      `Se os percentuais forem idênticos, vence quem atingiu o percentual primeiro. Depois vale a ordem inicial da segunda-feira. Cada clube mantém a divisão em que começou a semana.`,
      `Os ${top} primeiros com pontos na semana ganham bônus na temporada. A base é a mediana das pontuações positivas da semana. Se for menor que ${MIN_WEEKLY_BONUS}, sobe para ${MIN_WEEKLY_BONUS}. Depois, limitamos a base à pontuação semanal do vencedor.`,
      `Do primeiro ao quinto lugar, os bônus são de ${shares} da base, arredondados ao inteiro mais próximo. Cada premiado recebe ao menos um ponto, sem superar sua pontuação semanal nem o bônus da posição acima.`,
      `Os bônus são confirmados na segunda às 00:00 UTC e valem para a temporada em curso no fim do domingo. Não entram na classificação semanal nem nas copas.`,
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
    networkCounted: "+1 punto de temporada. Tu red ya le dio a este club el punto de hoy en la tabla semanal.",
    projected: "Extra previsto",
    prizes: `Premios del top ${top}`,
    firstPoint: "Dale a tu club el primer punto de la semana.",
    prize: `Gana quien alcance el mayor porcentaje de su meta. Los ${top} primeros reciben hasta tantos puntos extra como hayan sumado esta semana.`,
    projections: `La meta es el mayor valor entre la mediana del club en las últimas ${TARGET_WEEKS} semanas y el mínimo de la división. Puedes superar el 100 %. Los premios pueden cambiar hasta el lunes a las 00:00 UTC.`,
    rule: [
      `La clasificación depende del porcentaje de su meta que alcance cada club. Por ejemplo, 10 puntos con una meta de 8 equivalen al 125 %. No hay límite. Solo el primer clasificado gana el título de Club de la Semana.`,
      `Cada IP pública puede aportar un punto por club y día en la tabla semanal. Los demás puntos siguen contando para la temporada y cualquier cruce de copa en curso.`,
      `Cada lunes a las 00:00 UTC fijamos la meta de cada club según la mediana de sus puntos en las últimas ${TARGET_WEEKS} semanas completas, respetando el mínimo de la división. Usamos las semanas disponibles, incluidas las que terminaron sin puntos y las de temporadas anteriores.`,
      `Para fijar el mínimo, calculamos la mediana de esas medianas entre los clubes de la división del lunes. Solo incluimos los que puntuaron en ese período. Tomamos el ${TARGET_FLOOR_PERCENT} % del resultado y redondeamos hacia arriba, con un mínimo de ${MIN_WEEKLY_TARGET} puntos incluso sin historial.`,
      `Si los porcentajes son idénticos, gana quien alcanzó primero ese porcentaje. Después se aplica el orden inicial del lunes. Los clubes conservan su división del lunes toda la semana.`,
      `Los ${top} primeros con puntos semanales reciben puntos extra de temporada. Partimos de la mediana de las puntuaciones positivas de la semana. Si es inferior a ${MIN_WEEKLY_BONUS}, la subimos a ${MIN_WEEKLY_BONUS}. Después limitamos la base a la puntuación semanal del ganador.`,
      `Del primero al quinto, los premios equivalen al ${shares} de la base, redondeados al entero más cercano. Cada premiado recibe al menos un punto, sin superar su puntuación semanal ni el premio del puesto anterior.`,
      `Los premios se confirman el lunes a las 00:00 UTC y se suman a la temporada en curso al terminar el domingo. No cuentan para la clasificación semanal ni para las copas.`,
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
