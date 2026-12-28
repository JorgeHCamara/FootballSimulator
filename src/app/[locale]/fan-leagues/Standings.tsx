import { useLayoutEffect, useRef } from "react";
import { Icon } from "../../../components/Icon.tsx";
import { FanBadge } from "./FanBadge.tsx";
import { promotionCount, promotionLimit, qualification, rank, type Club, type League, type Season } from "../../../lib/fanLeagues.ts";
import type { FanCopy } from "./copy.ts";
import { CUP_NAMES, CUP_ZONE, places } from "./ContinentalCups.tsx";

type Props = {
  t: FanCopy;
  locale: string;
  season: Season;
  league: League;
  tier: 0 | 1;
  today: number | null;
  limited: boolean;
  archive: boolean;
  showClub: (club: Club) => void;
  setTier: (tier: 0 | 1) => void;
};

export function Standings({ t, locale, season, league, tier, today, limited, archive, showClub, setTier }: Props) {
  const { country, clubs, names } = league;
  const available = !archive && today === null && !limited;
  const order = rank(season, country, tier);
  const sum = order.reduce((n, id) => n + (season.points[id] ?? 0), 0);
  const moves = archive ? promotionCount(season, country) : promotionLimit(country);
  const byId = new Map(clubs.map(club => [club.id, club]));
  const view = [season.number, country, tier].join("-");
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
        <span>{names[tier]} <small><span>– </span>{t.season} {season.number}</small></span>
      </h2>
      <div role="group" aria-label={t.divisions}>
        {([0, 1] as const).map(i => <button key={i} type="button" aria-pressed={tier === i} onClick={() => setTier(i)}>
          <span>{t.divisions}</span><span>{t.div}</span> {i + 1}
        </button>)}
      </div>
    </div>
    <table aria-labelledby="fl-league">
      <thead><tr>
        <th scope="col" aria-label={t.place}>#</th>
        <th scope="col">{t.club}</th>
        <th scope="col">{t.share}</th>
        <th scope="col">{t.points}</th>
        <th scope="col"><span className="sr-only">{available ? t.support : t.club}</span></th>
      </tr></thead>
      <tbody ref={table} key={view}>
        {order.map((id, index) => {
          const club = byId.get(id)!;
          const points = season.points[id] ?? 0;
          const percent = sum ? points * 100 / sum : 0;
          const pos = index + 1;
          const mine = id === today && !archive;
          const place = tier === 0 && qualification(country, pos);
          const zone = tier === 1 ? pos <= moves && "up"
            : pos === 1 && points ? "champion"
            : place ? CUP_ZONE[place]
            : pos > order.length - moves && "down";
          return <tr key={id} data-club={id} data-mine={mine || undefined}>
            <td><span className="fl-position" data-zone={zone || undefined} title={place ? "Fan " + CUP_NAMES[place] : undefined}>{pos}</span></td>
            <th scope="row">
              <button type="button" className="fl-name" title={club.name} onClick={() => showClub(club)}>
                <FanBadge team={club} size={26} eager={pos < 9} />
                <span>{club.shortName}</span>
                {zone === "champion" && <Icon name="trophy" size={15} />}
              </button>
            </th>
            <td><div className="fl-share">
              <div><span style={{ transform: `scaleX(${percent / 100})` }} /></div>
              {percent > 0 && percent < 0.1 ? "<" + format.format(0.1) : format.format(percent)}%
            </div></td>
            <td><strong key={points} title={points.toLocaleString(locale)}>{points >= 100000 ? compact.format(points) : points.toLocaleString(locale)}</strong></td>
            <td><button type="button" className="fl-plus" aria-label={`${available ? t.support : t.club} · ${club.shortName}`} onClick={() => showClub(club)}>
              {available ? "+1" : <Icon name={mine ? "check" : "chevron-right"} size={17} />}
            </button></td>
          </tr>;
        })}
      </tbody>
    </table>
    <div className="fl-legend">
      {tier === 0 ? <>
        <span data-zone="champion">{t.champion}</span>
        {places(country).map(({ cup, ranks }) => <span key={cup} data-zone={CUP_ZONE[cup]}>
          Fan {CUP_NAMES[cup]} ({ranks[0]}–{ranks.at(-1)})
        </span>)}
        {moves > 0 && <span data-zone="down">{t.down}</span>}
      </> : moves > 0 && <span data-zone="up">{t.up}</span>}
      {!archive && <span>{t.minimum}</span>}
    </div>
  </section>;
}
