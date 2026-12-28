"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import type { SiteLocale } from "../config/leagues.ts";
import {
  COUNTRY_CUPS, COUNTRY_FLAG, COUNTRY_LEAGUES, FIXTURE_SEASONS, WORLD_COUNTRIES, WORLD_SEASONS,
  divisionConfig, divisionCountry, packReady, seasonLabelFor, worldCups, worldDivisions,
  type DivisionCode, type StartPack, type WorldCountry,
} from "../lib/myWorld.ts";
import { isWorldCup } from "../lib/worldCups.ts";
import { countryFacts } from "../lib/worldHero.ts";
import { foldText } from "../lib/competitionSearch.ts";
import { TeamBadge } from "./TeamBadge.tsx";
import { Flag } from "./Flag.tsx";
import { Icon } from "./Icon.tsx";
import { WorldGlobe } from "./WorldGlobe.tsx";

/** Countries define the simulated competitions. The league and club choose where to start. */
export function WorldSetup({ pack, locale, reset, onCreate }: { pack: StartPack; locale: SiteLocale; reset?: "incompatible" | "unreadable"; onCreate: (league: DivisionCode, club: number, countries: WorldCountry[]) => void }) {
  const t = useTranslations("World");
  const [focus, setFocus] = useState<WorldCountry | null>(null);
  const [hoverClub, setHoverClub] = useState<number | null>(null);
  const [step, setStep] = useState(0);
  const stepLabels = [t("setup.countriesTab"), t("setup.leaguesTab"), t("setup.clubsTab")];
  const stepsRef = useRef<HTMLElement>(null);
  function goTo(next: number) {
    setFocus(null);
    setHoverClub(null);
    setStep(next);
    requestAnimationFrame(() => {
      const bar = stepsRef.current;
      bar?.querySelector<HTMLButtonElement>('[aria-current="step"]')?.focus({ preventScroll: true });
      if (bar && bar.getBoundingClientRect().top < 76) bar.scrollIntoView({ block: "start" });
    });
  }
  const [countries, setCountries] = useState<WorldCountry[]>([]);
  const [league, setLeague] = useState<DivisionCode | null>(null);
  const [club, setClub] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  // A country whose live data didn't load can't be picked; with none to pick, no new world for now.
  const available = (country: WorldCountry) => packReady(pack, [country]);
  const ready = WORLD_COUNTRIES.some(available);
  const name = (code: string) => t(isWorldCup(code) ? `cups.${code}.name` : `leagues.${code}.name`);
  const leagues = worldDivisions(countries);
  const cups = worldCups(countries);
  const season = leagues[0] ? seasonLabelFor(countries, pack.leagues.find((l) => l.code === leagues[0])?.year ?? NaN) : "";
  const clubs = league ? (pack.leagues.find((l) => l.code === league)?.teams ?? []) : [];
  const chosen = clubs.find((c) => c.id === club);
  // A suggestion fills the draft only. Keep any countries the player has chosen.
  const surprise = () => {
    const pool = countries.length ? countries : WORLD_COUNTRIES.filter(available);
    const divisions = worldDivisions(pool);
    const options = pack.leagues.flatMap(l => divisions.includes(l.code) ? l.teams.map(team => ({ code: l.code, id: team.id })) : []);
    const pick = options[Math.floor(Math.random() * options.length)];
    if (!pick) return;
    if (!countries.length) setCountries([divisionCountry(pick.code)]);
    setLeague(pick.code);
    setClub(pick.id);
    goTo(2);
    setQuery("");
  };
  const toggle = (country: WorldCountry) => {
    const removedLeague = league && divisionCountry(league) === country;
    setCountries((picked) => WORLD_COUNTRIES.filter((c) => (c === country ? !picked.includes(c) : picked.includes(c))));
    if (removedLeague) {
      setLeague(null);
      setClub(null);
      setQuery("");
    }
  };
  const selectAll = () => {
    setCountries(WORLD_COUNTRIES.filter(available));
  };
  const clearAll = () => {
    setCountries([]);
    setQuery("");
    setLeague(null);
    setClub(null);
  };
  const countryNames = (list: readonly WorldCountry[]) => list.map((c) => t(`countries.${c}`)).join(t("setup.and"));
  const counts = countries.length ? `${t("setup.leaguesCount", { count: leagues.length })} · ${t("setup.cupsCount", { count: cups.length })}` : "";
  const q = foldText(query.trim());
  const shownClubs = [...clubs].sort((a, b) => a.name.localeCompare(b.name, locale)).filter((c) => !q || foldText(c.name + " " + c.shortName + " " + c.tla).includes(q));
  const preview = clubs.find(c => c.id === hoverClub) ?? chosen;
  const spotlight = focus ?? countries.at(-1);
  const clubCount = countries.reduce((n, country) => n + countryFacts(country).clubs, 0);
  const badges = spotlight && pack.leagues.find(l => l.code === COUNTRY_LEAGUES[spotlight][0])?.teams;
  const rows = [
    [t("setup.rowCountries"), countries.length ? countries.map(c => t(`countries.${c}`)).join(", ") : t("setup.noneYet")],
    [t("competitions"), counts || "–"],
    [t("yourClub"), chosen && league ? `${chosen.name} (${name(league)})` : t("setup.notPicked")],
    [t("setup.rowSeason"), season || "–"],
  ] as const;

  return (
    <section className="world-setup" data-testid="world-setup">
      <h2 className="sr-only">{t("setup.title")}</h2>
      {reset && <p className="atlas-message" role="status" data-testid="world-reset">{t(`reset.${reset}`)}</p>}
      {!ready ? (
        <p className="atlas-message" role="alert" data-testid="world-missing">
          {t("missing", { leagues: (pack.missing.length ? pack.missing : worldDivisions(WORLD_COUNTRIES)).map(name).join(", ") })}
        </p>
      ) : (
        <>
          <div className="atlas-build">
            <div className="atlas-picker">
              <nav ref={stepsRef} className="atlas-steps" aria-label={t("setup.title")}>
                {stepLabels.map((label, i) => (
                  <button key={label} type="button" aria-current={step === i ? "step" : undefined}
                    disabled={i === 1 ? !countries.length : i === 2 && !league}
                    onClick={() => goTo(i)} data-testid={`world-step-${i + 1}`}>
                    <span>{i < step ? <Icon name="check" size={15} strokeWidth={3} /> : `0${i + 1}`}</span>{label}
                  </button>
                ))}
              </nav>
              <div className="atlas-page" key={step}>
                <div className="atlas-title">
                  <h3>{t(step === 0 ? "setup.countries" : step === 1 ? "setup.league" : "setup.club")}</h3>
                  {step === 0 && (
                    <div className="atlas-selection">
                      <button type="button" onClick={selectAll} data-testid="world-select-all">{t("setup.selectAll")}</button>
                      <button type="button" onClick={clearAll} disabled={!countries.length} data-testid="world-clear">{t("setup.clear")}</button>
                    </div>
                  )}
                  {step === 2 && (
                    <label className="atlas-search">
                      <Icon name="search" size={16} />
                      <input type="search" aria-label={t("setup.filterClubs")} placeholder={t("setup.filterClubs")}
                        onChange={e => setQuery(e.target.value)} value={query} data-testid="world-club-search" />
                    </label>
                  )}
                </div>
                <p className="atlas-hint">
                  {step === 0 ? t("setup.countriesHint") : step === 1 ? countryNames(countries) : league && `${name(league)} · ${t("setup.clubs", { count: clubs.length })}`}
                </p>
                {step === 0 && (
                  <ul className="atlas-grid atlas-nations">
                    {WORLD_COUNTRIES.map(country => {
                      const picked = countries.includes(country);
                      const ok = available(country);
                      const facts = countryFacts(country);
                      const why = ok ? undefined : t("setup.unavailable", {
                        leagues: [...COUNTRY_LEAGUES[country], ...COUNTRY_CUPS[country]].filter(code => pack.missing.includes(code)).map(name).join(", "),
                      });
                      return (
                        <li key={country}>
                          <button type="button" data-testid="world-country" data-country={country} data-picked={picked}
                            aria-pressed={picked} onClick={() => toggle(country)} disabled={!ok} title={why} aria-description={why}
                            onPointerEnter={() => setFocus(country)} onPointerLeave={() => setFocus(null)}
                            onFocus={() => setFocus(country)} onBlur={() => setFocus(null)}>
                            <Flag code={COUNTRY_FLAG[country]} width={40} />
                            <span className="atlas-label">
                              <strong>{t(`countries.${country}`)}</strong>
                              <small>{t("setup.leaguesCount", { count: facts.leagues })} · {t("setup.cupsCount", { count: facts.cups })}</small>
                              <span className="sr-only">{t("setup.clubs", { count: facts.clubs })} · {COUNTRY_LEAGUES[country].map(name).join(", ")} · {COUNTRY_CUPS[country].map(name).join(", ")} · {t("setup.relegatedTo", { league: t(`leagues.${facts.lower}.name`) })}</span>
                            </span>
                            <span className="atlas-plus"><Icon name={picked ? "check" : "plus"} size={15} strokeWidth={2.6} /></span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
                {step === 1 && (
                  <ul className="atlas-grid atlas-leagues">
                    {leagues.map(code => {
                      const country = divisionCountry(code);
                      return (
                        <li key={code}>
                          <button type="button" data-testid="world-league" data-league={code} aria-pressed={league === code}
                            onPointerEnter={() => setFocus(country)} onFocus={() => setFocus(country)}
                            onClick={() => {
                              if (league !== code) {
                                setLeague(code);
                                setClub(null);
                                setQuery("");
                              }
                              goTo(2);
                            }}>
                            <Flag code={divisionConfig(code).flag} width={28} />
                            <span className="atlas-label">
                              <strong>{name(code)}</strong>
                              <small>{t(`countries.${country}`)} · {t("setup.clubs", { count: divisionConfig(code).teams })}</small>
                            </span>
                            <Icon name="chevron-right" size={16} />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
                {step === 2 && (shownClubs.length ? (
                  <ul className="atlas-grid atlas-clubs">
                    {shownClubs.map(c => (
                      <li key={c.id}>
                        <button type="button" data-testid="world-club" title={c.name} aria-pressed={c.id === club}
                          onPointerEnter={() => setHoverClub(c.id)} onPointerLeave={() => setHoverClub(null)}
                          onFocus={() => setHoverClub(c.id)} onBlur={() => setHoverClub(null)}
                          onClick={() => setClub(c.id)}>
                          <TeamBadge team={c} size={28} textless />
                          <strong>{c.name}</strong>
                          {c.id === club && <Icon name="check" size={15} strokeWidth={3} />}
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : <p className="atlas-message" role="status" data-testid="world-club-none">{t("setup.noClubs", { query: query.trim() })}</p>)}
              </div>
              <div className="atlas-tools">
                <button type="button" className="world-shuffle" onClick={surprise}>
                  <Icon name="dices" size={18} />{t("setup.surprise")}
                </button>
                <p>{t("hero.saved")} · {t("hero.noSignup")}</p>
              </div>
            </div>
            <div className="atlas-scene" aria-hidden="true">
              {step === 2 && league ? (
                <div className="atlas-signing">
                  <div className="atlas-badge" key={preview?.id ?? league}>
                    {preview ? <TeamBadge team={preview} size={112} textless eager /> : <Icon name="shield" size={112} strokeWidth={1} />}
                  </div>
                  <strong>{preview?.name ?? t("setup.club")}</strong>
                  <span><Flag code={divisionConfig(league).flag} width={20} />{name(league)} · {season}</span>
                </div>
              ) : (
                <>
                  <WorldGlobe selected={countries} focus={focus} />
                  <div key={spotlight ?? "globe"} className="atlas-caption">
                    {spotlight ? (
                      <>
                        <strong><Flag code={COUNTRY_FLAG[spotlight]} width={28} />{t(`countries.${spotlight}`)}</strong>
                        <span className="atlas-sample">
                          {badges?.slice(0, 4).map(team => <TeamBadge team={team} key={team.id} size={24} textless />)}
                          {t("setup.clubs", { count: countryFacts(spotlight).clubs })}
                        </span>
                        <p>{[...COUNTRY_LEAGUES[spotlight], ...COUNTRY_CUPS[spotlight]].map(name).join(" · ")}</p>
                      </>
                    ) : (
                      <>
                        <strong>{t("setup.yourWorld")}</strong>
                        <p>{t("setup.startHint")}</p>
                      </>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
          <aside className="atlas-dock" data-testid="world-panel">
            <dl aria-live="polite">
              {rows.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd title={value} key={value}>{value}</dd>
                </div>
              ))}
            </dl>
            <div className="atlas-mobile" aria-live="polite">
              <strong>{chosen?.name ?? (countries.length ? countries.map(c => t(`countries.${c}`)).join(", ") : t("setup.startHint"))}</strong>
              <small>{chosen && league ? name(league) : countries.length ? t("setup.clubs", { count: clubCount }) : t("setup.stepOf", { n: step + 1 })}</small>
            </div>
            {chosen && league && <p className="sr-only" data-testid="world-summary">
              {t("setup.summary", { club: chosen.name, league: t(`leagues.${league}.in`), season })} {t("setup.summaryCountries", { countries: countryNames(countries) })}
            </p>}
            <div className="atlas-actions">
              {step > 0 && (
                <button type="button" data-testid="world-back" onClick={() => goTo(step - 1)} aria-label={t("setup.back")}>
                  <Icon name="chevron-left" size={19} /><span>{t("setup.back")}</span>
                </button>
              )}
              {step === 0 && (
                <button type="button" className="atlas-go" data-testid="world-next" disabled={!countries.length} onClick={() => goTo(1)}>
                  {t("setup.next")}<Icon name="arrow-right" size={18} />
                </button>
              )}
              {step === 2 && (
                <button type="button" className="atlas-go" data-testid="world-create" disabled={!chosen || !league}
                  onClick={() => chosen && league && onCreate(league, chosen.id, [...countries])}>
                  {t("setup.create")}<Icon name="arrow-right" size={18} />
                </button>
              )}
            </div>
          </aside>
          {step === 0 && countries.length > 1 && (
            <p className="atlas-limit" data-testid="world-multi">
              {t.rich("setup.multi", {
                b: chunks => <strong>{chunks}</strong>, count: countries.length,
                leagues: t("setup.leaguesCount", { count: leagues.length }), cups: t("setup.cupsCount", { count: cups.length }),
              })}
            </p>
          )}
          <p className="atlas-limit" data-testid="world-limit">{t("limit", { seasons: WORLD_SEASONS, details: FIXTURE_SEASONS })}</p>
        </>
      )}
    </section>
  );
}
