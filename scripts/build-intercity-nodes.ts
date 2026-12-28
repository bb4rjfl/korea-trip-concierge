/**
 * Every train station and intercity bus terminal in the country, kept in the repo.
 *
 * They were fetched province by province the first time anyone asked for a train.
 * If the portal was slow in that minute the list came out short or empty, and the
 * empty list was kept for a day. Run again when a station opens:
 *   npx tsx scripts/build-intercity-nodes.ts
 */
import "../src/lib/loadEnv.js";
import { writeFileSync } from "node:fs";
import { fetchStations, fetchTerminals } from "../src/lib/sources/intercityApi.js";

const [train, bus] = [await fetchStations(), await fetchTerminals()];
if (train.length < 200 || bus.length < 100) throw new Error(`too few to be the whole country: ${train.length} stations, ${bus.length} terminals`);
writeFileSync("src/lib/data/intercityNodes.json", JSON.stringify({ built: new Date().toISOString().slice(0, 10), train, bus }));
console.log(`${train.length} stations, ${bus.length} terminals`);
process.exit(0);
