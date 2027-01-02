import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { clubCountry, worldSeasonLabel, type World } from "../lib/myWorld.ts";
import { squadFile } from "../lib/squadFiles.ts";
import { worldSquadId, worldSquadSeason } from "../lib/worldSquad.ts";
import { ClubSquad } from "./ClubSquad.tsx";
import { TeamBadge } from "./TeamBadge.tsx";
import { Icon } from "./Icon.tsx";

export function WorldClubPage({ world, onBack }: { world: World; onBack: () => void }) {
  const t = useTranslations("World");
  const squad = useTranslations("Squad");
  const locale = useLocale();
  const [id, setId] = useState(world.userClub);
  const club = world.clubs[id]!;
  const country = clubCountry(club);
  const { year, seasons, division, quality, qualityChange } = worldSquadSeason(world, id);
  const clubId = worldSquadId(club);
  const file = clubId === undefined ? undefined : squadFile(clubId);
  const clubs = Object.values(world.clubs).sort((a, b) => a.name.localeCompare(b.name, locale));

  return (
    <div data-testid="world-club-page">
      <div className="flex flex-wrap items-center justify-between gap-3 py-3">
        <button type="button" className="club-return order-first!" onClick={onBack}>
          <Icon name="chevron-left" size={15} />{squad("back")}
        </button>
        <label className="flex min-w-0 items-center gap-3 text-sm font-bold">
          {squad("club")}
          <select className="min-h-11 min-w-0 rounded-lg border border-zinc-700 bg-zinc-900 px-3" value={id}
            onChange={e => setId(Number(e.target.value))} data-testid="world-club-select">
            {world.countries.map(c => (
              <optgroup key={c} label={t(`countries.${c}`)}>
                {clubs.filter(team => clubCountry(team) === c).map(team => (
                  <option key={team.id} value={team.id}>{team.name}</option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
      </div>
      <section className="lp-card">
        <div className="flex items-center gap-3 border-b border-zinc-800 p-4">
          <TeamBadge team={club} size={44} textless />
          <div className="min-w-0 flex-1">
            <p className="world-year">{worldSeasonLabel(world, year, country)} · {division ? t(`leagues.${division}.name`) : t(`countries.${country}`)}</p>
            <h2 className="wrap-anywhere text-xl font-bold">{club.name}</h2>
          </div>
          {quality !== undefined && <div className="text-center">
            <p className="text-xs text-zinc-400">{t("development.overall")}</p>
            <b className="text-2xl text-pitch-500" data-testid="world-club-quality">{quality}</b>
          </div>}
        </div>
        {file && clubId !== undefined && <ClubSquad file={file} clubId={clubId} seasons={seasons} qualityChange={qualityChange} />}
      </section>
    </div>
  );
}
