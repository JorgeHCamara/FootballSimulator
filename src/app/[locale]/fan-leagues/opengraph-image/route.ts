import { requireLocale } from "../../../../lib/localeGuard.ts";
import { timedCard } from "../../../../lib/cardPerf.ts";
import { renderFanCard } from "../renderFanCard.tsx";

export async function GET(_request: Request, { params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  requireLocale(locale);
  return timedCard("fan-leagues", locale, "hub", () => renderFanCard(locale));
}
