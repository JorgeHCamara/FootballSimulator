"use client";

import { localCrest } from "../lib/crestImage.ts";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";
import { decadeOf, decades, eras, filterRows, fold, inEra, mostTitles, recentSeasons, type Era, type TitleCount, type WinnerClub, type WinnerRow } from "../lib/winners.ts";
import { unpackWinners, type PackedWinners } from "../lib/winnersPack.ts";
import { Link } from "../i18n/navigation.ts";
import { Icon } from "./Icon.tsx";
import { TeamBadge } from "./TeamBadge.tsx";

type BadgeClub = Pick<WinnerClub, "id" | "crest" | "tla"> & { name: string };

/** A club's badge: its crest; the site's disc for a My World club without one; a shield for a historic club that has none. */
function Badge({ club, size = 20 }: { club: BadgeClub; size?: number }) {
  const [failed, setFailed] = useState<string>();
  const src = localCrest(club.crest, size);
  if (src && failed !== src) {
    // A size class (src/app/globals.css: .crest-N) rather than an inline style: a season list draws dozens.
    const sizing = size === 20 ? { className: `crest-${size}` } : { className: "shrink-0 object-contain", style: { width: size, height: size } };
    return <img src={src} onError={() => setFailed(src)} alt="" width={size} height={size} loading="lazy" {...sizing} />;
  }
  if (club.tla && club.id !== null) return <TeamBadge team={{ id: club.id, name: club.name, shortName: club.name, tla: club.tla }} size={size} textless />;
  return (
    <span className="inline-flex shrink-0 text-zinc-400" data-testid="shield-badge">
      <Icon name="shield" size={size} />
    </span>
  );
}

type Place = "champion" | "runnerUp" | "third";

/** The "Most titles" cards' rank discs: gold, silver and bronze, then plain. */
const RANK = ["bg-amber-400 text-amber-950", "bg-zinc-300 text-zinc-800", "bg-amber-700 text-amber-50"];
const RANK_OTHER = "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300";

/** A club in a placing: the badge and the name used that season (with "now …" when the club is called something else today), and the points. */
function ClubLine({ club, revoked = false }: { club: WinnerClub; revoked?: boolean }) {
  const t = useTranslations("PastWinners");
  const renamed = club.name !== club.currentName;
  const now = renamed ? t("now", { club: club.currentName }) : undefined;
  return (
    <span className="pw-club">
      <Badge club={{ id: club.id, crest: club.crest, tla: club.tla, name: club.currentName }} />
      <span
        className={revoked ? "pw-name text-zinc-500 line-through" : "pw-name"}
        {...(now ? { title: now, "aria-label": `${club.name} (${now})` } : {})}
      >
        {club.name}
      </span>
      {club.points !== null && <span className="pw-pts">{t("points", { points: club.points })}</span>}
    </span>
  );
}

/** One placing: its club, and the clubs level with it below; a revoked title shows the club struck through. */
function Placing({ club, place, stripped = null }: { club: WinnerClub | null; place: Place; stripped?: WinnerClub | null }) {
  const t = useTranslations("PastWinners");
  // A champion looks like the runner-up and third place (issue #257): no colour of its own.
  const box = "pw-place";
  const label = <span className="pw-label">{t(place)}</span>;
  if (!club && stripped) {
    return (
      <div className={box} data-place={place} data-revoked="true">
        {label}
        <span className="flex min-w-0 flex-1 flex-col gap-0.5 py-1">
          <ClubLine club={stripped} revoked />
          <span className="text-[10px] font-bold uppercase tracking-wide text-zinc-500">{t("revoked")}</span>
        </span>
      </div>
    );
  }
  if (!club) {
    return (
      <div className={box} data-place={place}>
        {label}
        <span className="text-zinc-400">–</span>
      </div>
    );
  }
  const tied = club.tiedWith ?? [];
  return (
    <div className={box} data-place={place} {...(tied.length > 0 ? { "data-tied": String(tied.length + 1) } : {})}>
      {label}
      {tied.length === 0 ? (
        <ClubLine club={club} />
      ) : (
        <span className="flex min-w-0 flex-1 flex-col gap-1 py-1" title={t("tied")}>
          {[club, ...tied].map((c) => (
            <ClubLine key={c.key} club={c} />
          ))}
          <span className="text-[10px] font-bold uppercase tracking-wide text-zinc-500">{t("tied")}</span>
        </span>
      )}
    </div>
  );
}

/** The columns from tablets up: the season and three placings, or two for a cup (no third place). */
const COLUMNS = { 3: "sm:grid-cols-[6.5rem_repeat(3,minmax(0,1fr))]", 2: "sm:grid-cols-[6.5rem_repeat(2,minmax(0,1fr))]" } as const;

/** A season: on phones a card (the season, then its placings); from tablets up one row of four columns (three for a cup). */
function Row({ row, thirds }: { row: WinnerRow; thirds: boolean }) {
  const t = useTranslations("PastWinners");
  const notes = row.notes.join(" ");
  const season = (
    <div className="pw-season">
      <span>{row.season}</span>
      {row.tournament && <span className="font-medium text-zinc-500">{t.has(`tournaments.${row.tournament}`) ? t(`tournaments.${row.tournament}`) : row.tournament}</span>}
      {row.world && (
        <span className="rounded bg-pitch-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-pitch-800 dark:bg-pitch-900/50 dark:text-pitch-100" data-testid="past-winners-world">
          {t("world")}
        </span>
      )}
      {row.status === "completed" && notes && (
        <span className="inline-flex text-zinc-400" title={notes} role="img" aria-label={notes} tabIndex={0}>
          <Icon name="info" size={14} />
        </span>
      )}
    </div>
  );
  if (row.status !== "completed") {
    return (
      <li className="pw-row pw-row-note" data-testid="past-winners-row" data-status={row.status}>
        {season}
        <p className="min-h-11 content-center sm:min-h-9">
          {t(row.status === "not_held" ? "notHeld" : "abandoned")}
          {notes ? `: ${notes}` : ""}
        </p>
      </li>
    );
  }
  return (
    <li
      className={thirds ? "pw-row" : `pw-row ${COLUMNS[2]}`}
      data-testid="past-winners-row"
      data-status="completed"
      {...(row.world ? { "data-world": "true" } : {})}
    >
      {season}
      <Placing club={row.champion} place="champion" stripped={row.stripped ?? null} />
      <Placing club={row.runnerUp} place="runnerUp" />
      {thirds && <Placing club={row.third} place="third" />}
    </li>
  );
}

/**
 * A league's past winners, newest first: each season's champion, runner-up and
 * third place (a cup's winner and runner-up: no third column when no season has one), in eras (the competition's names over time), with the clubs that
 * won it most, era or decade chips and a club search. Real seasons from the
 * league's history file; in My World, the world's own seasons on top.
 */
export function PastWinners({
  rows: given,
  comingSoon = false,
  testId = "past-winners",
  titles,
  more,
  card = false,
}: {
  /** As objects, or packed by the server (src/lib/winnersPack.ts: the league page's whole history). */
  rows: WinnerRow[] | PackedWinners;
  /** No real history for this league yet: say so (My World shows its own seasons). */
  comingSoon?: boolean;
  testId?: string;
  /** The clubs with most titles over the whole history, when `rows` are only the latest seasons (the league page's tab, issue #257). */
  titles?: TitleCount[];
  /** A link to the whole history (its own page) under the rows. */
  more?: { href: string; label: string };
  /**
   * The league page (issue #257 mockup): the clubs with most titles as cards that filter the seasons, then one card
   * with the era chips, the search and every season in a scroll box (the latest ten in the server's HTML, the rest
   * once the page runs: the whole history is on its own page too).
   */
  card?: boolean;
}) {
  const t = useTranslations("PastWinners");
  const rows = useMemo(() => unpackWinners(given), [given]);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const [era, setEra] = useState<Era | null>(null);
  const [decade, setDecade] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const summary = useMemo(() => titles ?? mostTitles(rows, 5), [titles, rows]);
  const eraList = useMemo(() => eras(rows), [rows]);
  // Chips: the competition's eras when it had more than one name, else the decades.
  const byEra = eraList.length > 1;
  const decadeList = useMemo(() => (byEra ? [] : decades(rows)), [byEra, rows]);
  const filtered = useMemo(() => filterRows(rows, { era, decade, query }), [rows, era, decade, query]);
  // A cup has no third place: its lists have no third column (issue #270).
  const thirds = useMemo(() => rows.some((r) => r.third !== null), [rows]);
  const columns = COLUMNS[thirds ? 3 : 2];
  const shown = card && !mounted ? recentSeasons(filtered, 10) : filtered;
  const eraLabel = (e: Era) =>
    e.to === null ? t("eraOpen", { name: e.name, from: String(e.from) }) : e.to === e.from ? t("eraYear", { name: e.name, year: String(e.from) }) : t("era", { name: e.name, from: String(e.from), to: String(e.to) });
  const eraOf = (row: WinnerRow) => eraList.find((e) => inEra(row, e));
  // The rows in their eras, newest first. A season's parallel championships stay together under one heading,
  // which names each of their eras when they differ (2. Bundesliga Nord and Süd), each row named by its tournament.
  const eraName = (row: WinnerRow) => {
    const e = eraOf(row);
    return e ? eraLabel(e) : row.competition;
  };
  const groups: { label: string; rows: WinnerRow[] }[] = [];
  for (let i = 0; i < shown.length; ) {
    let j = i;
    while (j < shown.length && shown[j]!.season === shown[i]!.season) j++;
    const season = shown.slice(i, j);
    const label = [...new Set(season.map(eraName))].join(" · ");
    const last = groups.at(-1);
    if (last && last.label === label) last.rows.push(...season);
    else groups.push({ label, rows: season });
    i = j;
  }
  const chip = (active: boolean) =>
    `min-h-11 rounded-full border px-3 text-sm font-semibold sm:min-h-8 ${active ? "border-pitch-600 bg-pitch-600 text-white" : "border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"}`;
  const chips: { key: string; label: string; active: boolean; pick: () => void }[] = [
    { key: "all", label: t("all"), active: era === null && decade === null, pick: () => (setEra(null), setDecade(null)) },
    ...(byEra
      ? [...eraList].reverse().map((e) => ({ key: `${e.name}-${e.from}`, label: eraLabel(e), active: era === e, pick: () => (setEra(e), setDecade(null)) }))
      : decadeList.map((d) => ({ key: String(d), label: t("decade", { decade: String(d) }), active: decade === d, pick: () => (setDecade(d), setEra(null)) }))),
  ];
  const header = `hidden px-3 text-[11px] font-semibold uppercase tracking-wide text-zinc-500 sm:grid ${columns} sm:gap-3`;

  if (card) {
    const oldest = rows.at(-1);
    const filteredOn = query !== "" || era !== null || decade !== null;
    const clear = () => (setQuery(""), setEra(null), setDecade(null));
    return (
      <div className="space-y-3.5" data-testid={testId}>
        {summary.length > 0 && (
          <section aria-label={t("mostTitles")} className="lp-card p-4" data-testid="past-winners-titles">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-zinc-700 dark:text-zinc-200">
                <Icon name="trophy" size={16} className="text-amber-500" />
                {oldest ? t("mostTitlesSince", { season: oldest.season }) : t("mostTitles")}
              </h2>
              <span className="text-[11px] text-zinc-400">{t("titlesHint")}</span>
            </div>
            <ol className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {summary.map((c, i) => {
                const picked = fold(query) === fold(c.name);
                return (
                  <li key={c.key} className="min-w-0" data-testid="past-winners-title" data-titles={c.titles}>
                    <button
                      type="button"
                      aria-pressed={picked}
                      onClick={() => setQuery(picked ? "" : c.name)}
                      className={`w-full rounded-xl border border-zinc-200/80 bg-zinc-50/80 p-2.5 text-left dark:border-zinc-700/70 dark:bg-zinc-800/50 ${picked ? "ring-2 ring-pitch-500" : "hover:border-pitch-500/60"}`}
                    >
                      <span className="mb-1 flex items-center justify-between gap-1">
                        <span className={`rounded px-1.5 py-0.5 text-[10px] font-extrabold ${RANK[i] ?? RANK_OTHER}`}>#{i + 1}</span>
                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-pitch-700 tabular-nums dark:text-pitch-100"><b>{c.titles}</b> {t("titlesWord", { count: c.titles })}</span>
                      </span>
                      <span className="flex min-w-0 items-center gap-1.5 text-xs font-bold text-zinc-900 dark:text-white">
                        <Badge club={c} size={32} />
                        <span className="truncate" title={c.name}>
                          {c.name}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </section>
        )}

        <div className="lp-card">
          {rows.length > 0 && (
            <div className="lp-card-head flex-col items-stretch lg:flex-row lg:items-center">
              {chips.length > 1 ? (
                <div className="flex w-fit max-w-full flex-wrap items-center gap-1 rounded-xl bg-zinc-100 p-0.5 text-[11px] font-semibold dark:bg-zinc-800" role="group" aria-label={t("filter")}>
                  {chips.map((c) => (
                    <button
                      key={c.key}
                      type="button"
                      aria-pressed={c.active}
                      className={`rounded-lg px-2.5 py-1 ${c.active ? "bg-pitch-600 text-white shadow-sm" : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-white"}`}
                      onClick={c.pick}
                      data-testid="past-winners-chip"
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-2">
                <label className="relative block flex-1 lg:w-52 lg:flex-none">
                  <span className="sr-only">{t("search")}</span>
                  <Icon name="search" size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400" />
                  <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("search")} className="lp-input w-full pl-8" data-testid="past-winners-search" />
                </label>
                {filteredOn && (
                  <button type="button" onClick={clear} className="text-[11px] font-semibold text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200" data-testid="past-winners-clear">
                    {t("clear")}
                  </button>
                )}
              </div>
            </div>
          )}
          {shown.length === 0 ? (
            <p className="px-4 py-8 text-center text-xs text-zinc-400" data-testid="past-winners-empty">
              {rows.length === 0 ? t("none") : t("noMatches")}
            </p>
          ) : (
            <div className="pw-list max-h-[540px] overflow-y-auto" data-testid="past-winners-scroll">
              <div className={`sticky top-0 z-10 hidden border-b border-zinc-200 bg-zinc-50 px-4 py-2 text-[10px] font-semibold uppercase tracking-wider text-zinc-400 sm:grid ${columns} sm:gap-3 dark:border-zinc-700 dark:bg-zinc-800`} aria-hidden>
                <span>{t("season")}</span>
                <span className="px-2">{t("champion")}</span>
                <span className="px-2">{t("runnerUp")}</span>
                {thirds && <span className="px-2">{t("third")}</span>}
              </div>
              {groups.map((g, i) => (
                <section key={`${g.label}-${i}`}>
                  <h3 className="bg-zinc-100/80 px-4 py-1.5 text-[10px] font-extrabold uppercase tracking-wider text-zinc-500 dark:bg-zinc-800/70 dark:text-zinc-400" data-testid="past-winners-era">
                    {g.label}
                  </h3>
                  <ol className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
                    {g.rows.map((row) => (
                      <Row key={row.id} row={row} thirds={thirds} />
                    ))}
                  </ol>
                </section>
              ))}
            </div>
          )}
          {more && (
            <p className="border-t border-zinc-200 px-4 py-2.5 text-xs dark:border-zinc-800">
              <Link href={more.href} className="inline-flex items-center gap-1 font-semibold text-pitch-700 underline-offset-2 hover:underline dark:text-pitch-100" data-testid="past-winners-all">
                {more.label}
                <Icon name="arrow-right" size={14} />
              </Link>
            </p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4" data-testid={testId}>
      {comingSoon && (
        <p className="rounded-xl border border-dashed border-zinc-300 px-3 py-2 text-sm text-zinc-500 dark:border-zinc-700" data-testid="past-winners-coming-soon">
          {t("comingSoon")}
        </p>
      )}

      {summary.length > 0 && (
        <section aria-label={t("mostTitles")} className="space-y-2" data-testid="past-winners-titles">
          <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-zinc-500">
            <Icon name="trophy" size={14} className="text-amber-500" />
            {t("mostTitles")}
          </h2>
          {/* The top five as cards on one row; phones show the top three, side by side. */}
          <ol className="grid grid-cols-3 gap-2 sm:grid-cols-5 sm:gap-3">
            {summary.map((c, i) => (
              <li
                key={c.key}
                className={`relative flex min-w-0 flex-col items-center gap-1.5 rounded-xl border px-2 pb-3 pt-4 text-center ${i >= 3 ? "hidden sm:flex" : ""} ${
                  i === 0 ? "border-pitch-600/40 bg-pitch-50 dark:border-pitch-700/60 dark:bg-pitch-900/30" : "border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900"
                }`}
                data-testid="past-winners-title"
                data-titles={c.titles}
              >
                <span className={`absolute left-2 top-2 flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold ${RANK[i] ?? RANK_OTHER}`}>{i + 1}</span>
                <Badge club={c} size={36} />
                <span className="w-full truncate text-xs font-semibold sm:text-sm" title={c.name}>
                  {c.name}
                </span>
                <span className="text-xl font-extrabold leading-none tabular-nums">{c.titles}</span>
                <span className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500">{t("titlesWord", { count: c.titles })}</span>
              </li>
            ))}
          </ol>
        </section>
      )}

      {rows.length > 0 && (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          {chips.length > 1 && (
            <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("filter")}>
              {chips.map((c) => (
                <button key={c.key} type="button" aria-pressed={c.active} className={chip(c.active)} onClick={c.pick} data-testid="past-winners-chip">
                  {c.label}
                </button>
              ))}
            </div>
          )}
          <label className="relative block shrink-0 sm:w-60">
            <span className="sr-only">{t("search")}</span>
            <Icon name="search" size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("search")}
              className="h-11 w-full rounded-lg border border-zinc-300 bg-white pl-9 pr-3 text-sm sm:h-9 dark:border-zinc-700 dark:bg-zinc-900"
              data-testid="past-winners-search"
            />
          </label>
        </div>
      )}

      {shown.length === 0 ? (
        <p className="text-sm text-zinc-500" data-testid="past-winners-empty">
          {rows.length === 0 ? t("none") : t("noMatches")}
        </p>
      ) : (
        <div className="space-y-5">
          <div className={header} aria-hidden>
            <span>{t("season")}</span>
            <span className="px-2">{t("champion")}</span>
            <span className="px-2">{t("runnerUp")}</span>
            {thirds && <span className="px-2">{t("third")}</span>}
          </div>
          {groups.map((g, i) => (
            <section key={`${g.label}-${i}`} className="space-y-2">
              <h3 className="text-sm font-bold text-zinc-700 dark:text-zinc-200" data-testid="past-winners-era">
                {g.label}
              </h3>
              <ol className="space-y-2 sm:space-y-0 sm:divide-y sm:divide-zinc-100 sm:overflow-hidden sm:rounded-xl sm:border sm:border-zinc-200 sm:bg-white sm:dark:divide-zinc-800 sm:dark:border-zinc-800 sm:dark:bg-zinc-900">
                {g.rows.map((row) => (
                  <Row key={row.id} row={row} thirds={thirds} />
                ))}
              </ol>
            </section>
          ))}
        </div>
      )}

      {more && (
        <p className="text-sm">
          <Link href={more.href} className="inline-flex items-center gap-1 font-semibold text-pitch-700 underline-offset-2 hover:underline dark:text-pitch-100" data-testid="past-winners-all">
            {more.label}
            <Icon name="arrow-right" size={14} />
          </Link>
        </p>
      )}
    </div>
  );
}
