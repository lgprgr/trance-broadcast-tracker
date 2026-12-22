// Build the same small set of choices for Pages and the authenticated writer.
// No raw provider text, proposed values or YouTube metadata go in the report.
import { key } from "./occurrences.mjs";
import { digest } from "./parsers.mjs";
import { verification } from "./ranges.mjs";
import { detailLocked } from "./review.mjs";

export function evidence(issue) {
  const { first, key, reason, status, ref, candidates, fields, positions, tracks, proposed, notesNumber,
    part, expected, observed, date, title, number, from, to, missed, sample, restored } = issue;
  return digest(JSON.stringify([first, key, reason, status, ref, candidates, fields, positions, tracks,
    proposed, notesNumber, part, expected, observed, date, title, number, from, to, missed, sample, restored]));
}

export function canAcknowledge(issue) {
  return issue.level !== "maintenance" && issue.show !== "workflow" && ["ambiguous", "source", "unconfirmed", "missing-list",
    "missing-evidence", "shift", "protected", "gap", "video-refresh"].includes(issue.code);
}

const textFields = ["title", "guest", "edition"];
const values = ["date", "number", ...textFields, "special", "startsAt", "endsAt", "actualStart",
  "actualEnd", "releasedAt", "broadcast", "podcast"];
export const creditFields = ["artist", "title", "label", "guest", "feature", "section", "startSeconds"];

export function recordFields(item, track = false) {
  const fields = (track ? creditFields : values).filter(k => item[k] != null && item[k] !== "");
  if (!track && item.verified?.includes("episode")) fields.push("episode");
  if (item.tracklist) {
    fields.push("tracklist");
    if (item.tracklist.some(t => t.startSeconds != null)) fields.push("timestamps");
  }
  return fields;
}

export const recordStamp = item => digest(JSON.stringify(item));
export const recording = (entry, ref) =>
  [entry?.broadcast?.videoId, entry?.videoId].find(id => id && digest(id) === ref);

export function missingFields(entry, issue) {
  if (issue.code !== "video-refresh" || !["missing", "visibility", "unavailable"].includes(issue.reason) ||
      !recording(entry, issue.ref)) return [];
  return textFields.filter(field => !entry[field] && !detailLocked(entry, field) &&
    !(field === "title" && entry.broadcast?.title));
}

export function choices(entry, issue) {
  const flag = verification(issue);
  if (flag && (issue.operation !== "youtube" || recording(entry, issue.ref))) issue.flag = flag;
  if (canAcknowledge(issue)) issue.stamp = evidence(issue);
  if (!entry) return;
  issue.record = recordStamp(entry);
  issue.options = recordFields(entry);
  issue.confirmed = issue.options.filter(field => entry.verified?.includes(field));
  issue.missing = missingFields(entry, issue);
  if (issue.missing.length) issue.stamp = evidence(issue);
}

// A correction and an acceptance are separate facts. Historical resolutions
// have documentary evidence but do not imply explicit verification.
export function reviews(episodes) {
  const edits = [], verified = [];
  function add(entry, row, position) {
    if (!(row.manual || row.verified || row.resolution)) return;
    const fields = recordFields(row, !!position);
    const confirmed = fields.filter(f => row.verified?.includes(f));
    const manual = row.manual ?? [];
    if (!manual.length && !row.resolution && !confirmed.length) return;
    const base = { episode: key(entry), show: entry.show, date: entry.date, number: entry.number,
      position, record: recordStamp(row), confirmed };
    if (manual.length || row.resolution) edits.push({ ...base, fields: manual,
      original: !!row.resolution, checkedAt: row.resolution?.checkedAt, options: fields });
    if (confirmed.length) verified.push({ ...base, options: confirmed });
  }
  for (const entry of episodes) {
    add(entry, entry);
    entry.tracklist?.forEach((t, i) => add(entry, t, i + 1));
  }
  const byDate = (a, b) => (b.date ?? "").localeCompare(a.date ?? "");
  return { edits: edits.sort(byDate), verified: verified.sort(byDate) };
}
