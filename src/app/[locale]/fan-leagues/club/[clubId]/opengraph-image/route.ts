import { fanClub } from "../../../../../../config/fanLeagues.ts";
import { requireLocale } from "../../../../../../lib/localeGuard.ts";
import { cardNotFound } from "../../../../../../lib/cardCache.ts";
import { timedCard } from "../../../../../../lib/cardPerf.ts";
import { renderFanCard } from "../../../renderFanCard.tsx";

type Context = { params: Promise<{ locale: string; clubId: string }> };

export async function GET(request: Request, { params }: Context) {
  const { locale, clubId } = await params;
  requireLocale(locale);
  const team = fanClub(clubId);
  if (!team) return cardNotFound();
  const story = new URL(request.url).searchParams.get("format") === "story";
  return timedCard(story ? "fan-story" : "fan-club", locale, clubId, () => renderFanCard(locale, team, story));
}
