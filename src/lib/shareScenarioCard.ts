import { getTranslations } from "next-intl/server";
import { getLeagueBySlug, type ZoneKind } from "../config/leagues.ts";
import type { TeamId } from "../engine/types.ts";
import { CARD_NOT_FOUND_HEADERS, cardNotFound, crestsDrawn } from "./cardCache.ts";
import { firstCardThatRenders } from "./cardFallback.ts";
import type { CardNote } from "./cardPerf.ts";
import { cardLang, standInCard } from "./cards.ts";
import { cacheOnly, isNotCached } from "./cacheOnly.ts";
import { cardRows, scenarioTable } from "./scenario.ts";
import { crestDataUri } from "./cardCrests.ts";
import { renderShareCard } from "./shareCard.tsx";
import { loadSharedScenario, type SharedScenario } from "./sharedScenario.ts";
import { shareCardSupported } from "./splitSetup.ts";

/**
 * The share card: the predicted table from the scenario in the link (nothing
 * is stored), drawn from the league's cached data (cache-only: src/lib/
 * cacheOnly.ts) and without simulating anything (scenarioTable: the page's
 * own Chances tab runs the 10,000 seasons, in the browser). The same link
 * always shows the same card: kept a year by the CDN.
 *
 * An unknown language or league is a 404; a link that holds no readable
 * scenario (broken, or from another season) is sent to the league's own card
 * (drawn at build time: nothing is drawn here); a league whose data isn't
 * cached yet gets the branded card, briefly.
 */
export async function shareScenarioCard(locale: string, leagueSlug: string, code: string, note: CardNote = {}): Promise<Response> {
  const lang = cardLang(locale);
  const league = getLeagueBySlug(leagueSlug);
  if (!lang || !league || !shareCardSupported(league)) return cardNotFound();
  let shared: SharedScenario | undefined;
  try {
    shared = await cacheOnly(() => loadSharedScenario(leagueSlug, code));
  } catch (error) {
    if (!isNotCached(error)) console.warn(`share card ${leagueSlug}:`, error);
    note.snapshot = "missing";
    return standInCard(lang, league);
  }
  const outcome = shared?.predictions ? scenarioTable(shared.league, shared.data, shared.predictions) : null;
  if (!shared || !outcome) {
    return new Response(null, { status: 307, headers: { Location: `/${lang}/${league.slug}/opengraph-image`, ...CARD_NOT_FOUND_HEADERS } });
  }
  note.snapshot = "none";
  const [t, tz] = await Promise.all([getTranslations({ locale: lang, namespace: "ShareCard" }), getTranslations({ locale: lang, namespace: "Zones" })]);
  const season = shared.data.season;
  const teams = new Map(shared.data.teams.map((team) => [team.id, team]));
  const { headline } = outcome;
  const team = teams.get(headline.teamId)?.shortName ?? "";
  const zones = Object.fromEntries((["title", ...outcome.places.map((z) => z.kind)] as ZoneKind[]).map((kind) => [kind, tz(kind)])) as Partial<Record<ZoneKind, string>>;
  // Each row's crest beside its name (one that fails or takes too long: none; crestDataUri never throws).
  const crests = new Map<TeamId, string>();
  const shown = cardRows(outcome.rows).flatMap((row) => (row === "gap" ? [] : [row]));
  await Promise.all(
    shown.map(async (row) => {
      const crest = await crestDataUri(teams.get(row.teamId)?.crest);
      if (crest) crests.set(row.teamId, crest);
    }),
  );
  const card = (withCrests: boolean) =>
    renderShareCard({
      league: shared.league,
      outcome,
      teams,
      ...(withCrests ? { crests } : {}),
      // Every crest on it, or kept only briefly.
      cache: crestsDrawn(shown.map((row) => [teams.get(row.teamId)?.crest, crests.get(row.teamId)] as const)) ? "final" : "brief",
      text: {
        pill: `${shared.league.name} ${season}`.toUpperCase(),
        myPrediction: t("myPrediction"),
        headline: t(headline.kind === "relegated" ? "relegated" : headline.kind === "top" ? "top" : "champions", { team }),
        cta: t("cta"),
        columns: { position: t("position"), team: t("team"), points: t("points") },
        zones,
      },
    });
  // With the crests; if one can't be drawn, names only; then the branded card.
  return firstCardThatRenders([() => card(true), () => card(false), () => standInCard(lang, league)]);
}
