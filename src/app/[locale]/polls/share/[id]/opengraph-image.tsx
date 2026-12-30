import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { POLL_LIST } from "../../../../../config/pollList.ts";
import { routing } from "../../../../../i18n/routing.ts";
import { timedCard } from "../../../../../lib/cardPerf.ts";
import { OG_SIZE } from "../../../../../lib/ogImage.tsx";
import { renderPollCard } from "../../../../../lib/pollCard.tsx";
import { renderUnitedPollCard } from "../../../../../lib/unitedPollCard.tsx";

export const size = OG_SIZE;
export const contentType = "image/jpeg";
export const dynamicParams = false;
export function generateStaticParams() {
  return routing.locales.flatMap(locale => POLL_LIST.map(({ id }) => ({ locale, id })));
}

export default async function Image({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  const poll = POLL_LIST.find(p => p.id === id);
  if (!poll) notFound();
  const t = await getTranslations({ locale, namespace: "Polls" });
  return timedCard("polls", locale, id, () => poll.kind === "binary"
    ? renderUnitedPollCard({ question: t("united.question"), yes: t("united.yes"), no: t("united.no"), vote: t("cardVote") })
    : renderPollCard({ title: t("title"), first: t("cardFirst"), accent: t("cardAccent"), vote: t("cardVote") }, poll));
}
