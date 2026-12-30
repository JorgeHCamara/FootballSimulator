import { getTranslations } from "next-intl/server";
import type { LeagueConfig, SiteLocale } from "../config/leagues.ts";
import { leagueTimeZone } from "../config/timezones.ts";
import { outcomeProbabilities } from "../engine/match.ts";
import { cardNotFound, crestsDrawn, type CardCache } from "./cardCache.ts";
import { firstCardThatRenders } from "./cardFallback.ts";
import type { CardNote } from "./cardPerf.ts";
import { cardLeague, standInCard } from "./cards.ts";
import { cardSnapshot, snapshotCache } from "./cardSnapshot.ts";
import { clubById } from "./clubRegistry.ts";
import { outlookSetup, peekLeagueOutlook } from "./clubOutlook.ts";
import { percent } from "./clubText.ts";
import { badgeId } from "./crestImage.ts";
import { matchCardDate } from "./kickoffText.ts";
import { getLeagueData, getPastSeasonData } from "./leagueData.ts";
import { gameXg, preMatchModel } from "./matchPreview.ts";
import { findMatch, slugDate } from "./matches.ts";
import { matchCrest, renderMatchCard, type MatchCardText } from "./matchCardImage.tsx";

type MatchSide = Omit<MatchCardText["home"], "crest" | "colors"> & { crestUrl?: string };

/** A match card's snapshot: its text, its clubs' crests by address, and whether the game is over (its card then never changes). */
export interface MatchSnapshot {
  text: Omit<MatchCardText, "home" | "away"> & { home: MatchSide; away: MatchSide };
  played: boolean;
}

/**
 * A match card's snapshot from the cached league data (cache-only; last
 * season's for an older game), or null for no such game. The model's odds
 * as the page works them out (the model at kick-off: preMatchModel), and the
 * final score once the league's data has it; no season run is read and the
 * game's live state isn't followed (the page does: the card may be a few days
 * behind it).
 */
async function takeMatch(lang: SiteLocale, league: LeagueConfig, matchSlug: string): Promise<MatchSnapshot | null> {
  const current = await getLeagueData(league);
  let data = current;
  let found = findMatch(league, current, matchSlug);
  if (!found && current.seasonYear !== undefined && current.fixtures.length) {
    const first = Math.min(...current.fixtures.map((f) => Date.parse(f.utcDate)));
    if (slugDate(matchSlug) < first) {
      const past = await getPastSeasonData(league, current.seasonYear - 1);
      const inPast = past && findMatch(league, past, matchSlug);
      if (past && inPast) {
        data = past;
        found = inPast;
      }
    }
  }
  if (!found) return null;
  // A game moved to another day: its page redirects there, its card is the same game's.
  const match = "match" in found ? found.match : found.moved;
  const { home, away, fixture } = match;
  // The league's model now, as the page's outlook has it (the same setup), unless a later game has been played.
  const model = preMatchModel(league, data, fixture, peekLeagueOutlook(league, data)?.outlook?.model ?? outlookSetup(league, data)?.model ?? null);
  if (!model) return null;
  const odds = outcomeProbabilities(gameXg(model, fixture), model.rho ?? 0);
  const t = await getTranslations({ locale: lang, namespace: "Match" });
  const timeZone = leagueTimeZone(league.code);
  const result = fixture.result;
  const date = matchCardDate(fixture.utcDate, lang === "en" ? "en-GB" : lang, timeZone, Boolean(result));
  const side = (team: typeof home): MatchSide => ({ name: team.name, shortName: team.shortName, tla: team.tla, ...(team.crest ? { crestUrl: team.crest } : {}) });
  const chance = (share: number) => ({ value: percent(share, lang), share });
  return {
    played: Boolean(result),
    text: {
      league: league.name,
      flag: league.flag,
      home: side(home),
      away: side(away),
      date,
      ...(result ? { result: { home: result.home, away: result.away, label: t("card.fullTime") } } : {}),
      oddsTitle: t(result ? "card.preMatch" : "predictionTitle"),
      draw: t("draw"),
      odds: [chance(odds.home), chance(odds.draw), chance(odds.away)],
    },
  };
}

/** A match page's card: the two clubs, the match date, and the model's win/draw/loss chances (with the final score once played). */
export async function matchCard(locale: string, leagueSlug: string, matchSlug: string, note: CardNote = {}): Promise<Response> {
  const where = cardLeague(locale, leagueSlug);
  if (!where) return cardNotFound();
  const { lang, league } = where;
  const snap = await cardSnapshot(league.code, ["match", "v3", league.code, matchSlug, lang], () => takeMatch(lang, league, matchSlug));
  if ("notFound" in snap) return cardNotFound();
  if ("missing" in snap) {
    note.snapshot = "missing";
    return standInCard(lang, league);
  }
  note.snapshot = snap.from;
  const { text, played } = snap.value;
  const [homeCrest, awayCrest] = await Promise.all([matchCrest(text.home.crestUrl), matchCrest(text.away.crestUrl)]);
  // A played game's card never changes (the score, and the prediction as it stood at kick-off): kept for good once
  // both crests are on it. Until then its odds move with the league; without a crest, briefly.
  // Yesterday's snapshot (from before new results): briefly, even for a played game (never for good).
  const cache: CardCache = !crestsDrawn([[text.home.crestUrl, homeCrest], [text.away.crestUrl, awayCrest]]) ? "brief" : snapshotCache(snap.from, played ? "final" : "live");
  const side = ({ crestUrl, ...rest }: MatchSide, crest: string | undefined) => {
    const id = badgeId(crestUrl);
    return { ...rest, colors: id ? clubById(id)?.colors : undefined, crest };
  };
  return firstCardThatRenders([
    () => renderMatchCard({ ...text, home: side(text.home, homeCrest), away: side(text.away, awayCrest) }, cache),
    () => renderMatchCard({ ...text, home: side(text.home, undefined), away: side(text.away, undefined) }, cache),
    () => standInCard(lang, league),
  ]);
}
