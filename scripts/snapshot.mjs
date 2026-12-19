import "../shows.js";
import "../schedule.js";
import assert from "node:assert/strict";
import { isDeepStrictEqual } from "node:util";

// The scheduled writer can append plays and identify IDs. Even a fully
// regenerated snapshot must retain all previously published positions.
function checkPublished(episodes, previous) {
  const key = e => e.show + " " + (e.number ?? e.date);
  const current = new Map(episodes.map(e => [key(e), e]));
  for (const before of previous) {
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

const text = value => typeof value === "string" && value.trim().length > 0;
const positive = value => Number.isSafeInteger(value) && value > 0;
const instant = value => text(value) && validDate(value.slice(0, 10)) &&
  /T\d\d:\d\d.*(?:Z|[+-]\d\d:\d\d)$/.test(value) && Number.isFinite(Date.parse(value));
const links = value => Array.isArray(value) && value.every(url =>
  text(url) && /^https?:\/\/\S+$/.test(url) && URL.canParse(url));
export const validVideoId = id => text(id) && /^[\w-]{11}$/.test(id);

function checkVideo(video, key, scheduled = false) {
  assert.ok(validVideoId(video?.videoId), "Invalid video ID for " + key);
  if (scheduled || "title" in video) assert.ok(text(video.title), "Missing video title for " + key);
  if ("durationSeconds" in video) assert.ok(positive(video.durationSeconds), "Invalid duration for " + key);
  if ("chaptersChecked" in video) assert.equal(typeof video.chaptersChecked, "boolean", "Invalid chapters flag for " + key);
  if ("number" in video && !(video.number === null && video.specialTitle)) {
    assert.ok(positive(video.number), "Invalid broadcast number for " + key);
  }
  if ("specialTitle" in video) {
    assert.ok(text(video.specialTitle) && video.number == null, "Invalid special for " + key);
  }
  if (scheduled || "startsAt" in video || "endsAt" in video) {
    assert.ok(instant(video.startsAt), "Invalid start for " + key);
    if ("endsAt" in video) {
      const length = Date.parse(video.endsAt) - Date.parse(video.startsAt);
      assert.ok(instant(video.endsAt) && length > 0 && length <= 86400000, "Invalid end for " + key);
    }
  }
}

function checkMedia(episode, key) {
  if ("title" in episode) assert.ok(text(episode.title), "Invalid title for " + key);
  if ("sources" in episode) assert.ok(links(episode.sources), "Invalid sources for " + key);
  if ("broadcast" in episode) checkVideo(episode.broadcast, key);
  if ("soundcloud" in episode) {
    assert.ok(text(episode.soundcloud) && /^https:\/\/soundcloud\.com\/alyandfila\/[\w-]+$/.test(episode.soundcloud),
      "Invalid SoundCloud link for " + key);
  }
  for (const [field, pattern] of Object.entries({
    mixcloud: /^https:\/\/www\.mixcloud\.com\/(?:aboveandbeyond|ArminvanBuuren|rogershah|rogershahpresentsmagicisland-m)\/(?:[\w-]|%[A-F0-9]{2})+\/$/,
    archiveAudio: /^https:\/\/cdn\.trancearoundtheworld\.co\.uk\/files\/tatw-\d{3}(?:\.\d+)?\.mp3$/,
  })) {
    if (!(field in episode)) continue;
    const map = episode[field];
    assert.ok(map && typeof map === "object" && !Array.isArray(map) && Object.keys(map).length &&
      Object.entries(map).every(([part, url]) => text(part) && text(url) && pattern.test(url)),
      "Invalid " + field + " recordings for " + key);
  }
}

export function validateSnapshot({ shows: { shows, updatedAt, checkedAt }, episodes, stats },
    { aggregateStats, episodeSources }, previous) {
  assert.ok(instant(checkedAt) && instant(updatedAt), "Invalid snapshot timestamps");
  assert.equal(stats.updatedAt, updatedAt, "Statistics and schedule versions differ");
  const registry = TranceShows.shows;
  const active = Object.keys(registry).filter(id => !registry[id].finale);
  assert.deepEqual(shows.map(show => show.id).sort(), active.sort(), "Unexpected active show list");

  const numbered = new Map();
  const seen = new Set();
  const numberedDates = new Set();
  const videos = new Set();
  for (const episode of episodes) {
    const { show, date, number, tracklist, broadcast } = episode;
    const key = show + " " + (number ?? date);
    assert.ok(Object.hasOwn(registry, show), "Unknown show in " + key);
    const { debut, finale } = registry[show];
    assert.ok(date >= debut && (!finale || date <= finale), "Outside show dates for " + key);
    assert.ok(validDate(date), "Invalid date for " + key);
    assert.ok(!seen.has(key), "Duplicate episode " + key);
    seen.add(key);
    checkMedia(episode, key);
    assert.ok(Array.isArray(tracklist) && tracklist.length > 0, "Missing tracklist for " + key);
    if (broadcast?.videoId) {
      assert.ok(!videos.has(broadcast.videoId), "Recording reused for " + key);
      videos.add(broadcast.videoId);
    }
    // Recent radio articles and video chapters can differ in order. Closed
    // years get an additional chronological check in archive.test.mjs.
    for (const [index, track] of tracklist.entries()) {
      const position = key + " track " + (index + 1);
      assert.ok(text(track?.artist) && text(track.title), "Missing credit in " + position);
      assert.ok(!("spotifyUrl" in track), "Stored Spotify URL in " + position);
      for (const field of ["label", "feature", "guest", "section"]) {
        if (field in track) assert.equal(typeof track[field], "string", "Invalid " + field + " in " + position);
      }
      const { startSeconds, resolution } = track;
      if ("resolution" in track) {
        assert.ok(text(resolution?.original?.artist) && text(resolution.original.title) &&
          links(resolution.sources) && resolution.sources.length && instant(resolution.checkedAt),
          "Invalid resolution in " + position);
      }
      if (startSeconds == null) continue;
      assert.ok(Number.isInteger(startSeconds) && startSeconds >= 0 &&
        startSeconds < broadcast?.durationSeconds, "Timestamp outside recording in " + position);
    }
    if (number === null) continue; // Unnumbered specials count towards statistics only.
    assert.ok(positive(number) && !registry[show].dateBased, "Invalid episode number for " + key);
    assert.ok(!numberedDates.has(show + date), "Duplicate air date for " + key + " on " + date);
    numberedDates.add(show + date);
    if (!numbered.has(show)) numbered.set(show, []);
    numbered.get(show).push({ number, date });
  }

  // Breaks and moved shows can skip dates. Dated specials and extra parts
  // neither consume nor replace a number in the covered range.
  for (const [id, rows] of numbered) {
    rows.sort((a, b) => a.number - b.number);
    for (let i = 1; i < rows.length; i++) {
      const expected = rows[i - 1].number + 1;
      assert.equal(rows[i].number, expected, "Missing " + id + " " + expected);
    }
  }

  for (const show of shows) {
    const { id, latestEpisode, nextEpisode } = show;
    assert.ok(validDate(latestEpisode?.date) && validDate(nextEpisode?.date), "Invalid schedule dates for " + id);
    if ("announcement" in show) checkVideo(show.announcement, id + " announcement", true);
    for (const field of ["laterAnnouncements", "pendingBroadcasts"]) {
      if (!(field in show)) continue;
      assert.ok(Array.isArray(show[field]), "Invalid " + field + " for " + id);
      show[field].forEach((event, i) => checkVideo(event, id + " " + field + " " + (i + 1), true));
    }
    checkMedia(latestEpisode, id + " latestEpisode");
    checkMedia(nextEpisode, id + " nextEpisode");
    const { number, date } = latestEpisode;
    assert.ok(Object.hasOwn(episodeSources, id), "No episode source for " + id);
    const slot = registry[id].slot;
    assert.ok(slot?.zone && Number.isInteger(slot.hour) && slot.hour >= 0 && slot.hour < 24 &&
      Number.isInteger(slot.minute ?? 0) && (slot.minute ?? 0) >= 0 && (slot.minute ?? 0) < 60,
      "Invalid weekly slot for " + id);
    const duration = slot.durationMinutes ?? 120;
    assert.ok(Number.isInteger(duration) && duration > 0 && duration <= 1440, "Invalid broadcast duration for " + id);
    assert.ok(nextEpisode.date > date, "Invalid next date for " + id);
    assert.equal(new Date(nextEpisode.date).getUTCDay(), registry[id].weekday(nextEpisode.date),
      "Invalid weekly anchor for " + id + " " + nextEpisode.date);
    const start = TranceSchedule.regularStart(id, nextEpisode.date);
    assert.equal(TranceSchedule.broadcastDate(id, start), nextEpisode.date);
    if (registry[id].dateBased) {
      assert.ok(number === null && nextEpisode.number === null, "Unexpected episode number for " + id);
      const dates = new Map();
      for (const episode of episodes.filter(e => e.show === id)) {
        if (episode.date >= registry[id].firstWeeklyDate) {
          assert.equal(new Date(episode.date).getUTCDay(), registry[id].weekday(episode.date),
            "Invalid weekly date for " + id + " " + episode.date);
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
      assert.ok(dates.has(date) && dates.get(date) === latestEpisode.title, "Invalid latest episode for " + id + " " + date);
      assert.ok(!dates.has(nextEpisode.date), "Already saved " + id + " " + nextEpisode.date);
      assert.equal(Date.parse(nextEpisode.date) - Date.parse(date), 7 * 86400000, "Invalid next week for " + id);
      continue;
    }
    assert.deepEqual(numbered.get(id)?.at(-1), { number, date }, "Schedule disagrees with archive for " + id + " " + number);
    assert.equal(nextEpisode.number, number + 1, "Invalid next episode for " + id);
  }

  assert.ok(isDeepStrictEqual(stats, aggregateStats(episodes, updatedAt)), "Statistics disagree with archive");
  if (previous) checkPublished(episodes, previous);
}
