import { useTranslations } from "next-intl";
import type { ComponentProps } from "react";
import type { Fixture, ResultMap } from "../engine/types.ts";
import { FixtureList } from "./FixtureList.tsx";
import { Icon } from "./Icon.tsx";
import { seasonProgress } from "./SeasonProgress.tsx";

type Props = Omit<ComponentProps<typeof FixtureList>, "fixtures" | "compact" | "kickOff" | "matchdayProgress" | "roundAction"> & {
  fixtures: readonly Fixture[];
  /** Combined real and simulated scores. Archived seasons carry results on the fixtures. */
  results?: ResultMap;
};

/** My World has no kick-off dates. Show progress for the whole round beside its picker. */
export function WorldFixtures({ fixtures, results, ...props }: Props) {
  const t = useTranslations("Simulator");
  const games = fixtures.filter((f) => f.matchday === props.matchday);
  const done = games.filter((f) => results?.[f.id] ?? f.result).length;
  const progress = results
    ? seasonProgress(fixtures, [], results).matchdays
    : Object.fromEntries(props.matchdays.map((day) => [day, 1]));
  return (
    <FixtureList
      {...props}
      compact
      kickOff={false}
      fixtures={games}
      matchdayProgress={progress}
      roundAction={
        <span className="world-round-count" role="status" data-complete={done === games.length}>
          {games.length > 0 && done === games.length && <Icon name="check" size={15} />}
          {games.length > 0 && t("scoredGames", { done, total: games.length })}
        </span>
      }
    />
  );
}
