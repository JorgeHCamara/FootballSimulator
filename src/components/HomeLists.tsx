"use client";

import { useEffect, useState } from "react";
import type { FlagCode } from "../config/leagues.ts";
import type { Team } from "../engine/types.ts";
import { Icon, type IconName } from "./Icon.tsx";
import { IntentLink } from "./IntentLink.tsx";
import { TeamBadge } from "./TeamBadge.tsx";

/*
 * The home page's repeated rows (src/app/[locale]/page.tsx), drawn from compact
 * lists: a server component's markup is sent twice, as the page's HTML and
 * again as its RSC data, and these rows were most of both. The server works
 * out every text (percentages and dates included, so the browser's first
 * render is the server's: no locale data is read here) and passes only those
 * and the few fields each row draws; these draw the same markup from them.
 */

/** A club as a badge draws it: [id, short name, code, crest]. */
export type ClubTuple = readonly [
  id: number,
  shortName: string,
  tla: string,
  crest: string,
];
const club = (
  [id, shortName, tla, crest]: ClubTuple | readonly [...ClubTuple, string],
  name = shortName,
): Team => ({ id, name, shortName, tla, ...(crest ? { crest } : {}) }) as Team;

/** A flag from the site's sprite (SpriteFlag's markup; the sprite's address comes from the server). */
function Flag({
  sprite,
  code,
  width,
  height,
}: {
  sprite: string;
  code: FlagCode;
  width: number;
  height: number;
}) {
  return (
    <svg
      viewBox="0 0 30 20"
      width={width}
      height={height}
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
      className="sflag"
    >
      <use href={`${sprite}#${code}`} />
    </svg>
  );
}

/** The chips under the header: [slug, name, flag]. */
export function HomeChipList({
  chips,
  sprite,
}: {
  chips: readonly (readonly [slug: string, name: string, flag: FlagCode])[];
  sprite: string;
}) {
  return chips.map(([slug, name, flag]) => (
    <li key={slug} className="shrink-0">
      <IntentLink href={`/${slug}`} className="chip">
        <Flag sprite={sprite} code={flag} width={20} height={14} />
        {name}
      </IntentLink>
    </li>
  ));
}

/** An odds card: [league code, report path, flag, league name, "Matchday 15 · 29 Nov", leader, race, chance ("64%"), bar width (%)]. */
export type OddsCardTuple = readonly [
  code: string,
  href: string,
  flag: FlagCode,
  league: string,
  round: string,
  leader: ClubTuple | null,
  race: string,
  pct: string,
  width: number,
];

/**
 * "Latest odds across the world": phones show the first `phone` cards. Drawn
 * once the page has loaded: the section is below the fold, and the odds hub
 * (linked beside it, in the header and the tab bar) lists every report.
 */
export function HomeOddsCards({
  cards,
  sprite,
  phone,
}: {
  cards: readonly OddsCardTuple[];
  sprite: string;
  phone: number;
}) {
  const [drawn, setDrawn] = useState(false);
  useEffect(() => setDrawn(true), []);
  if (!drawn) return null;
  return cards.map(
    ([code, href, flag, league, round, leader, race, pct, width], i) => (
      <li key={code} className={`min-w-0 ${i >= phone ? "max-md:hidden" : ""}`}>
        <IntentLink href={href} className="odds-card" data-testid="odds-card">
          <span className="odds-card-league">
            <Flag sprite={sprite} code={flag} width={20} height={14} />
            <span className="truncate">{league}</span>
          </span>
          <span className="odds-card-round">{round}</span>
          <span className="odds-card-leader">
            {leader && <TeamBadge team={club(leader)} size={26} />}
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] leading-tight">
                {leader?.[1]}
              </span>
              <small>{race}</small>
            </span>
            <b className="odds-card-pct">{pct}</b>
          </span>
          <span className="odds-card-track" aria-hidden>
            <span
              className="block h-full rounded-full bg-pitch-500"
              style={{ width: `${width}%` }}
            />
          </span>
        </IntentLink>
      </li>
    ),
  );
}

/** "How the simulator works": a card per feature, [icon, title, text]. */
export function HomeHowCards({
  cards,
}: {
  cards: readonly (readonly [icon: IconName, title: string, body: string])[];
}) {
  return cards.map(([icon, title, body]) => (
    <li
      key={title}
      className="how-card"
    >
      <span
        className="how-icon"
        aria-hidden
      >
        <Icon name={icon} size={18} />
      </span>
      <h3 className="mb-1 text-base font-bold text-slate-900 dark:text-white">
        {title}
      </h3>
      <p className="text-sm text-slate-700 dark:text-zinc-300">{body}</p>
    </li>
  ));
}
