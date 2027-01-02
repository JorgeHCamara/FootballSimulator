import index from "../data/squadIndex.json" with { type: "json" };

const files = new Map<number, string>();
for (const [country, ids] of Object.entries(index)) {
  for (const id of ids) files.set(id, "/squads/v1/" + country + ".json");
}

export function squadFile(id: number) {
  return files.get(id);
}
