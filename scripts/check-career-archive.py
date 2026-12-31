"""Recheck limited-period club benchmarks against an extracted archive, offline."""
import csv
import gzip
import json
import subprocess
import sys
from collections import Counter, defaultdict
from pathlib import Path

root = Path(__file__).resolve().parents[1]
archive = Path(sys.argv[1])
codes = dict(zip("BE1 ES1 FR1 GB1 IT1 L1 NL1 PO1 SC1 TR1".split(),
                 "BPL PD FL1 PL SA BL1 DED PPL SPFL TSL".split()))
book = json.loads(subprocess.check_output([
    "node", "--input-type=module", "-e",
    'import {clubBook} from "./src/lib/career/recordBook.ts"; console.log(JSON.stringify(clubBook))'
], cwd=root))
with (root / "docs/career-club-research.csv").open(encoding="utf8") as ledger:
    clubs = {r["archive_id"]: r for r in csv.DictReader(ledger) if r["archive_id"]}


def read(name):
    with gzip.open(archive / (name + ".csv.gz"), "rt", encoding="utf8") as f:
        yield from csv.DictReader(line.replace("\0", "") for line in f)


games = defaultdict(set)
for game in read("games"):
    league = codes.get(game["competition_id"])
    if not league or not game["home_club_goals"] or not 2012 <= int(game["season"]) <= 2024:
        continue
    for club in (game["home_club_id"], game["away_club_id"]):
        if club in clubs and book[clubs[club]["id"]]["apps"]["leagueOnly"] == league:
            games[club, game["game_id"]] = set()

names = {}
totals = {club: {"apps": Counter(), "goals": Counter()} for club in clubs}
for row in read("appearances"):
    club, player = row["player_club_id"], row["player_id"]
    players = games.get((club, row["game_id"]))
    if players is None:
        continue
    assert player not in players, row["game_id"]
    players.add(player)
    names[player] = row["player_name"] or names.get(player)
    totals[club]["apps"][player] += 1
    totals[club]["goals"][player] += int(row["goals"] or 0)

counts = Counter(club for club, game in games)
for club, entry in clubs.items():
    assert counts[club] == int(entry["matches"]) >= 175, entry
    for stat, tally in totals[club].items():
        mark = book[entry["id"]][stat]
        high = max(tally.values())
        holders = {names[p] for p, value in tally.items() if value == high}
        assert high == mark["value"] and holders == set(mark["holder"].split(" / ")), (entry, holders, high)
assert all(len(players) >= 11 for players in games.values())
print(f"Checked {len(clubs)} clubs across {len(games)} club match sheets")
