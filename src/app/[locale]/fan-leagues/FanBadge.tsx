import { TeamBadge } from "../../../components/TeamBadge.tsx";
import type { Club } from "../../../lib/fanLeagues.ts";

export function FanBadge({ team, size, eager }: { team: Club; size: number; eager?: boolean }) {
  if (process.env.NEXT_PUBLIC_SHOW_CRESTS !== "false" && team.crest === `/fan-badges/${team.id}.webp`) {
    // eslint-disable-next-line @next/next/no-img-element -- tiny local WebP badges
    return <img src={team.crest} width={size} height={size} className="shrink-0 object-contain" alt=""
      style={{ height: size, width: size }} loading={eager ? "eager" : "lazy"} />;
  }
  return <TeamBadge team={team} size={size} eager={eager} />;
}
