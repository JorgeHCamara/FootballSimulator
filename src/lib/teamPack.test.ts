import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Team } from "../engine/types.ts";
import { commonBase, packTeams, unpackTeams } from "./teamPack.ts";

const espn = (id: number) => `https://a.espncdn.com/i/teamlogos/soccer/500/${id}.png`;
const club = (id: number, name: string, slug?: string): Team => ({ id, name, shortName: name.split(" ")[0]!, tla: name.slice(0, 3).toUpperCase(), crest: espn(360 + id), ...(slug ? { slug, page: `/premier-league/team/${slug}` } : {}) });

describe("clubs packed as one table (issue #238)", () => {
  const teams = [club(1, "Arsenal FC", "arsenal"), club(2, "Chelsea FC", "chelsea"), club(3, "Brentford FC", "brentford")];

  it("gives back exactly the clubs that went in: the same keys, in the same order", () => {
    const back = unpackTeams(packTeams(teams, "premier-league"));
    assert.deepEqual(back, teams);
    assert.deepEqual(back.map((t) => Object.keys(t)), teams.map((t) => Object.keys(t)));
    assert.equal(JSON.stringify(back), JSON.stringify(teams));
  });

  it("says the crests' common start and the pages' prefix once", () => {
    const packed = packTeams(teams, "premier-league");
    assert.equal(packed.crestBase, "https://a.espncdn.com/i/teamlogos/soccer/500/");
    assert.deepEqual(packed.pagePrefixes, ["/premier-league/team/"]);
    assert.deepEqual(packed.rows[0], [1, "Arsenal FC", "Arsenal", "ARS", "361.png", "arsenal"]);
    assert.ok(JSON.stringify(packed).length < JSON.stringify(teams).length * 0.6, "well under the objects' size");
  });

  it("clubs without a crest or a page (sample data, cup clubs) are four values", () => {
    const bare: Team[] = [{ id: 1, name: "A FC", shortName: "A", tla: "AFC" }, { id: 2, name: "B FC", shortName: "B", tla: "BFC" }];
    const packed = packTeams(bare, "fa-cup");
    assert.deepEqual(packed.rows, [[1, "A FC", "A", "AFC"], [2, "B FC", "B", "BFC"]]);
    assert.deepEqual(unpackTeams(packed), bare);
  });

  it("a cup's clubs come from several leagues: each page's prefix is said once and the row names it", () => {
    const mixed: Team[] = [club(1, "Arsenal FC", "arsenal"), { ...club(2, "Leeds", "leeds"), page: "/championship/team/leeds" }, { ...club(3, "Luton", "luton"), page: "/championship/team/luton" }, { id: 4, name: "Non League", shortName: "NL", tla: "NLG" }];
    const packed = packTeams(mixed, "fa-cup");
    assert.deepEqual(packed.pagePrefixes, ["/fa-cup/team/", "/premier-league/team/", "/championship/team/"]);
    assert.deepEqual(packed.rows[1], [2, "Leeds", "Leeds", "LEE", "362.png", "leeds", 2]);
    assert.equal(JSON.stringify(unpackTeams(packed)), JSON.stringify(mixed));
  });

  it("a crest only some clubs have, a club with a slug and no page, a page that isn't its slug's, another key or another order: those travel as they are", () => {
    const odd: Team[] = [
      { id: 1, name: "A", shortName: "A", tla: "A", crest: espn(1) },
      { id: 2, name: "B", shortName: "B", tla: "B" },
      { id: 3, name: "C", shortName: "C", tla: "C", crest: espn(3), slug: "c" },
      { id: 4, name: "D", shortName: "D", tla: "D", crest: espn(4), slug: "d", page: "/elsewhere/club/d" },
      { id: 5, name: "E", shortName: "E", tla: "E", slug: "e", crest: espn(5), page: "/premier-league/team/e" },
      { id: 6, name: "F", shortName: "F", tla: "F", crest: "", },
      { id: 7, name: "G", shortName: "G", tla: "G", crest: espn(7), extra: 1 } as Team,
    ];
    const packed = packTeams(odd, "premier-league");
    const objects = packed.rows.filter((row) => !Array.isArray(row));
    assert.deepEqual(objects.map((t) => (t as Team).id), [3, 4, 5, 6, 7]);
    assert.equal(JSON.stringify(unpackTeams(packed)), JSON.stringify(odd));
  });

  it("an empty list, and the array itself when it isn't packed", () => {
    assert.deepEqual(unpackTeams(packTeams([], "x")), []);
    assert.equal(unpackTeams(teams), teams);
  });

  it("commonBase: cut after the last slash they share", () => {
    assert.equal(commonBase([]), "");
    assert.equal(commonBase(["https://x/a/1.png", "https://x/a/2.png"]), "https://x/a/");
    assert.equal(commonBase(["https://x/a/1.png", "https://y/b/2.png"]), "https://");
    assert.equal(commonBase(["abc"]), "");
  });
});
