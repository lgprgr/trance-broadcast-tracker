import assert from "node:assert/strict";
import { isDeepStrictEqual } from "node:util";

export const providers = ["youtube", "podcast", "podcastPage", "mixcloud", "soundcloud", "archiveAudio"];
export const details = ["number", "title", "special", "extra", "date", "originalDate", "status", "expectedStart",
  "announcedStart", "announcedEnd", "actualStart", "actualEnd", "releasedAt", "streams", "guid",
  "tracklistSource", "replays", ...providers];
export const creditFields = ["artist", "title", "feature", "sectionStart", "sectionEnd"];
const scopes = ["episode", "tracklist", ...details, ...creditFields.map(k => "tracklist." + k)];
export const detail = (item, field) => providers.includes(field)
  ? item.replays?.filter(r => r.provider === field) : item[field];

// null is an explicit legacy approval with an unknown date. Absence means open.
export const verified = (item, field) => Object.hasOwn(item.verified ?? {}, field);
export const titleVerified = entry => verified(entry, "episode") || verified(entry, "title");
export const replayVerified = entry => verified(entry, "episode") || verified(entry, "replays") || verified(entry, "youtube");
export const availabilityOnly = entry => titleVerified(entry) && replayVerified(entry);
export const assisted = (item, field) => item.resolutions?.some(r => r.fields.includes(field)) ?? false;
export const locked = (item, field) => verified(item, field) || assisted(item, field);
export const detailLocked = (entry, field) => locked(entry, "episode") || locked(entry, field) ||
  providers.includes(field) && locked(entry, "replays");
export const creditLocked = (entry, track, field) => locked(entry, "tracklist") ||
  locked(entry, "tracklist." + field) || locked(track, field);

const validTime = s => typeof s === "string" && Number.isFinite(Date.parse(s)) &&
  new Date(s).toISOString().slice(0, 10) === s.slice(0, 10);
export function validateFlags(item, id, track = false) {
  const valid = k => (track ? creditFields : scopes).includes(k) ||
    !track && /^(?:(?:youtube|rss)-(?:short|long)|tracks-(?:few|many)):[a-f0-9]{24}$/.test(k);
  assert.ok(item.verified && Object.getPrototypeOf(item.verified) === Object.prototype &&
    Object.entries(item.verified).every(([field, date]) => valid(field) &&
      (date === null || /^\d{4}-\d\d-\d\d$/.test(date) && validTime(date))), "Invalid verified fields for " + id);
  assert.ok(Array.isArray(item.resolutions) && item.resolutions.every(r =>
    r && Object.keys(r).length === 4 && Array.isArray(r.fields) && r.fields.length && r.fields.every(valid) &&
    Array.isArray(r.sources) && r.sources.every(url => /^https?:\/\//.test(url) && URL.canParse(url)) &&
    (r.checkedAt === null ? r.original === null : validTime(r.checkedAt) && r.sources.length &&
      (r.original === null || typeof r.original === "object" && r.fields.every(k => Object.hasOwn(r.original, k))))),
  "Invalid resolution for " + id);
}

export function aligned(old, next, i) {
  const a = old[i], b = next[i];
  if (!b) return false;
  const same = (a, b) => a.artist === b.artist && a.title === b.title;
  if (same(a, b)) return true;
  const matches = (a, b) => same(a, b) || a.resolutions?.some(r => r.original && same(r.original, b));
  if (matches(a, b)) return old.length === next.length &&
    [i - 1, i + 1].every(j => !old[j] || matches(old[j], next[j]));
  return ["artist", "title"].some(k => {
    if (a[k] === "ID" || a[k] !== b[k]) return false;
    const match = row => row[k] === a[k];
    return old.filter(match).length === 1 && next.filter(match).length === 1;
  });
}

const listScope = e => locked(e, "tracklist") || creditFields.some(k => locked(e, "tracklist." + k));

export function preserveTracks(entry, incoming) {
  const old = entry.tracklist ?? [];
  if (listScope(entry) && incoming.length !== old.length) return;
  const result = incoming.slice();
  for (const [i, row] of old.entries()) {
    const keys = creditFields.filter(k => creditLocked(entry, row, k));
    if (!keys.length && row.ytStartSeconds == null) continue;
    if (!aligned(old, incoming, i)) {
      if (keys.length) return;
      continue;
    }
    const next = result[i] = { ...incoming[i] };
    for (const k of keys) next[k] = row[k];
    if (row.ytStartSeconds != null && next.ytStartSeconds == null) next.ytStartSeconds = row.ytStartSeconds;
    next.verified = row.verified;
    next.resolutions = row.resolutions;
  }
  return result;
}

export function checkProtection(before, after, id) {
  for (const k of ["verified","resolutions"]) assert.deepEqual(after[k], before[k], "Changed " + k + " " + id);
  for (const field of details) {
    // An accepted title or episode cannot grant list approval, or vice versa.
    if (detailLocked(before, field)) assert.deepEqual(detail(after, field), detail(before, field),
      "Changed protected " + field + " " + id);
  }
  if (listScope(before))
    assert.equal(after.tracklist.length, before.tracklist.length, "Changed protected list " + id);
  for (const t of after.tracklist.slice(before.tracklist.length))
    assert.ok(!Object.keys(t.verified).length && !t.resolutions.length, "Automation cannot grant approval");
  for (const [i, row] of before.tracklist.entries()) {
    const next = after.tracklist[i];
    assert.ok(next, "Shortened " + id);
    for (const k of ["verified","resolutions"])
      assert.ok(isDeepStrictEqual(next[k], row[k]), "Changed track evidence " + id);
    for (const k of creditFields) {
      if (creditLocked(before, row, k)) assert.equal(next[k], row[k], "Changed protected track " + id);
    }
  }
}
