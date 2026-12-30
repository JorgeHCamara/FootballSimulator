import { Faq } from "../../../components/Faq.tsx";
import { JsonLd } from "../../../components/JsonLd.tsx";
import { FAN_LEAGUES } from "../../../config/fanLeagues.ts";
import type { Locale } from "../../../i18n/routing.ts";
import { fanCopy } from "./copy.ts";
import { fanLeagueGuide } from "./discovery.ts";
import { FanLeagues } from "./FanLeagues.tsx";
import type { CardIntent } from "./invite.ts";
import "./fan-leagues.css";
import "./cups.css";
import "./invite.css";
import "./weekly.css";

export function FanLeaguePage({ locale, initialClubId, intent }: { locale: Locale; initialClubId?: number; intent?: CardIntent }) {
  const guide = fanLeagueGuide(locale);
  return <>
    <JsonLd data={[...guide.data]} />
    <FanLeagues leagues={FAN_LEAGUES} locale={locale} t={fanCopy[locale]} initialClubId={initialClubId} intent={intent} />
    <div className="mt-8 grid items-start gap-7 border-t border-zinc-800 pt-7 lg:grid-cols-[2fr_3fr] lg:gap-12">
      <section aria-labelledby="fan-leagues-guide">
        <h2 id="fan-leagues-guide" className="hub-h2 font-display font-extrabold">{guide.heading}</h2>
        <p className="mt-3 text-base leading-relaxed text-zinc-300">{guide.intro}</p>
        <p className="mt-3 text-base leading-relaxed text-zinc-300">{guide.rally}</p>
        <h3 className="mt-5 text-sm font-bold">{guide.coverage}</h3>
        <dl className="mt-3 space-y-3">
          {guide.regions.map(region => <div key={region.name}>
            <dt className="text-xs font-bold uppercase tracking-wide text-pitch-500">{region.name}</dt>
            <dd className="mt-1 text-sm leading-relaxed text-zinc-300">{region.countries}</dd>
          </div>)}
        </dl>
      </section>
      <Faq title={guide.faq} items={guide.items} />
    </div>
  </>;
}
