import type { FlagCode } from "../../config/leagues.ts";

/** Nationality stays on the player. The neighbouring league system supplies clubs. */
export const ORIGINS: Readonly<Record<string, { flag: FlagCode; host: string }>> = {
  Morocco: { flag: "ma", host: "France" },
  Nigeria: { flag: "ng", host: "England" },
  Ghana: { flag: "gh", host: "England" },
  Senegal: { flag: "sn", host: "France" },
  "New Zealand": { flag: "nz", host: "England" },
  Canada: { flag: "ca", host: "USA" },
  Bolivia: { flag: "bo", host: "Peru" },
  Czechia: { flag: "cz", host: "Germany" },
  Denmark: { flag: "dk", host: "Germany" },
  Hungary: { flag: "hu", host: "Austria" },
  Luxembourg: { flag: "lu", host: "Belgium" },
  Poland: { flag: "pl", host: "Germany" },
  Switzerland: { flag: "ch", host: "France" },
};

export const academyCountry = (country: string) => ORIGINS[country]?.host ?? country;

/** Vancouver, Toronto and Montréal play in the US league system. */
export const canadianClubs = new Set([9727, 7318, 9720]);
