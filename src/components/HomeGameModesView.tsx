"use client";

import { useEffect, useState } from "react";
import { Icon } from "./Icon.tsx";
import { IntentLink } from "./IntentLink.tsx";

type Copy = { title: string; body: string; cta: string };

interface Props {
  title: string;
  label: string;
  world: (Copy & { facts: string }) | null;
  career: Copy;
  quiz: Copy & { badge: string };
}

const covers = {
  "/my-world": { icon: "globe", art: "bg-[url('/my-world-cover.webp')] bg-[center_60%]", accent: "text-emerald-300", button: "bg-emerald-300 group-hover:bg-emerald-200" },
  "/career": { icon: "gamepad-2", art: "bg-[url('/career-cover.webp')] bg-[center_32%] lg:bg-[center_42%]", accent: "text-lime-300", button: "bg-lime-300 group-hover:bg-lime-200" },
  "/quiz": { icon: "circle-help", art: "bg-[url('/quiz-cover.webp')] bg-[center_58%]", accent: "text-amber-300", button: "bg-amber-300 group-hover:bg-amber-200" },
} as const;

function GameCard({ href, badge, copy, facts }: { href: keyof typeof covers; badge: string; copy: Copy; facts?: string }) {
  const { icon, art, accent, button } = covers[href];
  const id = `home-${href.slice(1)}`;
  return (
    <div className="flex" data-testid={id}>
      <IntentLink
        href={href}
        data-testid={`${id}-cta`}
        aria-describedby={facts ? `${id}-facts` : undefined}
        className="group relative isolate flex min-h-[360px] w-full flex-col items-center overflow-hidden rounded-[18px] bg-slate-950 p-4 text-center text-white focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-lime-400 min-[540px]:max-lg:min-h-72 min-[540px]:max-lg:items-start min-[540px]:max-lg:text-left lg:min-h-[460px] lg:p-5"
      >
        <span
          aria-hidden
          className={`absolute inset-0 -z-20 bg-cover motion-safe:transition-transform motion-safe:duration-500 min-[540px]:max-lg:left-1/3 min-[540px]:max-lg:bg-[center_54%] motion-safe:group-hover:scale-105 ${art}`}
        />
        <span aria-hidden className="absolute inset-0 -z-10 bg-[linear-gradient(#020817_0%,#020817cc_26%,transparent_46%,transparent_70%,#020817_100%)] min-[540px]:max-lg:bg-[linear-gradient(90deg,#020817_35%,transparent_75%)]" />
        <span className={`inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-bold uppercase tracking-wider ${accent}`}>
          <Icon name={icon} size={16} />
          {badge}
        </span>
        <h3 className="mt-2 font-display text-[28px] font-extrabold leading-tight tracking-tight xl:text-[32px]">{copy.title}</h3>
        <p className="mt-1 max-w-72 text-balance text-sm font-medium leading-snug text-slate-100 min-[540px]:max-lg:max-w-[46%] lg:text-base">{copy.body}</p>
        <span className={`mt-auto flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-4 py-2 font-bold text-slate-950 transition-colors min-[540px]:max-lg:w-auto ${button}`}>
          <Icon name="play" size={18} />
          {copy.cta}
        </span>
      </IntentLink>
      {facts && <span className="sr-only" id={`${id}-facts`} data-testid={`${id}-facts`}>{facts}</span>}
    </div>
  );
}

/** Draw below-fold cards after hydration to keep the initial home page small. */
export function HomeGameModesView({ title, label, world, career, quiz }: Props) {
  const [drawn, setDrawn] = useState(false);
  useEffect(() => setDrawn(true), []);
  return (
    <section aria-labelledby="home-game-modes-title" data-testid="home-game-modes">
      <div className="mb-3 flex min-h-10 items-center">
        <h2 id="home-game-modes-title" className="font-display text-2xl font-extrabold tracking-tight md:text-[28px]">{title}</h2>
      </div>
      {drawn && (
        <div className={`grid gap-4 md:gap-5 ${world ? "lg:grid-cols-3" : "lg:grid-cols-2"}`}>
          {world && <GameCard href="/my-world" badge={label} copy={world} facts={world.facts} />}
          <GameCard href="/career" badge={label} copy={career} />
          <GameCard href="/quiz" badge={quiz.badge} copy={quiz} />
        </div>
      )}
    </section>
  );
}
