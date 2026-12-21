import "../stats.js";
import { digest } from "./parsers.mjs";
import { SourceError } from "./request.mjs";

const { trackKey, isIdTrack, normalize } = TranceStats;
const timed = track => Number.isInteger(track.startSeconds);
const identity = track => trackKey(track) + "|" + (normalize(track.artist) ? "" : track.artist);
const same = (a, b) => identity(a) === identity(b);
const known = t => !isIdTrack(t);
const compatible = (a, b) => ["artist", "title"].every(k =>
  /^ID$/i.test(a[k]) || normalize(a[k]) === normalize(b[k]));
const withoutTime = ({ startSeconds, ...track }) => track;
export const signature = tracks => digest(JSON.stringify(tracks));
export function automaticCredit(track) {
  if (!track.manualCredit) return track;
  const { manualCredit, ...row } = track;
  return { ...row, ...manualCredit.base };
}

// A saved choice belongs to a particular primary play. Identical source
// sequences preserve even repeated plays. After insertions or reordering,
// require an unambiguous ordered match. Never relocate a choice by row alone.
function restoreChoices(entry, inputs, tracks) {
  const old = entry.trackSources.PRI.tracks, fresh = inputs.PRI.tracks;
  const ids = old.map(identity), next = fresh.map(identity);
  const stable = ids.length === next.length && ids.every((v, i) => v === next[i]);
  const matches = stable ? null : new Map(anchors(old, fresh));
  for (const [index, track] of entry.tracklist.entries()) {
    const choice = track.manualCredit;
    if (!choice) continue;
    const from = track.primaryPosition - 1, id = ids[from];
    const to = stable ? from : matches.get(from);
    const row = tracks.find(t => t.primaryPosition === to + 1);
    if (!row || !stable && (ids.indexOf(id) !== ids.lastIndexOf(id) || next.indexOf(id) !== next.lastIndexOf(id)) ||
        !entry.id && tracks[index] !== row) {
      const error = new SourceError("conflict");
      error.blocked = { position: index + 1, proposed: tracks[index], rule: "manual-credit" };
      throw error;
    }
    const base = Object.fromEntries(Object.keys(choice.value).map(k => [k, row[k]]));
    Object.assign(row, choice.value, { manualCredit: { ...choice, base } });
  }
}
export const hasPrimary = e => !!e.trackSources?.PRI || (!e.trackSources && !!e.tracklist &&
  (e.show !== "fsoe" || !e.sources?.every(url => url.startsWith("https://cuenation.com/"))));

// Longest ordered sequence of exact, identified credits. Offset values never
// participate in matching. Keep both source positions even on repeated plays.
function anchors(pri, sec) {
  const a = pri.map(identity), b = sec.map(identity);
  const lengths = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lengths[i][j] = a[i] === b[j] && known(pri[i]) ? 1 + lengths[i + 1][j + 1]
        : Math.max(lengths[i + 1][j], lengths[i][j + 1]);
    }
  }
  const pairs = [];
  let i = 0, j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j] && known(pri[i])) pairs.push([i++, j++]);
    else if (lengths[i + 1][j] >= lengths[i][j + 1]) i++;
    else j++;
  }
  return pairs;
}

export function combine(primary, secondary, show) {
  const pri = primary ?? [], sec = secondary ?? [];
  const timing = pri.some(timed) ? "PRI" : sec.some(timed) ? "SEC" : null;
  const tracks = [];
  const ranges = [];
  function add(i, j, resolve = false) {
    const official = pri[i], cue = sec[j];
    const row = withoutTime(official ?? cue);
    row.identifiedBy = official ? "PRI" : "SEC";
    if (official) row.primaryPosition = i + 1;
    if (cue) row.secondaryPosition = j + 1;
    if (resolve) {
      for (const field of ["artist", "title"]) if (/^ID$/i.test(row[field])) row[field] = cue[field];
      row.identifiedBy = "SEC";
    }
    if (!row.label && cue?.label) row.label = cue.label;
    const source = timing === "PRI" ? official : cue;
    if (source && timed(source)) row.startSeconds = source.startSeconds;
    tracks.push(row);
  }
  if (!primary || !secondary) {
    pri.forEach((_, i) => add(i));
    sec.forEach((_, j) => add(undefined, j));
    return { tracks, timing, conflicts: 0, ranges };
  }
  const pairs = anchors(pri, sec);
  let a = 0, b = 0;
  for (const [i, j] of [...pairs, [pri.length, sec.length]]) {
    const left = a > 0, right = i < pri.length;
    if (a === i && b < j && (left && right || pairs.length >= 2)) {
      // A distinct extra play between two matches, or a corroborated tail.
      for (let n = b; n < j; n++) add(undefined, n);
    } else if (i === a + 1 && j === b + 1 && (left && right || show === "gdjb" && (left || right)) &&
        !known(pri[a]) && known(sec[b]) && compatible(pri[a], sec[b])) {
      add(a, b, true);
    } else {
      // The same unresolved section can contain different numbers of plays
      // on each side. Preserve its boundaries without pairing rows by index.
      if (j > b) ranges.push([a, i, b, j]);
      for (let n = a; n < i; n++) {
        const other = i - a === j - b && sec[b + n - a];
        // A conflicting version never supplies a new identification.
        const matched = other && same(pri[n], other);
        add(n, matched ? b + n - a : undefined);
      }
    }
    if (right) add(i, j);
    a = i + 1;
    b = j + 1;
  }
  return { tracks, timing, conflicts: ranges.length, ranges };
}

// A hand edit (including an annotation or a time) invalidates the automatic
// signature. Do not recompute across that edit. Existing archive positions
// have no automatic signature, so apply the stricter legacy rules to them.
export function reconcile(entry, updates, now) {
  if (!updates.PRI && !updates.SEC) return;
  const legacy = !entry.id;
  const saved = entry.tracklist ?? [];
  if (entry.manual || saved.some(t => t.manual) || entry.trackSources &&
      entry.trackSources.applied !== signature(saved)) throw new SourceError("manual");
  const old = saved.map(automaticCredit);
  const inputs = { ...entry.trackSources };
  if (legacy && !entry.trackSources) {
    const role = hasPrimary(entry) ? "PRI" : "SEC";
    inputs[role] = { tracks: old, legacy: true };
  }
  const rejected = [];
  for (const role of ["PRI", "SEC"]) {
    const fresh = updates[role];
    if (!fresh) continue;
    const prior = inputs[role]?.tracks;
    const pairs = prior && anchors(prior, fresh.tracks);
    if (prior && (fresh.tracks.length < prior.length ||
        prior.some(timed) && !fresh.tracks.some(timed) ||
        prior.length >= 10 && pairs.length < prior.filter(known).length / 2)) {
      rejected.push(role);
      continue;
    }
    // Never downgrade a previously identified play to a placeholder. Keep
    // annotations and supplied times only on the same source's exact plays.
    if (prior) {
      const priorAt = new Map(pairs.map(([a, b]) => [b, prior[a]]));
      if (fresh.tracks.filter(known).length < prior.filter(known).length) {
        rejected.push(role);
        continue;
      }
      inputs[role] = { ...fresh, tracks: fresh.tracks.map((track, index) => {
        const saved = priorAt.get(index);
        if (!saved) return track;
        const merged = { ...track };
        for (const field of ["label", "feature", "guest", "section", "startSeconds"]) {
          if (saved[field] != null && merged[field] == null) merged[field] = saved[field];
        }
        return merged;
      }) };
    } else inputs[role] = fresh;
  }
  const result = combine(inputs.PRI?.tracks, inputs.SEC?.tracks, entry.show);
  if (legacy) {
    if (result.tracks.length < old.length) throw new SourceError("fragment");
    for (const [i, original] of old.entries()) {
      const next = result.tracks[i];
      const conflict = rule => {
        const error = new SourceError("conflict");
        error.blocked = { position: i + 1, proposed: next, rule };
        return error;
      };
      if (!compatible(original, next)) throw conflict("protected-position");
      const missing = !known(original) && known(next);
      const neighbours = [old[i - 1], old[i + 1]].filter(Boolean);
      if (missing && (original.resolution || neighbours.some(t => !known(t)) ||
          neighbours.length < (entry.show === "gdjb" ? 1 : 2))) throw conflict("uncertain-id");
      // Preserve credits and annotations, but never carry an old automatic
      // position or SEC offset into a new whole-episode timing selection.
      const { primaryPosition, secondaryPosition, identifiedBy, startSeconds, ...locked } = original;
      const saved = { ...next, ...locked };
      if (entry.timing !== "SEC" && timed(original)) saved.startSeconds = startSeconds;
      if (missing) {
        const url = inputs[next.identifiedBy]?.url;
        if (!url) throw conflict("missing-reference");
        for (const field of ["artist", "title"]) if (/^ID$/i.test(original[field])) saved[field] = next[field];
        saved.resolution = { original, sources: [url], checkedAt: now.toISOString() };
      }
      if (!original.label && next.label) saved.label = next.label;
      result.tracks[i] = saved;
    }
    if (entry.timing !== "SEC" && old.some(timed) && !inputs.PRI?.tracks.some(timed)) throw new SourceError("conflict");
  }
  if (!entry.trackSources && rejected.length && !Object.keys(updates).some(k => !rejected.includes(k))) {
    throw new SourceError("fragment");
  }
  if (saved.some(t => t.manualCredit)) restoreChoices(entry, inputs, result.tracks);
  entry.tracklist = result.tracks;
  entry.timing = result.timing;
  entry.trackSources = { ...inputs, applied: signature(result.tracks) };
  entry.sources = [...new Set([...(entry.sources ?? []), inputs.PRI?.url, inputs.SEC?.url].filter(Boolean))];
  delete entry.hidden;
  return { conflicts: result.conflicts, rejected };
}
