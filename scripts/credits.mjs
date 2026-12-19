import "../stats.js";

const fields = ["artist", "title"];
const unknown = value => /^ID$/i.test(value);
const comparable = value => value.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();

// Reconcile only a complete, aligned prefix. Check the original neighbours
// before making edits so two adjacent IDs cannot corroborate each other.
export function mergeCredits(episode, incoming, source, now, summary) {
  const saved = episode.tracklist;
  const name = episode.show.toUpperCase() + " " + (episode.number ?? episode.date);
  if (incoming.length < saved.length) return false;
  const extending = incoming.length > saved.length;
  const conflict = saved.findIndex((track, i) => fields.some(field =>
    (extending || !unknown(track[field])) && comparable(track[field]) !== comparable(incoming[i][field])));
  if (conflict !== -1) {
    summary.push(`${name} credit conflict at track ${conflict + 1}. Kept the saved list.`);
    return false;
  }

  const ids = saved.map(TranceStats.isIdTrack);
  let changed = false, labels = 0;
  for (const [i, track] of saved.entries()) {
    const fresh = incoming[i];
    if (ids[i]) {
      if (extending || TranceStats.isIdTrack(fresh) || track.resolution) continue;
      // A GDJB post has a stable, verified URL, including for edge tracks.
      const neighbours = [i - 1, i + 1].filter(j => saved[j]);
      if (neighbours.length < (episode.show === "gdjb" ? 1 : 2) || neighbours.some(j => ids[j])) continue;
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
  if (labels) summary.push(name + " filled " + labels + " missing labels.");
  if (extending) {
    const extra = incoming.slice(saved.length);
    saved.push(...extra);
    if (episode.broadcast) delete episode.broadcast.chaptersChecked;
    summary.push(name + " appended " + extra.length + " newly published credits.");
  }
  return changed || labels > 0 || extending;
}
