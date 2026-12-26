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
const { applyFilters, ranked, displayTitle, trackKey, isIdTrack, isAsotTheme } = TranceStats;
const selectedShows = TranceShows.preferences().shows;
let panels = 0, rows = 0;
const known = new Set();
for (const year of new Set(episodes.map(e => e.date.slice(0, 4)))) {
  const data = TranceStats.annual(episodes, year);
  const annual = episodes.filter(e => e.date.startsWith(year));
  const plays = annual.reduce((sum, e) => sum + e.tracklist.filter(t => !isAsotTheme(t)).length, 0);
  assert.equal(data.totalEpisodes, annual.length, year);
  assert.equal(data.totalTrackplays, plays, year);
  assert.equal(data.tracks.reduce((sum, t) => sum + t.plays, 0), plays, year);
  for (const row of data.tracks) {
    assert.equal(Object.values(row.perShow).reduce((a, b) => a + b, 0), row.plays, year);
  }
  const describe = TranceInfo.create(episodes, data.tracks, year, selectedShows);
  for (const episode of annual) {
    for (const track of episode.tracklist) {
      if (isIdTrack(track) || isAsotTheme(track)) continue;
      const key = trackKey(track);
      const panel = describe(track, false, episode);
      assert.ok(panel?.firstPlay, year + " missing episode panel for " + key);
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
