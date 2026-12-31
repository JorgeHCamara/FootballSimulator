import { useTranslations } from "next-intl";
import { activeEvent, catalogue, type ClubEvents } from "../engine/clubEvents.ts";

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
