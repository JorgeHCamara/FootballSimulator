import { clubById, rosterTeams } from "../lib/clubRegistry.ts";
import { POLL_LIST } from "./pollList.ts";

// CBF Série A 2027, Annex A. The simulator registry does not yet include this season.
// https://stcbfsiteprdimgbrs.blob.core.windows.net/img-site/cdn/REC_Brasileiro_Serie_A_2027_bf53ea2cb5.pdf#page=17
const brasileirao2027 = [
  3458, 7632, 9967, 874, 3456, 2022, 819, 3445, 6273, 9169,
  2029, 6079, 2674, 2026, 3454, 3457, 18127, 6270, 9973, 6272,
].map(id => {
  const club = clubById(id);
  if (!club) throw new Error(`Unknown Brasileirão 2027 club ${id}`);
  const { name, shortName, tla, crest } = club;
  return { id, name, shortName, tla, crest };
});

// Server only. Pin the season so promotion and relegation cannot change an existing ballot.
// Pass these teams to the voting UI as props, keeping the full club registry off the client.
export const POLLS = POLL_LIST.map(poll => poll.kind === "binary" ? poll : ({
  ...poll,
  clubs: (poll.code === "BSA" ? brasileirao2027 : rosterTeams(poll.code, 2026)).sort((a, b) => a.name.localeCompare(b.name, "en")),
}));

export type Poll = (typeof POLLS)[number];
export type BinaryPoll = Extract<Poll, { kind: "binary" }>;
export type FansPoll = Extract<Poll, { kind: "fans" }>;
export type PollState = { total: number; vote?: number; counts?: Record<number, number> };
export type PollStates = Record<string, PollState>;
