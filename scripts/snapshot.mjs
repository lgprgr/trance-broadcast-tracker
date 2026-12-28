import assert from "node:assert/strict";
import { isDeepStrictEqual } from "node:util";
import { replay, roster } from "../shows.js";
import { sources, mediaAllowed, settings, windows } from "./config.mjs";
import { checkProtection, validateFlags, providers } from "./review.mjs";
import { credit, episode, recording } from "./model.mjs";
import { checkedList } from "./parsers.mjs";

const text = s => typeof s === "string" && s.trim().length > 0;
const instant = s => text(s) && /^\d{4}-\d\d-\d\dT.*Z$/.test(s) && Number.isFinite(Date.parse(s));
const dateOnly = s => text(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10) === s;
const positive = n => Number.isSafeInteger(n) && n > 0;
const sameKeys = (value, template) => !!value && Object.keys(value).length === Object.keys(template).length &&
  Object.keys(value).every(k => Object.hasOwn(template, k));
const template = episode(), track = credit({}), item = recording();
export const validVideoId = value => text(value) && /^[\w-]{11}$/.test(value);

export function allowedTarget(show, provider, target) {
  if (!text(target)) return false;
  switch (provider) {
    case "youtube": return validVideoId(target);
    case "podcast": return mediaAllowed(show, target);
    case "podcastPage": return /^https:\/\/gdjb\.podbean\.com\/e\/[\w-]+\/$/.test(target);
    case "soundcloud": return /^https:\/\/soundcloud\.com\/alyandfila\/[\w-]+$/.test(target);
    case "mixcloud": return /^https:\/\/www\.mixcloud\.com\/(?:aboveandbeyond|ArminvanBuuren|rogershah|rogershahpresentsmagicisland-m)\/(?:[\w-]|%[A-F0-9]{2})+\/$/.test(target);
    case "archiveAudio": return /^https:\/\/cdn\.trancearoundtheworld\.co\.uk\/files\/tatw-\d{3}(?:\.\d+)?\.mp3$/.test(target);
    default: return false;
  }
}

function checkPublished(episodes, previous, now, config) {
  const current = new Map(episodes.map(e => [e.id, e]));
  const known = new Set(previous.map(e => e.id));
  for (const e of episodes) if (!known.has(e.id)) {
    assert.ok(windows({ ...e, status: "EXPECTED" }, now, config).active, "Added episode outside collection window " + e.id);
    assert.ok([e, ...e.tracklist].every(t => !Object.keys(t.verified).length && !t.resolutions.length),
      "Automation cannot grant approval");
  }
  for (const before of previous) {
    const { id } = before;
    const after = current.get(id);
    assert.ok(after && after.show === before.show, "Removed " + id);
    assert.equal(after.originalDate ?? after.date, before.originalDate ?? before.date, "Moved original slot " + id);
    if (!windows(before, now, config).active) {
      assert.ok(isDeepStrictEqual(after, before), "Changed episode outside collection window " + id);
      continue;
    }
    checkProtection(before, after, id);
    for (const k of ["title", "date", "number", "guid", "actualStart", "actualEnd", "releasedAt"])
      if (before[k] != null) assert.ok(after[k] != null, "Lost " + k + " on " + id);
    for (const r of before.replays) assert.ok(after.replays.some(t => t.provider === r.provider &&
      t.target === r.target), "Lost replay on " + id);
    for (const url of before.tracklistSource) assert.ok(after.tracklistSource.includes(url), "Lost citation on " + id);
    if (!isDeepStrictEqual(before.tracklist, after.tracklist) && after.tracklist.length) checkedList(after.tracklist);
  }
}

function validateSettings({ shows, settings: config }) {
  assert.deepEqual(shows.map(s => s.id).sort(), Object.keys(TranceShows.shows).sort(), "Unexpected show roster");
  assert.deepEqual(config, roster.settings, "Unexpected collection settings");
  for (const [key, value] of Object.entries(config)) {
    if (key !== "replayBudgets") assert.ok(positive(value), "Invalid setting " + key);
  }
  assert.ok(providers.every(p => positive(config.replayBudgets[p])) && Object.keys(config.replayBudgets).length === providers.length && config.upcoming > 0, "Invalid budget");
  for (const { years, ...s } of shows) {
    const { id, category, schedule: clock, sources: endpoints } = s;
    const closed = category === "archive";
    assert.ok(TranceShows.validColor(s.color), "Invalid show color");
    assert.ok(dateOnly(s.debut) && (closed ? dateOnly(s.finale) && s.finale >= s.debut : s.finale === null),
      "Missing or invalid show debut or finale " + id);
    assert.ok(/^[a-z]+$/.test(id) && text(s.name) && text(s.host) && text(s.column) &&
      [s.logo, s.artistLogo].every(f => /^[\w-]+\.(png|svg|jpg)$/.test(f)) &&
      ["broadcast", "podcast", "archive"].includes(category) && Array.isArray(s.features) &&
      s.features.every(text) && Object.values(s.featureAliases).every(text) &&
      sameKeys(s, roster.shows[0]) && sameKeys(endpoints, roster.shows[0].sources) &&
      sameKeys(clock, roster.shows[0].schedule) && isDeepStrictEqual(s, roster.shows.find(t => t.id === id)),
      "Invalid " + (closed ? "archive" : "active") + " registration " + id);
    if (closed) continue;
    assert.ok(positive(s.durationMinutes) && s.durationMinutes <= 1440 &&
      Number.isInteger(clock.weekday) && clock.weekday >= 0 && clock.weekday < 7 &&
      sources[id]?.alias && ["article","rss","youtube"].includes(endpoints.primary) &&
      (endpoints.primary !== "article" || endpoints.index) &&
      (endpoints.primary !== "youtube" || endpoints.channel) &&
      (!endpoints.feed || endpoints.media) && (category !== "podcast" || endpoints.feed),
      "Invalid collection settings " + id);
    if (category === "broadcast") {
      assert.ok(text(clock.zone) && Number.isInteger(clock.hour) && clock.hour >= 0 && clock.hour < 24 &&
        Number.isInteger(clock.minute) && clock.minute >= 0 && clock.minute < 60, "Invalid weekly slot " + id);
      TranceSchedule.regularStart(id, "2026-01-01");
    }
  }
}

export function validateSnapshot({ shows, episodes, monitoring },
    { repairSchedule = false, previous, config = settings, scheduleAt = monitoring?.lastSave ?? shows.checkedAt ?? shows.updatedAt } = {}) {
  if (shows.checkedAt && monitoring) assert.equal(shows.checkedAt, monitoring.lastSave, "Incorrect published check time");
  assert.ok(instant(scheduleAt) && instant(shows.updatedAt), "Invalid snapshot timestamps");
  validateSettings(shows);
  const ids = new Set(), owners = new Map(), numbers = new Set();
  for (const e of episodes) {
    const { id, show, date, number, status, tracklist } = e;
    const def = TranceShows.shows[show], original = e.originalDate ?? date;
    assert.ok(def && date >= def.debut && (!def.finale || date <= def.finale), "Outside show dates for " + id);
    assert.ok(sameKeys(e, template), "Invalid episode fields " + id);
    const base = show + "-" + original;
    assert.ok(dateOnly(date) && dateOnly(original) && e.originalDate !== date &&
      (id === base || new RegExp("^" + base + "-(?:[2-9]|[1-9]\\d+)$").test(id)) &&
      !ids.has(id), "Invalid or duplicate episode ID " + id);
    ids.add(id);
    assert.ok(["EXPECTED","CONFIRMED","CANCELLED","RELEASED","UNCONFIRMED"].includes(status) &&
      (number === null || positive(number) && !def.dateBased) && (e.title === null || text(e.title)) &&
      typeof e.extra === "boolean" && (e.special === null || typeof e.special === "boolean"), "Invalid episode " + id);
    if (number && status !== "CANCELLED") {
      assert.ok(!numbers.has(show + number), "Duplicate show number " + id);
      numbers.add(show + number);
    }
    validateFlags(e, id);
    for (const k of ["expectedStart","announcedStart","announcedEnd","actualStart","actualEnd","releasedAt"])
      assert.ok(e[k] === null || instant(e[k]), "Invalid " + k + " " + id);
    if (e.announcedEnd) assert.ok(Date.parse(e.announcedEnd) > Date.parse(e.announcedStart), "Invalid end " + id);
    if (e.actualEnd) assert.ok(Date.parse(e.actualEnd) > Date.parse(e.actualStart ?? e.announcedStart ?? e.expectedStart), "Invalid actual end " + id);
    if (def.podcast) assert.ok(!e.expectedStart && !e.announcedStart && !e.streams.length, "Podcast live slot");
    if (status === "CONFIRMED") assert.ok(def.podcast ? e.releasedAt : e.announcedStart || e.actualStart, "Unverified confirmation");
    if (def.slot && !e.extra && ["EXPECTED","CONFIRMED"].includes(status)) assert.ok(e.expectedStart, "Missing original start");
    assert.ok(e.guid === null || /^[a-f0-9]{24}$/.test(e.guid), "Invalid feed identifier " + id);
    assert.ok(Array.isArray(e.streams) && e.streams.every(s => sameKeys(s, {provider:null,target:null}) &&
      (s.provider === "youtube" ? validVideoId(s.target) : s.provider === "gdjb" && s.target === def.sources.player &&
      text(s.target))), "Invalid player " + id);
    assert.ok(Array.isArray(e.replays), "Invalid replays " + id);
    const labels = new Set();
    for (const r of e.replays) {
      const key = [r.provider, r.part].join("/");
      assert.ok(sameKeys(r, item) && allowedTarget(show, r.provider, r.target) &&
        (r.part === null || text(r.part)) && (r.durationSeconds === null || positive(r.durationSeconds)) &&
        !labels.has(key) && (r.provider !== "youtube" || !r.part), "Invalid " + r.provider + " recording " + id);
      labels.add(key);
    }
    for (const value of [e.guid, ...e.streams.filter(s => s.provider === "youtube").map(s => s.target), replay(e)?.target].filter(Boolean)) {
      assert.ok(!owners.has(value) || owners.get(value) === id, "Reused provider identity " + id);
      owners.set(value, id);
    }
    assert.ok(Array.isArray(e.tracklistSource) && new Set(e.tracklistSource).size === e.tracklistSource.length &&
      e.tracklistSource.every(u => /^https?:\/\//.test(u) && URL.canParse(u)), "Invalid sources for " + id);
    assert.ok(Array.isArray(tracklist) && (!tracklist.length || text(e.title)), "Invalid title or tracklist " + id);
    let section = false, last = -1;
    for (const [i, row] of tracklist.entries()) {
      const position = id + " track " + (i + 1);
      assert.ok(sameKeys(row, track) && text(row.artist) && text(row.title) &&
        (row.feature === null || text(row.feature)) && typeof row.sectionEnd === "boolean", "Invalid credit " + position);
      validateFlags(row, position, true);
      if (row.sectionStart !== null) {
        assert.ok(text(row.sectionStart) && !section, "Overlapping sections " + position);
        section = true;
      }
      if (row.sectionEnd) {
        assert.ok(section, "Unexpected section end " + position);
        section = false;
      }
      const seconds = row.ytStartSeconds;
      if (seconds === null) continue;
      const video = replay(e);
      assert.ok(Number.isSafeInteger(seconds) && seconds > last && video &&
        (video.durationSeconds == null || seconds < video.durationSeconds), "Timestamp outside recording " + position);
      last = seconds;
    }
    assert.ok(!section, "Unclosed section " + id);
  }
  for (const id of Object.keys(sources)) {
    const pending = episodes.filter(e => e.show === id && !e.extra && ["EXPECTED","CONFIRMED"].includes(e.status) &&
      TranceSchedule.reference(e) > Date.parse(scheduleAt));
    assert.ok(repairSchedule || pending.length >= config.upcoming, "Missing prepared slots " + id);
  }
  if (previous) checkPublished(episodes, previous, Date.parse(scheduleAt), config);
}
