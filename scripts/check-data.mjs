import "../shows.js";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { validateSnapshot } from "./snapshot.mjs";
import { checkEpisodeFiles, readEpisodes } from "./episode-files.mjs";

const directory = process.argv[2] ?? "data";
const shows = JSON.parse(readFileSync(join(directory, "shows.json"), "utf8"));
// Exercise the same per-show checks and digests as the browser.
checkEpisodeFiles(directory);
const load = TranceShows.archiveLoader(file => JSON.parse(readFileSync(join(directory, file), "utf8")));
const archive = await load(shows);
const previous = process.argv[3] && readEpisodes(process.argv[3]);
validateSnapshot({ shows, episodes: archive }, { previous });
if (shows.episodeDigests) {
  for (const show of shows.shows) {
    assert.deepEqual(show.years, TranceShows.recordedYears(archive.filter(e => e.show === show.id)),
      "Incorrect timeline coverage for " + show.id);
  }
}
console.log("Verified", archive.length, "episode records for snapshot", shows.updatedAt);
