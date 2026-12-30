import { fanClub } from "../../../../../../config/fanLeagues.ts";
import { requireLocale } from "../../../../../../lib/localeGuard.ts";
import { cardNotFound } from "../../../../../../lib/cardCache.ts";
import { timedCard } from "../../../../../../lib/cardPerf.ts";
import { renderFanCard } from "../../../renderFanCard.tsx";
import { cardIntent } from "../../../invite.ts";
import { publicCard } from "../../../publicCard.ts";

type Context = { params: Promise<{ locale: string; clubId: string }> };

export async function GET(request: Request, { params }: Context) {
  const { locale, clubId } = await params;
  requireLocale(locale);
  const team = fanClub(clubId);
  if (!team) return cardNotFound();
  const query = new URL(request.url).searchParams;
  const story = query.get("format") === "story";
  const intent = cardIntent(Object.fromEntries(query));
  return timedCard(story ? "fan-story" : "fan-club", locale, clubId, async () => {
    const card = await publicCard(locale, team.club, intent).catch(() => intent ? null : undefined);
    if (card === null || (intent && !card)) {
      return new Response(null, { status: card === null ? 503 : 404, headers: { "Cache-Control": "no-store" } });
    }
    const image = await renderFanCard(locale, team, story, card);
    // A point may have arrived between the browser's last poll and the JPEG request.
    if (card) image.headers.set("X-Fan-Card", encodeURIComponent(JSON.stringify({
      headline: card.headline, message: card.message,
    })));
    return image;
  });
}
