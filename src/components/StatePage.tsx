import { getTranslations, setRequestLocale } from "next-intl/server";
import { LEAGUES, getLeagueByCode, type SiteLocale, type StateCode } from "../config/leagues.ts";
import { LEAGUE_SCOPE } from "../i18n/clientMessages.ts";
import { clientLeague } from "../lib/clientConfig.ts";
import { hubMeta, hubWording } from "../lib/hubMeta.ts";
import { domesticPriors, leagueMatchParams } from "../lib/priors.ts";
import { SEASON_BRANCH_URL, seasonPath, stateKeys } from "../lib/seasonFiles.ts";
import { localFiles } from "../lib/seasonStore.ts";
import { parseStoredSeason } from "../lib/storedSeason.ts";
import { JsonLd } from "./JsonLd.tsx";
import { alternates, HREFLANG, SITE_URL, OG_LOCALE, SITE_NAME, twitterCard } from "../lib/site.ts";
import { ClientMessages } from "./ClientMessages.tsx";
import { Link } from "../i18n/navigation.ts";
import { Icon } from "./Icon.tsx";
import { Flag } from "./Flag.tsx";
import { StateSimulator } from "./StateSimulator.tsx";

type Props = { params: Promise<{ locale: string }> };

// Literal routes keep these pages out of the daily ISR policy of [league].
export function statePage(code: StateCode) {
  const league = getLeagueByCode(code)!;
  const year = Number(stateKeys.find(k => k.startsWith(code + ":"))?.split(":")[1]);
  const url = SEASON_BRANCH_URL + "/" + seasonPath(code, year);

  async function pageCopy(locale: string) {
    const t = await getTranslations({ locale, namespace: "Metadata" });
    const { title, description } = hubMeta(league, hubWording({ kind: "league", league }),
      locale as SiteLocale, String(year), t as never);
    return { title, description, meta: t };
  }

  async function generateMetadata({ params }: Props) {
    const { locale } = await params;
    const { title, description } = await pageCopy(locale);
    const path = "/" + league.slug;
    return { title, description, alternates: alternates(locale, path),
      openGraph: { type: "website" as const, siteName: SITE_NAME, locale: OG_LOCALE[locale], title, description,
        url: "/" + locale + path, images: ["/" + locale + path + "/opengraph-image"] },
      twitter: twitterCard({ title, description }) };
  }

  async function Page({ params }: Props) {
    const { locale } = await params;
    setRequestLocale(locale);
    const { season, overrides } = await localFiles(code, year);
    const { data } = parseStoredSeason(league, year, season, overrides);
    const [t, seo] = await Promise.all([getTranslations("Simulator"), getTranslations("Seo")]);
    const { meta, description } = await pageCopy(locale);
    const name = league.simulatorName[locale as SiteLocale] + " " + year;
    const home = SITE_URL + "/" + locale;
    const pageUrl = home + "/" + league.slug;
    const others = LEAGUES.filter(l => l.estadual && l.code !== code).sort((a, b) => a.name.localeCompare(b.name, locale));
    const heading = <>
      <nav aria-label={seo("breadcrumb")} data-testid="league-heading">
        <Link href="/" aria-label={seo("breadcrumbHome")}><Icon name="house" size={15} /></Link>
        <Icon name="chevron-right" size={13} />
        <Flag code={league.flag} width={21} />
        <span>{t("leagueSimulator")}</span>
        <span className="mast-season">{year}</span>
      </nav>
      <h1 aria-label={name}>{league.name}</h1>
    </>;
    return (
      <>
        <JsonLd data={[
          {
            "@type": "WebApplication", name, description, url: pageUrl, inLanguage: HREFLANG[locale],
            applicationCategory: "GameApplication", applicationSubCategory: "Sports simulation",
            operatingSystem: "Web", isAccessibleForFree: true,
            offers: { "@type": "Offer", price: "0", priceCurrency: "BRL" },
            about: { "@type": "Thing", name: league.name + " " + year, alternateName: league.aka.pt },
          },
          {
            "@type": "BreadcrumbList", itemListElement: [
              { "@type": "ListItem", position: 1, name: seo("breadcrumbHome"), item: home },
              { "@type": "ListItem", position: 2, name, item: pageUrl },
            ],
          },
        ]} />
        <ClientMessages scope={LEAGUE_SCOPE}>
          <StateSimulator heading={heading} league={clientLeague(league)} seed={data} url={url}
            priorStrengths={domesticPriors(code, year)} matchParams={leagueMatchParams(league, year)} />
        </ClientMessages>
        <details className="lp-card mt-6 p-4 text-sm">
          <summary className="cursor-pointer font-bold">{meta("stateGuide", { league: league.name, season: String(year) })}</summary>
          <p className="mt-3">{meta("stateFormat", { teams: data.teams.length, games: league.gamesPerTeam! })}</p>
          <p className="mt-2">{meta("stateChances")}</p>
          <nav aria-label={meta("otherStates")} className="mt-4">
            <h2 className="font-bold">{meta("otherStates")}</h2>
            <ul className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {others.map(other => <li key={other.code}>
                <Link prefetch={false} className="underline" href={"/" + other.slug}>{other.name}</Link>
              </li>)}
            </ul>
          </nav>
        </details>
      </>
    );
  }
  return { Page, generateMetadata };
}
