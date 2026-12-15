export type Continent = "Europe" | "South America" | "North America" | "Asia" | "World";

/** Continent order in the menus; "World" holds FIFA's competitions, which belong to no continent. */
export const CONTINENTS: readonly Continent[] = ["Europe", "South America", "North America", "Asia", "World"];

/** Continent of each country (by English name, as in the configs); "UEFA" holds the continental competitions. */
const CONTINENT_OF: Record<string, Continent> = {
  UEFA: "Europe",
  England: "Europe",
  Spain: "Europe",
  Germany: "Europe",
  Italy: "Europe",
  France: "Europe",
  Portugal: "Europe",
  Netherlands: "Europe",
  Scotland: "Europe",
  Turkey: "Europe",
  Belgium: "Europe",
  Greece: "Europe",
  Austria: "Europe",
  CONMEBOL: "South America",
  Brazil: "South America",
  Argentina: "South America",
  Chile: "South America",
  Colombia: "South America",
  Uruguay: "South America",
  Paraguay: "South America",
  Ecuador: "South America",
  Peru: "South America",
  USA: "North America",
  Mexico: "North America",
  "Saudi Arabia": "Asia",
  Japan: "Asia",
  FIFA: "World",
};

export function continentOf(country: string): Continent {
  const continent = CONTINENT_OF[country];
  if (!continent) throw new Error(`No continent for ${country}`);
  return continent;
}
