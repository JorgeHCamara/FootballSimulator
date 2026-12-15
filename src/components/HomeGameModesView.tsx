"use client";

import { useEffect, useState } from "react";
import type { FlagCode } from "../config/leagues.ts";
import { Icon } from "./Icon.tsx";
import { IntentLink } from "./IntentLink.tsx";

interface Props {
  label: string;
  /** The flag sprite's address (from the server). */
  sprite: string;
  /** My World's card, while it's listed: its texts and countries ([code, flag, name]). */
  world: {
    badge: string;
    title: string;
    body: string;
    countries: readonly (readonly [
      code: string,
      flag: FlagCode,
      name: string,
    ])[];
    start: string;
    facts: string;
  } | null;
  career: { title: string; body: string; cta: string };
  quiz: {
    label: string;
    questions: string;
    count: number;
    title: string;
    body: string;
    cta: string;
    tomorrow: string;
  };
}

/**
 * The home page's game modes (HomeGameModes): My World, Career and the daily quiz,
 * drawn once the page has loaded. The section is below the fold and was about
 * 12 KB of the page (its HTML and, again, its RSC data) on every rebuild; it
 * gets its texts from the server, and all games are in the header's menu and
 * the phones' tab bar for search engines and visitors without JavaScript. The
 * section keeps its place (and its label) from the start.
 */
export function HomeGameModesView({ label, sprite, world, career, quiz }: Props) {
  const [drawn, setDrawn] = useState(false);
  useEffect(() => setDrawn(true), []);
  return (
    <section
      className={`grid gap-4 md:gap-5 ${world ? "lg:grid-cols-[1.35fr_1fr_1fr]" : ""}`}
      aria-label={label}
      data-testid="home-game-modes"
    >
      {drawn && world && (
        <div
          className="world-card relative overflow-hidden rounded-[18px] p-[22px] text-[#ecfdf5] md:p-7"
          data-testid="home-my-world"
        >
          <span className="world-card-pitch" aria-hidden />
          <p className="relative inline-flex items-center gap-1.5 rounded-full bg-white/[0.12] px-2.5 py-1 text-xs font-bold uppercase tracking-[0.06em]">
            <Icon name="gamepad-2" size={16} />
            {world.badge}
          </p>
          <h2 className="relative mb-2 mt-3.5 font-display text-[26px] font-extrabold tracking-[-0.02em] md:text-[32px]">
            {world.title}
          </h2>
          <p className="relative max-w-[440px] text-green-100">{world.body}</p>
          <ul className="relative my-[18px] flex flex-wrap gap-2 md:gap-2.5">
            {world.countries.map(([code, flag, name]) => (
              <li
                key={code}
                className="flex flex-col items-center gap-1.5 rounded-xl border border-white/[0.12] bg-white/[0.07] px-2.5 py-2 text-xs font-semibold text-emerald-100 md:px-3 md:py-2.5"
              >
                <svg
                  viewBox="0 0 30 20"
                  width={34}
                  height={23}
                  preserveAspectRatio="xMidYMid slice"
                  aria-hidden="true"
                  focusable="false"
                  className="sflag"
                >
                  <use href={`${sprite}#${flag}`} />
                </svg>
                {name}
              </li>
            ))}
          </ul>
          <IntentLink
            href="/my-world"
            className="relative inline-flex h-[52px] items-center gap-2 rounded-xl bg-white px-[22px] text-base font-bold text-pitch-950 transition hover:bg-green-50"
            data-testid="home-my-world-cta"
          >
            <Icon name="play" size={18} />
            {world.start}
          </IntentLink>
          <p
            className="relative mt-3 text-[13px] text-green-300"
            data-testid="home-my-world-facts"
          >
            {world.facts}
          </p>
        </div>
      )}
      {drawn && (
        <div className="flex" data-testid="home-career">
          <IntentLink
            href="/career"
            data-testid="home-career-cta"
            className="group relative isolate flex min-h-[360px] w-full flex-col items-center overflow-hidden rounded-[18px] bg-slate-950 p-4 text-center text-white focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-lime-400 min-[540px]:max-lg:min-h-72 min-[540px]:max-lg:items-start min-[540px]:max-lg:text-left lg:p-5"
          >
            <span
              aria-hidden
              className="absolute inset-0 -z-20 bg-[url('/career-cover.webp')] bg-cover bg-[center_32%] lg:bg-[center_42%] motion-safe:transition-transform motion-safe:duration-500 min-[540px]:max-lg:left-1/3 min-[540px]:max-lg:bg-[center_54%] motion-safe:group-hover:scale-105"
            />
            <span aria-hidden className="absolute inset-0 -z-10 bg-[linear-gradient(#020817_0%,#020817aa_24%,transparent_44%,transparent_70%,#020817_100%)] min-[540px]:max-lg:bg-[linear-gradient(90deg,#020817_35%,transparent_75%)]" />
            <span className="inline-flex items-center gap-1.5 rounded-full bg-lime-300/10 px-3 py-1 text-xs font-bold uppercase tracking-wider text-lime-300">
              <Icon name="gamepad-2" size={16} />
              {label}
            </span>
            <h2 className="mt-2 font-display text-[28px] font-extrabold leading-tight tracking-tight xl:text-[32px]">{career.title}</h2>
            <p className="mt-1 max-w-72 text-balance text-sm font-medium leading-snug text-slate-100 min-[540px]:max-lg:max-w-[46%] lg:text-base">{career.body}</p>
            <span className="mt-auto flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-lime-300 px-4 py-2 font-bold text-slate-950 transition-colors group-hover:bg-lime-200 min-[540px]:max-lg:w-auto">
              <Icon name="play" size={18} />
              {career.cta}
            </span>
          </IntentLink>
        </div>
      )}
      {drawn && (
        <div
          className="rounded-[14px] border border-slate-200 bg-white p-5 md:p-6 dark:border-zinc-800 dark:bg-zinc-900"
          data-testid="home-quiz"
        >
          <p className="flex justify-between gap-3 text-[12.5px] font-bold uppercase tracking-[0.05em] text-slate-600 dark:text-zinc-400">
            <span>{quiz.label}</span>
            <span>{quiz.questions}</span>
          </p>
          <h2 className="mb-1 mt-2 font-display text-2xl font-extrabold text-slate-900 dark:text-white">
            {quiz.title}
          </h2>
          <span className="my-3.5 flex gap-[5px]" aria-hidden>
            {Array.from({ length: quiz.count }, (_, i) => (
              <i
                key={i}
                className={`h-[5px] flex-1 rounded-full ${i === 0 ? "bg-pitch-500" : "bg-slate-200 dark:bg-zinc-700"}`}
              />
            ))}
          </span>
          <p className="text-[15px] text-slate-700 dark:text-zinc-300">
            {quiz.body}
          </p>
          <IntentLink
            href="/quiz"
            className="mt-4 flex h-12 items-center justify-center gap-2 rounded-xl bg-pitch-600 px-5 text-base font-bold text-white transition hover:bg-pitch-800"
            data-testid="home-quiz-cta"
          >
            <Icon name="circle-help" size={18} />
            {quiz.cta}
          </IntentLink>
          <p className="mt-4 flex items-center gap-2 text-[13px] text-slate-700 dark:text-zinc-300">
            <Icon
              name="calendar-check"
              size={18}
              className="shrink-0 text-pitch-600 dark:text-green-400"
            />
            {quiz.tomorrow}
          </p>
        </div>
      )}
    </section>
  );
}
