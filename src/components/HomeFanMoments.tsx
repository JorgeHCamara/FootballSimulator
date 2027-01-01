import { clubColours } from "../app/[locale]/fan-leagues/clubColours.ts";
import { fanCopy } from "../app/[locale]/fan-leagues/copy.ts";
import { FAN_LEAGUES, fanClub } from "../config/fanLeagues.ts";
import type { SiteLocale } from "../config/leagues.ts";
import { weeklyMoment, type FanMoment } from "../lib/homeFanMoments.ts";
import { FanMomentRail, type MomentCard } from "./FanMomentRail.tsx";
import type { IconName } from "./Icon.tsx";

const icons = {
  streak: "flame",
  leader: "trophy", leading: "trophy", behind: "swords", level: "swords",
  promotion: "trending-up", missedPromotion: "trending-down", danger: "trending-down", safe: "trending-up",
  weeklyClimb: "trending-up", weeklyPlace: "list-ordered", topFive: "arrow-up", outOfFive: "arrow-down", target: "target", toTarget: "target",
  toPromotion: "trending-up", toSafety: "shield", toFive: "list-ordered", invite: "flag",
} satisfies Record<FanMoment["kind"], IconName>;

const copy = {
  en: {
    streak: { 1: "+# in the last hour", 6: "+# in the last 6 hours", 24: "+# in the last 24 hours" },
    title: "Live from Fan Leagues", more: "All leagues", prev: "Previous moment", next: "Next moment",
    leader: "Took the lead", leading: "Leading with #", behind: "# off the lead", level: "Level on points at the top",
    promotion: "Into the promotion zone", missedPromotion: "Out of the promotion zone",
    danger: "Into the relegation zone", safe: "Out of the relegation zone",
    weeklyClimb: "Up to No. {rank} this week", weeklyPlace: "No. {rank} this week",
    topFive: "Into the weekly Top 5", outOfFive: "Out of the weekly Top 5", target: "Hit the weekly target",
    toPromotion: "# to the promotion zone", toSafety: "# to safety", toFive: "# to the weekly Top 5",
    toTarget: "# to the weekly target", invite: "Back this club",
  },
  pt: {
    streak: { 1: "+# na última hora", 6: "+# nas últimas 6 horas", 24: "+# nas últimas 24 horas" },
    title: "Ao vivo nas Fan Leagues", more: "Todas as ligas", prev: "Momento anterior", next: "Próximo momento",
    leader: "Assumiu a liderança", leading: "Na liderança com #", behind: "A # da liderança", level: "Mesmos pontos do líder",
    promotion: "Entrou na zona de acesso", missedPromotion: "Saiu da zona de acesso",
    danger: "Entrou na zona de rebaixamento", safe: "Saiu da zona de rebaixamento",
    weeklyClimb: "Subiu para o {rank}º lugar da semana", weeklyPlace: "{rank}º lugar na semana",
    topFive: "Entrou no Top 5 da semana", outOfFive: "Saiu do Top 5 da semana", target: "Atingiu a meta semanal",
    toPromotion: "A # da zona de acesso", toSafety: "A # de sair da zona de rebaixamento", toFive: "A # do Top 5 da semana",
    toTarget: "A # da meta semanal", invite: "Apoie este clube",
  },
  es: {
    streak: { 1: "+# en la última hora", 6: "+# en las últimas 6 horas", 24: "+# en las últimas 24 horas" },
    title: "En directo en Fan Leagues", more: "Todas las ligas", prev: "Momento anterior", next: "Siguiente momento",
    leader: "Tomó el liderato", leading: "Líder con #", behind: "A # del liderato", level: "Los mismos puntos que el líder",
    promotion: "Entró en zona de ascenso", missedPromotion: "Salió de la zona de ascenso",
    danger: "Entró en zona de descenso", safe: "Salió de la zona de descenso",
    weeklyClimb: "Subió al puesto {rank} esta semana", weeklyPlace: "Puesto {rank} esta semana",
    topFive: "Entró en el Top 5 semanal", outOfFive: "Salió del Top 5 semanal", target: "Alcanzó la meta semanal",
    toPromotion: "A # de la zona de ascenso", toSafety: "A # de la salvación", toFive: "A # del Top 5 semanal",
    toTarget: "A # de la meta semanal", invite: "Apoya a este club",
  },
};

export function HomeFanMoments({ locale, moments }: { locale: SiteLocale; moments: FanMoment[] }) {
  const t = copy[locale];
  // Pass only the five selected clubs, with their localized copy. Keep the full
  // registry, standings, event history and other languages out of the client.
  const cards = moments.map((moment): MomentCard => {
    const { id, country, tier, kind, at, value } = moment;
    const { club } = fanClub(String(id))!;
    const competition = tier === undefined ? fanCopy[locale].countries[country]
      : FAN_LEAGUES.find(l => l.country === country)!.names[tier]!;
    const colours = clubColours(id);
    const points = value === 1 ? "1 pt" : `${value} pts`;
    return {
      club, competition, kit: colours?.stand, accent: colours?.accent,
      rally: weeklyMoment(moment) ? "week" : "auto",
      story: moment.kind === "streak" ? t.streak[moment.hours].replace("#", String(value))
        : t[moment.kind].replace("#", points).replace("{rank}", String(value)),
      kind, icon: icons[kind], at,
    };
  });
  return <FanMomentRail locale={locale} title={t.title} more={t.more} prev={t.prev} next={t.next} cards={cards} />;
}
