import { ImageResponse } from "next/og";
import { getTranslations } from "next-intl/server";
import { BrandMark } from "../components/BrandMark.tsx";
import { Flag } from "../components/Flag.tsx";
import { CARD_CACHE_HEADERS, cardNotFound } from "./cardCache.ts";
import type { SiteLocale } from "../config/leagues.ts";
import { OG_SIZE } from "./ogImage.tsx";
import { interFonts } from "./cardFonts.ts";
import { resultHeadline, resultSeason } from "./worldCard.ts";
import { resolveWorldResult } from "./worldCardClub.ts";
import { divisionConfig } from "./worldCountries.ts";

/**
 * My World's result card (issue #180): the club, its season's headline (as the review says it), the cups it won and
 * the season, from the link alone (the club's name from the site's list, src/lib/worldCardClub.ts). Nothing is read or
 * simulated to draw it, and the same link always draws the same card, so the CDN keeps it a year. An unknown language,
 * a code that isn't a result, or a club that isn't on the list is a 404, drawn nothing and kept a day.
 */
const LANGS: readonly SiteLocale[] = ["en", "pt", "es"];
const cardLang = (locale: string) => LANGS.find((l) => l === locale);

export async function worldResultCard(locale: string, code: string): Promise<Response> {
  const lang = cardLang(locale);
  const result = await resolveWorldResult(code);
  if (!lang || !result) return cardNotFound();
  const t = await getTranslations({ locale: lang, namespace: "World" });
  const headline = resultHeadline(result, lang, t);
  const season = resultSeason(result);
  const flag = divisionConfig(result.code).flag;
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 64,
          color: "#ffffff",
          fontFamily: "Inter",
          background: "linear-gradient(135deg, #14532d 0%, #166534 55%, #15803d 100%)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 18, fontSize: 40, fontWeight: 800 }}>
            <BrandMark size={64} />
            <span>FootSimu</span>
          </div>
          <span style={{ fontSize: 30, fontWeight: 700, color: "#bbf7d0" }}>{t("card.footer", { season })}</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
            <Flag code={flag} width={96} />
            <span style={{ fontSize: 72, fontWeight: 800, lineHeight: 1.05 }}>{result.club}</span>
          </div>
          <span style={{ fontSize: 38, lineHeight: 1.25, color: "#dcfce7" }}>{headline}</span>
          {result.cups.length > 0 && (
            <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
              <span style={{ fontSize: 28, fontWeight: 700, color: "#bbf7d0" }}>{t("card.trophies")}</span>
              {result.cups.map((cup) => (
                <span key={cup} style={{ fontSize: 30, fontWeight: 700, color: "#422006", background: "#fcd34d", borderRadius: 12, padding: "6px 18px" }}>
                  {t(`cups.${cup}.name`)}
                </span>
              ))}
            </div>
          )}
        </div>
        <span style={{ fontSize: 28, color: "#bbf7d0" }}>footsimu.com</span>
      </div>
    ),
    { ...OG_SIZE, fonts: await interFonts(), headers: CARD_CACHE_HEADERS.final },
  );
}
