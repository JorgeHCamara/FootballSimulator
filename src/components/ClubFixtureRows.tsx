"use client";

import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";
import type { Team } from "../engine/types.ts";
import { IntentLink } from "./IntentLink.tsx";
import { Icon } from "./Icon.tsx";
import { VERSUS_EVENT } from "./ClubTabs.tsx";
import { TeamBadge } from "./TeamBadge.tsx";

/**
 * A club page's fixtures, a row each: [game id, date, the game's page or "", home 1 / away 0, opponent's index in `opponents`, win, draw and
 * loss (as shown), their bars' widths, the odds' spoken label, 1 among the
 * toughest games / 2 a must-win one / 0 neither].
 */
export type ClubFixtureRow = readonly [number, string, string, 0 | 1, number, string, string, string, string, string, string, string, 0 | 1 | 2];

/** The clubs a page's fixtures name, as their badges and links need them. */
export type FixtureOpponent = Pick<Team, "id" | "shortName" | "tla"> & { crest?: string; page?: string };

type Choice = "W" | "D" | "L";
type Venue = "all" | "home" | "away";
type Tier = 0 | 1 | 2;
type Sort = "date" | "easy" | "hard";

/** Phones show this many cards, then a button for the rest (all of them are in the HTML). */
const FIRST = 8;
const POINTS: Record<Choice, number> = { W: 3, D: 1, L: 0 };
/** A bar's width ("12.3456%") as a share. */
const share = (width: string) => parseFloat(width) / 100 || 0;

/**
 * The fixtures tab of a club page (src/app/[locale]/[league]/team/[teamSlug]/page.tsx, issue #254): a planner (pick W,
 * D or L on any game for a projected points total), filters (venue, the toughest and must-win games, an opponent, an
 * order) and a card per game. The RSC data carries only each row's text and numbers; every card is in the server's
 * HTML, phones hiding all but the first eight with a class until "Show all".
 */
export function ClubFixtureRows({ rows, opponents, indexed = [], club, points }: { rows: readonly ClubFixtureRow[]; opponents: readonly FixtureOpponent[]; indexed?: readonly number[]; club: string; points: number }) {
  const t = useTranslations("ClubUi");
  // The games whose pages search engines may index: the rest are linked nofollow (#222).
  const follow = new Set(indexed);
  const [picks, setPicks] = useState<Partial<Record<number, Choice>>>({});
  const [venue, setVenue] = useState<Venue>("all");
  const [tier, setTier] = useState<Tier>(0);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("date");
  const [versus, setVersus] = useState<number | null>(null);
  const [all, setAll] = useState(false);

  // A club chip in the Honours & League tab: its games alone.
  useEffect(() => {
    const on = (e: Event) => {
      setVersus((e as CustomEvent<number>).detail);
      setVenue("all");
      setTier(0);
      setQuery("");
    };
    window.addEventListener(VERSUS_EVENT, on);
    return () => window.removeEventListener(VERSUS_EVENT, on);
  }, []);

  const home = rows.filter((r) => r[3]).length;
  const tough = rows.filter((r) => r[12] === 1).length;
  const must = rows.filter((r) => r[12] === 2).length;
  const shown = useMemo(() => {
    const q = query.trim().toLocaleLowerCase();
    const list = rows.filter((r) => {
      const other = opponents[r[4]];
      if (versus !== null && other?.id !== versus) return false;
      if (venue !== "all" && (venue === "home") !== Boolean(r[3])) return false;
      if (tier && r[12] !== tier) return false;
      return !q || Boolean(other && (other.shortName.toLocaleLowerCase().includes(q) || other.tla.toLocaleLowerCase().includes(q)));
    });
    if (sort !== "date") list.sort((a, b) => (share(b[8]) - share(a[8])) * (sort === "easy" ? 1 : -1));
    return list;
  }, [rows, opponents, venue, tier, query, sort, versus]);

  // The projected total: points now, plus each game's pick, or its expected points (3 x win + 1 x draw) when not picked.
  const picked = rows.filter((r) => picks[r[0]]).length;
  const projected = Math.round(
    points +
      rows.reduce((sum, r) => {
        const p = picks[r[0]];
        if (p) return sum + POINTS[p];
        const [w, d, l] = [share(r[8]), share(r[9]), share(r[10])];
        return sum + (3 * w + d) / (w + d + l || 1);
      }, 0),
  );
  // One random season: each game's result drawn from its own odds.
  const random = () =>
    setPicks(
      Object.fromEntries(
        rows.map((r) => {
          const [w, d, l] = [share(r[8]), share(r[9]), share(r[10])];
          const x = Math.random() * (w + d + l || 1);
          return [r[0], x < w ? "W" : x < w + d ? "D" : "L"];
        }),
      ),
    );
  const choose = (id: number, p: Choice) => setPicks((now) => ({ ...now, [id]: now[id] === p ? undefined : p }));
  const seg = <T,>(value: T, set: (v: T) => void, options: readonly (readonly [T, string])[], label: string) => (
    <div className="seg seg-sm" role="group" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={String(v)} type="button" aria-pressed={value === v} onClick={() => set(v)}>
          {text}
        </button>
      ))}
    </div>
  );
  const tiers: (readonly [Tier, string])[] = [[0, t("all")]];
  if (tough) tiers.push([1, t("toughN", { n: tough })]);
  if (must) tiers.push([2, t("mustN", { n: must })]);
  const vsClub = versus !== null ? opponents.find((o) => o.id === versus) : undefined;

  return (
    <div className="space-y-3">
      <div className="panel flex flex-col justify-between gap-3 md:flex-row md:items-center" data-testid="club-planner">
        <div>
          <p className="kpi-l">{t("planner")}</p>
          <p className="text-sm font-bold">{t("plannerHint", { club })}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="kpi">
            <div>
              <p className="kpi-l">{t("picked")}</p>
              <p className="kpi-n" data-testid="club-picked">
                {picked} / {rows.length}
              </p>
            </div>
            <div>
              <p className="kpi-l">{t("projected")}</p>
              <p className="kpi-n text-pitch-700 dark:text-pitch-100" data-testid="club-projected">
                {t("pts", { n: projected })}
              </p>
            </div>
          </div>
          <button type="button" className="btn-g" onClick={random} data-testid="club-random">
            <Icon name="dices" size={14} />
            {t("random")}
          </button>
          <button type="button" className="btn-o" onClick={() => setPicks({})} data-testid="club-reset">
            {t("reset")}
          </button>
        </div>
      </div>
      <div className="panel flex flex-wrap items-center justify-between gap-2" data-testid="club-filters">
        <div className="flex flex-wrap items-center gap-2">
          {seg<Venue>(venue, setVenue, [["all", t("allN", { n: rows.length })], ["home", t("homeN", { n: home })], ["away", t("awayN", { n: rows.length - home })]], t("venue"))}
          {tiers.length > 1 && seg<Tier>(tier, setTier, tiers, t("games"))}
        </div>
        <div className="flex w-full items-center gap-2 sm:w-auto">
          <label className="relative flex-1 sm:w-48">
            <span className="sr-only">{t("search")}</span>
            <Icon name="search" size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400" />
            <input type="search" className="field w-full py-1.5 pl-8 pr-2" placeholder={t("search")} value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>
          <select className="field px-2 py-1.5 font-semibold" aria-label={t("sort")} value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
            <option value="date">{t("byDate")}</option>
            <option value="easy">{t("easiest")}</option>
            <option value="hard">{t("hardest")}</option>
          </select>
        </div>
      </div>
      {vsClub && (
        <p className="flex items-center gap-2 text-xs" data-testid="club-versus">
          {t("showing", { club, opponent: vsClub.shortName })}
          <button type="button" className="lnk" onClick={() => setVersus(null)}>
            {t("clear")}
          </button>
        </p>
      )}
      {shown.length === 0 && <p className="text-sm text-zinc-500">{t("none")}</p>}
      <ul className="grid gap-2.5 md:grid-cols-2">
        {shown.map(([id, date, href, isHome, opponentIndex, win, draw, loss, winWidth, drawWidth, lossWidth, oddsLabel, rowTier], i) => {
          const other = opponents[opponentIndex];
          const name = other && (
            <>
              <TeamBadge team={other as Team} size={20} />
              <span className="truncate font-medium">{other.shortName}</span>
            </>
          );
          return (
            <li key={id} className={!all && i >= FIRST ? "fx-card fx-more" : "fx-card"} data-testid="club-fixture">
              <div className="fx-l">
                {href ? (
                  <IntentLink href={href} rel={follow.has(id) ? undefined : "nofollow"} className="fx-date hover:underline" data-testid="club-match-link">
                    {date}
                  </IntentLink>
                ) : (
                  <span className="fx-date">{date}</span>
                )}
                <span className={isHome ? "venue-home" : "venue-away"} title={isHome ? t("home") : t("away")}>
                  <span aria-hidden>{isHome ? t("homeShort") : t("awayShort")}</span>
                  <span className="sr-only">{isHome ? t("home") : t("away")}</span>
                </span>
                {other &&
                  (other.page ? (
                    <IntentLink href={other.page} className="opp-link">
                      {name}
                    </IntentLink>
                  ) : (
                    <span className="flex min-w-0 items-center gap-2">{name}</span>
                  ))}
                {rowTier > 0 && <span className={rowTier === 1 ? "tag tag-t" : "tag tag-m"}>{rowTier === 1 ? t("tough") : t("must")}</span>}
              </div>
              <div className="fx-r">
                <div className="fx-odds" aria-label={oddsLabel} role="img">
                  <div className="fx-nums">
                    <span className="fx-win">{win}</span>
                    <span className="fx-d">{draw}</span>
                    <span className="fx-loss">{loss}</span>
                  </div>
                  <div className="odds-track">
                    <span className="bg-pitch-600" style={{ width: winWidth }} />
                    <span className="bg-zinc-400" style={{ width: drawWidth }} />
                    <span className="bg-red-500" style={{ width: lossWidth }} />
                  </div>
                </div>
                <div className="fx-pk">
                  {(["W", "D", "L"] as const).map((p) => (
                    <button key={p} className="pk" aria-pressed={picks[id] === p} aria-label={t(`pick.${p}`)} onClick={() => choose(id, p)}>
                      {t(`short.${p}`)}
                    </button>
                  ))}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      {!all && shown.length > FIRST && (
        <button type="button" className="btn-o w-full md:hidden" onClick={() => setAll(true)} data-testid="club-show-all">
          {t("showAll", { n: shown.length })}
        </button>
      )}
    </div>
  );
}
