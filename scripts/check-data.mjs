import "../shows.js";
import "../stats.js";
import "../track-info.js";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { aggregateStats, episodeSources } from "./update-data.mjs";

const directory = process.argv[2] ?? "data";
const load = name => JSON.parse(readFileSync(join(directory, name + ".json"), "utf8"));
const { shows, updatedAt, checkedAt } = load("shows");
const episodes = load("episodes");
const stats = load("stats");
if (existsSync(join(directory, "track-info.json"))) {
  const releases = load("track-info");
  assert.deepEqual(TranceInfo.validReleases(releases), releases, "Invalid release dates or unapproved links");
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
      assert.equal(new Date(episode.date).getUTCDay(), registry[id].weekday(episode.date));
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
