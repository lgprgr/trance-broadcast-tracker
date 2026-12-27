// Absence means unverified. Manual records an edit, independent of acceptance.
import { isDeepStrictEqual } from "node:util";
import assert from "node:assert/strict";

export const providers = ["youtube", "podcast", "mixcloud", "soundcloud", "archiveAudio"];
export const details = ["number", "title", "special", "date", "status", "announcedStart", "endsAt",
  "actualStart", "actualEnd", "releasedAt", "streams", "guid", "hidden", ...providers];
export const detail = (item, field) => providers.includes(field) ? item.replays?.[field] : item[field];
const scopes = ["episode", "tracklist", ...details];
export const creditFields = ["artist", "title", "feature", "section", "sectionEnd"];
// An existing documented ID resolution is historical evidence of an edit.
export const assisted = (item, field) => !!(item.manual?.includes(field) ||
  item.resolution && ["artist", "title"].includes(field));
export const locked = (item, field) => !!(item.verified?.includes(field) || assisted(item, field));
export const detailLocked = (entry, field) => locked(entry, "episode") || locked(entry, field);

export function validateFlags(item, id, track = false) {
  assert.ok(!("review" in item), "Obsolete review state for " + id);
  for (const name of ["verified", "manual"]) {
    if (!(name in item)) continue;
    const values = item[name];
    assert.ok(Array.isArray(values) && values.length && new Set(values).size === values.length &&
      values.every(v => typeof v === "string" && ((track ? creditFields : scopes).includes(v) ||
        !track && name === "verified" && /^(?:(?:youtube|rss)-(?:short|long)|tracks-(?:few|many)):[a-f0-9]{24}$/.test(v))),
    "Invalid " + name + " fields for " + id);
  }
}

// A single publisher still owns the entire order. Never guess a new position
// for a reviewed field. Require the same credit or a unique unchanged anchor.
function aligned(old, next, index) {
  const a = old[index], b = next[index];
  if (!b) return false;
  if (a.artist === b.artist && a.title === b.title) return true;
  const source = a.resolution?.original;
  if (source && source.artist === b.artist && source.title === b.title) {
    // A documented ID resolution may still be an ID in the official list.
    // Require the same position and intact neighbours before carrying it over.
    return old.length === next.length && [index - 1, index + 1].every(i => {
      if (!old[i]) return true;
      const prior = old[i].resolution?.original ?? old[i];
      return prior.artist === next[i].artist && prior.title === next[i].title;
    });
  }
  return ["artist", "title"].some(field => {
    const other = field === "artist" ? "title" : "artist";
    if (!locked(a, other) || a[field] !== b[field] || a[field] === "ID") return false;
    const matches = row => row[field] === a[field];
    return old.filter(matches).length === 1 && next.filter(matches).length === 1;
  });
}

export function preserveTracks(entry, incoming) {
  const old = entry.tracklist;
  const list = locked(entry, "tracklist");
  if (list && incoming.length !== old?.length) return;
  if (!old) return incoming;
  const result = incoming.slice();
  for (const [i, row] of old.entries()) {
    if (!(list || row.manual || row.verified || row.resolution)) {
      if (row.ytStartSeconds != null && incoming[i]?.ytStartSeconds == null && aligned(old, incoming, i))
        result[i] = { ...incoming[i], ytStartSeconds: row.ytStartSeconds };
      continue;
    }
    if (!aligned(old, incoming, i)) return;
    const next = result[i] = { ...incoming[i] };
    for (const field of creditFields) {
      if (!locked(row, field) && !list) continue;
      if (field in row) next[field] = row[field];
      else delete next[field];
    }
    if (row.ytStartSeconds != null && next.ytStartSeconds == null) next.ytStartSeconds = row.ytStartSeconds;
    for (const field of ["manual", "verified", "resolution"]) if (field in row) next[field] = row[field];
  }
  return result;
}

// Validate the writer independently of the collection step, including slot promotion.
export function checkProtection(before, after, id) {
  for (const name of ["verified", "manual"]) assert.deepEqual(after[name], before[name], "Changed " + name + " flags " + id);
  for (const field of details) {
    if (detailLocked(before, field)) assert.deepEqual(detail(after, field), detail(before, field), "Changed protected " + field + " " + id);
  }
  if (!before.tracklist) return;
  if (locked(before, "tracklist"))
    assert.equal(after.tracklist?.length, before.tracklist.length, "Changed protected list " + id);
  for (const [i, row] of before.tracklist.entries()) {
    const next = after.tracklist?.[i];
    assert.ok(next, "Shortened " + id);
    for (const field of ["manual", "verified", "resolution"]) {
      assert.ok(isDeepStrictEqual(next[field], row[field]), "Changed track evidence " + id);
    }
    for (const field of creditFields) {
      if (locked(row, field) || locked(before, "tracklist"))
        assert.equal(next[field], row[field], "Changed protected track " + id);
    }
  }
}
