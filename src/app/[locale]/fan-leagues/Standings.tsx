import { useLayoutEffect, useRef, type ReactNode } from "react";
import { Icon } from "../../../components/Icon.tsx";
import { FanBadge } from "./FanBadge.tsx";
import type { Locale } from "../../../i18n/routing.ts";
import { promotionCount, promotionLimit, qualification, rank, type Club, type League, type Season } from "../../../lib/fanLeagues.ts";
import { leaderMultiplier, nextMilestone, WEEKLY_SHARES, weeklyMinimum, weeklyRanking, type WeeklyTable } from "../../../lib/fanWeeks.ts";
import type { FanCopy } from "./copy.ts";
import { performanceLabel, targetLabel, weeklyCopy, weekRange } from "./weeklyCopy.ts";
import { CUP_NAMES, CUP_ZONE, places } from "./ContinentalCups.tsx";

type Props = {
  t: FanCopy;
  locale: Locale;
  season: Season;
  weekly: boolean;
  setWeekly: (value: boolean) => void;
  week: WeeklyTable;
  weekStart: number;
  previousWeek: WeeklyTable;
  countdown: ReactNode;
  celebrate: (club: Club) => void;
  league: League;
  tier: number;
  today: number | null;
  limited: boolean;
  archive: boolean;
  showClub: (club: Club) => void;
  setTier: (tier: number) => void;
};

export function Standings({ t, locale, season, league, tier, today, limited, archive, showClub, setTier,
  weekly, setWeekly, week, weekStart, previousWeek, countdown, celebrate }: Props) {
  const { country, clubs, names } = league;
  const available = !archive && today === null && !limited;
  const w = weeklyCopy[locale];
  const thisWeek = !archive && weekly;
  const standings = thisWeek ? week : season;
  const weeklyRows = thisWeek ? weeklyRanking(week, country, tier) : undefined;
  const leader = weeklyRows?.[0];
  const projected = leader?.bonus;
  const next = weeklyRows && nextMilestone(weeklyRows);
  const multiplier = leader && leaderMultiplier(leader.points, leader.target);
  // Keep every bar on the same scale, extending it when a club beats its target.
  const scale = Math.max(100, weeklyRows?.[0]?.performance ?? 0);
  const barWidth = (percent: number) => `${percent / scale * 100}%`;
  const order = weeklyRows?.map(row => row.id) ?? rank(season, country, tier);
  const fanPoints = (id: number) => (standings.points[id] ?? 0) - (standings.bonusPoints?.[id] ?? 0);
  const sum = order.reduce((n, id) => n + fanPoints(id), 0);
  const hasBonuses = order.some(id => standings.bonusPoints?.[id]);
  const moves = (from: number) => archive ? promotionCount(season, country, from) : promotionLimit(country);
  const up = tier > 0 ? moves(tier) : 0;
  const down = season.divisions[country][tier + 1] ? moves(tier + 1) : 0;
  const byId = new Map(clubs.map(club => [club.id, club]));
  const last = thisWeek ? weeklyRanking(previousWeek, country, tier)[0] : undefined;
  const winner = last?.bonus ? byId.get(last.id) : undefined;
  const view = [thisWeek ? "week-" + weekStart : season.number, country, tier].join("-");
  const table = useRef<HTMLTableSectionElement>(null);
  const previous = useRef<{ view: string; order: number[] } | null>(null);
  const format = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const compact = new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 });

  // Animate only clubs that changed position within the same table. Measure row
  // height here so mobile sizing and browser zoom never affect the final order.
  useLayoutEffect(() => {
    const prev = previous.current;
    previous.current = { view, order };
    if (!table.current || prev?.view !== view || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    Array.from(table.current.rows).forEach((row, index) => {
      const from = prev.order.indexOf(order[index]!);
      if (from === index || from < 0) return;
      const distance = (from - index) * row.offsetHeight;
      row.animate([{ transform: `translateY(${distance}px)` }, { transform: "translateY(0)" }],
        { duration: 460, easing: "cubic-bezier(.18,.78,.24,1)" });
    });
  }, [view, order]);

  return <section className="fl-standings fl-panel" aria-labelledby="fl-league">
    <div className="fl-board-head">
      <h2 id="fl-league" className="section-title">
        <span>{names[tier]} <small className={thisWeek ? "fl-week-dates" : undefined}>
          <span>– </span>{thisWeek ? weekRange(locale, weekStart) : `${t.season} ${season.number}`}
        </small></span>
      </h2>
      <div role="group" aria-label={t.divisions}>
        {names.map((_, i) => <button key={i} type="button" aria-pressed={tier === i} onClick={() => setTier(i)}>
          <span>{t.divisions}</span><span>{t.div}</span> {i + 1}
        </button>)}
      </div>
    </div>
    {!archive && <div className="fl-period-bar">
      <div className="fl-period" role="group" aria-label={w.period}>
        <button type="button" aria-pressed={!thisWeek} onClick={() => setWeekly(false)}>{t.season}</button>
        <button type="button" aria-pressed={thisWeek} onClick={() => setWeekly(true)}>
          <Icon name="calendar-days" size={15} />{w.thisWeek}
        </button>
      </div>
      {thisWeek ? <div className="fl-week-clock">
        <Icon name="clock" size={15} /><span>{t.countdown}</span>{countdown}
      </div> : <button className="fl-week-link" type="button" onClick={() => setWeekly(true)}>
        <Icon name="trophy" size={15} /><span>{w.clubOfWeek}</span>
        <b>{w.prizes}</b><Icon name="chevron-right" size={15} />
      </button>}
    </div>}
    {weeklyRows && <div className="fl-week-prize">
      <Icon name="trophy" size={26} />
      <div>
        <h3>{w.clubOfWeek}{projected ? " · " + w.projected : ""}</h3>
        <strong>{projected ? w.bonus(projected) : w.prizes}
          {multiplier && multiplier > 1 && <b>{multiplier.toLocaleString(locale)}×</b>}
        </strong>
      </div>
      <span>{projected ? w.prize : w.firstPoint}</span>
      {leader && projected ? <div className="fl-milestone">
        {byId.get(leader.id)!.shortName} · {next
          ? w.milestone(next.gap, next.percent) + " · " + w.bonus(next.bonus)
          : w.maxMultiplier}
      </div> : null}
    </div>}
    {last && winner && <div className="fl-week-winner">
      <FanBadge team={winner} size={40} eager />
      <div>
        <h3><Icon name="trophy" size={15} />{w.lastWinner} · {weekRange(locale, weekStart - 7)}</h3>
        <div><strong>{winner.shortName}</strong><span>{last.points.toLocaleString(locale)} {t.points}</span>
          <span>{performanceLabel(locale, last.performance)}</span>
          <b>{w.bonus(last.bonus)}</b>
        </div>
      </div>
      <button type="button" onClick={() => celebrate(winner)} aria-haspopup="dialog" title={w.celebrate}>
        <Icon name="share-2" size={16} /><span>{w.celebrate}</span>
      </button>
    </div>}
    <table aria-labelledby="fl-league" className={thisWeek ? "fl-week-table" : undefined}>
      <thead><tr>
        <th scope="col" aria-label={t.place}>#</th>
        <th scope="col">{t.club}</th>
        {thisWeek ? <th scope="col" aria-label={w.performance}>
          <span>{w.performance}</span><span>%</span>
        </th> : <th scope="col">{t.share}</th>}
        <th scope="col" aria-label={thisWeek ? t.points + " / " + w.target : undefined}>
          {t.points}{thisWeek && <span className="fl-target-head">{w.target}</span>}
        </th>
        {thisWeek && <th scope="col" aria-label={w.projected}>
          <span>{w.projected}</span><span>{w.bonusLabel}</span>
        </th>}
        <th scope="col"><span className="sr-only">{available ? t.support : t.club}</span></th>
      </tr></thead>
      <tbody ref={table} key={view}>
        {order.map((id, index) => {
          const club = byId.get(id)!;
          const row = weeklyRows?.[index];
          const compactPercent = (row?.performance ?? 0) >= 10000;
          const points = standings.points[id] ?? 0;
          const bonus = standings.bonusPoints?.[id] ?? 0;
          const percent = sum ? fanPoints(id) * 100 / sum : 0;
          const pos = index + 1;
          const mine = id === today && !archive;
          const place = !thisWeek && tier === 0 && qualification(country, pos);
          const zone = thisWeek ? pos === 1 && points > 0 && "leader"
            : pos <= up ? "up"
            : tier === 0 && pos === 1 && points ? "champion"
            : place ? CUP_ZONE[place]
            : pos > order.length - down && "down";
          return <tr key={id} data-club={id} data-mine={mine || undefined}>
            <td><span className="fl-position" data-zone={zone || undefined}
              title={zone === "leader" ? w.leader : place ? "Fan " + CUP_NAMES[place] : undefined}>{pos}</span></td>
            <th scope="row">
              <button type="button" className="fl-name" title={club.name} onClick={() => showClub(club)}>
                <FanBadge team={club} size={26} eager={pos < 9} />
                <span>{club.shortName}</span>
                {zone === "champion" && <Icon name="trophy" size={15} />}
              </button>
            </th>
            {row ? <td className="fl-performance" data-hit={row.performance >= 100 || undefined}
              title={compactPercent ? performanceLabel(locale, row.performance) : undefined}>
              <div>
                <span className="fl-performance-track" aria-hidden="true">
                  <span style={{ width: barWidth(row.performance) }} />
                  {scale > 100 && <i style={{ left: barWidth(100) }} />}
                </span>
                {performanceLabel(locale, row.performance, compactPercent)}
              </div>
            </td> : <td><div className="fl-share">
              <div><span style={{ transform: `scaleX(${percent / 100})` }} /></div>
              {percent > 0 && percent < 0.1 ? "<" + format.format(0.1) : format.format(percent)}%
            </div></td>}
            <td>
              <strong key={points} title={points.toLocaleString(locale)}>{points >= (row ? 10000 : 100000) ? compact.format(points) : points.toLocaleString(locale)}</strong>
              {row && <span className="fl-target" title={targetLabel(locale, row.target)}>
                {row.target >= 10000 ? compact.format(row.target) : targetLabel(locale, row.target)}
              </span>}
              {bonus > 0 && <small className="fl-season-bonus" title={w.breakdown(fanPoints(id), bonus)}>
                +{bonus.toLocaleString(locale)} {w.bonusLabel}
              </small>}
            </td>
            {row && <td className="fl-projection">
              {row.bonus && index >= WEEKLY_SHARES.length ? <b className="fl-target-reward" title={w.targetSecured}>
                <Icon name="target" size={12} /><span className="sr-only">{w.targetReward} </span>+1
              </b> : row.bonus ? <b title={w.bonus(row.bonus)}>+{row.bonus >= 10000 ? compact.format(row.bonus) : row.bonus.toLocaleString(locale)}</b> : "–"}
            </td>}
            <td><button type="button" className="fl-plus" aria-label={`${available ? t.support : t.club} · ${club.shortName}`} onClick={() => showClub(club)}>
              {available ? "+1" : <Icon name={mine ? "check" : "chevron-right"} size={17} />}
            </button></td>
          </tr>;
        })}
      </tbody>
    </table>
    <div className="fl-legend">
      {thisWeek ? <>
        {sum > 0 && <span data-zone="leader">{w.leader}</span>}
        <b className="fl-week-minimum"><Icon name="target" size={15} />
          {w.minimum} · {targetLabel(locale, weeklyMinimum(week, country, tier))} {t.points}
        </b>
        <p>{w.projections}</p>
      </> : <>
        {tier === 0 && <>
          <span data-zone="champion">{t.champion}</span>
          {places(country).map(({ cup, ranks }) => <span key={cup} data-zone={CUP_ZONE[cup]}>
            Fan {CUP_NAMES[cup]} ({ranks[0]}–{ranks.at(-1)})
          </span>)}
        </>}
        {up > 0 && <span data-zone="up">{t.up}</span>}
        {down > 0 && <span data-zone="down">{t.down}</span>}
      </>}
      {!archive && !thisWeek && <span>{t.minimum}</span>}
      {hasBonuses && <p>{w.bonusNote}</p>}
    </div>
  </section>;
}
