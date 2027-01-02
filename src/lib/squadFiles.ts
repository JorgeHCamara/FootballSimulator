import index from "../data/squadIndex.json" with { type: "json" };
import { SQUAD_PATH } from "./squads.ts";

const files = new Map<number, string>();
for (const [country, ids] of Object.entries(index)) {
  for (const id of ids) files.set(id, SQUAD_PATH + "/" + country + ".json");
}

export function squadFile(id: number) {
  return files.get(id);
}
