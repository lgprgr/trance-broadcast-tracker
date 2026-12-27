import "../shows.js";
import "../schedule.js";
import { sources, mediaAllowed, gdjbPlayer, settings } from "./config.mjs";
import { key } from "./occurrences.mjs";
import { checkProtection, validateFlags, locked } from "./review.mjs";
import { checkedList } from "./parsers.mjs";
import assert from "node:assert/strict";
import { isDeepStrictEqual } from "node:util";

// The same ID must survive schedule changes and the first tracklist.
function checkPublished(episodes, previous) {
  const current = new Map(episodes.map(e => [key(e), e]));
  for (const before of previous) {
    const id = key(before);
    const after = current.get(id);
    assert.ok(after && after.show === before.show, "Removed " + id);
    assert.equal(after.originalDate, before.originalDate, "Moved original slot " + id);
    checkProtection(before, after, id);
    for (const field of ["title", "guest", "edition", "date", "number", "broadcast", "podcast", "videoId"]) {
      if (before[field] != null) assert.ok(after[field] != null, "Lost " + field + " on " + id);
    }
    for (const url of before.sources ?? []) assert.ok(after.sources?.includes(url), "Lost citation on " + id);
    if (!before.id) assert.equal(after.date, before.date, "Moved " + id);
    if (before.tracklist && !before.tracklistSource) {
      assert.ok(isDeepStrictEqual(after.tracklist, before.tracklist) &&
        after.tracklistSource === before.tracklistSource, "Changed historical list " + id);
    } else if (before.tracklist) {
      assert.ok(after.tracklistSource && after.tracklist?.length >= before.tracklist.length, "Shortened " + id);
      const timed = e => e.tracklist.filter(t => t.startSeconds != null).length;
      assert.ok(timed(after) >= timed(before), "Lost timestamps " + id);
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
  validateFlags(episode, key);
  if ("title" in episode) assert.ok(text(episode.title), "Invalid title for " + key);
  if ("sources" in episode) assert.ok(links(episode.sources), "Invalid sources for " + key);
  if ("broadcast" in episode) checkVideo(episode.broadcast, key);
  if (episode.podcast) {
    assert.ok(mediaAllowed(episode.show, episode.podcast.url) && /^[a-f0-9]{24}$/.test(episode.podcast.guid) &&
      positive(episode.podcast.durationSeconds), "Invalid podcast for " + key);
  }
  if ("mixcloudDurations" in episode) {
    const times = episode.mixcloudDurations;
    assert.ok(episode.mixcloud && times && typeof times === "object" && !Array.isArray(times) &&
      Object.keys(times).length === Object.keys(episode.mixcloud).length &&
      Object.keys(episode.mixcloud).every(part => Object.hasOwn(times, part) && positive(times[part])),
    "Invalid Mixcloud durations for " + key);
  }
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

function checkOccurrence(entry, ids) {
  const { show, id, status, originalDate, date } = entry;
  assert.ok(!ids.has(id) && (entry.extra ? id === show + "-extra-" + id.slice(-24) && /^[a-f0-9]{24}$/.test(id.slice(-24))
    : validDate(originalDate) && id === show + "-" + originalDate), "Invalid or duplicate occurrence");
  ids.add(id);
  assert.ok(["CANCELLED", "EXPECTED", "CONFIRMED"].includes(status), "Invalid occurrence status");
  assert.ok((validDate(date) || !date && entry.extra && !entry.tracklist) &&
    (entry.number === null || positive(entry.number) && show !== "gdjb"), "Invalid occurrence metadata");
  const def = TranceShows.shows[show];
  if (!entry.extra) {
    assert.equal(new Date(originalDate).getUTCDay(), def.weekday(originalDate), "Invalid original weekday");
    if (!def.podcast) assert.ok(instant(entry.expectedStart), "Missing original start");
  }
  if (def.podcast) assert.ok(!entry.startsAt && !entry.streams && !entry.expectedStart, "Podcast live slot");
  for (const field of ["startsAt", "endsAt", "actualStart", "actualEnd", "releasedAt"]) {
    if (field in entry) assert.ok(instant(entry[field]), "Invalid time " + field);
  }
  if (entry.videoId) assert.ok(sources[show].channel && validVideoId(entry.videoId), "Invalid provider ID");
  if (status === "CONFIRMED") assert.ok(entry.startsAt &&
    (show === "gdjb" ? text(entry.title) : entry.videoId), "Unverified confirmation");
  if (entry.streams) {
    for (const [provider, value] of Object.entries(entry.streams)) {
      assert.ok(sources[show].streams.includes(provider) &&
        (provider === "youtube" ? validVideoId(value) && value === entry.videoId : value === gdjbPlayer),
      "Invalid player");
    }
  }
  if (entry.endsAt) assert.ok(Date.parse(entry.endsAt) > Date.parse(entry.startsAt), "Invalid end");
  if (entry.actualEnd) assert.ok(Date.parse(entry.actualEnd) >
    Date.parse(entry.actualStart ?? entry.startsAt ?? entry.expectedStart), "Invalid actual end");
  if (entry.tracklist) assert.ok(!entry.hidden && (entry.tracklistSource || locked(entry, "tracklist")),
    "Missing tracklist source");
}

function official(entry) {
  const { show, tracklistSource: url } = entry;
  const provider = sources[show];
  if (!provider || typeof url !== "string") return false;
  if (provider.primary === "youtube") return /^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/.test(url);
  if (provider.primary === "rss") return url === provider.feed ||
    show === "gdjb" && /^https:\/\/gdjb\.podbean\.com\/e\/[\w-]+\/$/.test(url);
  return show === "asot" ? /^https:\/\/www\.astateoftrance\.com\/[\w/-]+$/.test(url) :
    url.startsWith("https://futuresoundofegypt.com/blogs/blog/future-sound-of-egypt-" + entry.number + "-") &&
    /^https:\/\/[\w./-]+$/.test(url);
}

export function validateSnapshot({ shows: { shows, updatedAt, checkedAt }, episodes },
    { repairSchedule = false, previous } = {}) {
  assert.ok(instant(checkedAt) && instant(updatedAt), "Invalid snapshot timestamps");
  const registry = TranceShows.shows;
  const managed = shows.some(s => s.firstSlot);
  const expected = managed ? Object.keys(registry) : ["asot", "abgt", "fsoe", "gdjb"];
  assert.deepEqual(shows.map(show => show.id).sort(), expected.sort(), "Unexpected show roster");

  const ids = new Set(), numbers = new Set(), owners = new Map();
  const numbered = new Map();
  for (const show of shows) {
    if (!managed) break;
    const def = registry[show.id];
    assert.ok(validDate(def.debut), "Missing or invalid show debut for " + show.id);
    assert.ok(TranceShows.validColor(show.color), "Invalid show color for " + show.id);
    if (def.finale) {
      assert.ok(show.category === "archive" && !sources[show.id] &&
        show.debut === def.debut && show.finale === def.finale &&
        show.name === def.name && show.host === def.host &&
        Object.keys(show).every(field => ["id", "name", "host", "color", "category", "debut", "finale",
          "finalNumber", "years"].includes(field)), "Invalid archive registration for " + show.id);
      if (show.finalNumber != null) {
        assert.ok(positive(show.finalNumber) && episodes.every(e =>
          e.show !== show.id || e.number == null || e.number <= show.finalNumber), "Beyond finale of " + show.id);
      }
      continue;
    }
    assert.equal(show.category, def.podcast ? "podcast" : "broadcast", "Invalid show category");
    assert.ok(instant(show.activatedAt) && validDate(show.firstSlot) && text(show.rule) &&
      sources[show.id], "Invalid managed schedule");
    assert.ok(!["occurrences", "latestEpisode", "nextEpisode", "announcement", "laterAnnouncements", "pendingBroadcasts"]
      .some(field => field in show), "Episode stored in show configuration");
    const entries = episodes.filter(e => e.show === show.id);
    for (const e of entries) {
      if (e.id) checkOccurrence(e, ids);
      if (e.status === "CANCELLED") continue;
      if (e.number != null) {
        const number = e.show + "-" + e.number;
        assert.ok(!numbers.has(number), "Duplicate show number " + number);
        numbers.add(number);
      }
      for (const value of [e.videoId, e.broadcast?.videoId, e.podcast?.guid, e.guid].filter(Boolean)) {
        assert.ok(!owners.has(value) || owners.get(value) === e, "Reused provider identity");
        owners.set(value, e);
      }
    }
    const pending = entries.filter(e => e.id && !e.tracklist && !e.extra && e.status !== "CANCELLED" &&
      TranceSchedule.reference(e) > Date.parse(checkedAt));
    assert.ok(repairSchedule || pending.length >= settings.upcoming || show.rule !== JSON.stringify([
      registry[show.id].weekday(show.firstSlot), registry[show.id].slot ?? "date"]), "Missing prepared slots");
  }
  const seen = new Set();
  const numberedDates = new Set();
  const videos = new Set();
  for (const episode of episodes) {
    const { show, date, number, tracklist, broadcast } = episode;
    const key = episode.id ?? show + " " + (number ?? date);
    assert.ok(Object.hasOwn(registry, show), "Unknown show in " + key);
    if (episode.id) {
      assert.ok(ids.has(episode.id) && sources[show], "Unregistered episode " + key);
      if (!("tracklist" in episode)) {
        assert.ok(!episode.tracklistSource, "Source without list " + key);
        checkMedia(episode, key);
        continue;
      }
    }
    const { debut, finale } = registry[show];
    assert.ok(date >= debut && (!finale || date <= finale), "Outside show dates for " + key);
    assert.ok(validDate(date), "Invalid date for " + key);
    assert.ok(!seen.has(key), "Duplicate episode " + key);
    seen.add(key);
    checkMedia(episode, key);
    if (episode.tracklistSource) {
      assert.ok(official(episode), "Unexpected official list source " + key);
      checkedList(tracklist);
    }
    assert.ok(Array.isArray(tracklist) && tracklist.length > 0, "Missing tracklist for " + key);
    if (broadcast?.videoId) {
      assert.ok(!videos.has(broadcast.videoId), "Recording reused for " + key);
      videos.add(broadcast.videoId);
    }
    for (const [index, track] of tracklist.entries()) {
      const position = key + " track " + (index + 1);
      assert.ok(text(track?.artist) && text(track.title), "Missing credit in " + position);
      validateFlags(track, position, true);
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
        (broadcast?.durationSeconds == null ? !!(episode.tracklistSource || locked(episode, "timestamps") || locked(track, "startSeconds")) : startSeconds < broadcast.durationSeconds), "Timestamp outside recording in " + position);
    }
    if (number === null || episode.id) continue; // Specials and managed slots do not advance legacy numbering.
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
    const { id, nextEpisode } = show;
    if (registry[id].finale) continue;
    const latestEpisode = managed ? show.coverage : show.latestEpisode;
    if (managed) {
      // The last legacy cursor remains an immutable coverage anchor.
      if (latestEpisode && !registry[id].dateBased) {
        assert.deepEqual(numbered.get(id)?.at(-1), { number: latestEpisode.number, date: latestEpisode.date },
          "Legacy coverage changed for " + id);
      } else if (id === "gdjb" && latestEpisode) {
        const dates = new Set(episodes.filter(e => e.show === id && e.tracklist).map(e => e.date));
        for (let t = Date.parse(registry[id].firstWeeklyDate); t <= Date.parse(latestEpisode.date); t += 604800000) {
          assert.ok(dates.has(new Date(t).toISOString().slice(0, 10)), "Missing historical GDJB week");
        }
      }
      continue;
    }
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
    assert.ok(Object.hasOwn(sources, id), "No episode source for " + id);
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

  if (previous) checkPublished(episodes, previous);
}
