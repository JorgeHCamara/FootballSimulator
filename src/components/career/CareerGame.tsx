"use client";

import { useLocale, useTranslations } from "next-intl";
import { lazy, Suspense, type ReactNode, useEffect, useState } from "react";
import { START_AGE, FEET, PITCH, POSITIONS, SPEEDS, type Foot, type Position, type Speed } from "../../lib/career/constants.ts";
import { clearCareer, loadCareer } from "../../lib/career/save.ts";
import type { CareerState } from "../../lib/career/game.ts";
import { Icon } from "../Icon.tsx";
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
  speed: Speed;
}

export function CareerGame({ dataUrl, sprite, countries, children }: { children: ReactNode; dataUrl: string; sprite: string; countries: CareerCountry[] }) {
  const t = useTranslations("Career");
  const tc = useTranslations("Countries");
  const locale = useLocale();
  const collator = new Intl.Collator(locale, { sensitivity: "base" });
  const sortedCountries = [...countries].sort((a, b) => collator.compare(tc(a.country), tc(b.country)));
  const [saved, setSaved] = useState<CareerState | null>(null);
  const [start, setStart] = useState<CareerStart | null>(null);
  const [setup, setSetup] = useState<Setup>({ name: "", number: "9", foot: "right", country: countries[0]?.country ?? "England", position: "ST", speed: "normal" });

  useEffect(() => setSaved(loadCareer()), []);

  function begin() {
    if (saved && !saved.retired && !window.confirm(t("replaceSave"))) return;
    const seed = crypto.getRandomValues(new Uint32Array(1))[0]!;
    const shirt = Number.parseInt(setup.number, 10);
    const number = shirt >= 1 && shirt <= 99 ? shirt : 9;
    setStart({ setup: { name: setup.name.trim().slice(0, 24), number, foot: setup.foot, country: setup.country, position: setup.position, speed: setup.speed, seed } });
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

  const field = "mt-1 block w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100";
  const label = "block text-xs font-semibold text-zinc-700 dark:text-zinc-300";
  return (
    <div className="space-y-4">
      <section className="lp-card space-y-4 p-4" aria-labelledby="career-setup-title" data-testid="career-setup">
        <div data-kit="">
          <div aria-hidden="true"><span>{setup.name.trim() || t("namePlaceholder")}</span>{Number(setup.number) || 9}</div>
          <div>
            <h2 id="career-setup-title">{t("setupTitle")}</h2>
            <p>
              <svg width="21" height="14" viewBox="0 0 30 20" aria-hidden="true">
                <use href={`${sprite}#${countries.find(c => c.country === setup.country)?.flag}`} />
              </svg>
              {tc(setup.country)} · {t(`pos.${setup.position}`)} · {t("age", { age: START_AGE })}
            </p>
          </div>
        </div>
        {saved && !saved.retired && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-pitch-500/30 bg-pitch-50 p-3 text-sm dark:border-pitch-700 dark:bg-pitch-900/40">
            <span className="text-zinc-800 dark:text-zinc-100">{t("savedCareer", { age: saved.age })}</span>
            <button type="button" onClick={() => setStart({ saved })} className={BTN} data-testid="career-resume">
              <Icon name="play" size={14} />
              {t("continue")}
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
          <label className={label}>
            {t("name")}
            <input className={field} value={setup.name} maxLength={24} placeholder={t("namePlaceholder")} onChange={(e) => setSetup({ ...setup, name: e.target.value })} data-testid="career-name" />
          </label>
          <label className={label}>
            {t("country")}
            <select className={field} value={setup.country} onChange={(e) => setSetup({ ...setup, country: e.target.value })} data-testid="career-country">
              {sortedCountries.map((c) => (
                <option key={c.country} value={c.country}>
                  {tc(c.country)}
                </option>
              ))}
            </select>
          </label>
          <label className={label}>
            {t("number")}
            <input className={field} inputMode="numeric" pattern="[0-9]*" value={setup.number} onChange={(e) => setSetup({ ...setup, number: e.target.value.replace(/\D/g, "").slice(0, 2) })} data-testid="career-number" />
          </label>
          <fieldset>
            <legend className={label}>{t("foot")}</legend>
            <div className="mt-1 grid grid-cols-2 gap-2">
              {FEET.map((foot) => (
                <label key={foot} className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-semibold text-zinc-900 dark:text-white ${setup.foot === foot ? "border-pitch-600 bg-pitch-50 dark:bg-pitch-900/40" : "border-zinc-300 dark:border-zinc-700"}`}>
                  <input type="radio" name="career-foot" value={foot} checked={setup.foot === foot} onChange={() => setSetup({ ...setup, foot })} data-testid={`career-foot-${foot}`} />
                  {t(`feet.${foot}`)}
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset data-field="">
            <legend className={label}>{t("position")}</legend>
            <PitchMap value={setup.position} onChange={(position) => setSetup({ ...setup, position })} />
          </fieldset>
          <fieldset data-pace="">
            <legend className={label}>{t("speed")}</legend>
            <div className="mt-1 grid grid-cols-3 gap-2">
              {(Object.keys(SPEEDS) as Speed[]).map((speed) => (
                <label key={speed} className={`flex cursor-pointer flex-col rounded-lg border p-2.5 text-xs ${setup.speed === speed ? "border-pitch-600 bg-pitch-50 dark:bg-pitch-900/40" : "border-zinc-300 dark:border-zinc-700"}`}>
                  <span className="flex items-center gap-1.5 font-bold text-zinc-900 dark:text-white">
                    <input type="radio" name="career-speed" value={speed} checked={setup.speed === speed} onChange={() => setSetup({ ...setup, speed })} data-testid={`career-speed-${speed}`} />
                    {t(`speeds.${speed}`)}
                  </span>
                  <span className="mt-0.5 text-zinc-500 dark:text-zinc-400">{t("speedSeasons", { count: SPEEDS[speed] })}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="flex flex-wrap items-center gap-3" data-submit="">
            <button type="submit" className={BTN} data-testid="career-start">
              <Icon name="play" size={14} />
              {saved && !saved.retired ? t("newCareer") : t("start")}
            </button>
          </div>
        </form>
      </section>
      {children}
    </div>
  );
}

/** The pitch's lines, drawn over its green (attacking upwards). */
const LINES = "M2 2h96v130H2zM2 67h96M34 2v14h32V2M34 132v-14h32v14";

/** The 12 positions on a pitch: a radio group (arrow keys move between them), each spot named in full for screen readers. */
function PitchMap({ value, onChange }: { value: Position; onChange: (position: Position) => void }) {
  const t = useTranslations("Career");
  return (
    <div>
      <div className="relative w-full overflow-hidden rounded-xl" data-testid="career-pitch">
        <svg viewBox="0 0 100 134" preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-hidden="true" fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="0.8">
          <path d={LINES} />
          <circle cx="50" cy="67" r="12" />
        </svg>
        {POSITIONS.map((position) => {
          const [left, top] = PITCH[position];
          return (
            <label key={position}
              style={{ left: `${left}%`, top: `${top}%` }}
            >
              <input type="radio" name="career-position" value={position} checked={position === value} onChange={() => onChange(position)} className="sr-only" aria-label={t(`pos.${position}`)} data-testid={`career-pos-${position}`} />
              <span aria-hidden="true">{t(`posShort.${position}`)}</span>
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
