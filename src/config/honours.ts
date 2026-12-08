/**
 * How a club's honours are worded where a history file counts the competition's predecessors (issue #235): the
 * Premier League's file holds the Football League First Division's seasons, so a title there is a top-flight title,
 * not a "Premier League" one. A league whose file has such seasons needs its tier here (the country comes from the file);
 * a test fails for a history file with predecessors and no tier, so a file is never worded by a name it wasn't played under.
 */

/** The tier of the competition each of these leagues' files is about (1 = top flight, 2 = second tier). */
export const HONOURS_TIER: Readonly<Record<string, 1 | 2>> = {
  "premier-league": 1,
  championship: 2,
  bundesliga: 1,
  "2-bundesliga": 2,
  "serie-a": 1,
  "ligue-1": 1,
};

/**
 * Files whose earlier competitions the site presents as the league's own (the Brasileirão's Taça Brasil, Robertão and
 * the rest, unified by the CBF as Série A titles), so they keep the league's name and no predecessor is listed. Série B and C
 * have one competition name each ("Campeonato Brasileiro Série B"), which is the league's own under its site name.
 */
export const HONOURS_UNIFIED: ReadonlySet<string> = new Set(["brasileirao", "brasileirao-serie-b", "brasileirao-serie-c"]);
