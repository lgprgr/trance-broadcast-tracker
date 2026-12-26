import "../shows.js";
import "../stats.js";
import "../track-info.js";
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
console.log("Verified", archive.length, "episode records for snapshot", shows.updatedAt);

const episodes = archive.filter(e => e.tracklist && e.status !== "CANCELLED");
const { trackKey, isIdTrack, isAsotTheme } = TranceStats;
let panels = 0;
const known = new Set();
for (const year of new Set(episodes.map(e => e.date.slice(0, 4)))) {
  const selectedShows = Object.fromEntries(TranceShows.available(year).map(id => [id, true]));
  const describe = TranceInfo.create(episodes, null, year, selectedShows);
  for (const episode of episodes.filter(e => e.date.startsWith(year))) {
    for (const track of episode.tracklist) {
      if (isIdTrack(track) || isAsotTheme(track)) continue;
      const key = trackKey(track);
      const panel = describe(track, false, episode);
      assert.ok(panel?.firstPlay, year + " missing episode panel for " + key);
      assert.equal(panel.rankings.length, 0, key);
      if (track.label) assert.equal(panel.label, track.label, key);
      const { markers, classic } = describe.highlights(track, false, episode);
      assert.equal(classic, panel.facts.some(([kind]) => kind === "classic"), key);
      for (const [, text] of markers) assert.ok(panel.facts.some(f => f[1] === text), key);
      known.add(key);
      panels++;
    }
  }
}
console.log("Checked", panels, "episode credits.", known.size, "distinct identified versions.");
