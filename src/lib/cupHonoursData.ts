/**
 * The cup and continental titles file (src/data/honours/cups-continental.json), read on the server and checked
 * as it is read (parseCupHonours), so a broken file fails the build and the tests. Static build data, read once.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseCupHonours, type CupHonoursData } from "./cupHonours.ts";

export const CUP_HONOURS_FILE = join(process.cwd(), "src", "data", "honours", "cups-continental.json");

let data: CupHonoursData | undefined;

export const cupHonoursData = (): CupHonoursData => (data ??= parseCupHonours(JSON.parse(readFileSync(CUP_HONOURS_FILE, "utf8")), "cups-continental.json"));
