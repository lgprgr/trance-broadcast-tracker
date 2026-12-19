import "../shows.js";
import "../stats.js";
import "../track-info.js";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { aggregateStats, episodeSources } from "./update-data.mjs";

const directory = process.argv[2] ?? "data";
const load = name => JSON.parse(readFileSync(join(directory, name + ".json"), "utf8"));
const { shows, updatedAt, checkedAt } = load("shows");
const episodes = load("episodes");
const stats = load("stats");

// The scheduled writer can append plays and identify IDs. Even a fully
// regenerated snapshot must retain all previously published positions.
if (process.argv[3]) {
  const key = e => e.show + " " + (e.number ?? e.date);
  const current = new Map(episodes.map(e => [key(e), e]));
  for (const before of JSON.parse(readFileSync(process.argv[3], "utf8"))) {
    const after = current.get(key(before));
    assert.equal(after?.date, before.date, "Removed or moved " + key(before));
    assert.ok(after.tracklist.length >= before.tracklist.length, "Shortened " + key(before));
    for (const [i, track] of before.tracklist.entries()) {
      for (const field of ["artist", "title"]) {
        if (!/^ID$/i.test(track[field])) {
          assert.equal(after.tracklist[i][field], track[field], `Changed ${key(before)} track ${i + 1} ${field}`);
        }
      }
    }
  }
}

function validDate(date) {
  return Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;
}

assert.ok(Number.isFinite(Date.parse(checkedAt)) && Number.isFinite(Date.parse(updatedAt)), "Invalid snapshot timestamps");
assert.equal(stats.updatedAt, updatedAt, "Statistics and schedule versions differ");
const registry = TranceShows.shows;
const active = Object.keys(registry).filter(id => !registry[id].finale);
assert.deepEqual(shows.map(show => show.id).sort(), active.sort(), "Unexpected active show list");

const latest = new Map();
const seen = new Set();
const videos = new Set();
for (const { show, date, number, tracklist, broadcast } of episodes) {
  const key = show + " " + (number ?? date);
  assert.ok(Object.hasOwn(registry, show), "Unknown show in " + key);
  const { debut, finale } = registry[show];
  assert.ok(date >= debut && (!finale || date <= finale), "Outside show dates for " + key);
  assert.ok(validDate(date), "Invalid date for " + key);
  assert.ok(!seen.has(key), "Duplicate episode " + key);
  seen.add(key);
  assert.ok(Array.isArray(tracklist) && tracklist.length > 0, "Missing tracklist for " + key);
  assert.ok(tracklist.every(t => !("spotifyUrl" in t)), "Stored Spotify URL in " + key);
  assert.ok(tracklist.every(t => t.artist?.trim() && t.title?.trim()), "Missing credit in " + key);
  if (broadcast?.videoId) {
    assert.ok(!videos.has(broadcast.videoId), "Recording reused for " + key);
    videos.add(broadcast.videoId);
  }
  // Recent radio articles and video chapters can differ in order. Closed
  // years get an additional chronological check in archive.test.mjs.
  for (const { startSeconds } of tracklist) {
    if (startSeconds == null) continue;
    assert.ok(Number.isInteger(startSeconds) && startSeconds >= 0 &&
      startSeconds < broadcast?.durationSeconds, "Timestamp outside recording in " + key);
  }
  if (number === null) continue; // Unnumbered specials count towards statistics only.
  assert.ok(Number.isInteger(number), "Invalid episode number for " + key);
  if (!latest.has(show) || number > latest.get(show).number) latest.set(show, { number, date });
}

for (const { id, latestEpisode, nextEpisode } of shows) {
  const { number, date } = latestEpisode;
  assert.ok(Object.hasOwn(episodeSources, id), "No episode source for " + id);
  const slot = registry[id].slot;
  assert.ok(slot?.zone && Number.isInteger(slot.hour) && slot.hour >= 0 && slot.hour < 24 &&
    Number.isInteger(slot.minute ?? 0) && (slot.minute ?? 0) >= 0 && (slot.minute ?? 0) < 60,
    "Invalid weekly slot for " + id);
  const duration = slot.durationMinutes ?? 120;
  assert.ok(Number.isInteger(duration) && duration > 0 && duration <= 1440, "Invalid broadcast duration for " + id);
  assert.ok(validDate(nextEpisode.date) && nextEpisode.date > date, "Invalid next date for " + id);
  const start = TranceSchedule.regularStart(id, nextEpisode.date);
  assert.equal(TranceSchedule.broadcastDate(id, start), nextEpisode.date);
  if (registry[id].dateBased) {
    const dates = new Map();
    for (const episode of episodes.filter(e => e.show === id)) {
      assert.equal(episode.number, null);
      if (episode.date >= registry[id].firstWeeklyDate) {
        assert.equal(new Date(episode.date).getUTCDay(), registry[id].weekday(episode.date));
      } else {
        assert.ok(episode.sources?.length && episode.title, "Missing historical evidence on " + episode.date);
      }
      dates.set(episode.date, episode.title);
    }
    assert.ok(validDate(registry[id].firstWeeklyDate), "Missing weekly start for " + id);
    for (let t = Date.parse(registry[id].firstWeeklyDate); t <= Date.parse(date); t += 7 * 86400000) {
      const expected = new Date(t).toISOString().slice(0, 10);
      assert.ok(dates.has(expected), "Missing " + id + " " + expected);
    }
    assert.equal(dates.get(date), latestEpisode.title);
    assert.ok(!dates.has(nextEpisode.date));
    assert.equal(Date.parse(nextEpisode.date) - Date.parse(date), 7 * 86400000);
    continue;
  }
  assert.deepEqual(latest.get(id), { number, date }, "Schedule disagrees with archive for " + id);
  assert.equal(nextEpisode.number, number + 1, "Invalid next episode for " + id);
}

assert.ok(isDeepStrictEqual(stats, aggregateStats(episodes, updatedAt)), "Statistics disagree with archive");
console.log("Verified", episodes.length, "episodes and statistics for snapshot", updatedAt);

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
