import { rosterTeams } from "../lib/clubRegistry.ts";
import { POLL_LIST } from "./pollList.ts";

// Server only. Pin the season so promotion and relegation cannot change an existing ballot.
// Pass these teams to the voting UI as props, keeping the full club registry off the client.
export const POLLS = POLL_LIST.map(poll => ({
  ...poll,
  clubs: rosterTeams(poll.code, 2026).sort((a, b) => a.name.localeCompare(b.name, "en")),
}));

export type Poll = (typeof POLLS)[number];
export type PollState = { total: number; vote?: number; counts?: Record<number, number> };
export type PollStates = Record<string, PollState>;
