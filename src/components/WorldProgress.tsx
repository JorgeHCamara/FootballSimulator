import { ActiveProject, ClubNews } from "./ClubNews.tsx";
import { Icon } from "./Icon.tsx";
import { TeamBadge } from "./TeamBadge.tsx";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { clubCountry, divisionFixtures, seasonMoves, worldComplete, seasonScores, type DivisionCode, type SavedDivision, type World } from "../lib/myWorld.ts";
import { forecast, preseason } from "../lib/worldEvolution.ts";
import { divisionCountry, type WorldCountry } from "../lib/worldCountries.ts";
import { worldQuality } from "../lib/worldQuality.ts";

const change = (delta: number) => delta > 0 ? "+" + delta : String(delta);

export function WorldClubNews({ world, index, country }: { world: World; index: number; country: WorldCountry }) {
  const record = world.history[index]!;
  const moves = seasonMoves(world, record);
  return <ClubNews events={world.evolution?.events} completed={index + 1} mine={world.userClub}
    final={worldComplete(world) && index === world.history.length - 1}
    name={id => world.clubs[id]?.name} local={id => clubCountry(world.clubs[id]!) === country}
    milestone={id => {
      if (moves.some(m => m.up.includes(id))) return "promoted";
      if (moves.some(m => m.down.includes(id))) return "relegated";
      return record.divisions.some(d => d.rows.slice(0, 3).some(r => r[0] === id)) ? "podium" : undefined;
    }} />;
}

export function WorldProgress({ world, code, year }: { world: World; code: DivisionCode; year: number }) {
  const t = useTranslations("World.development");
  const [open, setOpen] = useState(false);
  const index = world.history.findIndex(s => s.year === year);
  const saved = world.history[index]?.divisions.find(d => d.code === code);
  const ordinal = index < 0 ? world.history.length + 1 : index + 1;
  const current = world.divisions.find(d => d.code === code);
  if (!current || (year !== world.year && !saved?.progress)) return null;
  const rows = !open ? [] : saved ? saved.rows.map(([id], i) => {
    const [rating, predicted, next] = saved.progress![i]!;
    return { id, rating, predicted, next, finish: i + 1 };
  }) : openingRows(world, current);
  return (
    <details onToggle={event => setOpen(event.currentTarget.open)} className="world-ratings" data-testid="world-progress">
      <summary>
        <Icon name="chart-column" size={16} />{t(saved ? "progress" : "ratings")}
        <Icon name="chevron-down" size={15} />
      </summary>
      <p className="px-3 pb-2 text-zinc-500 dark:text-zinc-400">{t("method")} {saved && t("movement")}</p>
      <table className="w-full table-fixed text-center tabular-nums">
        <thead className="text-zinc-500 dark:text-zinc-400">
          <tr>
            <th className="w-1/3 pl-3 text-left">{t("club")}</th>
            <th className="break-words">{t("expected")}</th>
            <th>{t(saved ? "finish" : "current")}</th>
            <th className="w-1/4">{t(saved ? "next" : "overall")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ id, rating, predicted, next, finish }) => (
            <tr key={id} className={id === world.userClub ? "bg-pitch-50 font-bold dark:bg-pitch-950" : "border-t border-zinc-100 dark:border-zinc-800"}>
              <th scope="row" title={world.clubs[id]!.name}>
                <div><TeamBadge team={world.clubs[id]!} size={20} textless />
                  <span className="truncate">{world.clubs[id]!.shortName}</span>
                </div>
                <ActiveProject events={world.evolution?.events} id={id} year={ordinal} />
              </th>
              <td>{predicted}</td>
              <td>{finish}</td>
              <td>{rating}{saved && <> → {next ?? "–"}</>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {open && saved && <WorldClubNews world={world} index={index} country={divisionCountry(code)} />}
    </details>
  );
}

function openingRows(world: World, d: World["divisions"][number]) {
  const baseline = preseason(world, d);
  const positions = forecast(world, d, divisionFixtures(world, d).fixtures, seasonScores(d), true);
  return [...positions].map(([id, { position }]) => ({
    id, predicted: baseline.get(id)!.position, rating: Math.round(worldQuality(d.code, ...world.levels[id]!)), next: null, finish: position,
  }));
}

export function ProgressReview({ world, divisions }: { world: World; divisions: SavedDivision[] }) {
  const t = useTranslations("World.development");
  const rows = divisions.flatMap(d => d.progress?.map(([rating, predicted, next], i) => ({
    id: d.rows[i]![0], predicted, finish: i + 1, rating, next, code: d.code,
  })) ?? []);
  if (!rows.length) return null;
  const mine = rows.find(r => r.id === world.userClub);
  const changes = rows.flatMap(({ id, code, rating, next }) =>
    next !== null && next !== rating && world.divisions.some(d => d.code === code && d.clubs.includes(id))
      ? [{ id, delta: next - rating }] : []
  ).sort((a, b) => b.delta - a.delta);
  const scale = Math.max(1, Math.abs(changes.at(-1)?.delta ?? 0), changes[0]?.delta ?? 0);
  return (
    <section data-testid="world-progress-review" className="world-changes">
      <h3>{t("progress")}</h3>
      {mine && (
        <div className="recap-progression">
          <strong><TeamBadge team={world.clubs[mine.id]!} size={24} textless />{world.clubs[mine.id]!.name}</strong>
          <span>{t("expected")} <b>{mine.predicted}</b></span>
          <Icon name="arrow-right" size={14} />
          <span>{t("finish")} <b>{mine.finish}</b></span>
          <span>{t("overall")} <b>{mine.rating} → {mine.next ?? "–"}</b></span>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
        {(["up", "down"] as const).map(key => {
          const list = key === "up" ? changes.filter(r => r.delta > 0) : changes.filter(r => r.delta < 0).reverse();
          return list.length > 0 && <div key={key} data-change={key}>
            <h4 className="mb-1 font-semibold">{t(key)}</h4>
            {list.slice(0, 3).map(({ id, delta }) => (
              <p key={id} className="flex items-center gap-1.5">
                <TeamBadge team={world.clubs[id]!} size={18} textless />
                <span className="mr-auto truncate" title={world.clubs[id]!.name}>{world.clubs[id]!.shortName}</span>
                <span className="recap-meter" aria-hidden><i style={{ width: Math.abs(delta) / scale * 100 + "%" }} /></span>
                <strong>{change(delta)}</strong>
              </p>
            ))}
          </div>;
        })}
      </div>
      <p className="text-zinc-600 dark:text-zinc-300">{t("movement")}</p>
    </section>
  );
}
