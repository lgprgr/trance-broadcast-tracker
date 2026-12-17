import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import "../stats.js";

const load = name => JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url)));
const episodes = load("episodes");
const { years } = load("stats");

function checkArchive(year, asot, abgt, specials, { moved = {}, extra = [] } = {}) {
  const archive = episodes.filter(e => e.date.startsWith(year + "-"));
  const stats = years[year];
  const videos = new Set();
  for (const show of ["asot", "abgt"]) {
    const rows = archive.filter(e => e.show === show).sort((a, b) => a.date.localeCompare(b.date));
    const weekday = show === "asot" ? 4 : 5;
    const dates = [];
    const day = new Date(Date.UTC(year, 0, 1));
    day.setUTCDate(1 + (weekday - day.getUTCDay() + 7) % 7);
    for (; day.getUTCFullYear() === year; day.setUTCDate(day.getUTCDate() + 7)) {
      const date = day.toISOString().slice(0, 10);
      dates.push(moved[date] ?? date);
    }
    if (show === "abgt") dates.push(...extra);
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

test("2020 covers 53 Thursdays, all three ASOT 950 parts and the Thames broadcast", () => {
  checkArchive(2020, 947, 362, ["2020-01-30", "2020-02-06"], {
    moved: { "2020-09-25": "2020-09-26" },
  });
  const parts = episodes.filter(e => e.show === "asot" && /Episode 950 /.test(e.broadcast?.title))
    .sort((a, b) => a.date.localeCompare(b.date));
  assert.deepEqual(parts.map(e => e.broadcast.videoId), ["zPFsHaIHQLM", "_Ce4jBiEVDU", "lMl8Nz2Ssjo"]);
  const thames = episodes.find(e => e.show === "abgt" && e.number === 400);
  assert.equal(thames.tracklist.filter(t => t.startSeconds != null).length, 70);
});

test("2021 keeps the ABGT 450 concert and counts only the final 50 for ASOT 1000", () => {
  checkArchive(2021, 998, 414, ["2021-12-24", "2021-12-31"], { extra: ["2021-09-04"] });
  const countdown = episodes.find(e => e.show === "asot" && e.number === 1000).tracklist;
  assert.equal(countdown.length, 50);
  assert.equal(countdown[0].title, "Suburban Train");
  assert.equal(countdown.at(-1).title, "Shivers");
});

test("2022 includes the Weekenders, Journey specials, ABGT 500 and Grafix guest set", () => {
  checkArchive(2022, 1050, 466, [
    "2022-04-15", "2022-05-20", "2022-07-22", "2022-09-09",
    "2022-09-30", "2022-10-07", "2022-12-23", "2022-12-30",
  ], { moved: { "2022-10-14": "2022-10-15" } });
  const guest = episodes.find(e => e.show === "abgt" && e.number === 506)
    .tracklist.filter(t => t.guest === "GRAFIX");
  assert.equal(guest.length, 28);
});

test("2023 includes the regular ABGT 550 broadcast and both Best of 2023 specials", () => {
  checkArchive(2023, 1102, 510, ["2023-12-22", "2023-12-29"]);
});

test("2024 includes both Journey specials, the Saturday 600 concert and the December special", () => {
  checkArchive(2024, 1154, 560, ["2024-10-11", "2024-10-18", "2024-12-27"], { extra: ["2024-10-19"] });
  const episode = episodes.find(e => e.show === "abgt" && e.number === 580);
  assert.equal(episode.tracklist.length, 27, "the repeated chapter list must count only once");
});

test("2025 has both weekly broadcasts and the three dated Group Therapy specials", () => {
  checkArchive(2025, 1206, 610, ["2025-01-03", "2025-11-28", "2025-12-26"]);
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
