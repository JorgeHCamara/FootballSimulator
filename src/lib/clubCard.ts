import { getTranslations } from "next-intl/server";
import type { SiteLocale } from "../config/leagues.ts";
import { cardNotFound, crestsDrawn, type CardCache } from "./cardCache.ts";
import { firstCardThatRenders } from "./cardFallback.ts";
import type { CardNote } from "./cardPerf.ts";
import { cardLeague, standInCard } from "./cards.ts";
import { cardSnapshot, snapshotCache } from "./cardSnapshot.ts";
import { clubCardChances, loadClub } from "./clubPage.ts";
import { ordinal, placeRange } from "./clubText.ts";
import { crestDataUri } from "./cardCrests.ts";
import { renderClubCard, type ClubCardText } from "./shareCard.tsx";

/** A club card's snapshot: its text, and its crest by address (drawn when the card is). */
export interface ClubSnapshot {
  text: Omit<ClubCardText, "crest">;
  crestUrl?: string;
}

/** A club card's snapshot from the cached league data and season run (cache-only), or null for no such club. */
async function takeClub(lang: SiteLocale, leagueSlug: string, teamSlug: string): Promise<ClubSnapshot | null> {
  const loaded = await loadClub(leagueSlug, teamSlug);
  if (!loaded) return null;
  const [t, tz, tc] = await Promise.all([
    getTranslations({ locale: lang, namespace: "Club" }),
    getTranslations({ locale: lang, namespace: "Zones" }),
    getTranslations({ locale: lang, namespace: "Simulator" }),
  ]);
  const { league, outlook, club, team, season } = loaded;
  return {
    text: {
      heading: t("card.forecast").toUpperCase(),
      league: `${league.name} · ${season}`,
      club: team.name,
      tla: team.tla,
      standing: `${t("card.current")} · ${ordinal(club.row.position, lang)} · ${club.row.points} ${tc("points")}`,
      finishLabel: t("likeliest"),
      finish: placeRange(club.likelyRange.from, club.likelyRange.to, lang),
      chances: clubCardChances(loaded, lang, t as never, tz as never),
      basedOn: t("card.basedOn", { count: new Intl.NumberFormat(lang).format(outlook.iterations) }),
    },
    ...(team.crest ? { crestUrl: team.crest } : {}),
  };
}

/** A club page's card: its crest and name, where it stands and its chances (the page's own numbers, up to a day old). */
export async function clubCard(locale: string, leagueSlug: string, teamSlug: string, note: CardNote = {}): Promise<Response> {
  const where = cardLeague(locale, leagueSlug);
  if (!where) return cardNotFound();
  const { lang, league } = where;
  // Version only club snapshots so the new layout never reads the old labels and colours.
  const snap = await cardSnapshot(league.code, ["club", league.code, teamSlug, lang, "forecast-v2"], () => takeClub(lang, leagueSlug, teamSlug));
  if ("notFound" in snap) return cardNotFound();
  if ("missing" in snap) {
    note.snapshot = "missing";
    return standInCard(lang, league);
  }
  note.snapshot = snap.from;
  const { text, crestUrl } = snap.value;
  // A crest that fails or takes too long: the initials, kept briefly (crestDataUri never throws).
  const crest = await crestDataUri(crestUrl);
  // Yesterday's snapshot (from before new results): briefly, as a card missing its crest.
  const cache: CardCache = crestsDrawn([[crestUrl, crest]]) ? snapshotCache(snap.from, "live") : "brief";
  const card = (withCrest: boolean) => renderClubCard({ ...text, ...(withCrest && crest ? { crest } : {}) }, cache);
  // With the crest; if it can't be drawn, with the initials; then the branded card.
  return firstCardThatRenders([() => card(true), () => card(false), () => standInCard(lang, league)]);
}

