import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import "../stats.js";

const load = name => JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url)));
const archive = load("episodes").filter(e => e.date.startsWith("2025-"));
const year = load("stats").years["2025"];

test("2025 has both weekly broadcasts and the three dated Group Therapy specials", () => {
  const specials = ["2025-01-03", "2025-11-28", "2025-12-26"];
  const videos = new Set();
  for (const show of ["asot", "abgt"]) {
    const rows = archive.filter(e => e.show === show).sort((a, b) => a.date.localeCompare(b.date));
    assert.equal(rows.length, 52);
    let number = show === "asot" ? 1206 : 610;
    for (const [i, row] of rows.entries()) {
      const day = show === "asot" ? 2 : 3;
      const date = new Date(Date.UTC(2025, 0, day + 7 * i)).toISOString().slice(0, 10);
      assert.equal(row.date, date);
      assert.equal(row.number, specials.includes(date) ? null : number++);
      assert.match(row.broadcast.videoId, /^[\w-]{11}$/);
      videos.add(row.broadcast.videoId);
      assert.ok(row.broadcast.durationSeconds > 0 && row.broadcast.chaptersChecked);
      let last = -1;
      for (const track of row.tracklist) {
        assert.match(track.spotifyUrl, /^https:\/\/open\.spotify\.com\/(track|search)\//);
        if (track.startSeconds == null) continue;
        assert.ok(Number.isInteger(track.startSeconds) && last < track.startSeconds &&
          track.startSeconds < row.broadcast.durationSeconds, row.date + " " + track.title);
        last = track.startSeconds;
      }
    }
  }
  assert.equal(videos.size, 104);
  assert.equal(year.totalEpisodes, archive.length);
  assert.equal(year.totalTrackplays, archive.reduce((sum, e) => sum + e.tracklist.length, 0));
});

test("different symbol-only titles have separate rankings and histories", () => {
  const rows = year.tracks.filter(t => t.artist === "Kasablanca" && ["||", "<<"].includes(t.title));
  assert.equal(rows.length, 2);
  assert.equal(TranceStats.mergeRemixes(rows).length, 2);
  for (const row of rows) {
    const history = TranceStats.playHistory(archive, "2025", row);
    assert.deepEqual(history.map(p => p.track.title), [row.title]);
  }
});
