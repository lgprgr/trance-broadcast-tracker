// Absence means unverified. Manual records an edit, independent of acceptance.
import { isDeepStrictEqual } from "node:util";
import assert from "node:assert/strict";

export const details = ["number", "title", "guest", "edition", "special", "date", "status",
  "startsAt", "endsAt", "actualStart", "actualEnd", "releasedAt", "videoId", "streams", "guid",
  "broadcast", "podcast", "mixcloud", "soundcloud", "archiveAudio", "hidden", "evidence"];
const scopes = ["episode", "tracklist", "timestamps", ...details];
const credits = ["artist", "title", "label", "feature", "guest", "section"];
const trackFields = [...credits, "startSeconds"];
export const locked = (item, field) => !!(item.verified?.includes(field) || item.manual?.includes(field));
export const detailLocked = (entry, field) => locked(entry, "episode") || locked(entry, field);

export function validateFlags(item, id, track = false) {
  assert.ok(!("review" in item), "Obsolete review state for " + id);
  for (const name of ["verified", "manual"]) {
    if (!(name in item)) continue;
    const values = item[name];
    assert.ok(Array.isArray(values) && values.length && new Set(values).size === values.length &&
      values.every(v => typeof v === "string" && ((track ? trackFields : scopes).includes(v) ||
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
  return ["artist", "title"].some(field => {
    const other = field === "artist" ? "title" : "artist";
    if (!locked(a, other) || a[field] !== b[field] || a[field] === "ID") return false;
    const matches = row => row[field] === a[field];
    return old.filter(matches).length === 1 && next.filter(matches).length === 1;
  });
}

export function preserveTracks(entry, incoming) {
  const old = entry.tracklist;
  const list = locked(entry, "tracklist"), times = locked(entry, "timestamps");
  if ((list || times) && incoming.length !== old?.length) return;
  if (!old) return incoming;
  const result = incoming.slice();
  for (const [i, row] of old.entries()) {
    if (!(list || times || row.manual || row.verified || row.resolution)) continue;
    if (!aligned(old, incoming, i)) return;
    const next = result[i] = { ...incoming[i] };
    for (const field of trackFields) {
      if (!locked(row, field) && !(field === "startSeconds" ? times : list)) continue;
      if (field in row) next[field] = row[field];
      else delete next[field];
    }
    for (const field of ["manual", "verified", "resolution"]) if (field in row) next[field] = row[field];
  }
  return result;
}

// Validate the writer independently of the collection step, including slot promotion.
export function checkProtection(before, after, id) {
  for (const name of ["verified", "manual"]) assert.deepEqual(after[name], before[name], "Changed " + name + " flags " + id);
  for (const field of details) {
    if (detailLocked(before, field)) assert.deepEqual(after[field], before[field], "Changed protected " + field + " " + id);
  }
  if (!before.tracklist) return;
  if (locked(before, "tracklist") || locked(before, "timestamps"))
    assert.equal(after.tracklist?.length, before.tracklist.length, "Changed protected list " + id);
  for (const [i, row] of before.tracklist.entries()) {
    const next = after.tracklist?.[i];
    assert.ok(next, "Shortened " + id);
    for (const field of ["manual", "verified", "resolution"]) {
      assert.ok(isDeepStrictEqual(next[field], row[field]), "Changed track evidence " + id);
    }
    for (const field of trackFields) {
      if (locked(row, field) || locked(before, field === "startSeconds" ? "timestamps" : "tracklist"))
        assert.equal(next[field], row[field], "Changed protected track " + id);
    }
  }
}
