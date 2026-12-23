import { additionalClubRecords } from "./additionalClubRecords.ts";

// Men's football at the end of 2025, before Career's first simulated season.
// Keep the holder and the source alongside each mark. These are reference
// values, never the results of a live lookup or a calculated squad rating.
export interface Benchmark {
  holder: string;
  value: number;
  source: string;
  season?: string;
  coverage?: string;
  /** Club marks limited to a specific league code or league games across all divisions. */
  leagueOnly?: string;
}

const mark = (holder: string, value: number, source: string): Benchmark => ({ holder, value, source });

export interface TeamBook {
  goals?: Benchmark;
  apps?: Benchmark;
}

const barcelona = "https://www.fcbarcelona.com/en/card/2214377/leo-messi";
const united = "https://www.manutd.com/en/news/how-does-marcus-rashford-compare-to-top-six-legends-in-man-utd-appearances-chart-after-350-games";
const liverpool = "https://www.liverpoolfc.com/history/liverpool-fc-records";
const city = "https://www.mancity.com/club/manchester-city-history";
const arsenal = "https://en.wikipedia.org/wiki/List_of_Arsenal_F.C._records_and_statistics#Player_records";
const roma = "https://www.asroma.com/en/club/history/hall-of-fame/15259/francesco-totti";
const juve = "https://halloffame.juventus.com/en/hall-of-fame/alessandro-del-piero";
const nordesteGoals = "https://cassiozirpoli.com.br/os-maiores-artilheiros-dos-clubes-do-nordeste-todos-acima-de-100-gols/";
const coritiba = "https://pt.wikipedia.org/wiki/Coritiba_Foot_Ball_Club";
const nordeste = "https://cassiozirpoli.com.br/os-recordistas-de-jogos-nos-grandes-clubes-do-nordeste-de-300-a-700/";
const fla = "https://www.flaestatistica.com.br/jogadores";
const flu = "https://pt.wikipedia.org/wiki/Fluminense_Football_Club";
const bota = "https://pt.wikipedia.org/wiki/Botafogo_de_Futebol_e_Regatas";
const vasco = "https://pt.wikipedia.org/wiki/Roberto_Dinamite#Recordes";
const santos = "https://en.wikipedia.org/wiki/List_of_Santos_FC_players";
const spfc = "https://pt.wikipedia.org/wiki/São_Paulo_Futebol_Clube";
const corinthians = "https://pt.wikipedia.org/wiki/Sport_Club_Corinthians_Paulista";
const gremio = "https://pt.wikipedia.org/wiki/Grêmio_Foot-Ball_Porto_Alegrense";
const cruzeiro = "https://pt.wikipedia.org/wiki/Cruzeiro_Esporte_Clube";

// FootSimu IDs identify the actual club across divisions, loans and returns.
// Historical totals use each source's match coverage (some include friendlies).
export const clubBook: Readonly<Record<number, TeamBook>> = {
  ...additionalClubRecords,
  83: { goals: mark("Lionel Messi", 672, barcelona), apps: mark("Lionel Messi", 778, barcelona) },
  86: {
    // Use the 450 competition tally. Madrid credits an additional deflected free kick.
    goals: mark("Cristiano Ronaldo", 450, "https://www.bbc.com/sport/football/44785173"),
    apps: mark("Raúl González", 741, "https://www.realmadrid.com/en-US/the-club/history/football-legends/raul-gonzalez-blanco"),
  },
  132: {
    // Bayern revised the 566 in its older Hall of Fame entry to 568 in 611 games.
    goals: mark("Gerd Müller", 568, "https://fcbayern.com/de/news/2023/09/auf-esplanade-der-allianz-arena-statue-fuer-fc-bayern-ikone-gerd-mueller"),
    apps: mark("Thomas Müller", 756, "https://www.whitecapsfc.com/players/thomas-muller/"),
  },
  124: {
    goals: mark("Alfred Preißler", 177, "https://en.wikipedia.org/wiki/List_of_Borussia_Dortmund_records_and_statistics#Player_records"),
    apps: mark("Michael Zorc", 572, "https://www.bvb.de/de/de/aktuelles/news/news.html/News/Uebersicht/Michael-Zorc-44-Jahre-in-17-Bildern.html"),
  },
  360: { goals: mark("Wayne Rooney", 253, united), apps: mark("Ryan Giggs", 963, united) },
  363: {
    goals: mark("Frank Lampard", 211, "https://www.chelseafc.com/en/frank-lampard"),
    apps: mark("Ron Harris", 795, "https://www.chelseafc.com/en/ron-harris"),
  },
  364: { goals: mark("Ian Rush", 346, liverpool), apps: mark("Ian Callaghan", 857, liverpool) },
  382: { goals: mark("Sergio Agüero", 260, city), apps: mark("Alan Oakes", 680, city) },
  359: { goals: mark("Thierry Henry", 228, arsenal), apps: mark("David O’Leary", 722, arsenal) },
  367: {
    goals: mark("Harry Kane", 280, "https://www.tottenhamhotspur.com/the-club/history/legends/harry-kane/"),
    apps: mark("Steve Perryman", 854, "https://www.tottenhamhotspur.com/the-club/history/legends/steve-perryman/"),
  },
  110: {
    goals: mark("Giuseppe Meazza", 284, "https://www.inter.it/en/club/hall-of-fame/giuseppe-meazza"),
    apps: mark("Javier Zanetti", 858, "https://www.inter.it/en/club/hall-of-fame/javier-zanetti"),
  },
  103: {
    goals: mark("Gunnar Nordahl", 221, "https://www.acmilan.com/en/club/legends/players/nordahl"),
    apps: mark("Paolo Maldini", 902, "https://www.acmilan.com/en/club/legends/players/paolo-maldini"),
  },
  104: { goals: mark("Francesco Totti", 307, roma), apps: mark("Francesco Totti", 786, roma) },
  111: { goals: mark("Alessandro Del Piero", 290, juve), apps: mark("Alessandro Del Piero", 705, juve) },
  7635: {
    goals: mark("Traçaia", 202, "https://mantosdofutebol.com.br/2013/09/top-5-artilheiros-sport/"),
    apps: mark("Magrão", 732, nordeste),
  },
  2029: {
    goals: mark("Heitor", 324, "https://www.palmeiras.com.br/craques/heitor/"),
    apps: mark("Ademir da Guia", 902, "https://www.palmeiras.com.br/craques/ademir-da-guia/"),
  },
  2026: { goals: mark("Serginho Chulapa", 242, spfc), apps: mark("Rogério Ceni", 1237, spfc) },
  874: { goals: mark("Cláudio", 305, corinthians), apps: mark("Wladimir", 806, corinthians) },
  6273: { goals: mark("Alcindo", 230, gremio), apps: mark("Tarciso", 721, gremio) },
  2022: { goals: mark("Tostão", 245, cruzeiro), apps: mark("Fábio", 976, cruzeiro) },
  3454: { goals: mark("Roberto Dinamite", 708, vasco), apps: mark("Roberto Dinamite", 1110, vasco) },
  819: { goals: mark("Zico", 508, fla), apps: mark("Júnior", 874, fla) },
  3445: { goals: mark("Waldo", 319, flu), apps: mark("Castilho", 697, flu) },
  6086: { goals: mark("Quarentinha", 313, bota), apps: mark("Nilton Santos", 721, bota) },
  2674: { goals: mark("Pelé", 1091, santos), apps: mark("Pelé", 1116, santos) },
  7632: {
    goals: mark("Reinaldo", 255, "https://atletico.com.br/idolos/reinaldo/"),
    apps: mark("João Leite", 684, "https://atletico.com.br/idolos/joao-leite/"),
  },
  9967: { goals: mark("Carlito", 233, "https://pt.wikipedia.org/wiki/Esporte_Clube_Bahia"), apps: mark("Baiaco", 634, nordeste) },
  3456: { goals: mark("Duílio Dias", 254, coritiba), apps: mark("Jairo", 410, coritiba) },
  20039: { goals: mark("Tará", 207, nordesteGoals), apps: mark("Givanildo Oliveira", 599, nordeste) },
  9969: { goals: mark("Gildo", 262, nordesteGoals), apps: mark("Edmar", 589, nordeste) },
  6272: { goals: mark("Geraldino Saravá", 154, nordesteGoals), apps: mark("Dude", 402, nordeste) },
  7633: { goals: mark("Bita", 223, nordesteGoals), apps: mark("Kuki", 387, nordeste) },
  3457: { goals: mark("Juvenal", 150, nordesteGoals), apps: mark("Flávio Tajanura", 323, nordeste) },
};

const international = (holder: string, value: number, file: string) =>
  mark(holder, value, `https://www.rsssf.org/miscellaneous/${file}.html`);

// RSSSF senior internationals. Where a holder was still active, use the
// cumulative line of the last match through 31 December 2025.
export const nationBook: Readonly<Record<string, Required<TeamBook>>> = {
  Brazil: { apps: international("Cafu", 142, "braz-recintlp"), goals: international("Neymar", 79, "neymar-intlg") },
  Argentina: { apps: international("Lionel Messi", 196, "messi-intlg"), goals: international("Lionel Messi", 115, "messi-intlg") },
  England: { apps: international("Peter Shilton", 125, "eng-recintlp"), goals: international("Harry Kane", 78, "kane-intlg") },
  France: { apps: international("Hugo Lloris", 145, "fran-recintlp"), goals: international("Olivier Giroud", 57, "fran-recintlp") },
  Spain: { apps: international("Sergio Ramos", 180, "span-recintlp"), goals: international("David Villa", 59, "span-recintlp") },
  Germany: { apps: international("Lothar Matthäus", 150, "duit-recintlp"), goals: international("Miroslav Klose", 71, "duit-recintlp") },
  Portugal: { apps: international("Cristiano Ronaldo", 226, "cronaldo-intlg"), goals: international("Cristiano Ronaldo", 143, "cronaldo-intlg") },
  Italy: { apps: international("Gianluigi Buffon", 176, "ital-recintlp"), goals: international("Gigi Riva", 35, "ital-recintlp") },
  Netherlands: { apps: international("Wesley Sneijder", 134, "ned-recintlp"), goals: international("Memphis Depay", 55, "memphis-intl") },
  Belgium: { apps: international("Jan Vertonghen", 157, "belg-recintlp"), goals: international("Romelu Lukaku", 89, "rlukaku-intlg") },
  Uruguay: { apps: international("Diego Godín", 161, "uru-recintlp"), goals: international("Luis Suárez", 69, "bijtertje-intlg") },
  Colombia: { apps: international("David Ospina", 129, "col-recintlp"), goals: international("Radamel Falcao", 36, "col-recintlp") },
  Switzerland: { apps: international("Granit Xhaka", 143, "ch-xhaka-intl"), goals: international("Alexander Frei", 42, "zwit-recintlp") },
  Denmark: { apps: international("Christian Eriksen", 147, "dk-ceriksen-intlg"), goals: international("Poul Nielsen / Jon Dahl Tomasson", 52, "den-recintlp") },
  Japan: { apps: international("Yasuhito Endō", 152, "jap-recintlp"), goals: international("Kunishige Kamamoto", 75, "jap-recintlp") },
  Turkey: { apps: international("Rüştü Reçber", 120, "tur-recintlp"), goals: international("Hakan Şükür", 51, "tur-recintlp") },
  Austria: { apps: international("Marko Arnautović", 130, "arnautovic-intl"), goals: international("Marko Arnautović", 47, "arnautovic-intl") },
  Ecuador: { apps: international("Iván Hurtado", 168, "ecua-recintlp"), goals: international("Enner Valencia", 48, "ecua-valencia2-intlg") },
  Mexico: { apps: international("Andrés Guardado", 182, "mex-recintlp"), goals: international("Javier Hernández", 52, "mex-recintlp") },
  USA: { apps: international("Cobi Jones", 164, "usa-recintlp"), goals: international("Clint Dempsey / Landon Donovan", 57, "usa-recintlp") },
  Poland: { apps: international("Robert Lewandowski", 163, "lewandowski-intlg"), goals: international("Robert Lewandowski", 88, "lewandowski-intlg") },
  Czechia: { apps: international("Petr Čech", 124, "tsje-recintlp"), goals: international("Jan Koller", 55, "tsje-recintlp") },
  Scotland: { apps: international("Kenny Dalglish", 102, "scot-recintlp"), goals: international("Kenny Dalglish / Denis Law", 30, "scot-recintlp") },
  Chile: { apps: international("Alexis Sánchez", 168, "aasanchez-intlg"), goals: international("Alexis Sánchez", 52, "aasanchez-intlg") },
  Paraguay: { apps: international("Paulo da Silva", 148, "para-recintlp"), goals: international("Roque Santa Cruz", 32, "para-recintlp") },
  Greece: { apps: international("Giorgos Karagounis", 139, "grk-recintlp"), goals: international("Nikos Anastopoulos", 29, "grk-recintlp") },
  Hungary: { apps: international("Balázs Dzsudzsák", 109, "hong-recintlp"), goals: international("Ferenc Puskás", 84, "hong-recintlp") },
  Canada: { apps: international("Atiba Hutchinson", 105, "can-recintlp"), goals: international("Jonathan David", 37, "can-jdavid-intlg") },
  Peru: { apps: international("Luis Advíncula", 130, "peru-advincula-intl"), goals: international("Paolo Guerrero", 41, "peru-guerrero-intl") },
  "Saudi Arabia": { apps: international("Mohamed Al-Deayea", 173, "sau-recintlp"), goals: international("Majed Abdullah", 72, "sau-recintlp") },
  Bolivia: { apps: international("Marcelo Moreno Martins", 107, "bol-recintlp"), goals: international("Marcelo Moreno Martins", 31, "bol-recintlp") },
  Luxembourg: { apps: international("Laurent Jans", 120, "lux-jans-intl"), goals: international("Gerson Rodrigues", 23, "lux-recintlp") },
  Morocco: { apps: international("Noureddine Naybet", 115, "maro-recintlp"), goals: international("Ahmed Faras", 36, "maro-recintlp") },
  Nigeria: { apps: international("Ahmed Musa", 110, "nig-musa-intlg"), goals: international("Rashidi Yekini", 37, "nig-recintlp") },
  Senegal: { apps: international("Idrissa Gueye", 130, "sene-gueye-intl"), goals: international("Sadio Mané", 53, "mane-intlg") },
  Ghana: { apps: international("André Ayew", 120, "gha-recintlp"), goals: international("Asamoah Gyan", 51, "gha-recintlp") },
  "New Zealand": { apps: international("Ivan Vicelich / Chris Wood", 88, "nz-recintlp"), goals: international("Chris Wood", 45, "nz-wood-intlg") },
};

const uefa = "https://www.uefa.com/uefachampionsleague/news/0250-0c510b78cad4-aad7eb1c3ecb-1000--uefa-champions-league-statistics-handbook/";
const libertadores = "https://www.rsssf.org/sacups/copalibtops.html";

// World Cup finals through 2022. UEFA's Champions League era, group/league
// stage onwards. Libertadores totals follow the competition's complete history.
export const cupBook: Readonly<Record<string, TeamBook & { season: Benchmark }>> = {
  world: {
    goals: mark("Miroslav Klose", 16, "https://www.rsssf.org/miscellaneous/klose-intlg.html"),
    apps: mark("Lionel Messi", 26, "https://www.rsssf.org/miscellaneous/messi-intlg.html"),
    season: mark("Just Fontaine", 13, "https://www.guinnessworldrecords.com/world-records/most-goals-in-a-single-football-(soccer)-fifa-world-cup"),
  },
  "Champions League": {
    goals: mark("Cristiano Ronaldo", 140, uefa),
    apps: mark("Cristiano Ronaldo", 183, uefa),
    season: mark("Cristiano Ronaldo", 17, uefa),
  },
  Libertadores: {
    goals: mark("Alberto Spencer", 54, libertadores),
    apps: mark("Éver Hugo Almeida", 113, "https://www.fluminense.com.br/noticia/fabio-se-tornara-o-primeiro-brasileiro-a-completar-100-jogos-de-libertadores-privilegio"),
    season: mark("Daniel Onega", 17, libertadores),
  },
};

export const ballon = mark("Lionel Messi", 8, "https://ballondor.com/winners");

// Season goals, never all-competition goals. Identify the period for shorter
// historical tables or changes of format instead of implying complete coverage.
function league(holder: string, goals: number, season: string, source: string, coverage?: string): Benchmark {
  return { ...mark(holder, goals, source), season, coverage };
}
export const leagueBook: Readonly<Record<string, Benchmark>> = {
  PL: league("Erling Haaland", 36, "2022/23", "https://www.premierleague.com/en/stats/records", "1992/93–2024/25"),
  ELC: league("Aleksandar Mitrović", 43, "2021/22", "https://www.rsssf.org/tablese/engtops.html", "2004/05–2024/25"),
  EL1: league("Ted Harston / Joe Payne", 55, "1936/37", "https://www.rsssf.org/tablese/engtops.html", "1920/21–1938/39, 1946/47–2006/07"),
  EL2: league("Terry Bly", 52, "1960/61", "https://www.rsssf.org/tablese/engtops.html", "1958/59–2006/07"),
  SD: league("Ricardo Alós", 46, "1956/57", "https://www.bdfutbol.com/en/c/rankingTempG2.html"),
  FL2: league("Gérard Grizzetti", 55, "1968/69", "https://www.rsssf.org/tablesf/fran2tops.html", "1933/34–1938/39, 1945/46–2007/08"),
  DJL: league("Joop Schuman", 47, "1961/62", "https://historiebetaaldvoetbal.nl/heracles/"),
  COLB: league("Blas Pérez", 29, "2004", "https://www.rsssf.org/tablesc/col2tops.html", "1991–2008"),
  BL2: league("Horst Hrubesch", 41, "1977/78", "https://www.rsssf.org/tablesd/duit2tops.html"),
  SB: league("Vinicio Viani", 35, "1939/40", "https://www.rsssf.org/tablesi/ital2tops.html"),
  BSB: league("Bruno Rangel", 31, "2013", "https://www.rsssfbrasil.com/tablesae/br2tops.htm", "1994–2022"),
  BSC: league("Túlio Maravilha", 27, "2007", "https://www.rsssfbrasil.com/tablesae/br3tops.htm", "1999–2022"),
  PN: league("Raúl Micci", 44, "1947", "https://www.rsssf.org/tablesa/arg2tops.html", "1937–2007/08"),
  PD: league("Lionel Messi", 50, "2011/12", "https://www.rsssf.org/tabless/spantops.html"),
  BL1: league("Robert Lewandowski", 41, "2020/21", "https://www.rsssf.org/tablesd/duittops.html", "1963/64–2024/25"),
  SA: league("Gonzalo Higuaín / Ciro Immobile", 36, "2015/16 / 2019/20", "https://www.rsssf.org/tablesi/italtops.html", "1929/30–2024/25"),
  FL1: league("Josip Skoblar", 44, "1970/71", "https://www.rsssf.org/tablesf/frantops.html"),
  PPL: league("Héctor Yazalde", 46, "1973/74", "https://www.rsssf.org/tablesp/porttops.html"),
  DED: league("Coen Dillen", 43, "1956/57", "https://www.rsssf.org/tablesn/nedtops.html"),
  SPFL: league("Willie MacFadyen", 52, "1931/32", "https://www.rsssf.org/tabless/scottops.html"),
  TSL: league("Tanju Çolak", 39, "1987/88", "https://www.rsssf.org/tablest/turktops.html"),
  BPL: league("Bert De Cleyn", 40, "1945/46", "https://www.rsssf.org/tablesb/belgtops.html", "1945/46–2024/25"),
  GSL: league("Antonis Antoniadis", 39, "1971/72", "https://www.rsssf.org/tablesg/grktops.html", "1959/60–2024/25"),
  ABL: league("Hans Krankl", 41, "1977/78", "https://www.rsssf.org/tableso/oosttops.html", "1920/21–2024/25"),
  BSA: league("Washington", 34, "2004", "https://www.rsssfbrasil.com/tablesae/brtops.htm", "1959–2021"),
  MLS: league("Carlos Vela", 34, "2019", "https://www.mlssoccer.com/news/mls-golden-boot-winners"),
  ARG: league("Arsenio Erico", 47, "1937", "https://www.rsssf.org/tablesa/argtops.html", "1931–2024"),
  CHI: league("Luis Hernán Álvarez", 37, "1963", "https://www.rsssf.org/tablesc/chiletops.html", "1933–2010"),
  COL: league("Pedro Cabillón", 42, "1949", "https://www.rsssf.org/tablesc/coltops.html", "1948–2007"),
  URU: league("Fernando Morena", 36, "1978", "https://www.rsssf.org/tablesu/urutops.html", "1932–2007/08"),
  PAR: league("Flaminio Silva", 34, "1936", "https://www.rsssf.org/tablesp/paratops.html", "1935–2011"),
  MX: league("Roberto Aballay / Isidro Lángara", 40, "1944/45 / 1945/46", "https://www.rsssf.org/tablesm/mextops.html", "1943/44–1995/96"),
  ECU: league("Iván Kaviedes", 43, "1998", "https://www.rsssf.org/tablese/ecuatops.html", "1957–2024"),
  PER: league("Emanuel Herrera", 40, "2018", "https://www.rsssf.org/tablesp/perutops.html"),
  J1: league("Masashi Nakayama", 36, "1998", "https://www.rsssf.org/tablesj/jap98.html"),
  SPL: league("Cristiano Ronaldo", 35, "2023/24", "https://www.spl.com.sa/en/news/how-cristiano-ronaldo-broke-the-rsl-scoring-record"),
};
