import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import "../stats.js";

const load = name => JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url)));
const episodes = load("episodes");
const { years } = load("stats");

function checkArchive(year, firstThursday, asot, abgt, specials, extraDates = []) {
  const archive = episodes.filter(e => e.date.startsWith(year + "-"));
  const stats = years[year];
  const videos = new Set();
  for (const show of ["asot", "abgt"]) {
    const rows = archive.filter(e => e.show === show).sort((a, b) => a.date.localeCompare(b.date));
    const day = firstThursday + (show === "abgt" ? 1 : 0);
    const dates = Array.from({ length: 52 }, (_, i) =>
      new Date(Date.UTC(year, 0, day + 7 * i)).toISOString().slice(0, 10));
    if (show === "abgt") dates.push(...extraDates);
    assert.deepEqual(rows.map(row => row.date), dates.sort());
    let number = show === "asot" ? asot : abgt;
    for (const row of rows) {
      assert.equal(row.number, specials.includes(row.date) ? null : number++);
      if (row.broadcast) {
        assert.match(row.broadcast.videoId, /^[\w-]{11}$/);
        assert.ok(!videos.has(row.broadcast.videoId));
        videos.add(row.broadcast.videoId);
        assert.ok(row.broadcast.durationSeconds > 0 && row.broadcast.chaptersChecked);
      } else {
        assert.equal(row.number, 599);
        assert.ok(row.sources.some(url => url.includes("/group-therapy-599-dj-mix/")));
      }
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
  assert.equal(stats.totalEpisodes, archive.length);
  const songs = archive.flatMap(e => e.tracklist).filter(t => !TranceStats.isAsotTheme(t));
  assert.equal(stats.totalTrackplays, songs.length);
  assert.equal(stats.tracks.reduce((sum, t) => sum + t.plays, 0), songs.length);
  assert.ok(!stats.tracks.some(TranceStats.isAsotTheme));
}

test("2024 includes both Journey specials, the Saturday 600 concert and the December special", () => {
  checkArchive(2024, 4, 1154, 560, ["2024-10-11", "2024-10-18", "2024-12-27"], ["2024-10-19"]);
  const episode = episodes.find(e => e.show === "abgt" && e.number === 580);
  assert.equal(episode.tracklist.length, 27, "the repeated chapter list must count only once");
});

test("2025 has both weekly broadcasts and the three dated Group Therapy specials", () => {
  checkArchive(2025, 2, 1206, 610, ["2025-01-03", "2025-11-28", "2025-12-26"]);
});

test("different symbol-only titles have separate rankings and histories", () => {
  const rows = years[2025].tracks.filter(t => t.artist === "Kasablanca" && ["||", "<<"].includes(t.title));
  assert.equal(rows.length, 2);
  assert.equal(TranceStats.mergeRemixes(rows).length, 2);
  for (const row of rows) {
    const history = TranceStats.playHistory(episodes, "2025", row);
    assert.deepEqual(history.map(p => p.track.title), [row.title]);
  }
});
