import "../shows.js";
import "../schedule.js";
import { sources, mediaAllowed, gdjbPlayer, settings } from "./config.mjs";
import { key as occurrenceKey } from "./occurrences.mjs";
import { signature, automaticCredit } from "./reconcile.mjs";
import assert from "node:assert/strict";
import { isDeepStrictEqual } from "node:util";

// A review is narrower than collection. Only named plays and edition
// preferences may change. Removing the overrides must give the exact same
// source, timing, ordering, features and automatic credits on both sides.
function checkReview(before, after, positions) {
  if (!positions) {
    assert.ok(isDeepStrictEqual(before, after), "Unexpected change during review");
    return;
  }
  const expected = { ...before };
  if (positions.has("edition")) {
    if (after.manualEdition) expected.manualEdition = after.manualEdition;
    else delete expected.manualEdition;
  }
  if ([...positions].some(Number.isInteger)) {
    assert.equal(before.trackSources.applied, signature(before.tracklist));
    assert.equal(after.trackSources.applied, signature(after.tracklist));
    expected.trackSources = { ...before.trackSources, applied: after.trackSources.applied };
    expected.tracklist = before.tracklist.map((track, i) => {
      if (!positions.has(i + 1)) return track;
      const next = after.tracklist[i];
      assert.deepEqual(automaticCredit(next), automaticCredit(track));
      return next;
    });
  }
  assert.deepEqual(after, expected, "Unapproved change during review");
}

function choices(episode) {
  return episode.tracklist.filter(t => t.manualCredit).map(t => {
    const { base, ...decision } = t.manualCredit;
    return decision;
  });
}

// The scheduled writer can append plays and identify IDs. Even a fully
// regenerated snapshot must retain all previously published positions.
function checkPublished(episodes, previous, review) {
  const key = e => e.id ?? e.show + " " + (e.number ?? e.date);
  if (review) {
    assert.equal(episodes.length, previous.length);
    previous.forEach((entry, i) => checkReview(entry, episodes[i], review.get(occurrenceKey(entry))));
    return;
  }
  const current = new Map(episodes.map(e => [key(e), e]));
  for (const before of previous) {
    const after = current.get(key(before));
    assert.deepEqual(after?.manualEdition, before.manualEdition, "Changed manual edition");
    if (before.tracklist.some(t => t.manualCredit) || after?.tracklist.some(t => t.manualCredit)) {
      assert.deepEqual(choices(after), choices(before), "Changed protected credit");
    }
    if (before.id) {
      assert.equal(after?.show, before.show, "Removed occurrence " + before.id);
      assert.equal(after.originalDate, before.originalDate, "Moved original slot " + before.id);
      if (before.manual || before.tracklist.some(t => t.manual) ||
          before.trackSources?.applied !== signature(before.tracklist)) {
        assert.deepEqual(after.tracklist, before.tracklist, "Changed manual credit " + before.id);
      } else if (!isDeepStrictEqual(after.tracklist, before.tracklist)) {
        assert.equal(after.trackSources?.applied, signature(after.tracklist), "Unverified list " + before.id);
        for (const role of ["PRI", "SEC"]) {
          assert.ok((after.trackSources?.[role]?.tracks.length ?? 0) >=
            (before.trackSources?.[role]?.tracks.length ?? 0), "Lost evidence " + before.id);
        }
      }
      continue;
    }
    assert.equal(after?.date, before.date, "Removed or moved " + key(before));
    assert.ok(after.tracklist.length >= before.tracklist.length, "Shortened " + key(before));
    for (const [i, track] of before.tracklist.entries()) {
      for (const field of ["artist", "title"]) {
        const original = automaticCredit(track)[field];
        if (!/^ID$/i.test(original)) {
          assert.equal(automaticCredit(after.tracklist[i])[field], original, `Changed ${key(before)} track ${i + 1} ${field}`);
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
  if (episode.manualEdition) {
    const { at, ref, title, evidence } = episode.manualEdition;
    assert.ok(instant(at) && [ref, evidence].every(v => /^[a-f0-9]{24}$/.test(v)) && text(title), "Invalid edition choice");
  }
  if ("title" in episode) assert.ok(text(episode.title), "Invalid title for " + key);
  if ("sources" in episode) assert.ok(links(episode.sources), "Invalid sources for " + key);
  if ("broadcast" in episode) checkVideo(episode.broadcast, key);
  if (episode.podcast) {
    assert.ok(mediaAllowed(episode.show, episode.podcast.url) && /^[a-f0-9]{24}$/.test(episode.podcast.guid) &&
      positive(episode.podcast.durationSeconds), "Invalid podcast for " + key);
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
  if (entry.tracklist) assert.ok(!entry.hidden && entry.trackSources, "Invalid archived occurrence");
}

function checkProvenance(entry) {
  const { trackSources: inputs, timing } = entry;
  for (const track of entry.tracklist ?? []) {
    if (!track.manualCredit) continue;
    const { at, via, value, base, evidence, cuePosition } = track.manualCredit;
    assert.ok(instant(at) && ["PRI", "SEC", "edit"].includes(via) && /^[a-f0-9]{24}$/.test(evidence) &&
      inputs?.PRI?.tracks[track.primaryPosition - 1] && (via !== "SEC" || positive(cuePosition)), "Invalid manual credit");
    assert.ok(Object.keys(value).length && Object.keys(base).length === Object.keys(value).length &&
      Object.keys(value).every(k => ["artist", "title"].includes(k) && text(base[k]) && track[k] === value[k]),
    "Invalid protected fields");
  }
  if (!inputs) return;
  assert.ok(inputs.PRI || inputs.SEC);
  for (const source of [inputs.PRI, inputs.SEC].filter(Boolean)) {
    assert.ok(Array.isArray(source.tracks) && source.tracks.length && (source.legacy || links([source.url])),
      "Invalid source evidence");
  }
  const timed = role => inputs[role]?.tracks.some(t => t.startSeconds != null);
  assert.equal(timing, timed("PRI") ? "PRI" : timed("SEC") ? "SEC" : null, "Mixed timing provenance");
  for (const track of entry.tracklist) {
    assert.ok(track.identifiedBy === "PRI" || track.identifiedBy === "SEC", "Missing identification provenance");
    for (const [role, field] of [["PRI", "primaryPosition"], ["SEC", "secondaryPosition"]]) {
      if (track[field] || track.identifiedBy === role) {
        assert.ok(positive(track[field]) && inputs[role]?.tracks[track[field] - 1], "Missing source position");
      }
    }
    if (track.startSeconds == null || !entry.id || track.manual) continue;
    const position = timing === "PRI" ? track.primaryPosition : track.secondaryPosition;
    assert.equal(inputs[timing]?.tracks[position - 1]?.startSeconds, track.startSeconds, "Moved timestamp");
  }
}

export function validateSnapshot({ shows: { shows, updatedAt, checkedAt }, episodes, stats },
    { aggregateStats, episodeSources, repairSchedule = false, review }, previous) {
  assert.ok(instant(checkedAt) && instant(updatedAt), "Invalid snapshot timestamps");
  assert.equal(stats.updatedAt, updatedAt, "Statistics and schedule versions differ");
  const registry = TranceShows.shows;
  TranceShows.activate(shows);
  const managed = shows.some(s => s.occurrences);
  const active = Object.keys(registry).filter(id => !registry[id].finale && (managed || !registry[id].onActivation));
  assert.deepEqual(shows.map(show => show.id).sort(), active.sort(), "Unexpected active show list");

  const ids = new Set(), numbers = new Set(), owners = new Map();
  const numbered = new Map();
  for (const show of shows) {
    if (!managed) break;
    assert.ok(instant(show.activatedAt) && validDate(show.firstSlot) && text(show.rule) &&
      Array.isArray(show.occurrences) && sources[show.id], "Invalid managed schedule");
    for (const e of show.occurrences) {
      assert.ok(e.show === show.id && !e.tracklist, "Unexpected schedule relationship");
      checkMedia(e, show.id);
    }
    const entries = [...show.occurrences, ...episodes.filter(e => e.show === show.id)];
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
    const pending = show.occurrences.filter(e => !e.extra && e.status !== "CANCELLED" &&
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
    const { debut, finale } = registry[show];
    assert.ok(date >= debut && (!finale || date <= finale), "Outside show dates for " + key);
    assert.ok(validDate(date), "Invalid date for " + key);
    assert.ok(!seen.has(key), "Duplicate episode " + key);
    seen.add(key);
    checkMedia(episode, key);
    checkProvenance(episode);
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
        (episode.trackSources || startSeconds < broadcast?.durationSeconds), "Timestamp outside recording in " + position);
    }
    if (number === null || episode.id) continue; // Unnumbered specials count towards statistics only.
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
    if (managed) {
      // The last legacy cursor remains an immutable coverage anchor.
      if (latestEpisode && !registry[id].dateBased) {
        assert.deepEqual(numbered.get(id)?.at(-1), { number: latestEpisode.number, date: latestEpisode.date },
          "Legacy coverage changed for " + id);
      } else if (id === "gdjb" && latestEpisode) {
        const dates = new Set(episodes.filter(e => e.show === id).map(e => e.date));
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
  if (previous) checkPublished(episodes, previous, review);
}
