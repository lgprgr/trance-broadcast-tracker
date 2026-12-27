import "../shows.js";
import "../schedule.js";
import { sources, mediaAllowed, gdjbPlayer, settings } from "./config.mjs";
import { key } from "./occurrences.mjs";
import { checkProtection, validateFlags, locked, providers, creditFields, details } from "./review.mjs";
import { checkedList } from "./parsers.mjs";
import assert from "node:assert/strict";
import { isDeepStrictEqual } from "node:util";

// The same ID must survive schedule changes and the first tracklist.
const episodeKeys = new Set(["show", "id", "originalDate", "extra", "expectedStart", "specialNumber",
  "replays", "tracklistSource", "additionalSources", "tracklist", "manual", "verified",
  ...details.filter(field => !providers.includes(field))]);
const trackKeys = new Set([...creditFields, "ytStartSeconds", "resolution", "manual", "verified"]);
const credit = ({ ytStartSeconds, ...rest }) => rest;
function checkPublished(episodes, previous) {
  const current = new Map(episodes.map(e => [key(e), e]));
  for (const before of previous) {
    const id = key(before);
    const after = current.get(id);
    assert.ok(after && after.show === before.show, "Removed " + id);
    assert.equal(after.originalDate ?? after.date, before.originalDate ?? before.date, "Moved original slot " + id);
    checkProtection(before, after, id);
    for (const field of ["title", "date", "number"]) {
      if (before[field] != null) assert.ok(after[field] != null, "Lost " + field + " on " + id);
    }
    for (const provider of Object.keys(before.replays ?? {}))
      assert.ok(after.replays?.[provider], "Lost replay on " + id);
    for (const url of before.additionalSources ?? []) assert.ok(after.tracklistSource === url || after.additionalSources?.includes(url), "Lost citation on " + id);
    if (!before.status) assert.equal(after.date, before.date, "Moved " + id);
    if (before.tracklist && (!before.status || !before.tracklistSource)) {
      assert.ok(isDeepStrictEqual(after.tracklist?.map(credit), before.tracklist.map(credit)) &&
        after.tracklistSource === before.tracklistSource, "Changed historical list " + id);
    } else if (before.tracklist) {
      assert.ok(after.tracklistSource && after.tracklist?.length >= before.tracklist.length, "Shortened " + id);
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

function checkMedia(episode, key) {
  validateFlags(episode, key);
  if (episode.tracklist || "title" in episode) assert.ok(text(episode.title), "Invalid title for " + key);
  if ("additionalSources" in episode) assert.ok(links(episode.additionalSources) &&
    !episode.additionalSources.includes(episode.tracklistSource) &&
    new Set(episode.additionalSources).size === episode.additionalSources.length, "Invalid sources for " + key);
  if (!("replays" in episode)) return;
  const media = episode.replays;
  assert.ok(media && Object.keys(media).length && Object.keys(media).every(k => providers.includes(k)), "Invalid replays for " + key);
  if ("youtube" in media) {
    const v = media.youtube;
    assert.ok(validVideoId(v?.videoId) && (v.durationSeconds == null || positive(v.durationSeconds)) &&
      Object.keys(v).every(f => ["videoId", "durationSeconds"].includes(f)), "Invalid video for " + key);
  }
  if ("podcast" in media) {
    const audio = media.podcast;
    assert.ok(audio && mediaAllowed(episode.show, audio.url) && /^[a-f0-9]{24}$/.test(audio.guid) &&
      positive(audio.durationSeconds), "Invalid podcast for " + key);
  }
  if ("soundcloud" in media) assert.ok(/^https:\/\/soundcloud\.com\/alyandfila\/[\w-]+$/.test(media.soundcloud?.url),
    "Invalid SoundCloud link for " + key);
  for (const [field, pattern] of Object.entries({
    mixcloud: /^https:\/\/www\.mixcloud\.com\/(?:aboveandbeyond|ArminvanBuuren|rogershah|rogershahpresentsmagicisland-m)\/(?:[\w-]|%[A-F0-9]{2})+\/$/,
    archiveAudio: /^https:\/\/cdn\.trancearoundtheworld\.co\.uk\/files\/tatw-\d{3}(?:\.\d+)?\.mp3$/,
  })) {
    if (!(field in media)) continue;
    const parts = media[field];
    assert.ok(Array.isArray(parts) && parts.length && parts.every(r => text(r?.part) && pattern.test(r.url) &&
      (!("durationSeconds" in r) || positive(r.durationSeconds))) && new Set(parts.map(r => r.part)).size === parts.length,
    "Invalid " + field + " recordings for " + key);
  }
}

// Only used when importing the original four-show schedule.
function checkAnnouncement(item, id) {
  assert.ok(text(item?.title), "Invalid title " + id);
  assert.ok(validVideoId(item.videoId), "Invalid video ID " + id);
  assert.ok(instant(item.announcedStart), "Invalid start " + id);
  if (item.endsAt) assert.ok(instant(item.endsAt) && Date.parse(item.endsAt) > Date.parse(item.announcedStart), "Invalid end " + id);
  if (item.number != null) assert.ok(positive(item.number), "Invalid number " + id);
}

function checkOccurrence(entry) {
  const { show, status, originalDate = entry.date } = entry;
  assert.ok(["CANCELLED", "EXPECTED", "CONFIRMED"].includes(status), "Invalid occurrence status");
  assert.ok(entry.number == null || positive(entry.number) && show !== "gdjb", "Invalid occurrence metadata");
  const def = TranceShows.shows[show];
  if (!entry.extra) {
    assert.equal(new Date(originalDate).getUTCDay(), def.weekday(originalDate), "Invalid original weekday");
    if (!def.podcast) assert.ok(instant(entry.expectedStart), "Missing original start");
  }
  if (def.podcast) assert.ok(!entry.announcedStart && !entry.streams && !entry.expectedStart, "Podcast live slot");
  for (const field of ["announcedStart", "endsAt", "actualStart", "actualEnd", "releasedAt"]) {
    if (field in entry) assert.ok(instant(entry[field]), "Invalid time " + field);
  }
  if (status === "CONFIRMED") assert.ok(entry.announcedStart &&
    (show === "gdjb" ? text(entry.title) : entry.streams?.youtube), "Unverified confirmation");
  if (entry.streams) {
    for (const [provider, value] of Object.entries(entry.streams)) {
      assert.ok(sources[show].streams.includes(provider) &&
        (provider === "youtube" ? validVideoId(value) : value === gdjbPlayer),
      "Invalid player");
    }
  }
  if (entry.endsAt) assert.ok(Date.parse(entry.endsAt) > Date.parse(entry.announcedStart), "Invalid end");
  if (entry.actualEnd) assert.ok(Date.parse(entry.actualEnd) >
    Date.parse(entry.actualStart ?? entry.announcedStart ?? entry.expectedStart), "Invalid actual end");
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

export function validateSnapshot({ shows: { shows, updatedAt, checkedAt }, episodes, monitoring },
    { repairSchedule = false, previous, scheduleAt = monitoring?.lastSave ?? checkedAt ?? updatedAt } = {}) {
  // Manual edits change the data version without advancing the collection clock.
  if (checkedAt != null && monitoring) assert.equal(checkedAt, monitoring.lastSave, "Incorrect published check time");
  assert.ok(instant(scheduleAt) && instant(updatedAt), "Invalid snapshot timestamps");
  const registry = TranceShows.shows;
  const managed = shows.some(s => s.firstSlot);
  const expected = managed ? Object.keys(registry) : ["asot", "abgt", "fsoe", "gdjb"];
  assert.deepEqual(shows.map(show => show.id).sort(), expected.sort(), "Unexpected show roster");

  const ids = new Set(), numbers = new Set(), owners = new Map();
  const numbered = new Map();
  for (const show of shows) {
    if (!managed) break;
    const def = registry[show.id];
    assert.ok(validDate(def.debut) && show.debut === def.debut, "Missing or invalid show debut for " + show.id);
    assert.ok(TranceShows.validColor(show.color), "Invalid show color for " + show.id);
    if (def.finale) {
      assert.ok(show.category === "archive" && !sources[show.id] &&
        show.finale === def.finale &&
        show.name === def.name && show.host === def.host &&
        Object.keys(show).every(field => ["id", "name", "host", "color", "category", "debut", "finale", "years"].includes(field)), "Invalid archive registration for " + show.id);
      if (def.finalNumber != null) {
        assert.ok(positive(def.finalNumber) && episodes.every(e =>
          e.show !== show.id || e.number == null || e.number <= def.finalNumber), "Beyond finale of " + show.id);
      }
      continue;
    }
    assert.equal(show.category, def.podcast ? "podcast" : "broadcast", "Invalid show category");
    assert.ok(instant(show.activatedAt) && validDate(show.firstSlot) && text(show.rule) &&
      sources[show.id], "Invalid managed schedule");
    assert.ok(Object.keys(show).every(field => ["id", "name", "host", "color", "category", "debut",
      "activatedAt", "firstSlot", "rule", "coverage", "years"].includes(field)), "Invalid active registration for " + show.id);
    const entries = episodes.filter(e => e.show === show.id);
    for (const e of entries) {
      if (e.status) checkOccurrence(e);
      if (e.status === "CANCELLED") continue;
      if (e.number != null) {
        const number = e.show + "-" + e.number;
        assert.ok(!numbers.has(number), "Duplicate show number " + number);
        numbers.add(number);
      }
      for (const value of [e.streams?.youtube, e.replays?.youtube?.videoId, e.replays?.podcast?.guid, e.guid].filter(Boolean)) {
        assert.ok(!owners.has(value) || owners.get(value) === e, "Reused provider identity");
        owners.set(value, e);
      }
    }
    const pending = entries.filter(e => e.status && !e.tracklist && !e.extra && e.status !== "CANCELLED" &&
      TranceSchedule.reference(e) > Date.parse(scheduleAt));
    assert.ok(repairSchedule || pending.length >= settings.upcoming || show.rule !== JSON.stringify([
      registry[show.id].weekday(show.firstSlot), registry[show.id].slot ?? "date"]), "Missing prepared slots");
  }
  const videos = new Set();
  for (const episode of episodes) {
    const { show, date, number, tracklist, replays } = episode;
    const video = replays?.youtube;
    const key = episode.id;
    assert.ok(Object.keys(episode).every(k => episodeKeys.has(k)), "Unknown episode field " + key);
    assert.ok(Object.hasOwn(registry, show), "Unknown show in " + key);
    const original = episode.originalDate ?? date;
    const base = show + "-" + original;
    assert.ok(validDate(date) && validDate(original) && episode.originalDate !== date &&
      (key === base || new RegExp("^" + base + "-(?:[2-9]|[1-9]\\d+)$").test(key)) &&
      episode.id && !ids.has(key), "Invalid or duplicate episode ID " + key);
    ids.add(key);
    if (episode.status) {
      assert.ok(sources[show], "Unregistered episode " + key);
      if (!("tracklist" in episode)) {
        assert.ok(!episode.tracklistSource, "Source without list " + key);
        checkMedia(episode, key);
        continue;
      }
    }
    const { debut, finale } = registry[show];
    assert.ok(date >= debut && (!finale || date <= finale), "Outside show dates for " + key);
    checkMedia(episode, key);
    if (episode.tracklistSource) {
      assert.ok(official(episode), "Unexpected official list source " + key);
      if (episode.status) checkedList(tracklist);
    }
    assert.ok(Array.isArray(tracklist) && tracklist.length > 0, "Missing tracklist for " + key);
    if (video?.videoId) {
      assert.ok(!videos.has(video.videoId), "Recording reused for " + key);
      videos.add(video.videoId);
    }
    let section = false;
    for (const [index, track] of tracklist.entries()) {
      const position = key + " track " + (index + 1);
      assert.ok(text(track?.artist) && text(track.title), "Missing credit in " + position);
      validateFlags(track, position, true);
      assert.ok(Object.keys(track).every(k => trackKeys.has(k)), "Unknown track field in " + position);
      for (const field of ["feature", "section"]) {
        if (field in track) assert.ok(text(track[field]), "Invalid " + field + " in " + position);
      }
      if (track.section) {
        assert.ok(!section, "Overlapping sections on " + position);
        section = true;
      }
      if ("sectionEnd" in track) {
        assert.ok(section && track.sectionEnd === true, "Unexpected section end on " + position);
        section = false;
      }
      const { ytStartSeconds, resolution } = track;
      if ("resolution" in track) {
        assert.ok(text(resolution?.original?.artist) && text(resolution.original.title) &&
          Object.keys(resolution.original).every(k => ["artist", "title"].includes(k)) &&
          links(resolution.sources) && resolution.sources.length && instant(resolution.checkedAt),
          "Invalid resolution in " + position);
      }
      if (ytStartSeconds == null) continue;
      assert.ok(Number.isInteger(ytStartSeconds) && ytStartSeconds >= 0 &&
        video && (video.durationSeconds == null || ytStartSeconds < video.durationSeconds), "Timestamp outside recording in " + position);
    }
    assert.ok(!section, "Unclosed section on " + key);
    if (number == null || episode.status) continue; // Specials and managed slots do not advance legacy numbering.
    assert.ok(positive(number) && !registry[show].dateBased, "Invalid episode number for " + key);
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
    if ("announcement" in show) checkAnnouncement(show.announcement, id + " announcement");
    for (const field of ["laterAnnouncements", "pendingBroadcasts"]) {
      if (!(field in show)) continue;
      assert.ok(Array.isArray(show[field]), "Invalid " + field + " for " + id);
      show[field].forEach((event, i) => checkAnnouncement(event, id + " " + field + " " + (i + 1)));
    }
    checkMedia(latestEpisode, id + " latestEpisode");
    checkMedia(nextEpisode, id + " nextEpisode");
    const { number, date } = latestEpisode;
    assert.ok(Object.hasOwn(sources, id), "No episode source for " + id);
    const slot = registry[id].slot;
    assert.ok(slot?.zone && Number.isInteger(slot.hour) && slot.hour >= 0 && slot.hour < 24 &&
      Number.isInteger(slot.minute ?? 0) && (slot.minute ?? 0) >= 0 && (slot.minute ?? 0) < 60,
      "Invalid weekly slot for " + id);
    const duration = TranceShows.normalMinutes(id);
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
          assert.ok(episode.additionalSources?.length || episode.tracklistSource && episode.title, "Missing historical evidence on " + episode.date);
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
