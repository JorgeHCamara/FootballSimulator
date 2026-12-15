"use client";

import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import type { Team } from "../engine/types.ts";
import { IntentLink } from "./IntentLink.tsx";
import { Icon } from "./Icon.tsx";
import { VERSUS_EVENT } from "./ClubTabs.tsx";
import { TeamBadge } from "./TeamBadge.tsx";

/**
 * A club page's fixtures, a row each: [game id, date, the game's page or "", home 1 / away 0 / neutral ground 2 (the
 * club named first), opponent's index in `opponents`, win, draw and loss (as shown), their bars' widths, the odds'
 * spoken label, 1 among the toughest games / 2 a must-win one / 0 neither], then, for a game of another competition
 * (#269), [its index in `competitions`, its stage ("Challenger Cup"), its kick-off and ground ("17:00 UTC · Lusail")]:
 * the league's games leave those out (their competition is the first), and the other games have no odds ("").
 */
export type ClubFixtureRow = readonly [number, string, string, 0 | 1 | 2, number, string, string, string, string, string, string, string, 0 | 1 | 2, number?, string?, string?];

/** The competitions a club page's fixtures come from, its league first (#269): each one's code and name. */
export type FixtureCompetition = readonly [string, string];

/** The clubs a page's fixtures name, as their badges and links need them. */
export type FixtureOpponent = Pick<Team, "id" | "shortName" | "tla"> & { crest?: string; page?: string };

type Choice = "W" | "D" | "L";
/** The competition tabs' choice: every competition, or one by its index in `competitions`. */
type CompTab = "all" | number;
type Venue = "all" | "home" | "away";
type Tier = 0 | 1 | 2;
type Sort = "date" | "easy" | "hard";

/** Phones show this many cards, then a button for the rest (all of them are in the HTML). */
const FIRST = 8;
const POINTS: Record<Choice, number> = { W: 3, D: 1, L: 0 };
/** A bar's width ("12.3456%") as a share. */
const share = (width: string) => parseFloat(width) / 100 || 0;
/** A row's competition: 0, the league, unless it names another. */
const compOf = (r: ClubFixtureRow) => r[13] ?? 0;

/**
 * The fixtures tab of a club page (src/app/[locale]/[league]/team/[teamSlug]/page.tsx, issue #254): a planner (pick W,
 * D or L on any game for a projected points total), filters (venue, the toughest and must-win games, an opponent, an
 * order) and a card per game. The RSC data carries only each row's text and numbers; every card is in the server's
 * HTML, phones hiding all but the first eight with a class until "Show all".
 */
export function ClubFixtureRows({
  rows: allRows,
  opponents,
  indexed = [],
  club,
  self,
  points,
  competitions = [],
}: {
  rows: readonly ClubFixtureRow[];
  opponents: readonly FixtureOpponent[];
  indexed?: readonly number[];
  club: string;
  /** The club itself, for the badges of another competition's games (both clubs named). */
  self?: FixtureOpponent;
  points: number;
  competitions?: readonly FixtureCompetition[];
}) {
  const t = useTranslations("ClubUi");
  // The competitions' tabs (#269), when the club has games outside its league: All, then each competition with a game
  // (its index), in the order `competitions` lists them (league, cups, continental, FIFA's). Client-side only.
  const [comp, setComp] = useState<CompTab>("all");
  const compTabs = useMemo(() => {
    const counts = new Map<number, number>();
    for (const r of allRows) counts.set(compOf(r), (counts.get(compOf(r)) ?? 0) + 1);
    return competitions.flatMap((c, i) => (counts.get(i) ? [{ i, code: c[0], name: c[1], n: counts.get(i)! }] : []));
  }, [allRows, competitions]);
  const multi = allRows.some((r) => compOf(r) > 0);
  const rows = useMemo(() => (comp === "all" ? allRows : allRows.filter((r) => compOf(r) === comp)), [allRows, comp]);
  // The planner (picks, projected points, a random season) counts the league's games only: cup games add no points.
  const leagueRows = useMemo(() => allRows.filter((r) => compOf(r) === 0), [allRows]);
  const showPlanner = leagueRows.length > 0 && (comp === "all" || comp === 0);
  const compButtons = useRef<(HTMLButtonElement | null)[]>([]);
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

  const home = rows.filter((r) => r[3] === 1).length;
  const away = rows.filter((r) => r[3] === 0).length;
  const tough = rows.filter((r) => r[12] === 1).length;
  const must = rows.filter((r) => r[12] === 2).length;
  const shown = useMemo(() => {
    const q = query.trim().toLocaleLowerCase();
    const list = rows.filter((r) => {
      const other = opponents[r[4]];
      if (versus !== null && other?.id !== versus) return false;
      if (venue !== "all" && r[3] !== (venue === "home" ? 1 : 0)) return false;
      if (tier && r[12] !== tier) return false;
      return !q || Boolean(other && (other.shortName.toLocaleLowerCase().includes(q) || other.tla.toLocaleLowerCase().includes(q)));
    });
    // Easiest or hardest first: the league's games by their odds, the others (no odds) after them, by date.
    if (sort !== "date") list.sort((a, b) => Number(a[8] === "") - Number(b[8] === "") || (share(b[8]) - share(a[8])) * (sort === "easy" ? 1 : -1));
    return list;
  }, [rows, opponents, venue, tier, query, sort, versus]);

  // The projected total: points now, plus each game's pick, or its expected points (3 x win + 1 x draw) when not picked.
  const picked = leagueRows.filter((r) => picks[r[0]]).length;
  const projected = Math.round(
    points +
      leagueRows.reduce((sum, r) => {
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
        leagueRows.map((r) => {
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
  const tabIds: CompTab[] = ["all", ...compTabs.map((c) => c.i)];
  const pickComp = (to: CompTab, focus = false) => {
    setComp(to);
    setAll(false);
    if (focus) compButtons.current[tabIds.indexOf(to)]?.focus();
  };
  // The competition tabs' keys (as the page's own tabs): arrows move along, Home and End to the ends.
  const onCompKey = (e: KeyboardEvent) => {
    const i = tabIds.indexOf(comp);
    const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabIds.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    pickComp(tabIds[(to + tabIds.length) % tabIds.length]!, true);
  };
  const compLabel = (r: ClubFixtureRow) => [competitions[compOf(r)]?.[1], r[14]].filter(Boolean).join(" · ");
  const badge = (o: FixtureOpponent) => (
    <>
      <TeamBadge team={o as Team} size={20} />
      <span className="truncate font-medium">{o.shortName}</span>
    </>
  );

  return (
    <div className="space-y-3">
      {multi && (
        <div role="tablist" aria-label={t("competitions")} className="comp-tabs no-scrollbar" onKeyDown={onCompKey} data-testid="club-comp-tabs">
          {tabIds.map((id, i) => {
            const tab = id === "all" ? undefined : compTabs.find((c) => c.i === id);
            return (
              <button
                key={String(id)}
                ref={(el) => {
                  compButtons.current[i] = el;
                }}
                type="button"
                role="tab"
                id={`comp-tab-${tab?.code ?? "all"}`}
                aria-selected={comp === id}
                aria-controls="club-fixture-list"
                tabIndex={comp === id ? 0 : -1}
                onClick={() => pickComp(id)}
                data-competition={tab?.code ?? "all"}
              >
                {tab ? `${tab.name} (${tab.n})` : t("allN", { n: allRows.length })}
              </button>
            );
          })}
        </div>
      )}
      {showPlanner && (
      <div className="panel flex flex-col justify-between gap-3 md:flex-row md:items-center" data-testid="club-planner">
        <div>
          <p className="kpi-l">{t("planner")}</p>
          <p className="text-sm font-bold">{t("plannerHint", { club })}</p>
          <progress value={picked} max={leagueRows.length} aria-label={t("picked")} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="kpi">
            <div>
              <p className="kpi-l">{t("picked")}</p>
              <p className="kpi-n" data-testid="club-picked">
                {picked} / {leagueRows.length}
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
      )}
      <div className="panel flex flex-wrap items-center justify-between gap-2" data-testid="club-filters">
        <div className="flex flex-wrap items-center gap-2">
          {seg<Venue>(venue, setVenue, [["all", t("allN", { n: rows.length })], ["home", t("homeN", { n: home })], ["away", t("awayN", { n: away })]], t("venue"))}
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
      <ul className="grid gap-2.5 md:grid-cols-2" id="club-fixture-list" {...(multi ? { role: "tabpanel", "aria-labelledby": `comp-tab-${compTabs.find((c) => c.i === comp)?.code ?? "all"}` } : {})}>
        {shown.map((r, i) => {
          const [id, date, href, isHome, opponentIndex, win, draw, loss, winWidth, drawWidth, lossWidth, oddsLabel, rowTier] = r;
          const other = opponents[opponentIndex];
          const name = other && badge(other);
          const code = competitions[compOf(r)]?.[0];
          const label = multi ? compLabel(r) : "";
          const cls = !all && i >= FIRST ? "fx-card fx-more" : "fx-card";
          // Another competition's game (#269): its competition and stage, both clubs, its kick-off and ground; no odds or picks.
          if (compOf(r) > 0) {
            const ours = self && <span className="flex min-w-0 items-center gap-2">{badge(self)}</span>;
            const theirs = other && (other.page ? <IntentLink href={other.page} className="opp-link">{name}</IntentLink> : <span className="flex min-w-0 items-center gap-2">{name}</span>);
            return (
              <li key={`${code}-${id}`} className={cls} data-testid="club-fixture" data-competition={code}>
                <p className="fx-comp" data-testid="club-fixture-comp">{label}</p>
                <div className="fx-l">
                  <span className="fx-date">{date}</span>
                  {isHome === 2 ? (
                    <span className="venue-neutral" title={t("neutral")}>
                      <span aria-hidden>{t("neutralShort")}</span>
                      <span className="sr-only">{t("neutral")}</span>
                    </span>
                  ) : (
                    <span className={isHome ? "venue-home" : "venue-away"} title={isHome ? t("home") : t("away")}>
                      <span aria-hidden>{isHome ? t("homeShort") : t("awayShort")}</span>
                      <span className="sr-only">{isHome ? t("home") : t("away")}</span>
                    </span>
                  )}
                  {isHome === 0 ? theirs : ours}
                  <span className="shrink-0 text-xs text-zinc-400">{t("versus")}</span>
                  {isHome === 0 ? ours : theirs}
                </div>
                {r[15] && (
                  <p className="w-full text-xs text-zinc-500" data-testid="club-fixture-when">
                    {r[15]}
                  </p>
                )}
              </li>
            );
          }
          return (
            <li key={id} className={cls} data-testid="club-fixture" {...(multi ? { "data-competition": code } : {})}>
              {label && <p className="fx-comp">{label}</p>}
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
