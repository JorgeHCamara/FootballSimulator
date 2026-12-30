import { FAN_LEAGUES } from "../../../config/fanLeagues.ts";
import { SITE_CHROME } from "../../../config/siteChrome.ts";
import type { Locale } from "../../../i18n/routing.ts";
import { EUROPE, SEASON_DAYS, SOUTH_AMERICA } from "../../../lib/fanLeagues.ts";
import { faqJsonLd, fill, HREFLANG, ORGANIZATION_SAME_AS, SITE_NAME, SITE_URL } from "../../../lib/site.ts";
import { fanCopy } from "./copy.ts";

const guide = {
  en: {
    heading: "Win it from the stands",
    intro: "Picture the final day of the season. Your club and your biggest rival are level on points. In Fan Leagues, your point could decide who lifts the trophy.",
    rally: "Give your club a point every day and get your fellow fans to do the same. Together, you can win promotion and take your club all the way to the Champions League or Copa Libertadores.",
    coverage: "{clubs} clubs across {countries} countries",
    faq: "Frequently asked questions",
    daily: "How often can I give my club a point?",
    dailyAnswer: "You can give one point per country each day to a club in either division. You get a new point at midnight UTC.",
    weekly: "How does a club win Club of the Week?",
    weeklyAnswer: "In each division, the club that reaches the highest percentage of its weekly target wins. The top 5 clubs with points earn bonus season points. If first place gets +10, the next four can get up to +7, +5, +3 and +2. Each bonus is capped at the club’s weekly score.",
    season: "Which places qualify for continental cups?",
    cups: "Does my daily point also count in cup matches?",
    moves: "How do promotion and relegation work?",
    ties: "What breaks a tie in the league table?",
  },
  pt: {
    heading: "O título se ganha na arquibancada",
    intro: "Imagine seu time e o maior rival empatados em pontos na última rodada. No Fan Leagues, o seu ponto pode decidir quem levanta a taça.",
    rally: "Dê um ponto por dia ao seu clube e convoque a torcida para fazer o mesmo. Juntos, vocês podem conquistar o acesso e levar o time até a Libertadores ou a Champions League.",
    coverage: "{clubs} clubes de {countries} países",
    faq: "Perguntas frequentes",
    daily: "Com que frequência posso dar um ponto ao meu clube?",
    dailyAnswer: "Você pode dar um ponto por país por dia a um clube de qualquer divisão. Seus pontos são renovados à meia-noite UTC.",
    weekly: "Como ganhar o título de Clube da Semana?",
    weeklyAnswer: "Em cada divisão, vence o clube que atingir a maior porcentagem da própria meta semanal. Os 5 primeiros com pontos ganham bônus na temporada. Se o líder ganhar +10, os quatro seguintes podem ganhar até +7, +5, +3 e +2. O bônus de cada clube não pode superar os pontos que fez na semana.",
    season: "Quais posições dão vaga nas copas continentais?",
    cups: "Meu ponto diário também vale nos jogos das copas?",
    moves: "Como funcionam o acesso e o rebaixamento?",
    ties: "Quais são os critérios de desempate na liga?",
  },
  es: {
    heading: "El título se gana en la tribuna",
    intro: "Imagina que tu club y su eterno rival llegan a la última jornada empatados a puntos. En Fan Leagues, tu punto puede decidir quién levanta el trofeo.",
    rally: "Dale un punto a tu club cada día y anima al resto de la afición a hacer lo mismo. Juntos pueden lograr el ascenso y llevar a su equipo hasta la Champions League o la Copa Libertadores.",
    coverage: "{clubs} clubes de {countries} países",
    faq: "Preguntas frecuentes",
    daily: "¿Con qué frecuencia puedo darle un punto a mi club?",
    dailyAnswer: "Puedes dar un punto por país al día a un club de cualquiera de las dos divisiones. Tus puntos se renuevan a medianoche UTC.",
    weekly: "¿Cómo se gana el título de Club de la Semana?",
    weeklyAnswer: "En cada división gana el club que alcance el mayor porcentaje de su meta semanal. Los 5 primeros con puntos reciben puntos extra para la temporada. Si el líder gana +10, los cuatro siguientes pueden ganar hasta +7, +5, +3 y +2. Ningún club puede recibir más puntos extra de los que consiguió esa semana.",
    season: "¿Qué puestos dan acceso a las copas continentales?",
    cups: "¿Mi punto diario también cuenta en los partidos de copa?",
    moves: "¿Cómo funcionan los ascensos y descensos?",
    ties: "¿Cómo se resuelven los empates en la clasificación?",
  },
};

// The visible FAQ and its structured data share these short answers.
// Standings and the visitor’s point history are loaded separately in the browser.
export function fanLeagueGuide(locale: Locale) {
  const text = guide[locale];
  const t = fanCopy[locale];
  const url = `${SITE_URL}/${locale}/fan-leagues`;
  const days = String(SEASON_DAYS);
  const coverage = fill(text.coverage, {
    countries: String(FAN_LEAGUES.length),
    clubs: String(FAN_LEAGUES.reduce((sum, league) => sum + league.clubs.length, 0)),
  });
  const list = new Intl.ListFormat(locale);
  const regions = [
    { name: t.europe, countries: list.format(EUROPE.map(country => t.countries[country])) },
    { name: t.southAmerica, countries: list.format(SOUTH_AMERICA.map(country => t.countries[country])) },
  ];
  const items = [
    { q: text.daily, a: text.dailyAnswer },
    { q: text.weekly, a: text.weeklyAnswer },
    { q: text.season, a: fill(t.ruleSeason, { days }) },
    { q: text.cups, a: `${t.cupRule} ${t.cupScoring}` },
    { q: text.moves, a: t.ruleMoves },
    { q: text.ties, a: t.ruleTies },
  ];
  const data = [
    {
      "@type": ["VideoGame", "WebApplication"],
      name: "Fan Leagues",
      description: `${text.intro} ${text.rally}`,
      url,
      image: `${url}/opengraph-image`,
      inLanguage: HREFLANG[locale],
      publisher: { "@type": "Organization", name: SITE_NAME, url: SITE_URL, sameAs: [...ORGANIZATION_SAME_AS] },
      applicationCategory: "GameApplication",
      operatingSystem: "Any",
      gamePlatform: "Web browser",
      playMode: "https://schema.org/MultiPlayer",
      isAccessibleForFree: true,
      offers: { "@type": "Offer", price: 0, priceCurrency: "USD" },
    },
    {
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: SITE_CHROME[locale].home, item: `${SITE_URL}/${locale}` },
        { "@type": "ListItem", position: 2, name: "Fan Leagues", item: url },
      ],
    },
    { ...faqJsonLd(items), url: `${url}#faq-title`, inLanguage: HREFLANG[locale] },
  ] as const;
  return { heading: text.heading, intro: text.intro, rally: text.rally, coverage, regions, faq: text.faq, items, data };
}
