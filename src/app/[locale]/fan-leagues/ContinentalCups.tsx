import { useEffect, useRef, useState } from "react";
import { Icon } from "../../../components/Icon.tsx";
import { Flag } from "../../../components/Flag.tsx";
import { FanBadge } from "./FanBadge.tsx";
import {
  CUPS, SEASON_DAYS, cupBracket, qualification, rank,
  type Club, type Country, type Cup, type CupRound, type League, type Season,
} from "../../../lib/fanLeagues.ts";
import type { FanCopy } from "./copy.ts";
import { DAY, type LiveState } from "./useFanState.ts";

export const CUP_NAMES: Record<Cup, string> = {
  champions: "Champions League", europa: "Europa League", conference: "Conference League",
  libertadores: "Libertadores", sudamericana: "Sudamericana",
};
export const CUP_ZONE: Record<Cup, string> = {
  champions: "qualified", europa: "secondary", conference: "conference",
  libertadores: "qualified", sudamericana: "secondary",
};

export function places(country: Country) {
  const ranges = new Map<Cup, number[]>();
  for (let place = 1; ; place++) {
    const cup = qualification(country, place);
    if (!cup) break;
    if (!ranges.has(cup)) ranges.set(cup, []);
    ranges.get(cup)!.push(place);
  }
  return Array.from(ranges, ([cup, ranks]) => ({ cup, ranks }));
}

export function activeCup(season: Season, id: number, day: number) {
  const competition = CUPS.find(cup => season.entries?.[cup]?.includes(id));
  if (!competition) return;
  const live = cupBracket(season, competition, day).find(round => round.status === "live");
  if (live?.ties.some(tie => tie.home === id || tie.away === id)) return competition;
}

type Props = {
  cup: Cup;
  setCup: (cup: Cup) => void;
  leagues: League[];
  season: Season;
  state: LiveState;
  archive: boolean;
  t: FanCopy;
  locale: string;
  open: (club: Club) => void;
};

export function ContinentalCups({ cup, setCup, leagues, season, state, archive, t, locale, open }: Props) {
  const day = archive ? (season.startDay ?? 0) + SEASON_DAYS : Math.floor(state.now / DAY);
  const rounds = cupBracket(season, cup, day);
  const [picked, setPicked] = useState<number>();
  const current = rounds.find(r => r.status === "live") ?? rounds.at(-1);
  const round = picked === undefined ? current : rounds[picked];
  const activeTab = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const tab = activeTab.current;
    const strip = tab?.parentElement;
    if (!tab || !strip) return;
    // Keep the live round in view on small screens without shifting the page.
    const center = () => {
      if (strip.scrollWidth <= strip.clientWidth) return;
      strip.scrollLeft += tab.getBoundingClientRect().left - strip.getBoundingClientRect().left
        - (strip.clientWidth - tab.offsetWidth) / 2;
    };
    const observer = new ResizeObserver(center);
    observer.observe(strip);
    return () => observer.disconnect();
  }, [cup, round?.index]);
  const champion = rounds.at(-1)?.ties[0]?.winner;
  const byId = new Map(leagues.flatMap(league => league.clubs.map(club => [club.id, { club, league }] as const)));
  const date = new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", timeZone: "UTC" });
  const roundName = (r: CupRound) => t.rounds[t.rounds.length - rounds.length + r.index];
  const domestic = leagues.flatMap(league => {
    const range = places(league.country).find(p => p.cup === cup);
    return range ? [{ league, range, ids: rank(season, league.country, 0) }] : [];
  });
  const count = domestic.reduce((total, item) => total + item.range.ranks.length, 0);

  function team(id: number | null, points: number, winner?: number | null, position?: number) {
    if (id === null) return <div className="fl-tbd">{t.undecided}</div>;
    const { club, league } = byId.get(id)!;
    const mine = !archive && state.support[league.country]?.today === id;
    const seed = season.entries?.[cup]?.indexOf(id);
    return <button key={id} type="button" className="fl-contender" data-winner={winner === id || undefined}
      data-mine={mine || undefined} onClick={() => open(club)}>
      {position !== undefined ? <span className="fl-position" data-zone={CUP_ZONE[cup]}>{position}</span> :
        <span className="fl-seed" title={t.seed}>{seed !== undefined && seed + 1}</span>}
      <FanBadge team={club} size={24} /><span className="fl-team-label">{club.shortName}</span>
      {mine && <Icon name="check" size={15} />}
      {position === undefined && <Flag code={league.flag} width={17} />}
      <b>{points.toLocaleString(locale)}</b>
      <Icon name={winner === id ? "trophy" : "chevron-right"} size={14} />
    </button>;
  }

  return <section className="fl-cups fl-panel" aria-label={t.continental}>
    <div className="fl-cup-tabs" role="group" aria-label={t.continental}>
      {CUPS.map(c => <button key={c} type="button" aria-pressed={c === cup} data-zone={CUP_ZONE[c]}
        onClick={() => { setPicked(undefined); setCup(c); }}>
        <Icon name="trophy" size={16} />{CUP_NAMES[c]}
      </button>)}
    </div>
    <div className="fl-cup-intro">
      <div>
        <h2 className="section-title">Fan {CUP_NAMES[cup]}</h2>
        <div className="fl-cup-info">
          <span>{t.season} {season.number}</span><span>{t.cupClubs.replace("{count}", String(count))}</span>
          <span>{round ? t.bracket : archive ? t.qualified : t.startsNext}</span>
        </div>
      </div>
      <p>{round ? t.cupScoring : archive ? t.tournament.replace("{number}", String(season.number + 1)) : t.cupFirst}</p>
    </div>
    {!round ? <>
      <div className="fl-cup-label">{archive ? t.qualified : t.provisional} · {t.tournament.replace("{number}", String(season.number + 1))}</div>
      <div className="fl-cup-grid">
        {domestic.map(({ league, range, ids }) => <section key={league.country} className="fl-tie">
          <h3><Flag code={league.flag} width={20} />{t.countries[league.country]}<span>{t.points}</span></h3>
          {range.ranks.map(pos => {
            const id = ids[pos - 1]!;
            return team(id, season.points[id] ?? 0, null, pos);
          })}
        </section>)}
      </div>
    </> : <>
      {champion != null && <div className="fl-champion">
        <Icon name="trophy" size={22} />{t.champion}<FanBadge team={byId.get(champion)!.club} size={28} />
        <strong>{byId.get(champion)!.club.shortName}</strong>
      </div>}
      <div className="fl-round-tabs" role="group" aria-label={t.bracket}>
        {rounds.map(r => <button type="button" key={r.index} data-stage={r.status}
          ref={r.index === round.index ? activeTab : undefined}
          aria-pressed={r.index === round.index} onClick={() => setPicked(r.index)}>
          {roundName(r)}<small>{date.format(r.startDay * DAY)} – {date.format((r.endDay - 1) * DAY)}</small>
        </button>)}
      </div>
      <div className="fl-cup-label" data-stage={round.status}>{roundName(round)} · {t[round.status]}</div>
      <div className="fl-cup-grid" data-matches={round.ties.length}>
        {round.ties.map((tie, index) => <div className="fl-tie" key={round.index + "-" + index}>
          {team(tie.home, tie.homePoints, tie.winner)}
          {team(tie.away, tie.awayPoints, tie.winner)}
        </div>)}
      </div>
    </>}
  </section>;
}
