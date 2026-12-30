import type { SiteLocale } from "./leagues.ts";

/*
 * The words of the site's footer and the header's logo link, as static data bundled with the code (#222).
 *
 * The footer and the header are on every page. As server components their element trees (and their messages) were sent
 * in every page's HTML and again in its RSC data, a fifth of a match page's payload; as client components that read
 * these words from here, the page's data carries only the language, and the HTML is the same. The words are copies of
 * messages/*.json: src/config/siteChrome.test.ts fails if either side changes without the other.
 */
export interface SiteChrome {
  tagline: string;
  disclaimer: string;
  americasAsia: string;
  /** "+{count} more": the footer's count of the competitions a column doesn't name. */
  more: string;
  allCompetitions: string;
  about: string;
  privacy: string;
  contact: string;
  attribution: string;
  crestCredit: string;
  /** The nav landmark of every competition (Seo.otherLeagues). */
  otherLeagues: string;
  /** The logo link's name after "FootSimu – " (Nav.home). */
  home: string;
  latestOdds: string;
  myWorld: string;
  career: string;
  cups: string;
  polls: string;
  headToHead: string;
  fanLeagues: string;
  quizTitle: string;
  europe: string;
}

export const SITE_CHROME: Record<SiteLocale, SiteChrome> = {
  en: {
    tagline: "The free football simulator for every season.",
    disclaimer: "FootSimu is not affiliated with any league or club. Simulations are for entertainment only.",
    americasAsia: "Americas & Asia",
    more: "+{count} more",
    allCompetitions: "Every competition",
    about: "About",
    privacy: "Privacy",
    contact: "Contact",
    attribution: "Data: football-data.org",
    crestCredit: "Some crests: TheSportsDB",
    otherLeagues: "Other league simulators",
    home: "Home",
    latestOdds: "Latest odds",
    myWorld: "My World",
    career: "Career",
    cups: "Cups",
    polls: "Fan Polls",
    headToHead: "Head-to-Head",
    fanLeagues: "Fan Leagues",
    quizTitle: "Daily quiz",
    europe: "Europe",
  },
  pt: {
    tagline: "O simulador de futebol grátis para todas as temporadas.",
    disclaimer: "O FootSimu não tem vínculo com nenhuma liga ou clube. As simulações são apenas para entretenimento.",
    americasAsia: "Américas e Ásia",
    more: "+{count} mais",
    allCompetitions: "Todas as competições",
    about: "Sobre",
    privacy: "Privacidade",
    contact: "Contato",
    attribution: "Dados: football-data.org",
    crestCredit: "Alguns escudos: TheSportsDB",
    otherLeagues: "Outros simuladores de campeonatos",
    home: "Início",
    latestOdds: "Últimas probabilidades",
    myWorld: "Meu mundo",
    career: "Carreira",
    cups: "Copas",
    polls: "Enquetes da torcida",
    headToHead: "Duelos",
    fanLeagues: "Fan Leagues",
    quizTitle: "Quiz diário",
    europe: "Europa",
  },
  es: {
    tagline: "El simulador de fútbol gratis para todas las temporadas.",
    disclaimer: "FootSimu no está afiliado a ninguna liga ni club. Las simulaciones son solo para entretenimiento.",
    americasAsia: "Américas y Asia",
    more: "+{count} más",
    allCompetitions: "Todas las competiciones",
    about: "Acerca de",
    privacy: "Privacidad",
    contact: "Contacto",
    attribution: "Datos: football-data.org",
    crestCredit: "Algunos escudos: TheSportsDB",
    otherLeagues: "Otros simuladores de ligas",
    home: "Inicio",
    latestOdds: "Últimas probabilidades",
    myWorld: "Mi mundo",
    career: "Carrera",
    cups: "Copas",
    polls: "Encuestas de la afición",
    headToHead: "Cara a cara",
    fanLeagues: "Fan Leagues",
    quizTitle: "Quiz diario",
    europe: "Europa",
  },
};
