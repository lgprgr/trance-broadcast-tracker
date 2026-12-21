import "../shows.js";
import "../stats.js";
import "../track-info.js";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { validateSnapshot } from "./snapshot.mjs";
import { aggregateStats, episodeSources } from "./update-data.mjs";

const directory = process.argv[2] ?? "data";
const load = name => JSON.parse(readFileSync(join(directory, name + ".json"), "utf8"));
const shows = load("shows");
let episodes = load("episodes");
const stats = load("stats");
const previous = process.argv[3] && JSON.parse(readFileSync(process.argv[3], "utf8"));
validateSnapshot({ shows, episodes, stats }, { aggregateStats, episodeSources }, previous);
console.log("Verified", episodes.length, "episodes and statistics for snapshot", shows.updatedAt);

episodes = episodes.filter(e => e.status !== "CANCELLED");
// Exercise the same selection and title used by each button, including
// merged single-version rows. Stats were independently rebuilt above.
const { applyFilters, ranked, displayTitle, trackKey, isIdTrack, isAsotTheme } = TranceStats;
let panels = 0, rows = 0;
const known = new Set();
for (const [year, data] of Object.entries(stats.years)) {
  const ids = TranceShows.available(year);
  const selectedShows = Object.fromEntries(ids.map(id => [id, true]));
  const describe = TranceInfo.create(episodes, data.tracks, year, selectedShows);
  for (const episode of episodes.filter(e => e.date.startsWith(year))) {
    for (const track of episode.tracklist) {
      if (isIdTrack(track) || isAsotTheme(track)) continue;
      const key = trackKey(track);
      const panel = describe(track, false, episode);
      assert.ok(panel, year + " missing episode panel for " + key);
      if (track.label) assert.equal(panel.label, track.label, key);
      const { markers, classic } = describe.highlights(track, false, episode);
      assert.equal(classic, panel.facts.some(([kind]) => kind === "classic"), key);
      for (const [kind, text] of markers) {
        assert.ok(kind === "ranks" ? panel.rankings.length : panel.facts.some(f => f[1] === text), key);
      }
      known.add(key);
      panels++;
    }
  }
  for (const mergeRemixes of [false, true]) {
    const table = ranked(applyFilters(data.tracks, { selectedShows, mergeRemixes, hideIds: true }));
    for (const row of table) {
      const grouped = row.variants?.length > 1;
      const track = { artist: row.artist, title: displayTitle(row) };
      const key = trackKey(track);
      const panel = describe(track, grouped);
      assert.ok(panel, year + " missing annual panel for " + key);
      const { markers } = describe.highlights(track, grouped, undefined, mergeRemixes);
      assert.ok(markers.length <= 3, key);
      assert.equal(markers.some(([kind]) => kind === "ranks"), row.rank <= 3 && row.plays >= 3, key);
      for (const [kind, text] of markers) {
        assert.ok(kind === "ranks" ? panel.rankings.some(rank => text === year + " · " + rank)
          : !grouped && panel.facts.some(f => f[0] === kind && f[1] === text), key);
      }
      rows++;
    }
  }
}
console.log("Checked", panels, "episode credits and", rows, "annual rows.",
  known.size, "distinct identified versions.");
