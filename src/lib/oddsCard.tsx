import { zoneHex } from "../components/zones.ts";
import type { SiteLocale } from "../config/leagues.ts";
import { cardNotFound, crestsDrawn, type CardCache } from "./cardCache.ts";
import { firstCardThatRenders } from "./cardFallback.ts";
import type { CardNote } from "./cardPerf.ts";
import { cardLeague, standInCard } from "./cards.ts";
import { cardSnapshot, snapshotCache } from "./cardSnapshot.ts";
import { percent } from "./clubText.ts";
import { loadReport, type LoadedReport } from "./oddsPage.ts";
import { moversCardSections, type Category, type Change } from "./oddsReports.ts";
import { dateLocale, reportText } from "./oddsText.ts";
import { crestDataUri } from "./cardCrests.ts";
import { renderMoversCard, renderOddsCard, type MoverCardRow, type MoversCardText, type OddsCardText } from "./shareCard.tsx";

/*
 * The odds reports' cards (their opengraph-image routes and the movers-image
 * route are only their doors), drawn from card snapshots
 * (src/lib/cardSnapshot.ts) taken from what the pages have already cached
 * (src/lib/cacheOnly.ts). A round's report never changes after it ("final");
 * the latest moves on with the next round ("live").
 */

type Row = Omit<OddsCardText["rows"][number], "crest"> & { crestUrl?: string };
type MoverRow = Omit<MoverCardRow, "crest"> & { crestUrl?: string };

/** A report card's snapshot, or a movers card's (its report's card when the round has no changes to show). */
export type ReportSnapshot =
  | { kind: "report"; text: Omit<OddsCardText, "rows"> & { rows: Row[] } }
  | { kind: "movers"; text: Omit<MoversCardText, "sections"> & { sections: { name: string; color: string; up: MoverRow[]; down: MoverRow[] }[] } };

const reportDate = (loaded: LoadedReport, lang: SiteLocale) =>
  new Intl.DateTimeFormat(dateLocale(lang), { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${loaded.report.snapshot.date}T12:00:00Z`));

/** The report card's text: the race after the round, the top five with their changes. */
async function reportSnapshot(loaded: LoadedReport, lang: SiteLocale): Promise<ReportSnapshot> {
  const { t, race, round: roundName, season, count } = await reportText(loaded, lang);
  const { report, teams, league } = loaded;
  const raceName = race(report.lead);
  const rows = report.race.series.map((s): Row => {
    const team = teams.get(s.teamId);
    const change = report.rows.find((r) => r.teamId === s.teamId)?.values[report.lead.kind];
    return {
      name: team?.shortName ?? "",
      tla: team?.tla ?? "",
      ...(team?.crest ? { crestUrl: team.crest } : {}),
      value: percent(change?.now ?? 0, lang),
      share: change?.now ?? 0,
      ...(change?.delta ? { delta: { text: t("deltaPoints", { sign: change.delta > 0 ? "+" : "−", n: Math.abs(change.delta) }), up: change.delta > 0, good: report.lead.kind === "relegation" ? change.delta < 0 : change.delta > 0 } } : {}),
    };
  });
  return {
    kind: "report",
    text: {
      pill: `${league.name} ${season}`.toUpperCase(),
      title: t("card.title", { race: raceName.charAt(0).toUpperCase() + raceName.slice(1), round: roundName }),
      date: t("asOf", { date: reportDate(loaded, lang) }),
      rows,
      basedOn: t("card.basedOn", { count }),
      cta: t("card.cta"),
    },
  };
}

/** The movers card's text (moversCardSections): each race's biggest risers and fallers. */
async function moversSnapshot(loaded: LoadedReport, lang: SiteLocale): Promise<ReportSnapshot> {
  const { t, topic, round: roundName, season, count } = await reportText(loaded, lang);
  const { report, teams, league } = loaded;
  const row = (c: Change, category: Category): MoverRow => {
    const team = teams.get(c.teamId);
    const up = c.delta! > 0;
    return {
      name: team?.shortName ?? "",
      tla: team?.tla ?? "",
      ...(team?.crest ? { crestUrl: team.crest } : {}),
      from: percent(c.before ?? 0, lang),
      to: percent(c.now, lang),
      // Up is good, except for relegation.
      delta: { text: t("deltaPoints", { sign: up ? "+" : "−", n: Math.abs(c.delta!) }), up, good: category.kind === "relegation" ? !up : up },
    };
  };
  return {
    kind: "movers",
    text: {
      pill: `${league.name} ${season}`.toUpperCase(),
      title: t("card.moversTitle", { round: roundName }),
      date: t("asOf", { date: reportDate(loaded, lang) }),
      up: t("up"),
      down: t("down"),
      sections: moversCardSections(report).map((s) => ({
        name: s.category.kind === "continental" ? topic(s.category) : t(`category.${s.category.kind}`),
        color: zoneHex(s.category.zone),
        up: s.up.map((c) => row(c, s.category)),
        down: s.down.map((c) => row(c, s.category)),
      })),
      basedOn: t("card.basedOn", { count }),
      cta: t("card.cta"),
    },
  };
}

/** Each crest a snapshot asks for, by address (drawn once each, at most a few seconds: crestDataUri never throws). */
async function crestsOf(urls: (string | undefined)[]): Promise<Map<string, string | undefined>> {
  const unique = [...new Set(urls.filter((u): u is string => Boolean(u)))];
  return new Map(await Promise.all(unique.map(async (u) => [u, await crestDataUri(u)] as const)));
}

/** Draws a snapshot: with the crests; if one can't be drawn, with the clubs' initials; then the branded card. */
async function drawReport(snap: ReportSnapshot, cache: CardCache, stand: () => Promise<Response>): Promise<Response> {
  const withCrest = <T extends { crestUrl?: string }>({ crestUrl, ...rest }: T, crests: Map<string, string | undefined> | undefined) => {
    const crest = crestUrl ? crests?.get(crestUrl) : undefined;
    return { ...rest, ...(crest ? { crest } : {}) };
  };
  if (snap.kind === "report") {
    const urls = snap.text.rows.map((r) => r.crestUrl);
    const crests = await crestsOf(urls);
    // Each crest asked for, drawn or not: a card missing one is kept only briefly.
    const kept = crestsDrawn(urls.map((u) => [u, u ? crests.get(u) : undefined])) ? cache : "brief";
    const card = (c?: Map<string, string | undefined>) => renderOddsCard({ ...snap.text, rows: snap.text.rows.map((r) => withCrest(r, c)) }, kept);
    return firstCardThatRenders([() => card(crests), () => card(undefined), stand]);
  }
  const urls = snap.text.sections.flatMap((s) => [...s.up, ...s.down].map((r) => r.crestUrl));
  const crests = await crestsOf(urls);
  const kept = crestsDrawn(urls.map((u) => [u, u ? crests.get(u) : undefined])) ? cache : "brief";
  const card = (c?: Map<string, string | undefined>) =>
    renderMoversCard({ ...snap.text, sections: snap.text.sections.map((s) => ({ ...s, up: s.up.map((r) => withCrest(r, c)), down: s.down.map((r) => withCrest(r, c)) })) }, kept);
  return firstCardThatRenders([() => card(crests), () => card(undefined), stand]);
}

/**
 * A report's card (its latest without `round`): 404 for an unknown language,
 * league or round, the branded card (briefly) when nothing is cached to draw
 * it from.
 */
export async function oddsCardImage(locale: string, leagueSlug: string, round?: number, note: CardNote = {}): Promise<Response> {
  const where = cardLeague(locale, leagueSlug);
  if (!where) return cardNotFound();
  const { lang, league } = where;
  const snap = await cardSnapshot(league.code, ["odds", league.code, round === undefined ? "latest" : String(round), lang], async () => {
    const loaded = await loadReport(leagueSlug, round);
    return loaded ? reportSnapshot(loaded, lang) : null;
  });
  if ("notFound" in snap) return cardNotFound();
  if ("missing" in snap) {
    note.snapshot = "missing";
    return standInCard(lang, league);
  }
  note.snapshot = snap.from;
  // Yesterday's snapshot (from before new results): briefly.
  return drawReport(snap.value, snapshotCache(snap.from, round === undefined ? "live" : "final"), () => standInCard(lang, league));
}

/**
 * A round's biggest-movers card (moversCardSections): 404 for an unknown
 * language, league or round; the report's card when the round has no changes
 * to show (the season's first report, or the first after a model change).
 */
export async function moversCardImage(locale: string, leagueSlug: string, round: number, note: CardNote = {}): Promise<Response> {
  const where = cardLeague(locale, leagueSlug);
  if (!where) return cardNotFound();
  const { lang, league } = where;
  const snap = await cardSnapshot(league.code, ["movers", league.code, String(round), lang], async () => {
    const loaded = await loadReport(leagueSlug, round);
    if (!loaded) return null;
    return moversCardSections(loaded.report).length ? moversSnapshot(loaded, lang) : reportSnapshot(loaded, lang);
  });
  if ("notFound" in snap) return cardNotFound();
  if ("missing" in snap) {
    note.snapshot = "missing";
    return standInCard(lang, league);
  }
  note.snapshot = snap.from;
  return drawReport(snap.value, snapshotCache(snap.from, "final"), () => standInCard(lang, league));
}
