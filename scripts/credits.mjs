import "../stats.js";

export function creditTime(value) {
  const match = value.match(/^\[?\(?(?:(\d{1,2}):)?(\d{1,3}):([0-5]\d)\)?\]?\s+(.+)$/);
  if (!match || match[1] && +match[2] >= 60) return { text: value };
  return { text: match[4], startSeconds: +(match[1] ?? 0) * 3600 + +match[2] * 60 + +match[3] };
}

const fields = ["artist", "title"];
const unknown = value => /^ID$/i.test(value);
const comparable = value => value.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();

// Reconcile only a complete, aligned prefix. Check the original neighbours
// before making edits so two adjacent IDs cannot corroborate each other.
export function mergeCredits(episode, incoming, source, now, summary, broadcast) {
  const saved = episode.tracklist;
  const name = episode.show.toUpperCase() + " " + (episode.number ?? episode.date);
  if (incoming.length < saved.length) {
    summary.push(`${name} shorter list (${incoming.length} of ${saved.length} tracks). Kept the saved list.`);
    return false;
  }
  const extending = incoming.length > saved.length;
  const conflict = saved.findIndex((track, i) => fields.some(field =>
    (extending || !unknown(track[field])) && comparable(track[field]) !== comparable(incoming[i][field])));
  if (conflict !== -1) {
    summary.push(`${name} credit conflict at track ${conflict + 1}. Kept the saved list.`);
    return false;
  }

  const ids = saved.map(TranceStats.isIdTrack);
  const held = [], conflictingLabels = [];
  let changed = false, labels = 0;
  for (const [i, track] of saved.entries()) {
    const fresh = incoming[i];
    if (track.label && fresh.label && comparable(track.label) !== comparable(fresh.label)) {
      conflictingLabels.push(i + 1);
    }
    if (ids[i]) {
      // A GDJB post has a stable, verified URL, including for edge tracks.
      const neighbours = [i - 1, i + 1].filter(j => saved[j]);
      if (extending || TranceStats.isIdTrack(fresh) || track.resolution ||
          neighbours.length < (episode.show === "gdjb" ? 1 : 2) || neighbours.some(j => ids[j])) {
        if (fields.some(field => comparable(track[field]) !== comparable(fresh[field]))) held.push(i + 1);
        continue;
      }
      track.resolution = { original: { ...track }, sources: [source], checkedAt: now.toISOString() };
      for (const field of fields) if (unknown(track[field])) track[field] = fresh[field];
      summary.push(name + " identified track " + (i + 1));
      changed = true;
    }
    if (!track.label && fresh.label) {
      track.label = fresh.label;
      labels++;
    }
  }
  if (held.length) summary.push(name + " held ID changes for review at tracks " + held.join(", ") + ".");
  if (conflictingLabels.length) summary.push(name + " kept conflicting labels at tracks " + conflictingLabels.join(", ") + ".");
  if (labels) summary.push(name + " filled " + labels + " missing labels.");
  if (extending) {
    const extra = incoming.slice(saved.length);
    saved.push(...extra);
    if (episode.broadcast) delete episode.broadcast.chaptersChecked;
    summary.push(name + " appended " + extra.length + " newly published credits.");
  }
  if (!episode.broadcast && broadcast && !held.length) {
    episode.broadcast = broadcast;
    summary.push(name + " linked the verified recording.");
    changed = true;
  }
  if (!changed && !labels && !extending) return false;
  // A video ID already identifies its description. Keep secondary article
  // and cue evidence when a different source supplied the new credits.
  const recording = episode.broadcast && "https://www.youtube.com/watch?v=" + episode.broadcast.videoId;
  if (source !== recording && !episode.sources?.includes(source)) {
    episode.sources = [source, ...(episode.sources ?? [])];
  }
  return true;
}
