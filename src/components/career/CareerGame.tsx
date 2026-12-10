"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { randomSeed } from "../../engine/rng.ts";
import { POSITIONS, SPEEDS, type Position, type Speed } from "../../lib/career/constants.ts";
import { parseCareerData, versionOfUrl, type CareerData } from "../../lib/career/data.ts";
import { choose, expectedOvr, newCareer, seasons, type CareerState } from "../../lib/career/game.ts";
import { clearCareer, loadCareer, reconcile, saveCareer } from "../../lib/career/storage.ts";
import { Icon } from "../Icon.tsx";
import { BTN, CareerHeader, DecisionCard, EndSummary, Timeline, type CareerView } from "./CareerParts.tsx";

/*
 * FootSimu Career's game (issue #267), all in the browser: the set-up, then a decision at a time, each playing its
 * seasons at once, a timeline of the blocks played (each with its seasons' full tables) and the end card. The clubs'
 * data file is fetched only when a game starts or resumes (its address: NEXT_PUBLIC_CAREER_DATA, next.config.ts).
 */

let dataPromise: Promise<CareerData> | null = null;

function loadData(url: string): Promise<CareerData> {
  dataPromise ??= fetch(url)
    .then((response) => {
      if (!response.ok) throw new Error(`career data: ${response.status}`);
      return response.text();
    })
    .then((text) => parseCareerData(text, versionOfUrl(url)))
    .catch((error: unknown) => {
      dataPromise = null;
      throw error;
    });
  return dataPromise;
}

export interface CareerCountry {
  country: string;
  flag: string;
}

interface Setup {
  name: string;
  country: string;
  position: Position;
  speed: Speed;
  seed: string;
}

export function CareerGame({ dataUrl, sprite, countries }: { dataUrl: string; sprite: string; countries: CareerCountry[] }) {
  const t = useTranslations("Career");
  const tc = useTranslations("Countries");
  const locale = useLocale();
  const [data, setData] = useState<CareerData | null>(null);
  const [state, setState] = useState<CareerState | null>(null);
  const [saved, setSaved] = useState<CareerState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [live, setLive] = useState("");
  const [setup, setSetup] = useState<Setup>({ name: "", country: countries[0]?.country ?? "England", position: "ST", speed: "normal", seed: "" });
  const resultRef = useRef<HTMLDivElement>(null);

  useEffect(() => setSaved(loadCareer()), []);

  async function withData(run: (d: CareerData) => void) {
    setBusy(true);
    setError(false);
    try {
      const d = data ?? (await loadData(dataUrl));
      setData(d);
      run(d);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  const view = (d: CareerData, s: CareerState): CareerView => ({ data: d, state: s, sprite, locale, flagOf: (country) => countries.find((c) => c.country === country)?.flag ?? "" });

  function begin(next: CareerState, line: string) {
    setState(next);
    saveCareer(next);
    setLive(line);
    requestAnimationFrame(() => resultRef.current?.focus());
  }

  const start = () =>
    withData((d) => {
      const typed = Number.parseInt(setup.seed, 10);
      const seed = Number.isFinite(typed) && typed >= 0 ? typed % 4294967296 : randomSeed();
      const career = newCareer(d, { name: setup.name.trim().slice(0, 24), country: setup.country, position: setup.position, speed: setup.speed, seed });
      begin(career, t("live.start", { stars: career.scout }));
    });

  const resume = () => withData((d) => saved && begin(reconcile(d, saved), t("live.resume")));

  function pick(index: number) {
    if (!data || !state) return;
    const before = seasons(state).length;
    const next = choose(data, state, index);
    const played = seasons(next).slice(before);
    let line = "";
    if (next.lastEvent && next.lastEvent !== state.lastEvent && played.length === 0) line = t(`events.${next.lastEvent.kind}.${next.lastEvent.accepted ? (next.lastEvent.outcome ?? "accepted") : "declined"}`);
    else if (played.length) {
      const club = data.club.get(played[0]!.club)!.name;
      const sum = (k: "apps" | "goals" | "assists") => played.reduce((n, s) => n + s[k], 0);
      const titles = played.filter((s) => s.title).length;
      const [from, to] = [played[0]!.age, played.at(-1)!.age];
      const ages = t("timeline.ages", { ages: from === to ? String(from) : `${from}-${to}`, seasons: played.length });
      line = t("live.block", { ages, club, apps: sum("apps"), goals: sum("goals"), assists: sum("assists"), place: played.at(-1)!.place, titles });
    }
    if (next.retired) line = `${line} ${t("live.retired")}`.trim();
    begin(next, line);
  }

  function playAgain() {
    clearCareer();
    setSaved(null);
    setState(null);
    setLive("");
  }

  if (data && state) {
    const v = view(data, state);
    return (
      <div className="space-y-3" data-testid="career-game">
        <CareerHeader view={v} ovr={seasons(state).at(-1)?.ovr ?? expectedOvr(state)} />
        <div ref={resultRef} tabIndex={-1} aria-live="polite" className="rounded-xl px-1 text-sm font-semibold text-zinc-800 outline-none dark:text-zinc-100" data-testid="career-live">
          {live}
        </div>
        {state.retired ? <EndSummary view={v} onPlayAgain={playAgain} /> : <DecisionCard view={v} onPick={pick} />}
        <Timeline view={v} />
      </div>
    );
  }

  const field = "mt-1 block w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100";
  const label = "block text-xs font-semibold text-zinc-700 dark:text-zinc-300";
  return (
    <section className="lp-card space-y-4 p-4" aria-labelledby="career-setup-title" data-testid="career-setup">
      <h2 id="career-setup-title" className="lp-h2 text-base">
        {t("setupTitle")}
      </h2>
      {saved && !saved.retired && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-pitch-500/30 bg-pitch-50 p-3 text-sm dark:border-pitch-700 dark:bg-pitch-900/40">
          <span className="text-zinc-800 dark:text-zinc-100">{t("savedCareer", { age: saved.age })}</span>
          <button type="button" onClick={resume} disabled={busy} className={BTN} data-testid="career-resume">
            <Icon name="play" size={14} />
            {t("continue")}
          </button>
        </div>
      )}
      <form
        className="grid gap-3 sm:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault();
          start();
        }}
      >
        <label className={label}>
          {t("name")}
          <input className={field} value={setup.name} maxLength={24} placeholder={t("namePlaceholder")} onChange={(e) => setSetup({ ...setup, name: e.target.value })} data-testid="career-name" />
        </label>
        <label className={label}>
          {t("country")}
          <select className={field} value={setup.country} onChange={(e) => setSetup({ ...setup, country: e.target.value })} data-testid="career-country">
            {countries.map((c) => (
              <option key={c.country} value={c.country}>
                {tc(c.country)}
              </option>
            ))}
          </select>
        </label>
        <label className={label}>
          {t("position")}
          <select className={field} value={setup.position} onChange={(e) => setSetup({ ...setup, position: e.target.value as Position })} data-testid="career-position">
            {POSITIONS.map((p) => (
              <option key={p} value={p}>
                {t(`pos.${p}`)}
              </option>
            ))}
          </select>
        </label>
        <label className={label}>
          {t("seed")}
          <input className={field} inputMode="numeric" pattern="[0-9]*" value={setup.seed} placeholder={t("seedPlaceholder")} onChange={(e) => setSetup({ ...setup, seed: e.target.value.replace(/\D/g, "").slice(0, 10) })} data-testid="career-seed" />
        </label>
        <fieldset className="sm:col-span-2">
          <legend className={label}>{t("speed")}</legend>
          <div className="mt-1 grid grid-cols-3 gap-2">
            {(Object.keys(SPEEDS) as Speed[]).map((speed) => (
              <label key={speed} className="flex cursor-pointer flex-col rounded-lg border border-zinc-300 p-2 text-xs has-[:checked]:border-pitch-600 has-[:checked]:bg-pitch-50 dark:border-zinc-700 dark:has-[:checked]:bg-pitch-900/40">
                <span className="flex items-center gap-1.5 font-bold text-zinc-900 dark:text-white">
                  <input type="radio" name="career-speed" value={speed} checked={setup.speed === speed} onChange={() => setSetup({ ...setup, speed })} data-testid={`career-speed-${speed}`} />
                  {t(`speeds.${speed}`)}
                </span>
                <span className="mt-0.5 text-zinc-500 dark:text-zinc-400">{t("speedSeasons", { count: SPEEDS[speed] })}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
          <button type="submit" disabled={busy} className={BTN} data-testid="career-start">
            {busy ? <Icon name="loader-circle" size={14} className="motion-safe:animate-spin" /> : <Icon name="play" size={14} />}
            {saved && !saved.retired ? t("newCareer") : t("start")}
          </button>
          {error && (
            <p role="alert" className="text-xs text-red-700 dark:text-red-400">
              {t("loadError")}
            </p>
          )}
        </div>
      </form>
    </section>
  );
}
