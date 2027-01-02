import type { Club } from "../src/lib/clubRegistry.ts";
import { slugify } from "../src/lib/clubs.ts";

// Checked exceptions only. Keep state suffixes and reserve markers distinct.
const aliases: Record<string, Record<string, string>> = {
  England: { "Milton Keynes Dons": "MK Dons" },
  France: {
    "Stade Brestois": "Brest", "Olympique Lyonnais": "Lyon", "Olympique de Marseille": "Marseille",
    "Stade Rennais": "Rennes", "Grenoble Foot 38": "Grenoble", "Stade Lavallois": "Laval",
    "FC Sochaux-Montbéliard": "Sochaux", "La Roche VF": "La Roche-sur-Yon", "Le Puy Foot 43": "Le Puy",
    "US Quevilly-Rouen": "US Quevilly", "Thionville Lusitanos": "Thionville",
    "FC Versailles": "Versailles 78", "FC Villefranche Beaujolais": "Villefranche",
  },
  Germany: {
    "FC Bayern München": "Bayern Munich", "Bayer 04 Leverkusen": "Bayer Leverkusen",
    "SC Paderborn 07": "Paderborn", "SG Sonnenhof Großaspach": "SG Sonnenhof Großaspch", "SC Verl": "SC Verl 1924",
  },
  Netherlands: { AZ: "AZ Alkmaar" },
  Portugal: { "Sporting CP": "Sporting", "Académica": "Académica de Coimbra" },
  Belgium: { "Union Saint-Gilloise": "Union St.-Gilloise", "Sint-Truiden": "Sint-Truidense" },
  Austria: { LASK: "LASK Linz", "Red Bull Salzburg": "RB Salzburg" },
  Greece: { OFI: "OFI Crete" },
  Israel: { "Hapoel Be'er Sheva": "Hapoel Be'er" },
  Denmark: { Copenhagen: "F.C. København" },
  Kazakhstan: { Kairat: "Kairat Almaty" },
  Finland: { KuPS: "KuPS Kuopio" },
  Andorra: { "Inter Club d'Escaldes": "Inter D'Escaldes" },
  Spain: {
    "Deportivo Alavés": "Alavés", "Real Sporting de Gijón": "Sporting Gijón",
    "Albacete Balompié": "Albacete", "Real Sociedad B": "Real Sociedad II",
  },
  Turkey: { Amedspor: "Amed SFK", "Başakşehir": "Istanbul Basaksehir", Erzurumspor: "Erzurum BB", Rizespor: "Caykur Rizespor" },
  Argentina: {
    Estudiantes: "Estudiantes de La Plata", "Unión": "Unión (Santa Fe)", "Central Córdoba": "Central Córdoba (Santiago del Estero)",
    Sarmiento: "Sarmiento (Junín)", "Colón": "Colón (Santa Fe)", Mitre: "Mitre (Santiago del Estero)",
    "Gimnasia y Tiro": "Gimnasia y Tiro (Salta)", "Ferrocarril Midland": "Midland",
    "Agropecuario Argentino": "Agropecuario", "Atenas de Río Cuarto": "Sportivo Atenas", "Sportivo Belgrano": "Sp. Belgrano",
  },
  Brazil: {
    "Independente-PR": "São Joseense", ABECAT: "Agro",
    "RB Bragantino": "Red Bull Bragantino", "Ypiranga-RS": "Ypiranga", "Athletic Club": "Athletic-MG",
    "Central-PE": "Central", GAS: "GA Sampaio", "Araguaína": "Araguaiana", "Primavera-MT": "Primavera MG",
    "Capital-DF": "Capital CF", "Capital-TO": "Capital", "Operário-MT": "CEOV Operário",
    Imperatriz: "Sociedade Imperatriz de Desportos", "Ferroviário": "Ferroviário-CE", "Piauí": "Piauí Teresina",
    Pantanal: "Pantanal Corumba", "Juventus-SP": "CA Juventus",
  },
  Chile: { "Deportes La Serena": "La Serena" },
  Colombia: { Junior: "Atlético Junior", "Alianza Valledupar": "Alianza FC", "Internacional de Palmira": "Inter de Palmira" },
  Ecuador: { "LDU Quito": "Liga de Quito", "U. Católica (ECU)": "Universidad Católica (Quito)", "Libertad FC": "Libertad (Ecuador)" },
  Paraguay: { Recoleta: "Deportivo Recoleta" },
  Venezuela: { "Universidad Central": "UCV FC" },
};

const compact = (name: string) => slugify(name).replaceAll("-", "");
const stripped = (name: string) => slugify(name)
  .replace(/^(?:(?:1|fc|cf|sc|afc|as|ac|aj|rc|losc|ogc|estac|us|usl|ea|sm|sv|tsg|fsv|spvgg|gd|kaa|sk|nk|ca|rcd|ud|cd|ad|sd|ce|ue)-)+/, "")
  .replace(/-(?:fc|cf|sc|ac|sco|fco|hsc|af|fk|cd|ud|ec)$/, "")
  .replace(/-de-/g, "-").replaceAll("-", "");

export function matchClub(source: { country: string; name: string }, clubs: Club[]) {
  const country = source.country === "Czech Republic" ? "Czechia"
    : source.name === "AS Monaco" ? "Monaco" : source.name === "FC Andorra" ? "Andorra" : source.country;
  const name = aliases[country]?.[source.name] ?? source.name;
  const candidates = clubs.filter(c => c.country === country);
  for (const key of [compact, stripped]) {
    const target = key(name);
    for (const field of ["name", "shortName"] as const) {
      const matches = candidates.filter(c => target && key(c[field]) === target && !/\bU\d+\b/.test(c.name));
      if (matches.length) return matches.length === 1 ? matches[0] : undefined;
    }
  }
}
