"use client";

import { useEffect, useState } from "react";
import type { FlagCode } from "../config/leagues.ts";
import type { ExpectedGoals } from "../engine/match.ts";
import type { Team } from "../engine/types.ts";
import { Icon, type IconName } from "./Icon.tsx";
import { IntentLink } from "./IntentLink.tsx";
import { LocalKickoff } from "./LocalKickoff.tsx";
import { MatchDiceCompact } from "./MatchDiceCompact.tsx";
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
      <IntentLink href={`/${slug}`} className="home-chip">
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

/** A mover: [club, "Title 41% → 29%", "+12" or "−12", good news for the club, the chip's title]. */
export type MoverTuple = readonly [
  club: ClubTuple,
  line: string,
  delta: string,
  good: boolean,
  title: string,
];

/** "Biggest movers": a row per club. */
export function HomeMoverRows({ rows }: { rows: readonly MoverTuple[] }) {
  return rows.map(([team, line, delta, good, title]) => (
    <li key={team[0]} className="mover-row" data-testid="mover-row">
      <TeamBadge team={club(team)} size={22} />
      <span className="min-w-0 flex-1">
        <b className="block truncate font-semibold text-slate-900 dark:text-white">
          {team[1]}
        </b>
        <span className="block text-xs text-slate-600 dark:text-zinc-400">
          {line}
        </span>
      </span>
      <span
        className={good ? "mover-chip mover-good" : "mover-chip mover-bad"}
        title={title}
        data-good={good}
      >
        {delta}
      </span>
    </li>
  ));
}

/**
 * A game in "Next up": [id, kick-off (ISO), its first text as [day, time], home, away (each with its full name
 * last), each club's expected goals, the three chances ("38%"), each bar's width (%), its match page ("" for none)].
 */
export type NextGameTuple = readonly [
  id: number,
  kickoff: string,
  initial: readonly [day: string, time: string],
  home: readonly [...ClubTuple, name: string],
  away: readonly [...ClubTuple, name: string],
  xg: readonly [home: number, away: number],
  pct: readonly [home: string, draw: string, away: string],
  widths: readonly [home: number, draw: number, away: number],
  href: string,
];

export interface NextUpLabels {
  /** The date's locale ("en-GB"), the league's time zone and "your time", for LocalKickoff. */
  locale: string;
  timeZone: string;
  yourTime: string;
  dice: { button: string; again: string; result: string };
  home: string;
  draw: string;
  away: string;
  /** A game's link: "{home} v {away}: match preview: Home win {homePct}, draw {drawPct}, away win {awayPct}". */
  aria: string;
}

/** "Next up": phones show the first `phone` games. */
export function HomeNextGames({
  games,
  rho,
  labels,
  phone,
}: {
  games: readonly NextGameTuple[];
  rho: number;
  labels: NextUpLabels;
  phone: number;
}) {
  return games.map(
    (
      [
        id,
        kickoff,
        [day, time],
        home,
        away,
        [xgHome, xgAway],
        pct,
        widths,
        href,
      ],
      i,
    ) => {
      const bar = <OddsBar labels={labels} pct={pct} widths={widths} />;
      const aria = labels.aria
        .replace("{home}", home[4])
        .replace("{away}", away[4])
        .replace("{homePct}", pct[0])
        .replace("{drawPct}", pct[1])
        .replace("{awayPct}", pct[2]);
      return (
        <li
          key={id}
          className={i >= phone ? "nu-row max-md:hidden" : "nu-row"}
          data-testid="next-up-game"
        >
          <div className="nu-when">
            <LocalKickoff
              iso={kickoff}
              locale={labels.locale}
              timeZone={labels.timeZone}
              yourTime={labels.yourTime}
              compact
              initial={{ day, time }}
            />
          </div>
          <MatchDiceCompact
            xg={{ home: xgHome, away: xgAway } as ExpectedGoals}
            rho={rho}
            home={club(home, home[4])}
            away={club(away, away[4])}
            labels={labels.dice}
          />
          <div className="nu-odds">
            {href ? (
              <IntentLink
                href={href}
                className="group block rounded-md"
                aria-label={aria}
              >
                {bar}
              </IntentLink>
            ) : (
              bar
            )}
          </div>
        </li>
      );
    },
  );
}

/** A game's home, draw and away chances: three labels and one bar (green, grey, ink). */
function OddsBar({
  labels,
  pct,
  widths,
}: {
  labels: NextUpLabels;
  pct: NextGameTuple[6];
  widths: NextGameTuple[7];
}) {
  return (
    <span className="block" data-testid="next-up-odds">
      <span className="nu-odds-labels">
        <span>
          {labels.home} <b>{pct[0]}</b>
        </span>
        <span>
          {labels.draw} <b>{pct[1]}</b>
        </span>
        <span>
          {labels.away} <b>{pct[2]}</b>
        </span>
      </span>
      <span
        className="flex h-2 gap-0.5 overflow-hidden rounded-full"
        aria-hidden
      >
        <span className="bg-pitch-500" style={{ width: `${widths[0]}%` }} />
        <span
          className="bg-slate-300 dark:bg-zinc-600"
          style={{ width: `${widths[1]}%` }}
        />
        <span
          className="bg-slate-900 dark:bg-zinc-200"
          style={{ width: `${widths[2]}%` }}
        />
      </span>
    </span>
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
