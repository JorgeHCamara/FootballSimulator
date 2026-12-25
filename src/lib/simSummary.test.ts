import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getLeagueBySlug } from "../config/leagues.ts";
import type { ClubOutlook, LeagueOutlook } from "./clubOutlook.ts";
import { datasetModified, leagueDatasetMeasures, simulationDatasetJsonLd } from "./simSummary.ts";

const club = (id: number, name: string, title: number, extra: Partial<ClubOutlook> = {}): ClubOutlook =>
  ({
    team: { id, name, shortName: name, tla: name.slice(0, 3).toUpperCase() },
    ...extra,
    headline: [{ kind: "title", zone: "title", chance: title }, ...(extra.headline ?? [])],
  }) as ClubOutlook;

const outlook = (clubs: ClubOutlook[], iterations = 10_000): LeagueOutlook =>
  ({
    league: getLeagueBySlug("premier-league")!,
    season: "2026/27",
    iterations,
    complete: false,
    scope: "table",
    clubs: new Map(clubs.map((c) => [c.team.id, c])),
    order: clubs.map((c) => c.team.id),
    model: {} as LeagueOutlook["model"],
  }) as LeagueOutlook;

describe("Dataset JSON-LD", () => {
  it("uses FootSimu as creator, the real dateModified and the measured chances", () => {
    const live = outlook([
      club(1, "Arsenal", 0.4, { headline: [{ kind: "relegation", zone: "relegation", chance: 0 }] }),
      club(2, "Burnley", 0.01, { headline: [{ kind: "relegation", zone: "relegation", chance: 0.5 }] }),
    ]);
    const data = simulationDatasetJsonLd({
      name: "Premier League 2026/27 simulation dataset",
      description: "Live Monte Carlo simulation of Premier League 2026/27 from FootSimu.",
      url: "https://footsimu.com/en/premier-league",
      dateModified: "2026-12-21T12:00:00.000Z",
      keywords: ["Premier League", "FootSimu"],
      measures: leagueDatasetMeasures(live),
      inLanguage: "en",
    });
    assert.equal(data["@type"], "Dataset");
    assert.equal((data.creator as { name: string }).name, "FootSimu");
    assert.equal(data.dateModified, "2026-12-21T12:00:00.000Z");
    assert.deepEqual(data.keywords, ["Premier League", "FootSimu"]);
    assert.ok((data.variableMeasured as { name: string }[]).some((v) => v.name === "Title chance"));
    assert.ok((data.variableMeasured as { name: string }[]).some((v) => v.name === "Relegation chance"));
  });

  it("dateModified prefers the snapshot timestamp, else the last real result", () => {
    assert.equal(datasetModified("2026-11-05T12:00:00.000Z", []), "2026-11-05T12:00:00.000Z");
    const games = [{ utcDate: "2026-11-21T15:00:00Z", result: { home: 1, away: 0 } }];
    assert.equal(datasetModified(undefined, games, Date.parse("2026-11-22T00:00:00Z")), "2026-11-21T18:00:00.000Z");
    assert.equal(datasetModified(undefined, []), undefined);
  });
});
