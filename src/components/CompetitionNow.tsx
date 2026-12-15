import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { COMPETITIONS, type CompetitionConfig } from "../config/competitions.ts";
import type { CupConfig } from "../config/cups.ts";
import type { LeagueConfig, SiteLocale } from "../config/leagues.ts";
import type { Team, TeamId } from "../engine/types.ts";
import { Icon } from "./Icon.tsx";
import { IntentLink } from "./IntentLink.tsx";
import { listOf, ordinal, percent } from "../lib/clubText.ts";
import { competitionGender, cupNowLines, twoLegRounds, leagueNowLines, nowFaq, relatedCompetitions, type CupNow, type LeagueNow, type NowFormat } from "../lib/competitionNow.ts";

/** The section's numbers and names in the page's language. */
export async function nowFormat(teams: readonly Pick<Team, "id" | "name">[], lang: SiteLocale): Promise<NowFormat> {
  const names = new Map<TeamId, string>(teams.map((t) => [t.id, t.name]));
  const number = new Intl.NumberFormat(lang);
  // A round as the simulator names it (Simulator.matchday).
  const sim = await getTranslations("Simulator");
  return { name: (id) => names.get(id) ?? "", ordinal: (n) => ordinal(n, lang), percent: (share) => percent(share, lang), number: (n) => number.format(n), matchday: (n) => sim("matchday", { number: n }) };
}

/** The FAQ items the section's data answers (the page adds them to its FAQ and its structured data). */
export async function competitionNowFaq(
  input: { league?: LeagueNow; cup?: CupNow },
  teams: readonly Pick<Team, "id" | "name">[],
  values: { competition: string; season: string },
  lang: SiteLocale,
): Promise<{ q: string; a: string }[]> {
  const [t, tc] = await Promise.all([getTranslations("Now"), getTranslations("Cup")]);
  return nowFaq(input, { ...values, g: competitionGender(values.competition) }, t as never, await nowFormat(teams, lang), (key) => tc(`round.${key}` as never));
}

/**
 * "{Competition} right now": the season so far from the page's own data (src/lib/competitionNow.ts), how
 * FootSimu models the competition (from its config), and links to the competitions it is tied to. Server HTML.
 */
export async function CompetitionNow({
  competition,
  league,
  cup,
  teams,
  lang,
  part,
  collapsible,
  children,
}: {
  collapsible?: boolean;
  competition: CompetitionConfig;
  league?: LeagueNow;
  cup?: CupNow;
  teams: readonly Pick<Team, "id" | "name">[];
  lang: SiteLocale;
  /**
   * One part as a card of its own (the league page's Info & FAQ view, issue #257 mockup): the season so far (with
   * `children` above its lines: the page's intro), how FootSimu models it, or the related competitions.
   */
  part?: "now" | "model" | "links";
  children?: ReactNode;
}) {
  const [t, tc, tCountry] = await Promise.all([getTranslations("Now"), getTranslations("Cup"), getTranslations("Countries")]);
  const tr = t as never as (key: string, values?: Record<string, string | number>) => string;
  const f = await nowFormat(teams, lang);
  const g = competitionGender(competition.name);
  const round = (key: string) => tc(`round.${key}` as never);
  const lines = league ? leagueNowLines(league, tr, f) : cup ? cupNowLines(cup, tr, round as never) : [];
  const isCup = "kind" in competition && competition.kind === "cup";
  const model = isCup
    ? (() => {
        const c = competition as CupConfig;
        // The rounds' names with their articles, and the verb's number from the names themselves (src/lib/competitionNow.ts).
        const twoLegs = twoLegRounds(c.rounds.filter((r) => r.legs === 2).map((r) => round(r.key)), lang);
        const venue = c.rounds.at(-1)?.venue;
        return t("modelCup", {
          competition: c.name,
          g,
          rounds: c.rounds.length,
          twoLegs: twoLegs ? t("modelTwoLegs", twoLegs) : "",
          venue: venue ? t("modelVenue", { venue }) : "",
        });
      })()
    : (() => {
        const l = competition as LeagueConfig;
        if (l.continental) return t("modelContinental", { competition: l.name, g });
        const order = l.tiebreakers.filter((x) => x !== "points" && x !== "seeded").map((x) => t(`tiebreak.${x}` as never));
        return t("modelLeague", { competition: l.name, g, tiebreakers: listOf(order, lang) });
      })();
  const related = relatedCompetitions(competition as never, COMPETITIONS as never) as { country: CompetitionConfig[]; continental: CompetitionConfig[]; feeders: CompetitionConfig[] };
  const country = (name: string) => (tCountry.has(name as never) ? tCountry(name as never) : name);
  const groups = [
    { key: "country", title: t("relatedCountry", { country: country(competition.country) }), list: related.country },
    { key: "continental", title: t("relatedContinental"), list: related.continental },
    { key: "feeders", title: t("relatedFeeders"), list: related.feeders },
  ].filter((g) => g.list.length);
  if (part === "now" || part === "model") {
    const current = part === "now";
    const title = current ? t("title", { competition: competition.name }) : t("modelTitle", { competition: competition.name, g });
    const body = current ? (
      <>
        {children}
        {lines.length > 0 && (
          <ul className="now-lines text-xs" data-testid="competition-now-lines">
            {lines.map((line, i) => <li key={i}>{line}</li>)}
          </ul>
        )}
      </>
    ) : (
      <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-300" data-testid="competition-model">{model}</p>
    );
    const id = current ? "competition-now" : undefined;
    return collapsible ? (
      <details data-testid={id}>
        <summary>
          <Icon name={current ? "calendar-days" : "chart-column"} size={18} />
          <h2>{title}</h2>
          <Icon name="chevron-down" size={18} />
        </summary>
        {body}
      </details>
    ) : (
      <section className={current ? "lp-card space-y-3 p-5" : "lp-card space-y-2 p-5"} data-testid={id}>
        <h2 className="lp-h2">{title}</h2>
        {body}
      </section>
    );
  }
  if (part === "links")
    return groups.length ? (
      <section className="lp-card divide-y divide-zinc-100 p-5 dark:divide-zinc-800">
        {groups.map((g) => (
          <div key={g.key} className="py-2.5 first:pt-0 last:pb-0" data-testid={`competition-related-${g.key}`}>
            <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-zinc-400">{g.title}</h3>
            <ul className={`lp-pills ${g.key === "country" ? "" : "lp-pills-blue"}`}>
              {g.list.map((c) => (
                <li key={c.code}>
                  <IntentLink href={`/${c.slug}`}>{c.simulatorName[lang]}</IntentLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>
    ) : null;
  if (!lines.length && !groups.length) return null;
  return (
    <section className="space-y-3 pt-8" data-testid="competition-now">
      <h2 className="text-xl font-bold tracking-tight">{t("title", { competition: competition.name })}</h2>
      {lines.length > 0 && (
        <ul className="now-lines" data-testid="competition-now-lines">
          {lines.map((line, i) => (
            <li key={i}>{line}</li>
          ))}
        </ul>
      )}
      <h3 className="pt-2 text-sm font-semibold">{t("modelTitle", { competition: competition.name, g })}</h3>
      <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-400" data-testid="competition-model">
        {model}
      </p>
      {groups.map((g) => (
        <div key={g.key} className="space-y-1.5 pt-1" data-testid={`competition-related-${g.key}`}>
          <h3 className="text-sm font-semibold">{g.title}</h3>
          <ul className="now-links">
            {g.list.map((c) => (
              <li key={c.code}>
                <IntentLink href={`/${c.slug}`}>{c.simulatorName[lang]}</IntentLink>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
