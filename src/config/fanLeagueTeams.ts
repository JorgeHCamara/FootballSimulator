// Fan Leagues only. These divisions aren't in the domestic simulator catalogue.
// Keep known registry IDs. IDs from 901000000 are permanent Fan Leagues IDs.
import { clubById } from "../lib/clubRegistry.ts";
import { localCrest } from "../lib/crestImage.ts";
import type { Club } from "../lib/fanLeagues.ts";

// Reuse the site's existing badges first. Benfica, Sporting and Porto reserves
// share their senior clubs' emblems. Other badges are local to this mode.
function team(id: number, name: string, tla: string, shortName = name, badge = id): Club {
  const crest = localCrest(clubById(badge)?.crest) ?? `/fan-badges/${id}.webp`;
  return { id, name, shortName, tla, crest };
}

export const extraDivisions = {
  // https://quemjoga.pt/classificacao/liga-portugal-2
  // Badge source: TheSportsDB, Portuguese LigaPro (4662).
  POR: { name: "Liga Portugal 2", clubs: [
    team(3698, "Académica de Coimbra", "AAC", "Académica"),
    team(901000001, "Amarante FC", "AMA", "Amarante"),
    team(22064, "AVS", "AVS"),
    team(901000002, "SL Benfica B", "SLB", "Benfica B", 1929),
    team(12705, "GD Chaves", "CHA", "Chaves"),
    team(20740, "SC Farense", "FAR", "Farense"),
    team(3717, "CD Feirense", "FEI", "Feirense"),
    team(901000003, "FC Felgueiras 1932", "FEL", "Felgueiras"),
    team(901000004, "União de Leiria", "UDL"),
    team(901000005, "Leixões SC", "LEI", "Leixões"),
    team(901000006, "Lusitânia Lourosa", "LOU", "Lourosa"),
    team(901000007, "FC Penafiel", "PEN", "Penafiel"),
    team(3719, "Portimonense SC", "POR", "Portimonense"),
    team(901000008, "FC Porto B", "FCP", "Porto B", 437),
    team(901000009, "Sporting CP B", "SCP", "Sporting B", 2250),
    team(12706, "CD Tondela", "TON", "Tondela"),
    team(21615, "SCU Torreense", "TOR", "Torreense"),
    team(20995, "FC Vizela", "VIZ", "Vizela"),
  ] },
  // https://www.tff.org/default.aspx?pageID=142
  // Badges from TheSportsDB, Turkish 1 Lig (4676). Sivasspor, Ümraniyespor
  // and Vanspor from https://forzaskor.com/puan-durumu/1-lig/2026-2027/
  TUR: { name: "1. Lig", clubs: [
    team(901000101, "Antalyaspor", "ANT"),
    team(901000102, "Bandırmaspor", "BAN"),
    team(901000103, "Batman Petrolspor", "BAT", "Batman Petrol"),
    team(901000104, "Bodrum FK", "BOD"),
    team(901000105, "Boluspor", "BOL"),
    team(901000106, "Bursaspor", "BUR"),
    team(901000107, "Esenler Erokspor", "ERO", "Erokspor"),
    team(901000108, "Fatih Karagümrük", "FKG", "Karagümrük"),
    team(901000109, "Iğdır FK", "IGD"),
    team(901000110, "İstanbulspor", "IST"),
    team(901000111, "Kayserispor", "KAY"),
    team(901000112, "Ankara Keçiörengücü", "KEC", "Keçiörengücü"),
    team(901000113, "Manisa FK", "MAN"),
    team(901000114, "Mardin 1969 Spor", "MAR", "Mardin 1969"),
    team(901000115, "Muğlaspor", "MUG"),
    team(901000116, "Pendikspor", "PEN"),
    team(901000117, "Sarıyer", "SAR"),
    team(901000118, "Sivasspor", "SIV"),
    team(901000119, "Ümraniyespor", "UMR"),
    team(901000120, "Vanspor FK", "VAN"),
  ] },
  // https://www.auf.org.uy/se-sorteo-el-fixture-de-la-segunda-division-profesional-2026/
  // Badges from https://www.auf.org.uy/segunda-division-profesional/ except
  // https://commons.wikimedia.org/wiki/File:Col%C3%B3n_F%C3%BAtbol_Club_logo.png
  URU: { name: "Segunda División", clubs: [
    team(901000201, "Atenas de San Carlos", "ATE", "Atenas"),
    team(901000202, "Cerrito", "CER"),
    team(901000203, "Colón FC", "COL"),
    team(901000204, "Fénix", "FEN"),
    team(901000205, "Huracán FC", "HUR"),
    team(901000206, "La Luz", "LUZ"),
    team(901000207, "Miramar Misiones", "MIR", "Miramar"),
    team(901000208, "Oriental de La Paz", "ORI", "Oriental"),
    team(901000209, "Paysandú FC", "PAY"),
    team(901000210, "Plaza Colonia", "PLA"),
    team(901000211, "Rentistas", "REN"),
    team(901000212, "River Plate (Montevideo)", "RIV", "River Plate (M)"),
    team(901000213, "Tacuarembó FC", "TAC", "Tacuarembó"),
    team(901000214, "Uruguay Montevideo", "UMV", "Uruguay MVD"),
  ] },
};
