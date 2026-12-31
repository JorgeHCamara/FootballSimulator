import { useTranslations } from "next-intl";
import { activeEvent, catalogue, lastSeason, type ClubEvents } from "../engine/clubEvents.ts";

type Milestone = "promoted" | "relegated" | "podium" | "last" | "ongoing";
type Headline = { club: number; story: string; priority: number };

export function ActiveProject({ events, id, year, offer }: {
  events?: ClubEvents; id: number; year: number; offer?: boolean;
}) {
  const t = useTranslations("ClubNews");
  const e = activeEvent(events, id, year);
  if (!e) return null;
  return (
    <span data-offer-news={offer ? "" : undefined} data-testid="active-club-event" className="block text-[11px] font-normal">
      {t(e[3] ? "revival" : e[2])} · {t("year", { year: year - e[1] + 1, total: catalogue[e[2]].overall.length })}
    </span>
  );
}

/** Resolve the news as it appeared at this boundary, including in old reviews.
 * Selecting a different club or country affects only the ordering. */
export function ClubNews({ events, completed, mine, name, local, milestone, career = false, final = false }: {
  events?: ClubEvents; completed: number; mine: number; name: (id: number) => string | undefined;
  local: (id: number) => boolean; milestone: (id: number) => Milestone | undefined;
  career?: boolean; final?: boolean;
}) {
  const t = useTranslations("ClubNews");
  if (!events) return null;
  const headlines: Headline[] = [];
  function add(club: number, story: string, priority: number) {
    if (name(club)) headlines.push({ club, story, priority: priority + (club === mine ? 10 : local(club) ? 5 : 0) });
  }
  const year = completed + 1;
  for (const e of events.starts) {
    const [id, start, kind, revival] = e;
    if (final || start > year || year > lastSeason(e)) continue;
    const title = t(revival ? "revival" : kind);
    if (start === year) {
      const timing = t("starts", { count: catalogue[kind].overall.length });
      add(id, title + " · " + timing + " " + t(`effect.${kind}`), 3);
    } else {
      const reason = milestone(id);
      if (!reason && id !== mine && lastSeason(e) !== year) continue;
      const timing = t("year", { year: year - start + 1, total: catalogue[kind].overall.length });
      add(id, title + " · " + t(reason ?? (year === lastSeason(e) ? "last" : "ongoing")) + " " + timing, 1);
    }
  }
  for (const [id, season] of events.breakthroughs ?? [])
    if (season === completed) add(id, t("breakthrough"), 2);
  if (!headlines.length) return null;
  headlines.sort((a,b) => b.priority - a.priority || a.club - b.club);
  const limit = career ? Number(headlines[0]!.club === mine) : 3;
  const line = ({ club, story }: Headline, i: number) => (
    <p key={i} className="mt-2 leading-relaxed"><strong>{name(club)}</strong> · {story}</p>
  );
  return (
    <section data-testid="club-news" className={career ? "rounded-xl bg-white/10 p-3 text-xs" : "rounded-xl bg-pitch-50 p-3 text-xs text-pitch-950 dark:bg-pitch-950 dark:text-pitch-100"}>
      <h3 className="font-bold">{t("title")}</h3>
      {headlines.slice(0, limit).map(line)}
      {headlines.length > limit && (
        <details className="mt-2">
          <summary className="cursor-pointer font-semibold">{t("more", { count: headlines.length - limit })}</summary>
          {headlines.slice(limit).map(line)}
        </details>
      )}
    </section>
  );
}
