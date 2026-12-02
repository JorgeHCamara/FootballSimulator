import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import type { SiteLocale } from "../config/leagues.ts";
import type { Team, TeamId } from "../engine/types.ts";
import { chanceAnchor, leagueOutcomes, outcomeChance } from "../lib/chancePages.ts";
import { leagueChanceText, type ChanceTranslators } from "../lib/chanceText.ts";
import { loadLeague } from "../lib/clubPage.ts";
import type { FaqItem } from "../lib/site.ts";
import { ChanceRace } from "./ChanceRace.tsx";
import type { GridChanceLinks } from "./ProbabilityGrid.tsx";

/** How many clubs each race shows: the likeliest; the rest are in the simulator's chances table, linked to their pages. */
export const RACE_TOP = 3;
import { zoneHex } from "./zones.ts";

/**
 * Every club's chance of each outcome the league has (title, promotion, play-offs, relegation), from the shared
 * outlook the club pages read: what the league's own chance pages showed before issue #171 folded them into the
 * league page's Chances view. Rendered by the server (the races are in the HTML whichever view is open), each
 * race with its own anchor (#chances-title), and the FAQ answers they carried, for the page's FAQ.
 * Null for a league without club pages or an outlook.
 */
export async function chanceRacesSlot({ slug, locale }: { slug: string; locale: SiteLocale }): Promise<{ node: ReactNode; faq: FaqItem[]; links: GridChanceLinks } | null> {
  const loaded = await loadLeague(slug);
  if (!loaded) return null;
  const outcomes = leagueOutcomes(loaded.outlook);
  if (!outcomes.length) return null;
  const [t, tc, tz] = await Promise.all([getTranslations("Chances"), getTranslations("Club"), getTranslations("Zones")]);
  const tr: ChanceTranslators = { t: t as never, tc: tc as never, tz: tz as never };
  const { league, data, outlook } = loaded;
  const short = new Map(data.teams.map((x) => [x.id, x.shortName]));
  const teams = new Map<TeamId, Team>(data.teams.map((x) => [x.id, x]));
  const count = new Intl.NumberFormat(locale).format(outlook.iterations);
  const races = outcomes.map((outcome) => ({ outcome, text: leagueChanceText(loaded, outcome, locale, (id) => short.get(id) ?? "", tr) }));
  const zone = (outcome: (typeof outcomes)[number]) => outcomeChance([...outlook.clubs.values()].find((c) => outcomeChance(c, outcome))!, outcome)!.zone;
  const node = (
    <section className="space-y-6 pt-6" data-testid="hub-chances">
      <div className="space-y-1">
        <h2 className="text-xl font-bold tracking-tight">{t("hub.title", { league: league.name })}</h2>
        <p className="max-w-3xl text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">{t("hub.intro")}</p>
      </div>
      {races.map(({ outcome, text }) => (
        <section key={outcome} id={chanceAnchor(outcome)} className="space-y-3" data-testid="hub-chance" data-outcome={outcome}>
          <h3 className="text-lg font-bold tracking-tight">{text.h1}</h3>
          {text.lead && <p className="max-w-3xl text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">{text.lead}</p>}
          {/* The three likeliest (issue #173): every club's chance is in the table above, each linking to its own page. */}
          <ChanceRace rows={text.rows.slice(0, RACE_TOP)} teams={teams} outcome={outcome} color={zoneHex(zone(outcome))} lang={locale} standing={(position, points) => t("standing", { position, points })} />
        </section>
      ))}
      <p className="text-xs text-zinc-500">
        {t("hub.top")} {tc("chancesNote", { count })}
      </p>
    </section>
  );
  // Each race's own question and answer, then how they're worked out (once: the first outcome's wording), how often
  // they change and that they aren't betting odds.
  const [first] = races;
  const faq = [...races.map(({ text }) => text.faq[0]!), ...first!.text.faq.slice(1)];
  // The simulator's chances table (src/components/ProbabilityGrid.tsx): which of each club's chance pages exist (a
  // club chance page needs the club's own headline chance of it), and which kind of title the league's is.
  const titleRace = races.find((r) => r.outcome === "title");
  const links: GridChanceLinks = {
    clubs: Object.fromEntries([...outlook.clubs.values()].flatMap((c) => (c.team.page ? [[c.team.id, outcomes.filter((o) => outcomeChance(c, o))]] : []))),
    ...(titleRace ? { title: titleRace.text.key === "titlePlayoff" ? "playoff" : "table" } : {}),
  };
  return { node, faq, links };
}
