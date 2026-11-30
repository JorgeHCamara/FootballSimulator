import { cardNotFound } from "../../../../../../lib/cardCache.ts";
import { timedCard } from "../../../../../../lib/cardPerf.ts";
import { moversCardImage } from "../../../../../../lib/oddsCard.tsx";
import { roundFromParam } from "../../../../../../lib/oddsReports.ts";

/**
 * A round's biggest-movers card (1200×630 PNG), beside its report card
 * (opengraph-image): what the "Share the biggest movers" button shares and
 * downloads. Not a page: not in the sitemap. Drawn from its card snapshot
 * (src/lib/oddsCard.tsx); an unknown round is a cacheable 404.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ locale: string; league: string; round: string }> }) {
  const { locale, league, round } = await params;
  const n = roundFromParam(round);
  if (n === undefined) return cardNotFound();
  return timedCard("movers", locale, `${league}/${round}`, (note) => moversCardImage(locale, league, n, note));
}
