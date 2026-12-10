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
  // The league page (issue #257 mockup): the heading across the view, each race a card (its three likeliest, its
  // sentence under its title), the note under them.
  const node = (
    <section className="space-y-4" data-testid="hub-chances">
      <div className="space-y-0.5">
        <h2 className="lp-h2">{t("hub.title", { league: league.name })}</h2>
        <p className="lp-sub">{t("hub.intro")}</p>
      </div>
      {races.map(({ outcome, text }) => (
        <section key={outcome} id={chanceAnchor(outcome)} className="lp-card scroll-mt-40 p-4" data-testid="hub-chance" data-outcome={outcome}>
          <div className="mb-1 flex items-center justify-between gap-2">
            <h3 className="lp-h2 flex min-w-0 items-center gap-2">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: zoneHex(zone(outcome)) }} />
              {text.h1}
            </h3>
            <span className="shrink-0 text-[11px] text-zinc-400">{t("hub.sims", { count })}</span>
          </div>
          {text.lead && <p className="lp-sub mb-3">{text.lead}</p>}
          {/* The three likeliest (issue #173): every club's chance is in the table, each linking to its club's page. */}
          <ChanceRace compact rows={text.rows.slice(0, RACE_TOP)} teams={teams} outcome={outcome} link="club" color={zoneHex(zone(outcome))} lang={locale} standing={(position, points) => t("standing", { position, points })} />
        </section>
      ))}
      <p className="text-[11px] text-zinc-500">
        {t("hub.top")} {tc("chancesNote", { count })}
      </p>
    </section>
  );
  // Each race's own question and answer, then how they're worked out (once: the first outcome's wording), how often
  // they change and that they aren't betting odds.
  const [first] = races;
  const faq = [...races.map(({ text }) => text.faq[0]!), ...first!.text.faq.slice(1)];
  // The simulator's chances table (src/components/ProbabilityGrid.tsx): where the races start, and which kind of title the league's is.
  const titleRace = races.find((r) => r.outcome === "title");
  const links: GridChanceLinks = {
    races: `#${chanceAnchor(outcomes[0]!)}`,
    ...(titleRace ? { title: titleRace.text.key === "titlePlayoff" ? "playoff" : "table" } : {}),
  };
  return { node, faq, links };
}
