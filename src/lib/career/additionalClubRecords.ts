// Source-linked club marks through 2025. See docs/career-historical-records.md
// for the research ledger and the narrower domestic league comparisons.
import type { TeamBook } from "./recordBook.ts";

const archive = "https://github.com/dcaribou/transfermarkt-datasets";

export const additionalClubRecords: Readonly<Record<number, TeamBook>> = {
  // PL
  388: { // Coventry
    goals: { holder: "Clarrie Bourton", value: 182, source: "https://en.wikipedia.org/wiki/List_of_Coventry_City_F.C._records_and_statistics" },
    apps: { holder: "Steve Ogrizovic", value: 601, source: "https://en.wikipedia.org/wiki/List_of_Coventry_City_F.C._records_and_statistics" },
  },
  306: { // Hull
    goals: { holder: "Chris Chilton", value: 222, source: "https://en.wikipedia.org/wiki/Hull_City_A.F.C." },
    apps: { holder: "Andy Davidson", value: 579, source: "https://en.wikipedia.org/wiki/Hull_City_A.F.C." },
  },
  393: { // Nottm Forest
    goals: { holder: "Grenville Morris", value: 217, source: "https://en.wikipedia.org/wiki/List_of_Nottingham_Forest_F.C._records_and_statistics" },
    apps: { holder: "Bob McKinlay", value: 692, source: "https://en.wikipedia.org/wiki/List_of_Nottingham_Forest_F.C._records_and_statistics" },
  },
  357: { // Leeds
    goals: { holder: "Peter Lorimer", value: 238, source: "https://en.wikipedia.org/wiki/List_of_Leeds_United_F.C._records_and_statistics" },
    apps: { holder: "Jack Charlton", value: 773, source: "https://en.wikipedia.org/wiki/List_of_Leeds_United_F.C._records_and_statistics" },
  },
  373: { // Ipswich
    goals: { holder: "Ray Crawford", value: 218, source: "https://en.wikipedia.org/wiki/List_of_Ipswich_Town_F.C._records_and_statistics" },
    apps: { holder: "Mick Mills", value: 741, source: "https://en.wikipedia.org/wiki/Ipswich_Town_F.C." },
  },
  366: { // Sunderland
    goals: { holder: "Bobby Gurney", value: 228, source: "https://en.wikipedia.org/wiki/List_of_Sunderland_A.F.C._records_and_statistics" },
    apps: { holder: "Jimmy Montgomery", value: 627, source: "https://en.wikipedia.org/wiki/List_of_Sunderland_A.F.C._records_and_statistics" },
  },
  368: { // Everton
    goals: { holder: "Dixie Dean", value: 383, source: "https://en.wikipedia.org/wiki/List_of_Everton_F.C._records_and_statistics" },
    apps: { holder: "Neville Southall", value: 751, source: "https://en.wikipedia.org/wiki/List_of_Everton_F.C._records_and_statistics" },
  },
  384: { // Crystal Palace
    goals: { holder: "Peter Simpson", value: 165, source: "https://en.wikipedia.org/wiki/List_of_Crystal_Palace_F.C._records_and_statistics" },
    apps: { holder: "Jim Cannon", value: 660, source: "https://en.wikipedia.org/wiki/List_of_Crystal_Palace_F.C._records_and_statistics" },
  },
  337: { // Brentford
    goals: { holder: "Jim Towers", value: 163, source: "https://en.wikipedia.org/wiki/List_of_Brentford_F.C._records_and_statistics" },
    apps: { holder: "Ken Coote", value: 559, source: "https://en.wikipedia.org/wiki/List_of_Brentford_F.C._records_and_statistics" },
  },
  331: { // Brighton
    goals: { holder: "Danny Welbeck", value: 33, source: archive, leagueOnly: "PL", coverage: "2012/13–2024/25" },
    apps: { holder: "Lewis Dunk", value: 266, source: archive, leagueOnly: "PL", coverage: "2012/13–2024/25" },
  },
  362: { // Aston Villa
    goals: { holder: "Billy Walker", value: 244, source: "https://en.wikipedia.org/wiki/List_of_Aston_Villa_F.C._records_and_statistics" },
  },
  349: { // Bournemouth
    goals: { holder: "Ron Eyre", value: 229, source: "https://en.wikipedia.org/wiki/List_of_AFC_Bournemouth_records_and_statistics" },
    apps: { holder: "Steve Fletcher", value: 726, source: "https://en.wikipedia.org/wiki/List_of_AFC_Bournemouth_records_and_statistics" },
  },
  361: { // Newcastle
    goals: { holder: "Alan Shearer", value: 206, source: "https://en.wikipedia.org/wiki/List_of_Newcastle_United_F.C._records_and_statistics" },
    apps: { holder: "Jimmy Lawrence", value: 496, source: "https://en.wikipedia.org/wiki/List_of_Newcastle_United_F.C._records_and_statistics" },
  },
  370: { // Fulham
    goals: { holder: "Gordon Davies", value: 178, source: "https://en.wikipedia.org/wiki/List_of_Fulham_F.C._records_and_statistics" },
  },
  // ELC
  380: { // Wolves
    goals: { holder: "Steve Bull", value: 306, source: "https://en.wikipedia.org/wiki/List_of_Wolverhampton_Wanderers_F.C._records_and_statistics" },
    apps: { holder: "Derek Parkin", value: 609, source: "https://en.wikipedia.org/wiki/List_of_Wolverhampton_Wanderers_F.C._records_and_statistics" },
  },
  365: { // Blackburn
    goals: { holder: "Simon Garner", value: 194, source: "https://en.wikipedia.org/wiki/Blackburn_Rovers_F.C." },
  },
  358: { // Bolton
    goals: { holder: "Nat Lofthouse", value: 285, source: "https://en.wikipedia.org/wiki/List_of_Bolton_Wanderers_F.C._records_and_statistics" },
    apps: { holder: "Eddie Hopkinson", value: 578, source: "https://en.wikipedia.org/wiki/List_of_Bolton_Wanderers_F.C._records_and_statistics" },
  },
  394: { // Preston
    goals: { holder: "Tom Finney", value: 210, source: "https://en.wikipedia.org/wiki/Preston_North_End_F.C." },
    apps: { holder: "Alan Kelly Sr.", value: 511, source: "https://en.wikipedia.org/wiki/Preston_North_End_F.C." },
  },
  336: { // Stoke
    goals: { holder: "John Ritchie", value: 176, source: "https://en.wikipedia.org/wiki/List_of_Stoke_City_F.C._records_and_statistics" },
    apps: { holder: "Eric Skeels", value: 592, source: "https://en.wikipedia.org/wiki/Stoke_City_F.C." },
  },
  318: { // Swansea
    goals: { holder: "Ivor Allchurch", value: 166, source: "https://en.wikipedia.org/wiki/List_of_Swansea_City_A.F.C._records_and_statistics" },
    apps: { holder: "Wilfred Milne", value: 586, source: "https://en.wikipedia.org/wiki/List_of_Swansea_City_A.F.C._records_and_statistics" },
  },
  385: { // Portsmouth
    goals: { holder: "Peter Harris", value: 208, source: "https://en.wikipedia.org/wiki/Portsmouth_F.C." },
    apps: { holder: "Jimmy Dickinson", value: 845, source: "https://en.wikipedia.org/wiki/Portsmouth_F.C." },
  },
  334: { // QPR
    goals: { holder: "George Goddard", value: 186, source: "https://en.wikipedia.org/wiki/Queens_Park_Rangers_F.C." },
  },
  381: { // Norwich City
    goals: { holder: "Johnny Gavin", value: 122, source: "https://en.wikipedia.org/wiki/List_of_Norwich_City_F.C._records_and_statistics" },
    apps: { holder: "Kevin Keelan", value: 673, source: "https://en.wikipedia.org/wiki/List_of_Norwich_City_F.C._records_and_statistics" },
  },
  383: { // West Brom
    goals: { holder: "Tony Brown", value: 279, source: "https://en.wikipedia.org/wiki/List_of_West_Bromwich_Albion_F.C._records_and_statistics" },
    apps: { holder: "Tony Brown", value: 720, source: "https://en.wikipedia.org/wiki/List_of_West_Bromwich_Albion_F.C._records_and_statistics" },
  },
  369: { // Middlesbrough
    goals: { holder: "George Camsell", value: 345, source: "https://en.wikipedia.org/wiki/List_of_Middlesbrough_F.C._records_and_statistics" },
    apps: { holder: "Tim Williamson", value: 602, source: "https://en.wikipedia.org/wiki/List_of_Middlesbrough_F.C._records_and_statistics" },
  },
  372: { // Charlton
    goals: { holder: "Derek Hales", value: 168, source: "https://en.wikipedia.org/wiki/Charlton_Athletic_F.C." },
    apps: { holder: "Sam Bartram", value: 623, source: "https://en.wikipedia.org/wiki/Charlton_Athletic_F.C." },
  },
  374: { // Derby
    goals: { holder: "Steve Bloomer", value: 332, source: "https://en.wikipedia.org/wiki/List_of_Derby_County_F.C._records_and_statistics" },
    apps: { holder: "Kevin Hector", value: 589, source: "https://en.wikipedia.org/wiki/Derby_County_F.C." },
  },
  333: { // Bristol City
    goals: { holder: "John Atyeo", value: 351, source: "https://en.wikipedia.org/wiki/Bristol_City_F.C." },
    apps: { holder: "Louis Carey", value: 646, source: "https://en.wikipedia.org/wiki/Bristol_City_F.C." },
  },
  391: { // Millwall
    goals: { holder: "Neil Harris", value: 138, source: "https://en.wikipedia.org/wiki/List_of_Millwall_F.C._records_and_statistics" },
    apps: { holder: "Barry Kitchener", value: 596, source: "https://en.wikipedia.org/wiki/List_of_Millwall_F.C._records_and_statistics" },
  },
  398: { // Sheffield Utd
    goals: { holder: "Harry Johnson", value: 201, source: "https://en.wikipedia.org/wiki/List_of_Sheffield_United_F.C._records_and_statistics", leagueOnly: "all" },
  },
  392: { // Birmingham
    goals: { holder: "Joe Bradford", value: 267, source: "https://en.wikipedia.org/wiki/List_of_Birmingham_City_F.C._records_and_statistics" },
    apps: { holder: "Gil Merrick", value: 551, source: "https://en.wikipedia.org/wiki/List_of_Birmingham_City_F.C._records_and_statistics" },
  },
  395: { // Watford
    goals: { holder: "Luther Blissett", value: 186, source: "https://en.wikipedia.org/wiki/List_of_Watford_F.C._records_and_statistics" },
    apps: { holder: "Luther Blissett", value: 503, source: "https://en.wikipedia.org/wiki/List_of_Watford_F.C._records_and_statistics" },
  },
  376: { // Southampton
    goals: { holder: "Mick Channon", value: 228, source: "https://en.wikipedia.org/wiki/Southampton_F.C." },
    apps: { holder: "Terry Paine", value: 815, source: "https://en.wikipedia.org/wiki/Southampton_F.C." },
  },
  379: { // Burnley
    goals: { holder: "George Beel", value: 188, source: "https://en.wikipedia.org/wiki/List_of_Burnley_F.C._records_and_statistics" },
    apps: { holder: "Jerry Dawson", value: 569, source: "https://en.wikipedia.org/wiki/List_of_Burnley_F.C._records_and_statistics" },
  },
  371: { // West Ham
    goals: { holder: "Vic Watson", value: 326, source: "https://en.wikipedia.org/wiki/List_of_West_Ham_United_F.C._records_and_statistics" },
    apps: { holder: "Billy Bonds", value: 799, source: "https://en.wikipedia.org/wiki/West_Ham_United_F.C." },
  },
  347: { // Cardiff
    goals: { holder: "Len Davies", value: 179, source: "https://en.wikipedia.org/wiki/List_of_Cardiff_City_F.C._records_and_statistics" },
    apps: { holder: "Billy Hardy", value: 590, source: "https://en.wikipedia.org/wiki/List_of_Cardiff_City_F.C._records_and_statistics" },
  },
  352: { // Wrexham
    apps: { holder: "Arfon Griffiths", value: 713, source: "https://en.wikipedia.org/wiki/Wrexham_A.F.C." },
  },
  // EL1
  338: { // Reading
    goals: { holder: "Trevor Senior", value: 191, source: "https://en.wikipedia.org/wiki/List_of_Reading_F.C._records_and_statistics" },
    apps: { holder: "Martin Hicks", value: 603, source: "https://en.wikipedia.org/wiki/List_of_Reading_F.C._records_and_statistics" },
  },
  301: { // Luton
    goals: { holder: "Gordon Turner", value: 276, source: "https://en.wikipedia.org/wiki/List_of_Luton_Town_F.C._records_and_statistics" },
    apps: { holder: "Bob Morton", value: 562, source: "https://en.wikipedia.org/wiki/List_of_Luton_Town_F.C._records_and_statistics" },
  },
  311: { // Oxford Utd
    goals: { holder: "Graham Atkinson", value: 107, source: "https://en.wikipedia.org/wiki/List_of_Oxford_United_F.C._records_and_statistics" },
    apps: { holder: "Ron Atkinson", value: 560, source: "https://en.wikipedia.org/wiki/List_of_Oxford_United_F.C._records_and_statistics" },
  },
  340: { // Notts County
    goals: { holder: "Les Bradd", value: 137, source: "https://en.wikipedia.org/wiki/List_of_Notts_County_F.C._records_and_statistics" },
    apps: { holder: "Albert Iremonger", value: 601, source: "https://en.wikipedia.org/wiki/List_of_Notts_County_F.C._records_and_statistics" },
  },
  375: { // Leicester
    goals: { holder: "Arthur Chandler", value: 273, source: "https://en.wikipedia.org/wiki/List_of_Leicester_City_F.C._records_and_statistics" },
    apps: { holder: "Graham Cross", value: 600, source: "https://en.wikipedia.org/wiki/List_of_Leicester_City_F.C._records_and_statistics" },
  },
  307: { // Plymouth
    apps: { holder: "Kevin Hodges", value: 620, source: "https://en.wikipedia.org/wiki/List_of_Plymouth_Argyle_F.C._records_and_statistics" },
  },
  400: { // Stockport
    apps: { holder: "Andy Thorpe", value: 555, source: "https://en.wikipedia.org/wiki/Stockport_County_F.C." },
  },
  304: { // Mansfield
    goals: { holder: "Harry Johnson", value: 114, source: "https://en.wikipedia.org/wiki/Mansfield_Town_F.C." },
  },
  279: { // Doncaster
    goals: { holder: "Tom Keetley", value: 186, source: "https://en.wikipedia.org/wiki/List_of_Doncaster_Rovers_F.C._records_and_statistics" },
  },
  309: { // Leyton Orient
    goals: { holder: "Tommy Johnston", value: 121, source: "https://en.wikipedia.org/wiki/Leyton_Orient_F.C." },
  },
  335: { // Huddersfield
    goals: { holder: "George Brown", value: 159, source: "https://en.wikipedia.org/wiki/List_of_Huddersfield_Town_A.F.C._records_and_statistics" },
    apps: { holder: "Billy Smith", value: 574, source: "https://en.wikipedia.org/wiki/List_of_Huddersfield_Town_A.F.C._records_and_statistics" },
  },
  351: { // Cambridge
    apps: { holder: "Steve Spriggs", value: 416, source: "https://en.wikipedia.org/wiki/Cambridge_United_F.C.", leagueOnly: "all" },
  },
  350: { // Wigan
    goals: { holder: "Andy Liddell", value: 70, source: "https://en.wikipedia.org/wiki/List_of_Wigan_Athletic_F.C._records_and_statistics", leagueOnly: "all" },
    apps: { holder: "Kevin Langley", value: 317, source: "https://en.wikipedia.org/wiki/List_of_Wigan_Athletic_F.C._records_and_statistics", leagueOnly: "all" },
  },
  2567: { // Burton Albion
    apps: { holder: "Darren Stride", value: 646, source: "https://en.wikipedia.org/wiki/List_of_Burton_Albion_F.C._records_and_statistics" },
  },
  387: { // Bradford
    goals: { holder: "Bobby Campbell", value: 143, source: "https://en.wikipedia.org/wiki/List_of_Bradford_City_A.F.C._records_and_statistics" },
    apps: { holder: "Ces Podd", value: 574, source: "https://en.wikipedia.org/wiki/List_of_Bradford_City_A.F.C._records_and_statistics" },
  },
  342: { // Peterborough
    goals: { holder: "Jim Hall", value: 122, source: "https://en.wikipedia.org/wiki/Peterborough_United_F.C." },
  },
  346: { // Blackpool
    goals: { holder: "Jimmy Hampson", value: 252, source: "https://en.wikipedia.org/wiki/List_of_Blackpool_F.C._records_and_statistics" },
    apps: { holder: "Jimmy Armfield", value: 627, source: "https://en.wikipedia.org/wiki/Blackpool_F.C." },
  },
  397: { // Barnsley
    goals: { holder: "Ernie Hine", value: 131, source: "https://en.wikipedia.org/wiki/Barnsley_F.C." },
    apps: { holder: "Barry Murphy", value: 569, source: "https://en.wikipedia.org/wiki/Barnsley_F.C." },
  },
  // EL2
  332: { // Oldham
    goals: { holder: "Roger Palmer", value: 156, source: "https://en.wikipedia.org/wiki/List_of_Oldham_Athletic_A.F.C._records_and_statistics" },
    apps: { holder: "Ian Wood", value: 525, source: "https://en.wikipedia.org/wiki/List_of_Oldham_Athletic_A.F.C._records_and_statistics", leagueOnly: "all" },
  },
  348: { // Port Vale
    goals: { holder: "Wilf Kirkham", value: 164, source: "https://en.wikipedia.org/wiki/List_of_Port_Vale_F.C._records_and_statistics" },
    apps: { holder: "Roy Sproson", value: 842, source: "https://en.wikipedia.org/wiki/List_of_Port_Vale_F.C._records_and_statistics" },
  },
  315: { // York City
    goals: { holder: "Norman Wilkinson", value: 143, source: "https://en.wikipedia.org/wiki/List_of_York_City_F.C._records_and_statistics" },
    apps: { holder: "Barry Jackson", value: 539, source: "https://en.wikipedia.org/wiki/York_City_F.C." },
  },
  308: { // Bristol Rovers
    goals: { holder: "Geoff Bradford", value: 242, source: "https://en.wikipedia.org/wiki/Bristol_Rovers_F.C." },
    apps: { holder: "Stuart Taylor", value: 546, source: "https://en.wikipedia.org/wiki/Bristol_Rovers_F.C." },
  },
  345: { // Tranmere
    goals: { holder: "Ian Muir", value: 180, source: "https://en.wikipedia.org/wiki/Tranmere_Rovers_F.C." },
    apps: { holder: "Ray Mathias", value: 637, source: "https://en.wikipedia.org/wiki/Tranmere_Rovers_F.C." },
  },
  302: { // Shrewsbury
    goals: { holder: "Arthur Rowley", value: 152, source: "https://en.wikipedia.org/wiki/Shrewsbury_Town_F.C.", leagueOnly: "all" },
    apps: { holder: "Mickey Brown", value: 418, source: "https://en.wikipedia.org/wiki/Shrewsbury_Town_F.C.", leagueOnly: "all" },
  },
  353: { // Northampton
    goals: { holder: "Jack English", value: 143, source: "https://en.wikipedia.org/wiki/List_of_Northampton_Town_F.C._records_and_statistics" },
    apps: { holder: "Tommy Fowler", value: 552, source: "https://en.wikipedia.org/wiki/List_of_Northampton_Town_F.C._records_and_statistics" },
  },
  341: { // Swindon
    goals: { holder: "Harry Morris", value: 229, source: "https://en.wikipedia.org/wiki/List_of_Swindon_Town_F.C._records_and_statistics" },
    apps: { holder: "John Trollope", value: 889, source: "https://en.wikipedia.org/wiki/List_of_Swindon_Town_F.C._records_and_statistics" },
  },
  386: { // Grimsby
    goals: { holder: "Pat Glover", value: 180, source: "https://en.wikipedia.org/wiki/List_of_Grimsby_Town_F.C._records_and_statistics" },
    apps: { holder: "John McDermott", value: 754, source: "https://en.wikipedia.org/wiki/List_of_Grimsby_Town_F.C._records_and_statistics" },
  },
  324: { // Exeter
    apps: { holder: "Arnold Mitchell", value: 495, source: "https://en.wikipedia.org/wiki/Exeter_City_F.C." },
  },
  339: { // Colchester
    goals: { holder: "Tony Adcock", value: 149, source: "https://en.wikipedia.org/wiki/List_of_Colchester_United_F.C._records_and_statistics" },
    apps: { holder: "Micky Cook", value: 613, source: "https://en.wikipedia.org/wiki/List_of_Colchester_United_F.C._records_and_statistics" },
  },
  // PD
  96: { // Alavés
    goals: { holder: "Julio Remacha", value: 59, source: "https://es.wikipedia.org/wiki/Deportivo_Alavés" },
    apps: { holder: "Martín Astudillo", value: 346, source: "https://es.wikipedia.org/wiki/Deportivo_Alavés" },
  },
  2922: { // Getafe
    goals: { holder: "Antonio Rivera", value: 81, source: "https://es.wikipedia.org/wiki/Getafe_Club_de_Fútbol" },
    apps: { holder: "José Alfonso", value: 463, source: "https://es.wikipedia.org/wiki/Getafe_Club_de_Fútbol" },
  },
  243: { // Sevilla
    goals: { holder: "Guillermo Campanal", value: 267, source: "https://es.wikipedia.org/wiki/Sevilla_Fútbol_Club" },
    apps: { holder: "Jesús Navas", value: 705, source: "https://en.wikipedia.org/wiki/Sevilla_FC" },
  },
  101: { // Rayo
    goals: { holder: "Potele / Míchel", value: 67, source: "https://es.wikipedia.org/wiki/Rayo_Vallecano_de_Madrid" },
    apps: { holder: "Jesús Diego Cota", value: 458, source: "https://es.wikipedia.org/wiki/Rayo_Vallecano_de_Madrid" },
  },
  87: { // Racing
    goals: { holder: "Óscar Rodríguez", value: 236, source: "https://es.wikipedia.org/wiki/Real_Racing_Club_de_Santander" },
    apps: { holder: "José Ceballos", value: 460, source: "https://es.wikipedia.org/wiki/Real_Racing_Club_de_Santander" },
  },
  102: { // Villarreal
    apps: { holder: "Manu Trigueros", value: 477, source: "https://es.wikipedia.org/wiki/Villarreal_Club_de_Fútbol" },
  },
  88: { // Espanyol
    goals: { holder: "Rafael Marañón", value: 142, source: "https://es.wikipedia.org/wiki/Real_Club_Deportivo_Espanyol" },
    apps: { holder: "Raúl Tamudo", value: 389, source: "https://es.wikipedia.org/wiki/Real_Club_Deportivo_Espanyol" },
  },
  1538: { // Levante
    goals: { holder: "José Luis Morales", value: 62, source: archive, leagueOnly: "PD", coverage: "2012/13–2024/25" },
    apps: { holder: "José Luis Morales", value: 254, source: archive, leagueOnly: "PD", coverage: "2012/13–2024/25" },
  },
  90: { // Deportivo
    goals: { holder: "Lucas Pérez", value: 32, source: archive, leagueOnly: "PD", coverage: "2012/13–2024/25" },
    apps: { holder: "Juanfran Moreno", value: 137, source: archive, leagueOnly: "PD", coverage: "2012/13–2024/25" },
  },
  3751: { // Elche
    goals: { holder: "Lucas Boyé", value: 21, source: archive, leagueOnly: "PD", coverage: "2012/13–2024/25" },
    apps: { holder: "Fidel", value: 125, source: archive, leagueOnly: "PD", coverage: "2012/13–2024/25" },
  },
  1068: { // Atlético
    goals: { holder: "Antoine Griezmann", value: 198, source: "https://en.wikipedia.org/wiki/Antoine_Griezmann#Career_statistics", coverage: "≤ 2024/25" },
    apps: { holder: "Koke", value: 684, source: "https://en.wikipedia.org/wiki/Koke_(footballer,_born_1992)#Career_statistics", coverage: "≤ 2024/25" },
  },
  99: { // Málaga
    goals: { holder: "Roque Santa Cruz", value: 19, source: archive, leagueOnly: "PD", coverage: "2012/13–2024/25" },
    apps: { holder: "Ignacio Camacho", value: 149, source: archive, leagueOnly: "PD", coverage: "2012/13–2024/25" },
  },
  244: { // Betis
    goals: { holder: "Rubén Castro", value: 147, source: "https://es.wikipedia.org/wiki/Real_Betis_Balompié" },
    apps: { holder: "Joaquín Sánchez", value: 528, source: "https://es.wikipedia.org/wiki/Real_Betis_Balompié" },
  },
  89: { // Real Sociedad
    goals: { holder: "Jesús María Satrústegui", value: 167, source: "https://es.wikipedia.org/wiki/Real_Sociedad_de_Fútbol" },
    apps: { holder: "Alberto Górriz", value: 599, source: "https://es.wikipedia.org/wiki/Real_Sociedad_de_Fútbol" },
  },
  93: { // Athletic
    goals: { holder: "Telmo Zarra", value: 335, source: "https://es.wikipedia.org/wiki/Athletic_Club" },
    apps: { holder: "José Ángel Iribar", value: 614, source: "https://es.wikipedia.org/wiki/Athletic_Club" },
  },
  94: { // Valencia
    goals: { holder: "Mundo", value: 238, source: "https://en.wikipedia.org/wiki/List_of_Valencia_CF_records_and_statistics" },
    apps: { holder: "Fernando Gómez", value: 553, source: "https://es.wikipedia.org/wiki/Valencia_Club_de_Fútbol" },
  },
  85: { // Celta Vigo
    goals: { holder: "Iago Aspas", value: 164, source: archive, leagueOnly: "PD", coverage: "2012/13–2024/25" },
    apps: { holder: "Iago Aspas", value: 371, source: archive, leagueOnly: "PD", coverage: "2012/13–2024/25" },
  },
  97: { // Osasuna
    goals: { holder: "Julián Vergara", value: 170, source: "https://es.wikipedia.org/wiki/Club_Atlético_Osasuna" },
    apps: { holder: "Patxi Puñal", value: 513, source: "https://es.wikipedia.org/wiki/Club_Atlético_Osasuna" },
  },
  // SD
  92: { // Real Oviedo
    goals: { holder: "Isidro Lángara", value: 257, source: "https://es.wikipedia.org/wiki/Real_Oviedo" },
    apps: { holder: "Berto Martínez", value: 512, source: "https://es.wikipedia.org/wiki/Real_Oviedo" },
  },
  3842: { // Cádiz
    goals: { holder: "Paco Baena", value: 80, source: "https://es.wikipedia.org/wiki/Cádiz_Club_de_Fútbol" },
    apps: { holder: "Raúl López", value: 400, source: "https://es.wikipedia.org/wiki/Cádiz_Club_de_Fútbol" },
  },
  84: { // Mallorca
    goals: { holder: "Vedat Muriqi", value: 34, source: archive, leagueOnly: "PD", coverage: "2012/13–2024/25" },
    apps: { holder: "Dani Rodríguez", value: 181, source: archive, leagueOnly: "PD", coverage: "2012/13–2024/25" },
  },
  95: { // Valladolid
    goals: { holder: "Emilio Morollón", value: 94, source: "https://es.wikipedia.org/wiki/Real_Valladolid_Club_de_Fútbol" },
    apps: { holder: "Alberto Marcos", value: 471, source: "https://es.wikipedia.org/wiki/Real_Valladolid_Club_de_Fútbol" },
  },
  3752: { // Eibar
    goals: { holder: "Kike García", value: 35, source: archive, leagueOnly: "PD", coverage: "2012/13–2024/25" },
    apps: { holder: "Sergi Enrich", value: 187, source: archive, leagueOnly: "PD", coverage: "2012/13–2024/25" },
  },
  8447: { // Córdoba
    goals: { holder: "Manolín Cuesta", value: 93, source: "https://es.wikipedia.org/wiki/Córdoba_Club_de_Fútbol" },
    apps: { holder: "Simonet", value: 316, source: "https://es.wikipedia.org/wiki/Córdoba_Club_de_Fútbol" },
  },
  9812: { // Girona
    goals: { holder: "Cristhian Stuani", value: 69, source: archive, leagueOnly: "PD", coverage: "2012/13–2024/25" },
    apps: { holder: "Cristhian Stuani", value: 160, source: archive, leagueOnly: "PD", coverage: "2012/13–2024/25" },
  },
  17534: { // Leganés
    goals: { holder: "Miguel Ángel", value: 65, source: "https://es.wikipedia.org/wiki/Club_Deportivo_Leganés" },
    apps: { holder: "Miguel Ángel", value: 283, source: "https://es.wikipedia.org/wiki/Club_Deportivo_Leganés" },
  },
  98: { // Las Palmas
    goals: { holder: "Jonathan Viera", value: 23, source: archive, leagueOnly: "PD", coverage: "2012/13–2024/25" },
    apps: { holder: "Jonathan Viera", value: 99, source: archive, leagueOnly: "PD", coverage: "2012/13–2024/25" },
  },
  3788: { // Sporting Gijón
    goals: { holder: "Quini", value: 272, source: "https://es.wikipedia.org/wiki/Real_Sporting_de_Gijón" },
    apps: { holder: "Joaquín", value: 644, source: "https://es.wikipedia.org/wiki/Real_Sporting_de_Gijón" },
  },
  6832: { // Almería
    goals: { holder: "Raúl Sánchez", value: 57, source: "https://es.wikipedia.org/wiki/Unión_Deportiva_Almería" },
    apps: { holder: "José Ortiz", value: 338, source: "https://es.wikipedia.org/wiki/Unión_Deportiva_Almería" },
  },
  // BL1
  134: { // Stuttgart
    goals: { holder: "Karl Allgöwer", value: 166, source: "https://en.wikipedia.org/wiki/VfB_Stuttgart" },
    apps: { holder: "Hermann Ohlicher", value: 460, source: "https://en.wikipedia.org/wiki/VfB_Stuttgart" },
  },
  131: { // Leverkusen
    goals: { holder: "Ulf Kirsten", value: 240, source: "https://en.wikipedia.org/wiki/Bayer_04_Leverkusen" },
    apps: { holder: "Rüdiger Vollborn", value: 487, source: "https://en.wikipedia.org/wiki/Bayer_04_Leverkusen" },
  },
  122: { // Köln
    goals: { holder: "Hans Schäfer", value: 306, source: "https://de.wikipedia.org/wiki/1._FC_Köln" },
    apps: { holder: "Wolfgang Overath", value: 542, source: "https://de.wikipedia.org/wiki/1._FC_Köln" },
  },
  7911: { // Hoffenheim
    goals: { holder: "Andrej Kramaric", value: 126, source: archive, leagueOnly: "BL1", coverage: "2012/13–2024/25" },
    apps: { holder: "Oliver Baumann", value: 358, source: archive, leagueOnly: "BL1", coverage: "2012/13–2024/25" },
  },
  598: { // Union Berlin
    goals: { holder: "Taiwo Awoniyi", value: 20, source: archive, leagueOnly: "BL1", coverage: "2012/13–2024/25" },
    apps: { holder: "Christopher Trimmel", value: 165, source: archive, leagueOnly: "BL1", coverage: "2012/13–2024/25" },
  },
  125: { // Frankfurt
    goals: { holder: "Karl Ehmer", value: 225, source: "https://en.wikipedia.org/wiki/List_of_Eintracht_Frankfurt_records_and_statistics" },
    apps: { holder: "Charly Körbel", value: 728, source: "https://en.wikipedia.org/wiki/List_of_Eintracht_Frankfurt_records_and_statistics" },
  },
  2950: { // Mainz
    goals: { holder: "Jonathan Burkardt", value: 41, source: archive, leagueOnly: "BL1", coverage: "2012/13–2024/25" },
    apps: { holder: "Stefan Bell", value: 284, source: archive, leagueOnly: "BL1", coverage: "2012/13–2024/25" },
  },
  11420: { // RB Leipzig
    apps: { holder: "Yussuf Poulsen", value: 425, source: "https://de.wikipedia.org/wiki/RB_Leipzig" },
  },
  268: { // Gladbach
    goals: { holder: "Jupp Heynckes", value: 195, source: "https://en.wikipedia.org/wiki/Borussia_Mönchengladbach", leagueOnly: "BL1" },
    apps: { holder: "Berti Vogts", value: 419, source: "https://en.wikipedia.org/wiki/Borussia_Mönchengladbach", leagueOnly: "BL1" },
  },
  127: { // Hamburg
    apps: { holder: "Manfred Kaltz", value: 744, source: "https://de.wikipedia.org/wiki/Hamburger_SV" },
  },
  126: { // Freiburg
    goals: { holder: "Nils Petersen", value: 105, source: "https://de.wikipedia.org/wiki/SC_Freiburg" },
    apps: { holder: "Andreas Zeyer", value: 441, source: "https://de.wikipedia.org/wiki/SC_Freiburg" },
  },
  137: { // Werder Bremen
    goals: { holder: "Max Kruse / Marvin Ducksch", value: 32, source: archive, leagueOnly: "BL1", coverage: "2012/13–2024/25" },
    apps: { holder: "Theodor Gebre Selassie", value: 271, source: archive, leagueOnly: "BL1", coverage: "2012/13–2024/25" },
  },
  3841: { // Augsburg
    goals: { holder: "Alfred Finnbogason", value: 37, source: archive, leagueOnly: "BL1", coverage: "2012/13–2024/25" },
    apps: { holder: "Jeffrey Gouweleeuw", value: 258, source: archive, leagueOnly: "BL1", coverage: "2012/13–2024/25" },
  },
  133: { // Schalke
    goals: { holder: "Klaus Fischer", value: 226, source: "https://en.wikipedia.org/wiki/List_of_FC_Schalke_04_records_and_statistics" },
    apps: { holder: "Klaus Fichtel", value: 556, source: "https://en.wikipedia.org/wiki/List_of_FC_Schalke_04_records_and_statistics" },
  },
  // BL2
  121: { // Bochum
    apps: { holder: "Michael Lameck", value: 595, source: "https://de.wikipedia.org/wiki/VfL_Bochum" },
  },
  129: { // Hertha BSC
    goals: { holder: "Salomon Kalou", value: 48, source: archive, leagueOnly: "BL1", coverage: "2012/13–2024/25" },
    apps: { holder: "Marvin Plattenhardt", value: 215, source: archive, leagueOnly: "BL1", coverage: "2012/13–2024/25" },
  },
  7013: { // Osnabrück
    apps: { holder: "Joe Enochs", value: 376, source: "https://de.wikipedia.org/wiki/VfL_Osnabrück" },
  },
  138: { // Wolfsburg
    goals: { holder: "Edin Džeko", value: 85, source: "https://en.wikipedia.org/wiki/VfL_Wolfsburg" },
  },
  2428: { // Hannover
    goals: { holder: "Mame Diouf", value: 20, source: archive, leagueOnly: "BL1", coverage: "2012/13–2024/25" },
    apps: { holder: "Ron-Robert Zieler", value: 136, source: archive, leagueOnly: "BL1", coverage: "2012/13–2024/25" },
  },
  // SA
  118: { // Udinese
    goals: { holder: "Antonio Di Natale", value: 227, source: "https://it.wikipedia.org/wiki/Udinese_Calcio" },
    apps: { holder: "Antonio Di Natale", value: 446, source: "https://it.wikipedia.org/wiki/Udinese_Calcio" },
  },
  2572: { // Como
    goals: { holder: "Antonio Cetti", value: 91, source: "https://it.wikipedia.org/wiki/Como_1907", leagueOnly: "all" },
    apps: { holder: "Bruno Ballarini", value: 350, source: "https://it.wikipedia.org/wiki/Como_1907", leagueOnly: "all" },
  },
  4007: { // Monza
    goals: { holder: "Bruno Dazzi", value: 83, source: "https://it.wikipedia.org/wiki/Associazione_Calcio_Monza" },
    apps: { holder: "Fulvio Saini", value: 552, source: "https://it.wikipedia.org/wiki/Associazione_Calcio_Monza" },
  },
  115: { // Parma
    goals: { holder: "Hernán Crespo", value: 94, source: "https://it.wikipedia.org/wiki/Parma_Calcio_1913" },
    apps: { holder: "Luigi Apolloni", value: 384, source: "https://en.wikipedia.org/wiki/List_of_Parma_Calcio_1913_records_and_statistics" },
  },
  2925: { // Cagliari
    apps: { holder: "Daniele Conti", value: 464, source: "https://it.wikipedia.org/wiki/Cagliari_Calcio" },
  },
  3263: { // Genoa
    goals: { holder: "Goran Pandev", value: 28, source: archive, leagueOnly: "SA", coverage: "2012/13–2024/25" },
    apps: { holder: "Mattia Perin", value: 200, source: archive, leagueOnly: "SA", coverage: "2012/13–2024/25" },
  },
  114: { // Napoli
    goals: { holder: "Dries Mertens", value: 148, source: "https://it.wikipedia.org/wiki/Società_Sportiva_Calcio_Napoli" },
    apps: { holder: "Marek Hamšík", value: 520, source: "https://it.wikipedia.org/wiki/Società_Sportiva_Calcio_Napoli" },
  },
  4057: { // Frosinone
    goals: { holder: "Daniel Ciofani", value: 73, source: "https://it.wikipedia.org/wiki/Frosinone_Calcio" },
    apps: { holder: "Marco Cari", value: 287, source: "https://it.wikipedia.org/wiki/Frosinone_Calcio" },
  },
  17530: { // Venezia
    goals: { holder: "Francesco Pernigo", value: 70, source: "https://it.wikipedia.org/wiki/Venezia_Football_Club" },
    apps: { holder: "Gianni Grossi", value: 269, source: "https://it.wikipedia.org/wiki/Venezia_Football_Club" },
  },
  113: { // Lecce
    goals: { holder: "Anselmo Bislenghi", value: 87, source: "https://it.wikipedia.org/wiki/Unione_Sportiva_Lecce" },
    apps: { holder: "Michele Lorusso", value: 418, source: "https://it.wikipedia.org/wiki/Unione_Sportiva_Lecce" },
  },
  105: { // Atalanta
    goals: { holder: "Cristiano Doni", value: 112, source: "https://it.wikipedia.org/wiki/Atalanta_Bergamasca_Calcio" },
  },
  3997: { // Sassuolo
    apps: { holder: "Francesco Magnanelli", value: 520, source: "https://it.wikipedia.org/wiki/Unione_Sportiva_Sassuolo_Calcio" },
  },
  239: { // Torino
    goals: { holder: "Paolo Pulici", value: 172, source: "https://it.wikipedia.org/wiki/Torino_Football_Club" },
    apps: { holder: "Giorgio Ferrini", value: 566, source: "https://it.wikipedia.org/wiki/Torino_Football_Club" },
  },
  107: { // Bologna
    goals: { holder: "Angelo Schiavio", value: 251, source: "https://it.wikipedia.org/wiki/Bologna_Football_Club_1909" },
    apps: { holder: "Giacomo Bulgarelli", value: 488, source: "https://it.wikipedia.org/wiki/Bologna_Football_Club_1909" },
  },
  112: { // Lazio
    goals: { holder: "Ciro Immobile", value: 207, source: "https://it.wikipedia.org/wiki/Società_Sportiva_Lazio" },
    apps: { holder: "Ștefan Radu", value: 427, source: "https://it.wikipedia.org/wiki/Società_Sportiva_Lazio" },
  },
  109: { // Fiorentina
    goals: { holder: "Kurt Hamrin", value: 208, source: "https://en.wikipedia.org/wiki/List_of_ACF_Fiorentina_records_and_statistics" },
    apps: { holder: "Giancarlo Antognoni", value: 429, source: "https://en.wikipedia.org/wiki/List_of_ACF_Fiorentina_records_and_statistics" },
  },
  // SB
  120: { // Vicenza
    goals: { holder: "Piero Spinato", value: 124, source: "https://it.wikipedia.org/wiki/L.R._Vicenza" },
    apps: { holder: "Stefano Giacomelli", value: 336, source: "https://it.wikipedia.org/wiki/L.R._Vicenza" },
  },
  3988: { // Carrarese
    goals: { holder: "Marco Cacciatori", value: 59, source: "https://it.wikipedia.org/wiki/Carrarese_Calcio_1908" },
    apps: { holder: "Giovanni Beretta", value: 235, source: "https://it.wikipedia.org/wiki/Carrarese_Calcio_1908" },
  },
  3991: { // Mantova
    goals: { holder: "Gabriele Graziani", value: 80, source: "https://it.wikipedia.org/wiki/Mantova_1911" },
    apps: { holder: "Manuel Spinale", value: 375, source: "https://it.wikipedia.org/wiki/Mantova_1911" },
  },
  2574: { // Empoli
    goals: { holder: "Francesco Tavano", value: 120, source: "https://it.wikipedia.org/wiki/Empoli_Football_Club" },
    apps: { holder: "Davide Moro", value: 325, source: "https://it.wikipedia.org/wiki/Empoli_Football_Club" },
  },
  4050: { // Cremonese
    goals: { holder: "Emiliano Mondonico", value: 88, source: "https://it.wikipedia.org/wiki/Unione_Sportiva_Cremonese" },
    apps: { holder: "Luciano Cesini", value: 436, source: "https://it.wikipedia.org/wiki/Unione_Sportiva_Cremonese" },
  },
  2573: { // Modena
    goals: { holder: "Alfredo Mazzoni", value: 91, source: "https://it.wikipedia.org/wiki/Modena_Football_Club_2018" },
    apps: { holder: "Renato Braglia", value: 518, source: "https://it.wikipedia.org/wiki/Modena_Football_Club_2018" },
  },
  4055: { // Avellino
    goals: { holder: "Luigi Castaldo", value: 65, source: "https://it.wikipedia.org/wiki/Unione_Sportiva_Avellino_1912" },
    apps: { holder: "Angelo D'Angelo", value: 251, source: "https://it.wikipedia.org/wiki/Unione_Sportiva_Avellino_1912" },
  },
  3956: { // Pisa
    goals: { holder: "Enzo Loni", value: 78, source: "https://it.wikipedia.org/wiki/Pisa_Sporting_Club" },
    apps: { holder: "Fabrizio Barontini", value: 318, source: "https://it.wikipedia.org/wiki/Pisa_Sporting_Club" },
  },
  3952: { // Padova
    goals: { holder: "Giovanni Vecchina", value: 86, source: "https://it.wikipedia.org/wiki/Calcio_Padova" },
    apps: { holder: "Aurelio Scagnellato", value: 364, source: "https://it.wikipedia.org/wiki/Calcio_Padova" },
  },
  119: { // Verona
    goals: { holder: "Arnaldo Porta", value: 74, source: "https://it.wikipedia.org/wiki/Hellas_Verona_Football_Club" },
    apps: { holder: "Luigi Bernardi", value: 337, source: "https://it.wikipedia.org/wiki/Hellas_Verona_Football_Club" },
  },
  3346: { // Ascoli
    goals: { holder: "Renato Campanini", value: 74, source: "https://it.wikipedia.org/wiki/Ascoli_Calcio_1898_FC" },
    apps: { holder: "Luigi Giambruno", value: 275, source: "https://it.wikipedia.org/wiki/Ascoli_Calcio_1898_FC" },
  },
  2923: { // Palermo
    goals: { holder: "Fabrizio Miccoli", value: 81, source: "https://it.wikipedia.org/wiki/Palermo_Football_Club" },
    apps: { holder: "Roberto Biffi", value: 373, source: "https://it.wikipedia.org/wiki/Palermo_Football_Club" },
  },
  3975: { // Juve Stabia
    goals: { holder: "Giovanni Fumarola", value: 63, source: "https://it.wikipedia.org/wiki/Società_Sportiva_Juve_Stabia" },
    apps: { holder: "Gianfranco Lusuardi", value: 200, source: "https://it.wikipedia.org/wiki/Società_Sportiva_Juve_Stabia" },
  },
  3337: { // Cesena
    goals: { holder: "Dario Hübner", value: 86, source: "https://it.wikipedia.org/wiki/Cesena_Football_Club" },
    apps: { holder: "Giampiero Ceccarelli", value: 591, source: "https://it.wikipedia.org/wiki/Cesena_Football_Club" },
  },
  2734: { // Sampdoria
    goals: { holder: "Roberto Mancini", value: 171, source: "https://it.wikipedia.org/wiki/Unione_Calcio_Sampdoria" },
    apps: { holder: "Roberto Mancini", value: 567, source: "https://it.wikipedia.org/wiki/Unione_Calcio_Sampdoria" },
  },
  // FL1
  176: { // Marseille
    goals: { holder: "Gunnar Andersson", value: 194, source: "https://fr.wikipedia.org/wiki/Olympique_de_Marseille" },
    apps: { holder: "Steve Mandanda", value: 613, source: "https://fr.wikipedia.org/wiki/Olympique_de_Marseille" },
  },
  180: { // Strasbourg
    apps: { holder: "René Hauss", value: 597, source: "https://fr.wikipedia.org/wiki/Racing_Club_de_Strasbourg_Alsace" },
  },
  175: { // Lens
    apps: { holder: "Éric Sikora", value: 590, source: "https://fr.wikipedia.org/wiki/Racing_Club_de_Lens" },
  },
  172: { // Auxerre
    goals: { holder: "Andrzej Szarmach", value: 100, source: "https://fr.wikipedia.org/wiki/Association_de_la_jeunesse_auxerroise" },
    apps: { holder: "Fabien Cool", value: 467, source: "https://fr.wikipedia.org/wiki/Association_de_la_jeunesse_auxerroise" },
  },
  170: { // Troyes
    goals: { holder: "Benjamin Nivet", value: 85, source: "https://fr.wikipedia.org/wiki/Espérance_sportive_Troyes_Aube_Champagne" },
    apps: { holder: "Benjamin Nivet", value: 433, source: "https://fr.wikipedia.org/wiki/Espérance_sportive_Troyes_Aube_Champagne" },
  },
  6851: { // Paris FC
    goals: { holder: "Jean-François Beltramini", value: 37, source: "https://fr.wikipedia.org/wiki/Paris_Football_Club" },
    apps: { holder: "Vincent Demarconnay", value: 372, source: "https://fr.wikipedia.org/wiki/Paris_Football_Club" },
  },
  179: { // Toulouse
    goals: { holder: "Robert Pintenat", value: 83, source: "https://fr.wikipedia.org/wiki/Toulouse_Football_Club" },
    apps: { holder: "Dominique Arribagé", value: 335, source: "https://fr.wikipedia.org/wiki/Toulouse_Football_Club" },
  },
  167: { // Lyon
    goals: { holder: "Fleury Di Nallo", value: 222, source: "https://fr.wikipedia.org/wiki/Olympique_lyonnais" },
    apps: { holder: "Serge Chiesa", value: 542, source: "https://fr.wikipedia.org/wiki/Olympique_lyonnais" },
  },
  2502: { // Nice
    goals: { holder: "Joaquín Valle", value: 211, source: "https://fr.wikipedia.org/wiki/Olympique_Gymnaste_Club_de_Nice" },
    apps: { holder: "Francis Isnard", value: 437, source: "https://fr.wikipedia.org/wiki/Olympique_Gymnaste_Club_de_Nice" },
  },
  273: { // Lorient
    goals: { holder: "Bernard Goraguer", value: 67, source: "https://fr.wikipedia.org/wiki/Football_Club_de_Lorient" },
    apps: { holder: "Fabien Audard", value: 353, source: "https://fr.wikipedia.org/wiki/Football_Club_de_Lorient" },
  },
  2697: { // Le Mans
    goals: { holder: "Vincent Créhin", value: 71, source: "https://fr.wikipedia.org/wiki/Le_Mans_Football_Club" },
    apps: { holder: "Régis Beunardeau", value: 493, source: "https://fr.wikipedia.org/wiki/Le_Mans_Football_Club" },
  },
  6997: { // Brest
    goals: { holder: "Drago Vabec", value: 64, source: "https://fr.wikipedia.org/wiki/Stade_brestois_29" },
    apps: { holder: "René Tréguer", value: 309, source: "https://fr.wikipedia.org/wiki/Stade_brestois_29" },
  },
  7868: { // Angers
    goals: { holder: "Marc Berdoll", value: 113, source: "https://fr.wikipedia.org/wiki/Angers_Sporting_Club_de_l'Ouest" },
    apps: { holder: "Pierre Bourdel", value: 425, source: "https://fr.wikipedia.org/wiki/Angers_Sporting_Club_de_l'Ouest" },
  },
  166: { // Lille
    goals: { holder: "Jean Baratte", value: 224, source: "https://en.wikipedia.org/wiki/Lille_OSC" },
    apps: { holder: "Marceau Somerlinck", value: 433, source: "https://fr.wikipedia.org/wiki/LOSC_Lille" },
  },
  3236: { // Le Havre
    goals: { holder: "Jean Saunier", value: 105, source: "https://fr.wikipedia.org/wiki/Le_Havre_Athletic_Club_(football)" },
    apps: { holder: "Alexandre Bonnet", value: 480, source: "https://fr.wikipedia.org/wiki/Le_Havre_Athletic_Club_(football)" },
  },
  174: { // Monaco
    goals: { holder: "Delio Onnis", value: 223, source: "https://fr.wikipedia.org/wiki/Association_sportive_de_Monaco_Football_Club" },
    apps: { holder: "Jean-Luc Ettori", value: 755, source: "https://fr.wikipedia.org/wiki/Association_sportive_de_Monaco_Football_Club" },
  },
  169: { // Rennes
    goals: { holder: "Jean Grumellon", value: 154, source: "https://fr.wikipedia.org/wiki/Stade_rennais_Football_Club" },
    apps: { holder: "Yves Boutet", value: 394, source: "https://fr.wikipedia.org/wiki/Stade_rennais_Football_Club" },
  },
  160: { // PSG
    goals: { holder: "Kylian Mbappé", value: 256, source: "https://fr.wikipedia.org/wiki/Paris_Saint-Germain_Football_Club" },
  },
  // FL2
  272: { // Sochaux
    apps: { holder: "Albert Rust", value: 454, source: "https://fr.wikipedia.org/wiki/Football_Club_Sochaux-Montbéliard" },
  },
  178: { // St. Étienne
    goals: { holder: "Hervé Revelli", value: 211, source: "https://fr.wikipedia.org/wiki/Association_sportive_de_Saint-Étienne" },
    apps: { holder: "René Domingo", value: 533, source: "https://fr.wikipedia.org/wiki/Association_sportive_de_Saint-Étienne" },
  },
  7719: { // Rodez
    goals: { holder: "Ugo Bonnet", value: 40, source: "https://fr.wikipedia.org/wiki/Rodez_Aveyron_Football" },
  },
  10678: { // Pau
    goals: { holder: "Joël Lopez", value: 86, source: "https://fr.wikipedia.org/wiki/Pau_Football_Club" },
    apps: { holder: "Jacques Leglib", value: 370, source: "https://fr.wikipedia.org/wiki/Pau_Football_Club" },
  },
  18066: { // Annecy
    goals: { holder: "Nassim Akrour", value: 41, source: "https://fr.wikipedia.org/wiki/Football_Club_d'Annecy" },
  },
  165: { // Nantes
    goals: { holder: "Philippe Gondet", value: 146, source: "https://fr.wikipedia.org/wiki/Football_Club_de_Nantes" },
    apps: { holder: "Jean-Paul Bertrand-Demanes", value: 650, source: "https://fr.wikipedia.org/wiki/Football_Club_de_Nantes" },
  },
  11884: { // Red Star
    goals: { holder: "Bror Mellberg", value: 76, source: "https://fr.wikipedia.org/wiki/Red_Star_Football_Club" },
    apps: { holder: "Jean-Luc Girard", value: 243, source: "https://fr.wikipedia.org/wiki/Red_Star_Football_Club" },
  },
  274: { // Montpellier
    goals: { holder: "Laurent Blanc", value: 84, source: "https://fr.wikipedia.org/wiki/Montpellier_Hérault_Sport_Club" },
    apps: { holder: "Souleymane Camara", value: 433, source: "https://fr.wikipedia.org/wiki/Montpellier_Hérault_Sport_Club" },
  },
  3170: { // Dijon
    goals: { holder: "Júlio Tavares", value: 88, source: "https://fr.wikipedia.org/wiki/Dijon_Football_Côte-d'Or" },
  },
  177: { // Metz
    goals: { holder: "Nico Braun", value: 109, source: "https://fr.wikipedia.org/wiki/Football_Club_de_Metz" },
    apps: { holder: "Sylvain Kastendeuch", value: 523, source: "https://fr.wikipedia.org/wiki/Football_Club_de_Metz" },
  },
  171: { // Guingamp
    goals: { holder: "Jimmy Briand", value: 30, source: archive, leagueOnly: "FL1", coverage: "2012/13–2024/25" },
    apps: { holder: "Jérémy Sorbon", value: 201, source: archive, leagueOnly: "FL1", coverage: "2012/13–2024/25" },
  },
  7732: { // Dunkerque
    goals: { holder: "Jean-Claude Garnier", value: 78, source: "https://fr.wikipedia.org/wiki/Union_sportive_du_littoral_de_Dunkerque" },
    apps: { holder: "Dimitri Boudaud", value: 300, source: "https://fr.wikipedia.org/wiki/Union_sportive_du_littoral_de_Dunkerque" },
  },
  6994: { // Grenoble
    goals: { holder: "Nassim Akrour", value: 110, source: "https://fr.wikipedia.org/wiki/Grenoble_Foot_38" },
    apps: { holder: "Louis Desgranges", value: 403, source: "https://fr.wikipedia.org/wiki/Grenoble_Foot_38" },
  },
  3243: { // Reims
    goals: { holder: "Just Fontaine", value: 145, source: "https://fr.wikipedia.org/wiki/Stade_de_Reims" },
    apps: { holder: "Robert Jonquet", value: 577, source: "https://fr.wikipedia.org/wiki/Stade_de_Reims" },
  },
  7869: { // Boulogne
    goals: { holder: "Grégory Thil", value: 134, source: "https://fr.wikipedia.org/wiki/Union_sportive_Boulogne_Côte_d'Opale" },
    apps: { holder: "Grégory Thil", value: 326, source: "https://fr.wikipedia.org/wiki/Union_sportive_Boulogne_Côte_d'Opale" },
  },
  3267: { // Nancy
    goals: { holder: "Michel Platini", value: 127, source: "https://fr.wikipedia.org/wiki/Association_sportive_Nancy-Lorraine" },
    apps: { holder: "Cédric Lécluse", value: 482, source: "https://fr.wikipedia.org/wiki/Association_sportive_Nancy-Lorraine" },
  },
  // PPL
  12216: { // Estoril
    goals: { holder: "Alejandro Marqués", value: 23, source: archive, leagueOnly: "PPL", coverage: "2012/13–2024/25" },
    apps: { holder: "Diogo Amado", value: 124, source: archive, leagueOnly: "PPL", coverage: "2012/13–2024/25" },
  },
  12698: { // Famalicão
    goals: { holder: "Jhonder Cádiz", value: 20, source: archive, leagueOnly: "PPL", coverage: "2012/13–2024/25" },
    apps: { holder: "Riccieli", value: 138, source: archive, leagueOnly: "PPL", coverage: "2012/13–2024/25" },
  },
  552: { // Marítimo
    goals: { holder: "Joel Tagueu", value: 38, source: archive, leagueOnly: "PPL", coverage: "2012/13–2024/25" },
    apps: { holder: "Edgar Costa", value: 228, source: archive, leagueOnly: "PPL", coverage: "2012/13–2024/25" },
  },
  15784: { // Arouca
    goals: { holder: "Rafa Mujica", value: 28, source: archive, leagueOnly: "PPL", coverage: "2012/13–2024/25" },
    apps: { holder: "David Simão", value: 181, source: archive, leagueOnly: "PPL", coverage: "2012/13–2024/25" },
  },
  2250: { // Sporting
    goals: { holder: "Fernando Peyroteo", value: 544, source: "https://en.wikipedia.org/wiki/List_of_Sporting_CP_records_and_statistics" },
    apps: { holder: "Hilário", value: 494, source: "https://en.wikipedia.org/wiki/List_of_Sporting_CP_records_and_statistics" },
  },
  437: { // Porto
    goals: { holder: "Fernando Gomes", value: 355, source: "https://pt.wikipedia.org/wiki/Futebol_Clube_do_Porto" },
    apps: { holder: "João Pinto", value: 588, source: "https://pt.wikipedia.org/wiki/Futebol_Clube_do_Porto" },
  },
  1929: { // Benfica
    goals: { holder: "Eusébio", value: 473, source: "https://en.wikipedia.org/wiki/List_of_S.L._Benfica_records_and_statistics" },
    apps: { holder: "Nené", value: 575, source: "https://en.wikipedia.org/wiki/List_of_S.L._Benfica_records_and_statistics" },
  },
  3696: { // Moreirense
    goals: { holder: "Rafael Martins", value: 30, source: archive, leagueOnly: "PPL", coverage: "2012/13–2024/25" },
    apps: { holder: "Fábio Pacheco", value: 110, source: archive, leagueOnly: "PPL", coverage: "2012/13–2024/25" },
  },
  3699: { // Gil Vicente
    goals: { holder: "Fran Navarro", value: 33, source: archive, leagueOnly: "PPL", coverage: "2012/13–2024/25" },
    apps: { holder: "Rúben Fernandes", value: 179, source: archive, leagueOnly: "PPL", coverage: "2012/13–2024/25" },
  },
  3822: { // Rio Ave
    apps: { holder: "Augusto Gama", value: 446, source: "https://pt.wikipedia.org/wiki/Rio_Ave_Futebol_Clube" },
  },
  12215: { // Santa Clara
    goals: { holder: "Carlos Júnior", value: 22, source: archive, leagueOnly: "PPL", coverage: "2012/13–2024/25" },
    apps: { holder: "Marco Pereira", value: 126, source: archive, leagueOnly: "PPL", coverage: "2012/13–2024/25" },
  },
  3472: { // Nacional
    goals: { holder: "Mario Rondón", value: 21, source: archive, leagueOnly: "PPL", coverage: "2012/13–2024/25" },
    apps: { holder: "João Aurélio", value: 128, source: archive, leagueOnly: "PPL", coverage: "2012/13–2024/25" },
  },
  // DED
  2566: { // Excelsior
    goals: { holder: "Tom van Weert", value: 24, source: archive, leagueOnly: "DED", coverage: "2012/13–2024/25" },
    apps: { holder: "Jurgen Mattheij", value: 137, source: archive, leagueOnly: "DED", coverage: "2012/13–2024/25" },
  },
  147: { // NEC
    goals: { holder: "Magnus Mattsson", value: 19, source: archive, leagueOnly: "DED", coverage: "2012/13–2024/25" },
    apps: { holder: "Dirk Proper", value: 107, source: archive, leagueOnly: "DED", coverage: "2012/13–2024/25" },
  },
  3735: { // Telstar
    goals: { holder: "Glynor Plet", value: 90, source: "https://en.wikipedia.org/wiki/SC_Telstar" },
    apps: { holder: "Frank Korpershoek", value: 386, source: "https://nl.wikipedia.org/wiki/Telstar_(voetbalclub)" },
  },
  3706: { // Go Ahead Eagles
    goals: { holder: "Oliver Edvardsen", value: 22, source: archive, leagueOnly: "DED", coverage: "2012/13–2024/25" },
    apps: { holder: "Mats Deijl", value: 130, source: archive, leagueOnly: "DED", coverage: "2012/13–2024/25" },
  },
  156: { // Willem II
    goals: { holder: "Fran Sol", value: 39, source: archive, leagueOnly: "DED", coverage: "2012/13–2024/25" },
    apps: { holder: "Jordens Peters", value: 196, source: archive, leagueOnly: "DED", coverage: "2012/13–2024/25" },
  },
  148: { // PSV
    goals: { holder: "Luuk de Jong", value: 151, source: archive, leagueOnly: "DED", coverage: "2012/13–2024/25" },
    apps: { holder: "Luuk de Jong", value: 248, source: archive, leagueOnly: "DED", coverage: "2012/13–2024/25" },
  },
  140: { // AZ Alkmaar
    goals: { holder: "Vangelis Pavlidis", value: 57, source: archive, leagueOnly: "DED", coverage: "2012/13–2024/25" },
    apps: { holder: "Pantelis Hatzidiakos", value: 146, source: archive, leagueOnly: "DED", coverage: "2012/13–2024/25" },
  },
  2726: { // ADO
    goals: { holder: "Michiel Kramer / Nasser El Khayati", value: 32, source: archive, leagueOnly: "DED", coverage: "2012/13–2024/25" },
    apps: { holder: "Aaron Meijers", value: 237, source: archive, leagueOnly: "DED", coverage: "2012/13–2024/25" },
  },
  151: { // Sparta
    goals: { holder: "Tobias Lauritsen", value: 34, source: archive, leagueOnly: "DED", coverage: "2012/13–2024/25" },
    apps: { holder: "Bart Vriends", value: 166, source: archive, leagueOnly: "DED", coverage: "2012/13–2024/25" },
  },
  142: { // Feyenoord
    goals: { holder: "Steven Berghuis", value: 70, source: archive, leagueOnly: "DED", coverage: "2012/13–2024/25" },
    apps: { holder: "Jens Toornstra", value: 234, source: archive, leagueOnly: "DED", coverage: "2012/13–2024/25" },
  },
  2565: { // PEC Zwolle
    goals: { holder: "Mustafa Saymak", value: 32, source: archive, leagueOnly: "DED", coverage: "2012/13–2024/25" },
    apps: { holder: "Bram van Polen", value: 297, source: archive, leagueOnly: "DED", coverage: "2012/13–2024/25" },
  },
  139: { // Ajax
    goals: { holder: "Piet van Reenen", value: 278, source: "https://en.wikipedia.org/wiki/List_of_AFC_Ajax_records_and_statistics" },
    apps: { holder: "Sjaak Swart", value: 603, source: "https://nl.wikipedia.org/wiki/AFC_Ajax" },
  },
  145: { // Groningen
    goals: { holder: "Michael de Leeuw", value: 50, source: archive, leagueOnly: "DED", coverage: "2012/13–2024/25" },
    apps: { holder: "Sergio Padt", value: 228, source: archive, leagueOnly: "DED", coverage: "2012/13–2024/25" },
  },
  153: { // FC Utrecht
    goals: { holder: "Sander van de Streek", value: 46, source: archive, leagueOnly: "DED", coverage: "2012/13–2024/25" },
    apps: { holder: "Mark van der Maarel", value: 294, source: archive, leagueOnly: "DED", coverage: "2012/13–2024/25" },
  },
  146: { // Heerenveen
    goals: { holder: "Alfred Finnbogason", value: 53, source: archive, leagueOnly: "DED", coverage: "2012/13–2024/25" },
    apps: { holder: "Henk Veerman", value: 145, source: archive, leagueOnly: "DED", coverage: "2012/13–2024/25" },
  },
  152: { // FC Twente
    goals: { holder: "Ricky van Wolfswinkel", value: 48, source: archive, leagueOnly: "DED", coverage: "2012/13–2024/25" },
    apps: { holder: "Michel Vlap", value: 129, source: archive, leagueOnly: "DED", coverage: "2012/13–2024/25" },
  },
  // DJL
  3708: { // Heracles
    goals: { holder: "Samuel Armenteros", value: 29, source: archive, leagueOnly: "DED", coverage: "2012/13–2024/25" },
    apps: { holder: "Thomas Bruns", value: 201, source: archive, leagueOnly: "DED", coverage: "2012/13–2024/25" },
  },
  154: { // Vitesse
    goals: { holder: "Bryan Linssen", value: 41, source: archive, leagueOnly: "DED", coverage: "2012/13–2024/25" },
    apps: { holder: "Guram Kashia", value: 184, source: archive, leagueOnly: "DED", coverage: "2012/13–2024/25" },
  },
  155: { // RKC Waalwijk
    goals: { holder: "Michiel Kramer", value: 34, source: archive, leagueOnly: "DED", coverage: "2012/13–2024/25" },
    apps: { holder: "Juriën Gaari", value: 119, source: archive, leagueOnly: "DED", coverage: "2012/13–2024/25" },
  },
  141: { // NAC Breda
    goals: { holder: "Adnane Tighadouini", value: 15, source: archive, leagueOnly: "DED", coverage: "2012/13–2024/25" },
    apps: { holder: "Jelle ten Rouwelaar", value: 102, source: archive, leagueOnly: "DED", coverage: "2012/13–2024/25" },
  },
  // SPFL
  264: { // Dundee Utd
    goals: { holder: "Peter McKay", value: 201, source: "https://en.wikipedia.org/wiki/List_of_Dundee_United_F.C._records_and_statistics" },
  },
  257: { // Rangers
    goals: { holder: "Ally McCoist", value: 355, source: "https://en.wikipedia.org/wiki/List_of_Rangers_F.C._records_and_statistics" },
    apps: { holder: "John Greig", value: 755, source: "https://en.wikipedia.org/wiki/List_of_Rangers_F.C._records_and_statistics" },
  },
  263: { // Aberdeen
    apps: { holder: "Willie Miller", value: 796, source: "https://en.wikipedia.org/wiki/List_of_Aberdeen_F.C._records_and_statistics" },
  },
  262: { // Hearts
    apps: { holder: "Gary Mackay", value: 640, source: "https://en.wikipedia.org/wiki/Heart_of_Midlothian_F.C." },
  },
  260: { // Kilmarnock
    goals: { holder: "Kris Boyd", value: 56, source: archive, leagueOnly: "SPFL", coverage: "2012/13–2024/25" },
    apps: { holder: "Rory McKenzie", value: 305, source: archive, leagueOnly: "SPFL", coverage: "2012/13–2024/25" },
  },
  266: { // Motherwell
    goals: { holder: "Hughie Ferguson", value: 284, source: "https://en.wikipedia.org/wiki/List_of_Motherwell_F.C._records_and_statistics", leagueOnly: "all" },
  },
  256: { // Celtic
    goals: { holder: "Jimmy McGrory", value: 522, source: "https://en.wikipedia.org/wiki/List_of_Celtic_F.C._records_and_statistics" },
    apps: { holder: "Billy McNeill", value: 822, source: "https://en.wikipedia.org/wiki/List_of_Celtic_F.C._records_and_statistics" },
  },
  // TSL
  996: { // Genclerbirli
    goals: { holder: "Bogdan Stancu", value: 55, source: archive, leagueOnly: "TSL", coverage: "2012/13–2024/25" },
    apps: { holder: "Bogdan Stancu", value: 139, source: archive, leagueOnly: "TSL", coverage: "2012/13–2024/25" },
  },
  1895: { // Besiktas
    goals: { holder: "Hakkı Yeten", value: 382, source: "https://tr.wikipedia.org/wiki/Beşiktaş_(futbol_takımı)" },
    apps: { holder: "Rıza Çalımbay", value: 602, source: "https://tr.wikipedia.org/wiki/Beşiktaş_(futbol_takımı)" },
  },
  789: { // Goztepe
    goals: { holder: "Adis Jahovic", value: 25, source: archive, leagueOnly: "TSL", coverage: "2012/13–2024/25" },
    apps: { holder: "Halil Akbunar", value: 162, source: archive, leagueOnly: "TSL", coverage: "2012/13–2024/25" },
  },
  // BPL
  570: { // Club Brugge
    goals: { holder: "Hans Vanaken", value: 86, source: archive, leagueOnly: "BPL", coverage: "2012/13–2024/25" },
    apps: { holder: "Hans Vanaken", value: 298, source: archive, leagueOnly: "BPL", coverage: "2012/13–2024/25" },
  },
  5786: { // KV Kortrijk
    goals: { holder: "Teddy Chevalier", value: 36, source: archive, leagueOnly: "BPL", coverage: "2012/13–2024/25" },
    apps: { holder: "Kristof D'Haene", value: 184, source: archive, leagueOnly: "BPL", coverage: "2012/13–2024/25" },
  },
  559: { // Standard Liege
    apps: { holder: "Guy Hellers", value: 474, source: "https://en.wikipedia.org/wiki/Standard_Liège" },
  },
  3610: { // Cercle Brugge
    goals: { holder: "Marcel Pertry", value: 140, source: "https://en.wikipedia.org/wiki/Cercle_Brugge_KSV" },
    apps: { holder: "Jules Verriest", value: 492, source: "https://en.wikipedia.org/wiki/Cercle_Brugge_KSV" },
  },
  606: { // Westerlo
    goals: { holder: "Frédéric Gounongbe", value: 22, source: archive, leagueOnly: "BPL", coverage: "2012/13–2024/25" },
    apps: { holder: "Koen Van Langendonck", value: 96, source: archive, leagueOnly: "BPL", coverage: "2012/13–2024/25" },
  },
  3611: { // KAA Gent
    goals: { holder: "Laurent Depoitre", value: 50, source: archive, leagueOnly: "BPL", coverage: "2012/13–2024/25" },
    apps: { holder: "Sven Kums", value: 211, source: archive, leagueOnly: "BPL", coverage: "2012/13–2024/25" },
  },
  4691: { // Zulte-Waregem
    goals: { holder: "Mbaye Leye", value: 36, source: archive, leagueOnly: "BPL", coverage: "2012/13–2024/25" },
    apps: { holder: "Sammy Bossut", value: 246, source: archive, leagueOnly: "BPL", coverage: "2012/13–2024/25" },
  },
  938: { // Genk
    goals: { holder: "Paul Onuachu", value: 73, source: archive, leagueOnly: "BPL", coverage: "2012/13–2024/25" },
    apps: { holder: "Bryan Heynen", value: 223, source: archive, leagueOnly: "BPL", coverage: "2012/13–2024/25" },
  },
  3616: { // Royal Charleroi
    goals: { holder: "Kaveh Rezaei", value: 34, source: archive, leagueOnly: "BPL", coverage: "2012/13–2024/25" },
    apps: { holder: "Javi Martos", value: 189, source: archive, leagueOnly: "BPL", coverage: "2012/13–2024/25" },
  },
  441: { // Anderlecht
    goals: { holder: "Lukasz Teodorczyk", value: 30, source: archive, leagueOnly: "BPL", coverage: "2012/13–2024/25" },
    apps: { holder: "Francis Amuzu", value: 171, source: archive, leagueOnly: "BPL", coverage: "2012/13–2024/25" },
  },
  17544: { // Antwerp
    goals: { holder: "Dieumerci Mbokani / Vincent Janssen", value: 36, source: archive, leagueOnly: "BPL", coverage: "2012/13–2024/25" },
    apps: { holder: "Ritchie De Laet", value: 134, source: archive, leagueOnly: "BPL", coverage: "2012/13–2024/25" },
  },
  13450: { // Waasland-Beveren
    goals: { holder: "Zinho Gano", value: 19, source: archive, leagueOnly: "BPL", coverage: "2012/13–2024/25" },
    apps: { holder: "Jur Schryvers", value: 89, source: archive, leagueOnly: "BPL", coverage: "2012/13–2024/25" },
  },
  // GSL
  11553: { // Aris
    goals: { holder: "Dinos Kouis", value: 141, source: "https://en.wikipedia.org/wiki/Aris_Thessaloniki_F.C.", leagueOnly: "GSL" },
    apps: { holder: "Dinos Kouis", value: 473, source: "https://en.wikipedia.org/wiki/Aris_Thessaloniki_F.C.", leagueOnly: "GSL" },
  },
  435: { // Olympiacos
    goals: { holder: "Giorgos Sideris", value: 298, source: "https://en.wikipedia.org/wiki/Olympiacos_F.C." },
  },
  1010: { // OFI Crete
    goals: { holder: "Nikos Machlas / Nikos Nioplias", value: 73, source: "https://en.wikipedia.org/wiki/OFI_Crete_F.C." },
    apps: { holder: "Nikos Nioplias", value: 416, source: "https://en.wikipedia.org/wiki/OFI_Crete_F.C." },
  },
  // ABL
  1382: { // Vienna
    goals: { holder: "Ernst Stojaspal", value: 218, source: "https://de.wikipedia.org/wiki/FK_Austria_Wien", leagueOnly: "all" },
    apps: { holder: "Robert Sara", value: 561, source: "https://de.wikipedia.org/wiki/FK_Austria_Wien", leagueOnly: "all" },
  },
  // BSA
  1936: { // Internacional
    goals: { holder: "Carlitos", value: 325, source: "https://en.wikipedia.org/wiki/SC_Internacional" },
    apps: { holder: "Valdomiro", value: 803, source: "https://en.wikipedia.org/wiki/SC_Internacional" },
  },
  3458: { // Athletico-PR
    goals: { holder: "Sicupira", value: 158, source: "https://pt.wikipedia.org/wiki/Sicupira" },
  },
  9318: { // Chapecoense
    goals: { holder: "Bruno Rangel", value: 81, source: "https://pt.wikipedia.org/wiki/Associação_Chapecoense_de_Futebol" },
  },
  // BSB
  9973: { // Vila Nova
    goals: { holder: "Túlio Maravilha", value: 99, source: "https://pt.wikipedia.org/wiki/Vila_Nova_Futebol_Clube" },
  },
  17313: { // Cuiabá
    goals: { holder: "Fernando", value: 54, source: "https://pt.wikipedia.org/wiki/Cuiabá_Esporte_Clube" },
  },
  3459: { // Ponte Preta
    goals: { holder: "Dicá", value: 155, source: "https://pt.wikipedia.org/wiki/Associação_Atlética_Ponte_Preta" },
  },
  6154: { // América-MG
    goals: { holder: "Satyro Taboada", value: 167, source: "https://pt.wikipedia.org/wiki/América_Futebol_Clube_(Belo_Horizonte)" },
  },
  // BSC
  59879: { // Figueirense
    goals: { holder: "Fernandes", value: 108, source: "https://pt.wikipedia.org/wiki/Figueirense_Futebol_Clube" },
  },
  20024: { // Guarani
    goals: { holder: "Zuza", value: 221, source: "https://pt.wikipedia.org/wiki/Guarani_Futebol_Clube" },
  },
  20017: { // Paysandu
    goals: { holder: "Bené", value: 249, source: "https://pt.wikipedia.org/wiki/Paysandu_Sport_Club" },
  },
  // MLS
  193: { // D.C. United
    goals: { holder: "Jaime Moreno", value: 162, source: "https://en.wikipedia.org/wiki/List_of_D.C._United_records_and_statistics" },
  },
  10739: { // Philadelphia
    goals: { holder: "Dániel Gazdag", value: 71, source: "https://en.wikipedia.org/wiki/Philadelphia_Union" },
  },
  190: { // NY Red Bulls
    goals: { holder: "Bradley Wright-Phillips", value: 126, source: "https://en.wikipedia.org/wiki/List_of_New_York_Red_Bulls_records_and_statistics" },
  },
  4771: { // Real Salt Lake
    goals: { holder: "Álvaro Saborío", value: 63, source: "https://en.wikipedia.org/wiki/Real_Salt_Lake", leagueOnly: "MLS" },
    apps: { holder: "Nick Rimando", value: 369, source: "https://en.wikipedia.org/wiki/Real_Salt_Lake", leagueOnly: "MLS" },
  },
  182: { // Chicago
    goals: { holder: "Ante Razov", value: 95, source: "https://en.wikipedia.org/wiki/Chicago_Fire_FC" },
  },
  7318: { // Toronto
    goals: { holder: "Sebastian Giovinco", value: 83, source: "https://en.wikipedia.org/wiki/List_of_Toronto_FC_records_and_statistics" },
  },
  18966: { // LAFC
    goals: { holder: "Carlos Vela", value: 93, source: "https://en.wikipedia.org/wiki/List_of_Los_Angeles_FC_records_and_statistics" },
  },
  191: { // San Jose
    goals: { holder: "Chris Wondolowski", value: 171, source: "https://en.wikipedia.org/wiki/San_Jose_Earthquakes", leagueOnly: "MLS" },
    apps: { holder: "Chris Wondolowski", value: 367, source: "https://en.wikipedia.org/wiki/San_Jose_Earthquakes", leagueOnly: "MLS" },
  },
  186: { // Sporting KC
    goals: { holder: "Preki", value: 81, source: "https://en.wikipedia.org/wiki/Sporting_Kansas_City" },
  },
  9723: { // Portland
    goals: { holder: "Diego Valeri", value: 100, source: "https://en.wikipedia.org/wiki/Portland_Timbers" },
  },
  183: { // Columbus
    goals: { holder: "Brian McBride", value: 79, source: "https://en.wikipedia.org/wiki/List_of_Columbus_Crew_records_and_statistics" },
  },
  17606: { // NYCFC
    goals: { holder: "David Villa", value: 80, source: "https://en.wikipedia.org/wiki/List_of_New_York_City_FC_records_and_statistics" },
  },
  // ARG
  4: { // Belgrano
    goals: { holder: "Francisco García", value: 148, source: "https://es.wikipedia.org/wiki/Club_Atlético_Belgrano" },
  },
  3: { // Argentinos
    goals: { holder: "Héctor Ingunza", value: 142, source: "https://es.wikipedia.org/wiki/Asociación_Atlética_Argentinos_Juniors" },
  },
  15: { // Racing
    goals: { holder: "Alberto Ohaco", value: 244, source: "https://es.wikipedia.org/wiki/Racing_Club" },
    apps: { holder: "Natalio Perinetti", value: 405, source: "https://es.wikipedia.org/wiki/Racing_Club" },
  },
  9: { // Gimnasia LP
    goals: { holder: "Arturo Naón", value: 95, source: "https://en.wikipedia.org/wiki/Club_de_Gimnasia_y_Esgrima_La_Plata" },
  },
  21: { // Vélez
    goals: { holder: "Carlos Bianchi", value: 206, source: "https://es.wikipedia.org/wiki/Club_Atlético_Vélez_Sarsfield" },
    apps: { holder: "Fabián Cubero", value: 633, source: "https://en.wikipedia.org/wiki/Club_Atlético_Vélez_Sarsfield" },
  },
  2975: { // Instituto
    goals: { holder: "Oscar Dertycia", value: 93, source: "https://es.wikipedia.org/wiki/Instituto_Atlético_Central_Córdoba" },
  },
  10: { // Huracán
    goals: { holder: "Herminio Masantonio", value: 270, source: "https://es.wikipedia.org/wiki/Club_Atlético_Huracán" },
  },
  235: { // Banfield
    goals: { holder: "Gustavo Albella", value: 136, source: "https://es.wikipedia.org/wiki/Club_Atlético_Banfield" },
  },
  7767: { // Tigre
    goals: { holder: "Juan Marvezzi", value: 116, source: "https://en.wikipedia.org/wiki/Club_Atlético_Tigre" },
  },
  14: { // Newell's
    goals: { holder: "Víctor Ramos", value: 104, source: "https://es.wikipedia.org/wiki/Club_Atlético_Newell's_Old_Boys" },
  },
  16: { // River Plate
    goals: { holder: "Ángel Labruna", value: 317, source: "https://es.wikipedia.org/wiki/Club_Atlético_River_Plate" },
    apps: { holder: "Reinaldo Merlo", value: 563, source: "https://es.wikipedia.org/wiki/Club_Atlético_River_Plate" },
  },
  12: { // Lanús
    goals: { holder: "José Sand", value: 173, source: "https://es.wikipedia.org/wiki/Club_Atlético_Lanús" },
    apps: { holder: "Lautaro Acosta", value: 429, source: "https://es.wikipedia.org/wiki/Club_Atlético_Lanús" },
  },
  18: { // San Lorenzo
    goals: { holder: "José Sanfilippo", value: 217, source: "https://en.wikipedia.org/wiki/San_Lorenzo_de_Almagro" },
    apps: { holder: "Sergio Villar", value: 446, source: "https://es.wikipedia.org/wiki/Club_Atlético_San_Lorenzo_de_Almagro" },
  },
  9785: { // Atl Tucumán
    goals: { holder: "Santiago Michal", value: 209, source: "https://es.wikipedia.org/wiki/Club_Atlético_Tucumán" },
  },
  8: { // Estudiantes
    goals: { holder: "Manuel Pelegrina", value: 235, source: "https://en.wikipedia.org/wiki/Estudiantes_de_La_Plata" },
  },
  11: { // Independiente
    goals: { holder: "Arsenio Erico", value: 295, source: "https://es.wikipedia.org/wiki/Club_Atlético_Independiente" },
    apps: { holder: "Ricardo Bochini", value: 714, source: "https://es.wikipedia.org/wiki/Club_Atlético_Independiente" },
  },
  5: { // Boca
    goals: { holder: "Martín Palermo", value: 236, source: "https://es.wikipedia.org/wiki/Club_Atlético_Boca_Juniors" },
    apps: { holder: "Roberto Mouzo", value: 426, source: "https://es.wikipedia.org/wiki/Club_Atlético_Boca_Juniors" },
  },
  // PN
  236: { // N. Chicago
    goals: { holder: "Norberto Calandria", value: 116, source: "https://es.wikipedia.org/wiki/Club_Atlético_Nueva_Chicago" },
  },
  13: { // Los Andes
    goals: { holder: "Ángel Del Moro", value: 94, source: "https://es.wikipedia.org/wiki/Club_Atlético_Los_Andes" },
  },
  9740: { // Alte Brown
    goals: { holder: "Roberto Emilio Migliore", value: 97, source: "https://es.wikipedia.org/wiki/Club_Almirante_Brown" },
  },
  // CHI
  4139: { // U de Chile
    goals: { holder: "Carlos Campos", value: 199, source: "https://es.wikipedia.org/wiki/Club_Universidad_de_Chile" },
    apps: { holder: "Luis Musrri", value: 539, source: "https://es.wikipedia.org/wiki/Club_Universidad_de_Chile" },
  },
  2688: { // Colo Colo
    goals: { holder: "Carlos Caszely", value: 208, source: "https://es.wikipedia.org/wiki/Club_Social_y_Deportivo_Colo-Colo" },
    apps: { holder: "Lizardo Garrido", value: 560, source: "https://es.wikipedia.org/wiki/Club_Social_y_Deportivo_Colo-Colo" },
  },
  885: { // U Católica
    apps: { holder: "Mario Lepe", value: 639, source: "https://es.wikipedia.org/wiki/Club_Deportivo_Universidad_Católica_(fútbol)" },
  },
  4129: { // Everton CD
    goals: { holder: "Daniel Escudero", value: 123, source: "https://es.wikipedia.org/wiki/Everton_de_Viña_del_Mar" },
    apps: { holder: "Domingo Sorace", value: 473, source: "https://es.wikipedia.org/wiki/Everton_de_Viña_del_Mar" },
  },
  // COL
  5486: { // Pereira
    goals: { holder: "Casimiro Ávalos", value: 141, source: "https://es.wikipedia.org/wiki/Deportivo_Pereira" },
    apps: { holder: "Luis Pompilio Páez", value: 340, source: "https://es.wikipedia.org/wiki/Deportivo_Pereira" },
  },
  2672: { // Cali
    goals: { holder: "Jorge Ramírez Gallego", value: 168, source: "https://es.wikipedia.org/wiki/Deportivo_Cali" },
    apps: { holder: "Miguel Antonio Escobar Montalvo", value: 537, source: "https://es.wikipedia.org/wiki/Deportivo_Cali" },
  },
  2690: { // Ind. Medellín
    goals: { holder: "Germán Cano", value: 129, source: "https://es.wikipedia.org/wiki/Deportivo_Independiente_Medellín" },
    apps: { holder: "Héctor Echeverri", value: 457, source: "https://es.wikipedia.org/wiki/Deportivo_Independiente_Medellín" },
  },
  5484: { // Millonarios
    goals: { holder: "Alfredo Castillo", value: 131, source: "https://en.wikipedia.org/wiki/Millonarios_F.C." },
  },
  4815: { // Atl. Junior
    goals: { holder: "Iván Valenciano", value: 180, source: "https://en.wikipedia.org/wiki/Atlético_Junior" },
    apps: { holder: "Sebastián Viera", value: 627, source: "https://en.wikipedia.org/wiki/Atlético_Junior" },
  },
  8109: { // América Cali
    goals: { holder: "Antony de Ávila", value: 208, source: "https://es.wikipedia.org/wiki/América_de_Cali" },
    apps: { holder: "Álex Escobar", value: 505, source: "https://es.wikipedia.org/wiki/América_de_Cali" },
  },
  9762: { // Águilas Doradas
    goals: { holder: "Luis Páez", value: 66, source: "https://es.wikipedia.org/wiki/Águilas_Doradas" },
    apps: { holder: "Carlos Arboleda", value: 298, source: "https://es.wikipedia.org/wiki/Águilas_Doradas" },
  },
  5480: { // Chicó FC
    goals: { holder: "Edwin Móvil", value: 55, source: "https://es.wikipedia.org/wiki/Boyacá_Chicó" },
    apps: { holder: "Edwin Móvil", value: 296, source: "https://es.wikipedia.org/wiki/Boyacá_Chicó" },
  },
  // COLB
  5487: { // Deportes Quindío
    goals: { holder: "Roberto Urruti", value: 91, source: "https://es.wikipedia.org/wiki/Deportes_Quindío" },
    apps: { holder: "Jorge Bermúdez", value: 608, source: "https://es.wikipedia.org/wiki/Deportes_Quindío" },
  },
  9773: { // Patriotas
    goals: { holder: "Erwin Carrillo", value: 35, source: "https://es.wikipedia.org/wiki/Patriotas_Boyacá" },
    apps: { holder: "Leonardo Pico", value: 162, source: "https://es.wikipedia.org/wiki/Patriotas_Boyacá" },
  },
  9774: { // Real Santander
    goals: { holder: "“Tiburón” Romero", value: 60, source: "https://es.wikipedia.org/wiki/Real_Santander" },
    apps: { holder: "Óscar Álvarez", value: 430, source: "https://es.wikipedia.org/wiki/Real_Santander" },
  },
  9770: { // Tigres FC
    goals: { holder: "Hugo Arrieta", value: 28, source: "https://es.wikipedia.org/wiki/Tigres_Fútbol_Club" },
    apps: { holder: "César Giraldo", value: 187, source: "https://es.wikipedia.org/wiki/Tigres_Fútbol_Club" },
  },
  17374: { // Unión Magdalena
    goals: { holder: "Alfredo Arango", value: 112, source: "https://es.wikipedia.org/wiki/Unión_Magdalena" },
    apps: { holder: "Aurelio Palacios", value: 338, source: "https://es.wikipedia.org/wiki/Unión_Magdalena" },
  },
  // URU
  2684: { // Nacional
    goals: { holder: "Atilio García", value: 465, source: "https://en.wikipedia.org/wiki/Club_Nacional_de_Football" },
    apps: { holder: "Emilio Álvarez", value: 511, source: "https://en.wikipedia.org/wiki/Club_Nacional_de_Football" },
  },
  2683: { // Peñarol
    goals: { holder: "Fernando Morena", value: 440, source: "https://es.wikipedia.org/wiki/Club_Atlético_Peñarol" },
  },
  // PAR
  2671: { // Cerro Porteño
    goals: { holder: "Virgilio Ferreira", value: 96, source: "https://es.wikipedia.org/wiki/Club_Cerro_Porteño" },
    apps: { holder: "Julio dos Santos", value: 382, source: "https://es.wikipedia.org/wiki/Club_Cerro_Porteño" },
  },
  2670: { // Libertad
    goals: { holder: "Óscar Cardozo", value: 137, source: "https://es.wikipedia.org/wiki/Club_Libertad" },
    apps: { holder: "Sergio Aquino", value: 578, source: "https://es.wikipedia.org/wiki/Club_Libertad" },
  },
  // MX
  229: { // Necaxa
    apps: { holder: "Nicolás Navarro", value: 489, source: "https://es.wikipedia.org/wiki/Club_Necaxa" },
  },
  226: { // Atlante
    goals: { holder: "Horacio Casarín", value: 111, source: "https://es.wikipedia.org/wiki/Atlante_Fútbol_Club" },
  },
  218: { // Cruz Azul
    goals: { holder: "Carlos Hermosillo", value: 198, source: "https://es.wikipedia.org/wiki/Club_de_Fútbol_Cruz_Azul" },
    apps: { holder: "Julio César Domínguez", value: 655, source: "https://en.wikipedia.org/wiki/List_of_Cruz_Azul_records_and_statistics" },
  },
  220: { // Monterrey
    goals: { holder: "Rogelio Funes Mori", value: 160, source: "https://es.wikipedia.org/wiki/Club_de_Fútbol_Monterrey" },
    apps: { holder: "Magdaleno Cano", value: 437, source: "https://en.wikipedia.org/wiki/List_of_C.F._Monterrey_records_and_statistics" },
  },
  225: { // Santos
    goals: { holder: "Jared Borgetti", value: 205, source: "https://es.wikipedia.org/wiki/Club_Santos_Laguna" },
    apps: { holder: "Juan Pablo Rodríguez", value: 343, source: "https://es.wikipedia.org/wiki/Club_Santos_Laguna" },
  },
  219: { // Guadalajara
    goals: { holder: "Omar Bravo", value: 132, source: "https://en.wikipedia.org/wiki/C.D._Guadalajara", leagueOnly: "MX" },
    apps: { holder: "Juan Jasso", value: 433, source: "https://en.wikipedia.org/wiki/C.D._Guadalajara", leagueOnly: "MX" },
  },
  223: { // Toluca
    goals: { holder: "José Saturnino Cardozo", value: 258, source: "https://es.wikipedia.org/wiki/Deportivo_Toluca_Fútbol_Club" },
  },
  227: { // América
    goals: { holder: "Luis Roberto Alves", value: 188, source: "https://es.wikipedia.org/wiki/Club_América" },
    apps: { holder: "Cristóbal Ortega", value: 711, source: "https://en.wikipedia.org/wiki/Club_América" },
  },
  // ECU
  4816: { // LDU
    goals: { holder: "Polo Carrera", value: 92, source: "https://es.wikipedia.org/wiki/Liga_Deportiva_Universitaria_de_Quito" },
  },
  6017: { // Aucas
    goals: { holder: "Edson Montaño", value: 55, source: "https://es.wikipedia.org/wiki/Sociedad_Deportiva_Aucas" },
  },
  17176: { // Mushuc Runa
    goals: { holder: "Carlos Quintero", value: 26, source: "https://es.wikipedia.org/wiki/Mushuc_Runa_Sporting_Club" },
  },
  9292: { // Tecnico U.
    goals: { holder: "Gorky Revelo", value: 106, source: "https://es.wikipedia.org/wiki/Club_Técnico_Universitario" },
  },
  18439: { // Macará
    goals: { holder: "Cristian Bottero", value: 61, source: "https://es.wikipedia.org/wiki/Club_Deportivo_Macará" },
  },
  1011: { // Delfín
    goals: { holder: "Carlos Garcés", value: 82, source: "https://es.wikipedia.org/wiki/Delfín_Sporting_Club" },
  },
  // PER
  2680: { // Alianza Lima
    goals: { holder: "Waldir Sáenz", value: 178, source: "https://es.wikipedia.org/wiki/Club_Alianza_Lima" },
    apps: { holder: "Juan Jayo", value: 524, source: "https://es.wikipedia.org/wiki/Club_Alianza_Lima" },
  },
  // J1
  7115: { // Kashima
    goals: { holder: "Yoshiyuki Hasegawa", value: 120, source: "https://en.wikipedia.org/wiki/Kashima_Antlers" },
    apps: { holder: "Hitoshi Sogahata", value: 744, source: "https://en.wikipedia.org/wiki/Kashima_Antlers" },
  },
  7102: { // Gamba Osaka
    apps: { holder: "Yasuhito Endō", value: 790, source: "https://en.wikipedia.org/wiki/Gamba_Osaka" },
  },
  3385: { // Urawa Reds
    apps: { holder: "Nobuhisa Yamada", value: 725, source: "https://en.wikipedia.org/wiki/Urawa_Red_Diamonds" },
  },
  7477: { // Vissel Kobe
    apps: { holder: "Kunie Kitamoto", value: 474, source: "https://en.wikipedia.org/wiki/Vissel_Kobe" },
  },
  7109: { // Cerezo Osaka
    goals: { holder: "Hiroaki Morishima", value: 161, source: "https://en.wikipedia.org/wiki/Cerezo_Osaka" },
  },
  22522: { // Okayama
    goals: { holder: "Yuki Oshitani", value: 44, source: "https://en.wikipedia.org/wiki/Fagiano_Okayama" },
    apps: { holder: "Kohei Kiyama", value: 277, source: "https://en.wikipedia.org/wiki/Fagiano_Okayama" },
  },
  3384: { // Tokyo
    goals: { holder: "Lucas Severino", value: 95, source: "https://en.wikipedia.org/wiki/FC_Tokyo" },
  },
  22167: { // Machida Zelvia
    goals: { holder: "Koji Suzuki", value: 69, source: "https://en.wikipedia.org/wiki/FC_Machida_Zelvia" },
    apps: { holder: "Kota Fukatsu", value: 379, source: "https://en.wikipedia.org/wiki/FC_Machida_Zelvia" },
  },
  7476: { // Kashiwa
    goals: { holder: "Cristiano", value: 94, source: "https://en.wikipedia.org/wiki/Kashiwa_Reysol" },
    apps: { holder: "Hidekazu Otani", value: 610, source: "https://en.wikipedia.org/wiki/Kashiwa_Reysol" },
  },
  7108: { // Nagoya
    goals: { holder: "Ueslei", value: 100, source: "https://en.wikipedia.org/wiki/Nagoya_Grampus" },
    apps: { holder: "Seigo Narazaki", value: 660, source: "https://en.wikipedia.org/wiki/Nagoya_Grampus" },
  },
  7104: { // Shimizu
    goals: { holder: "Masaaki Sawanobori", value: 106, source: "https://en.wikipedia.org/wiki/Shimizu_S-Pulse" },
    apps: { holder: "Teruyoshi Itō", value: 603, source: "https://en.wikipedia.org/wiki/Shimizu_S-Pulse" },
  },
  7114: { // Sanfreece
    goals: { holder: "Hisato Satō", value: 218, source: "https://en.wikipedia.org/wiki/Sanfrecce_Hiroshima" },
    apps: { holder: "Toshihiro Aoyama", value: 596, source: "https://en.wikipedia.org/wiki/Sanfrecce_Hiroshima" },
  },
  3393: { // Tokyo Verdy
    goals: { holder: "Kazuyoshi Miura", value: 113, source: "https://en.wikipedia.org/wiki/Tokyo_Verdy" },
    apps: { holder: "Kazuki Hiramoto", value: 383, source: "https://en.wikipedia.org/wiki/Tokyo_Verdy" },
  },
  7112: { // Kawasaki
    goals: { holder: "Juninho", value: 214, source: "https://en.wikipedia.org/wiki/Kawasaki_Frontale" },
    apps: { holder: "Kengo Nakamura", value: 678, source: "https://en.wikipedia.org/wiki/Kawasaki_Frontale" },
  },
  21361: { // Kyoto Sanga
    goals: { holder: "Paulinho", value: 68, source: "https://en.wikipedia.org/wiki/Kyoto_Sanga_FC" },
    apps: { holder: "Takumi Miyayoshi", value: 272, source: "https://en.wikipedia.org/wiki/Kyoto_Sanga_FC" },
  },
  // SPL
  817: { // Al Nassr
    goals: { holder: "Majed Abdullah", value: 259, source: "https://en.wikipedia.org/wiki/Al-Nassr_FC" },
  },
};
