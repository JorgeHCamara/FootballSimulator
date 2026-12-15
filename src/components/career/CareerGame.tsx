"use client";

import { useLocale, useTranslations } from "next-intl";
import { lazy, Suspense, type CSSProperties, type ReactNode, useEffect, useRef, useState } from "react";
import { FEET, PITCH, POSITIONS, type Foot, type Position } from "../../lib/career/constants.ts";
import { academyCountry } from "../../lib/career/origins.ts";
import { clearCareer, loadCareer, type SavedCareer } from "../../lib/career/save.ts";
import { crestLoader, isEspnCrest } from "../../lib/crestImage.ts";
import { Icon } from "../Icon.tsx";
import { ShirtPrint } from "./ShirtPrint.tsx";
import type { CareerCountry, CareerStart } from "./CareerPlay.tsx";

/*
 * FootSimu Career (issue #267): the set-up, in the page's first load; the game itself (its model, its screens and the
 * clubs' data file) loads only when a career starts or resumes (CareerPlay).
 */

const CareerPlay = lazy(() => import("./CareerPlay.tsx"));

export type { CareerCountry };

/** The page's main button (CareerParts' BTN: the same classes, kept here so the set-up doesn't load the game's screens). */
const BTN = "inline-flex items-center justify-center gap-1.5 rounded-xl bg-pitch-600 px-4 py-2 text-sm font-bold text-white shadow-sm hover:bg-pitch-700 disabled:opacity-60";

interface Setup {
  name: string;
  number: string;
  foot: Foot;
  country: string;
  position: Position;
}

export function CareerGame({ dataUrl, sprite, countries, children }: { children: ReactNode; dataUrl: string; sprite: string; countries: CareerCountry[] }) {
  const t = useTranslations("Career");
  const tc = useTranslations("Countries");
  const locale = useLocale();
  const collator = new Intl.Collator(locale, { sensitivity: "base" });
  const sortedCountries = [...countries].sort((a, b) => collator.compare(tc(a.country), tc(b.country)));
  const [saved, setSaved] = useState<SavedCareer | null>();
  const [start, setStart] = useState<CareerStart | null>(null);
  const [setup, setSetup] = useState<Setup>({ name: "", number: "9", foot: "right", country: countries[0]?.country ?? "England", position: "ST" });

  const replace = useRef<HTMLDialogElement>(null);

  useEffect(() => setSaved(loadCareer()), []);

  /** A career in progress is replaced only once the player confirms it in the modal. */
  function begin() {
    if (saved === undefined) return;
    if (saved && !saved.retired) replace.current?.showModal();
    else startNew();
  }

  function startNew() {
    replace.current?.close();
    const seed = crypto.getRandomValues(new Uint32Array(1))[0]!;
    const shirt = Number.parseInt(setup.number, 10);
    const number = shirt >= 1 && shirt <= 99 ? shirt : 9;
    setStart({ setup: { name: setup.name.trim().slice(0, 24), number, foot: setup.foot, country: setup.country, position: setup.position, speed: "intense", seed } });
  }

  function exit(failed = false) {
    if (failed) {
      setStart(null);
      return;
    }
    clearCareer();
    setSaved(null);
    setStart(null);
  }

  if (start)
    return (
      <Suspense
        fallback={
          <p className="lp-card p-4 text-sm text-zinc-600 dark:text-zinc-400" role="status">
            {t("loading")}
          </p>
        }
      >
        <CareerPlay dataUrl={dataUrl} sprite={sprite} countries={countries} start={start} locale={locale} onExit={exit} />
      </Suspense>
    );

  function randomize() {
    const pick = <T,>(values: readonly T[]) => values[Math.floor(Math.random() * values.length)]!;
    setSetup({
      name: pick(["Alex", "Nico", "Jo", "Max", "Dani", "Leo", "Sam", "Ari", "Rafa", "Kai"]),
      number: String(1 + Math.floor(Math.random() * 99)),
      foot: pick(FEET), country: pick(countries).country, position: pick(POSITIONS),
    });
  }

  const host = academyCountry(setup.country);
  const shirt = Number(setup.number) || 9;
  const preview = saved?.preview;
  const crest = preview?.crest;
  const showCrest = process.env.NEXT_PUBLIC_SHOW_CRESTS !== "false" && typeof crest === "string" && (isEspnCrest(crest) || crest.startsWith("/crests/"));
  return (
    <div className="space-y-4">
      <section aria-labelledby="career-setup-title" data-testid="career-setup">
        {saved && (
          <div data-resume="">
            <div data-saved-player="">
              {showCrest && (
                // eslint-disable-next-line @next/next/no-img-element -- Same crest resizer as the in-game club badge.
                <img src={crestLoader({ src: crest, width: 80 })} alt="" width="40" height="40" />
              )}
              <span>
                <strong>{saved.setup.name || t("namePlaceholder")}{preview && ` · ${preview.ovr} OVR`}</strong>
                {preview?.club && `${preview.club} · `}{saved.retired ? t("end.title") : t("savedCareer", { age: saved.age })}
              </span>
            </div>
            {preview && (
              <dl>
                {(["apps", "goals", "assists", "titles", "awards"] as const).map(key => (
                  <div key={key}><dt>{key === "awards" ? t("awards") : t(`end.${key}`)}</dt><dd>{preview[key]}</dd></div>
                ))}
              </dl>
            )}
            <button type="button" onClick={() => setStart({ saved })} className={BTN} data-testid="career-resume">
              <Icon name="play" size={14} />
              {saved.retired ? t("history") : t("continue")}
            </button>
          </div>
        )}
        <form
          data-builder=""
          onSubmit={(event) => {
            event.preventDefault();
            begin();
          }}
        >
          <div data-kit="">
            <ShirtPrint name={setup.name.trim() || t("namePlaceholder")} number={shirt} />
            <div data-headline="">
              <small>FootSimu / Career</small>
              <strong>{t("debut")}<br /><em>{t("future")}</em></strong>
            </div>
            <div data-identity="">
              <small>{t("academyLabel")} / {t("shirt", { number: shirt })}</small>
              <strong>{setup.name.trim() || t("namePlaceholder")}</strong>
              <p>
                <svg width="21" height="14" viewBox="0 0 30 20" aria-hidden="true">
                  <use href={`${sprite}#${countries.find(c => c.country === setup.country)?.flag}`} />
                </svg>
                {tc(setup.country)} · {t(`pos.${setup.position}`)} · {t(`footed.${setup.foot}`)}
              </p>
            </div>
          </div>
          <div data-creator="">
            <header>
              <h2 id="career-setup-title">{t("setupTitle")}</h2>
              <button type="button" onClick={randomize} data-testid="career-randomize"><Icon name="dices" size={17} />{t("randomize")}</button>
            </header>
            <label>
              {t("name")}
              <input value={setup.name} maxLength={24} placeholder={t("namePlaceholder")} onChange={(e) => setSetup({ ...setup, name: e.target.value })} data-testid="career-name" />
            </label>
            <div data-origin="">
              <CountryPicker countries={sortedCountries} sprite={sprite} value={setup.country} onChange={country => setSetup({ ...setup, country })} />
              {host !== setup.country && <small>{t("startingLeague")} · {setup.country === "Canada" ? "MLS" : tc(host)}</small>}
            </div>
            <div data-shirt="">
              <label htmlFor="shirt-number">{t("number")}</label>
              <div>
                <button type="button" aria-label={`− 1 · ${t("number")}`} onClick={() => setSetup({ ...setup, number: String(shirt === 1 ? 99 : shirt - 1) })}>−</button>
                <input id="shirt-number" maxLength={2} inputMode="numeric" pattern="[0-9]*" value={setup.number} onChange={(e) => setSetup({ ...setup, number: e.target.value.replace(/\D/g, "").slice(0, 2) })} data-testid="career-number" />
                <button type="button" aria-label={`+ 1 · ${t("number")}`} onClick={() => setSetup({ ...setup, number: String(shirt === 99 ? 1 : shirt + 1) })}>+</button>
              </div>
            </div>
            <fieldset>
              <legend>{t("foot")}</legend>
              <div data-feet="">
                {FEET.map((foot) => (
                  <label key={foot}>
                    <input type="radio" name="career-foot" value={foot} checked={setup.foot === foot} onChange={() => setSetup({ ...setup, foot })} data-testid={`career-foot-${foot}`} />
                    {t(`feet.${foot}`)}
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset data-field="">
              <legend>{t("position")}</legend>
              <PitchMap value={setup.position} onChange={(position) => setSetup({ ...setup, position })} />
            </fieldset>
            <div data-submit="">
              <button type="submit" disabled={saved === undefined} className={BTN} data-testid="career-start">
                <Icon name="play" size={14} />
                {saved && !saved.retired ? t("newCareer") : t("start")}
              </button>
              <small>{t("localSave")}</small>
            </div>
          </div>
        </form>
        {saved && !saved.retired && (
          <dialog ref={replace} data-replace="" aria-labelledby="career-replace-title" aria-describedby="career-replace-text" data-testid="career-replace"
            onClick={e => { if (e.target === e.currentTarget) replace.current?.close(); }}>
            <div>
              <header>
                <span data-replace-icon="" aria-hidden="true"><Icon name="rotate-ccw" size={20} /></span>
                <button type="button" aria-label={t("close")} onClick={() => replace.current?.close()}><Icon name="x" size={18} /></button>
              </header>
              <h2 id="career-replace-title">{t("replace.title")}</h2>
              <p id="career-replace-text">{t("replace.text", { name: saved.setup.name || t("namePlaceholder"), age: saved.age })}</p>
              <div data-replace-card="" aria-hidden="true">
                <span>{saved.setup.number}</span>
                <span><strong>{saved.setup.name || t("namePlaceholder")}</strong>{t(`pos.${saved.setup.position}`)} · {t("age", { age: saved.age })}</span>
              </div>
              <div data-replace-actions="">
                <button type="button" data-replace-confirm="" onClick={startNew} data-testid="career-replace-confirm">
                  <Icon name="play" size={14} />{t("replace.confirm")}
                </button>
                <button type="button" onClick={() => { replace.current?.close(); setStart({ saved }); }} data-testid="career-replace-keep">
                  {t("replace.keep", { name: saved.setup.name || t("namePlaceholder") })}<Icon name="arrow-right" size={16} />
                </button>
              </div>
            </div>
          </dialog>
        )}
      </section>
      {children}
    </div>
  );
}

function CountryPicker({ countries, sprite, value, onChange }: {
  countries: CareerCountry[]; sprite: string; value: string; onChange: (country: string) => void;
}) {
  const t = useTranslations("Career");
  const tc = useTranslations("Countries");
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const normalize = (name: string) => name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const matches = countries.filter(c => normalize(tc(c.country)).includes(normalize(query.trim())));
  function select(country: string) {
    onChange(country);
    dialog.current?.close();
  }
  const flag = (code: string) => (
    <svg width="24" height="16" viewBox="0 0 30 20" aria-hidden="true"><use href={`${sprite}#${code}`} /></svg>
  );
  return (
    <>
      <span id="country-label">{t("country")}</span>
      <button type="button" aria-haspopup="dialog" aria-labelledby="country-label country-name" data-testid="career-country"
        onClick={() => { setOpen(true); dialog.current?.showModal(); dialog.current?.querySelector("input")?.focus(); }}>
        {flag(countries.find(c => c.country === value)!.flag)}<span id="country-name">{tc(value)}</span><Icon name="chevron-down" size={17} />
      </button>
      <dialog ref={dialog} aria-label={t("country")} onClose={() => { setOpen(false); setQuery(""); }}
        onClick={e => { if (e.target === e.currentTarget) dialog.current?.close(); }}>
        <div>
          <header>
            <h2>{t("country")}</h2>
            <button type="button" aria-label={t("close")} onClick={() => dialog.current?.close()}><Icon name="x" size={18} /></button>
          </header>
          <input type="search" aria-label={t("findCountry")} placeholder={t("findCountry")} value={query}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={e => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (matches[0]) select(matches[0].country);
              }
            }} />
          <div data-countries="">
            {open && matches.map(c => (
              <button key={c.country} type="button" data-country={c.country} aria-pressed={value === c.country} onClick={() => select(c.country)}>
                {flag(c.flag)}{tc(c.country)}{value === c.country && <Icon name="check" size={17} />}
              </button>
            ))}
            {!matches.length && <p>{t("noCountries")}</p>}
          </div>
        </div>
      </dialog>
    </>
  );
}

/** Draw one half at each end. The surface rotates independently of the shirts. */
function PitchLines() {
  return (
    <div data-surface="" aria-hidden="true">
      <div data-markings="">
        {[0, 180].map(angle => (
          <svg key={angle} viewBox="0 0 300 200" preserveAspectRatio="none" style={{ transform: `rotate(${angle}deg)` }}>
            <path vectorEffect="non-scaling-stroke" d="M98 0v61h104V0 M125 0v22h50V0 M128 61Q150 87 172 61 M0 10Q10 10 10 0 M290 0Q290 10 300 10" />
            <circle cx="150" cy="42" r="1.8" fill="currentColor" />
          </svg>
        ))}
      </div>
    </div>
  );
}

/** The 12 positions on a pitch: a radio group (arrow keys move between them), each spot named in full for screen readers. */
function PitchMap({ value, onChange }: { value: Position; onChange: (position: Position) => void }) {
  const t = useTranslations("Career");
  return (
    <div>
      <div data-testid="career-pitch">
        <PitchLines />
        {POSITIONS.map((position) => {
          const [left, top] = PITCH[position];
          return (
            <label key={position}
              style={{ "--across": `${left}%`, "--down": `${top}%` } as CSSProperties}
            >
              <input type="radio" name="career-position" value={position} checked={position === value} onChange={() => onChange(position)} className="sr-only" aria-label={t(`pos.${position}`)} data-testid={`career-pos-${position}`} />
              <span aria-hidden="true">
                <svg viewBox="0 0 60 50" fill="none" strokeLinejoin="round">
                  <path d="M22 3Q30 10 38 3L49 7L58 19L49 25L46 21V45Q30 49 14 45V21L11 25L2 19L11 7Z" fill="currentColor" strokeWidth="1.5" />
                  <path d="M21 4Q30 16 39 4 M5 16L13 21 M47 21L55 16" strokeWidth="2.5" />
                </svg>
                <b>{t(`posShort.${position}`)}</b>
              </span>
            </label>
          );
        })}
      </div>
      <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-100" data-testid="career-position">
        {t(`pos.${value}`)}
      </p>
    </div>
  );
}
