// Offline maintenance only. Run against a disposable copy after an approved edit.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { aggregateStats } from "./credits.mjs";
import { validateSnapshot } from "./snapshot.mjs";

const directory = process.argv[2];
if (!directory || process.argv.length !== 3) {
  throw new Error("Usage: node scripts/rebuild-stats.mjs DATA_DIRECTORY");
}
const file = name => join(directory, name + ".json");
const read = name => JSON.parse(readFileSync(file(name), "utf8"));
const episodes = read("episodes");
const shows = read("shows");

// Preserve checkedAt. A manual change is not a publisher check.
shows.updatedAt = new Date().toISOString();
const stats = aggregateStats(episodes, shows.updatedAt);
validateSnapshot({ shows, episodes, stats }, { aggregateStats });
for (const [name, data] of Object.entries({ stats, shows })) {
  writeFileSync(file(name), JSON.stringify(data, null, 2) + "\n");
}
console.log("Rebuilt statistics for", episodes.length, "episode records at", shows.updatedAt);
