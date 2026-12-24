// Offline review only. Never commit the raw provider response.
import { readFile } from "node:fs/promises";
import { getLeagueByCode } from "../src/config/leagues.ts";
import type { ApiMatchesResponse } from "../src/lib/footballData.ts";
import { reviewFootballData } from "../src/lib/footballDataIdentity.ts";

const [code, path] = process.argv.slice(2);
const league = code && getLeagueByCode(code);
if (!league || !path) throw new Error("Usage: node scripts/review-football-data.ts CODE /path/to/matches.json");
const { matches } = JSON.parse(await readFile(path, "utf8")) as ApiMatchesResponse;
const { data, clubIds, fixtureIds } = reviewFootballData(league, matches);
console.log(JSON.stringify({
  seasonKey: data.seasonKey,
  clubs: Object.fromEntries(clubIds),
  fixtures: Object.fromEntries(fixtureIds),
}, null, 2));
