import { replay, stream } from "../shows.js";
import { day, sources, windows } from "./config.mjs";
import { digest, numberOf, parseNotes } from "./parsers.mjs";
import { checkRange } from "./ranges.mjs";
import { detailLocked, availabilityOnly, titleVerified, replayVerified } from "./review.mjs";
import { classify, excerpt, key } from "./occurrences.mjs";
import { readVideos, videoItem, videoLimit, videoAvailability } from "./providers.mjs";
import { displayDigest } from "./video-display.mjs";

// One checkpoint per recording, independent of array order, schedule slots,
// and report retention. Only a successful verification advances verified.
function knownVideos(snapshot, previous, now, config) {
  const saved = new Map((previous.videoChecks ?? []).map(row => [row[0], row]));
  const jobs = new Map();
  for (const entry of snapshot.episodes) {
    if (!sources[entry.show]?.channel || !windows(entry, now, config).active) continue;
    const minimal = entry.status === "RELEASED" && availabilityOnly(entry);
    for (const id of [replay(entry)?.target, minimal ? null : stream(entry)]) {
      if (!id || jobs.has(id)) continue;
      const ref = digest(id);
      const [, since, attempted, verified] = saved.get(ref) ?? [ref, +now, 0, 0];
      jobs.set(id, { id, entry, minimal, ref, since, attempted, verified });
    }
  }
  return [...jobs.values()];
}

function plan(jobs, observed, now, config) {
  const { refreshDays, refreshBatch, refreshExpiryDays, utcHours } = config;
  if (![refreshDays, refreshBatch, refreshExpiryDays].every(n => Number.isSafeInteger(n) && n > 0) ||
      refreshDays >= refreshExpiryDays || refreshExpiryDays > 28 || !utcHours.length) throw Error("Invalid video refresh settings");
  const waiting = jobs.filter(job => !observed.has(job.id));
  const late = job => +now - (job.verified || job.since) >= refreshDays * day;
  const newest = (a, b) => (b.entry.date ?? "").localeCompare(a.entry.date ?? "") || a.id.localeCompare(b.id);
  // Most recent broadcasts first for a new pass, then rotate by the oldest
  // verification. New arrivals cannot displace work past the target age.
  const regular = waiting.filter(j => j.attempted === j.verified).sort((a, b) =>
    Number(late(b)) - Number(late(a)) || a.verified - b.verified || newest(a, b));
  const retries = waiting.filter(j => j.attempted > j.verified).sort((a, b) => a.attempted - b.attempted || newest(a, b));
  const normal = Math.max(refreshBatch, Math.ceil(jobs.length / (refreshDays * utcHours.length)));
  // Budget an additional page for catch-up and rotate individual failures
  // separately so one private video cannot stall the rest of the archive.
  const retryCount = Math.min(retries.length, Math.max(1, Math.floor(normal / 5)));
  const count = Math.max(normal - retryCount, Math.min(normal + videoLimit - retryCount, regular.filter(late).length));
  const selected = regular.slice(0, count);
  return [...selected, ...retries.slice(0, Math.max(retryCount, normal - selected.length))];
}

// Chapter times belong to one recording. A description can cover only part
// of a show or contain extra intros. Never align by row number or change credits.
export function refreshChapters(entry, item) {
  const tracks = entry.tracklist;
  if (!tracks?.length || !item.notes) return;
  let chapters;
  try {
    chapters = parseNotes(entry.show, item.notes);
  } catch {
    return; // No usable publisher list. This does not prevent a metadata refresh.
  }
  if (!chapters) return;
  const unique = rows => {
    const map = new Map();
    for (const row of rows) {
      if (TranceStats.isIdTrack(row)) continue;
      const key = TranceStats.trackKey(row);
      map.set(key, map.has(key) ? null : row);
    }
    return map;
  };
  const incoming = unique(chapters);
  const changes = new Map();
  for (const [key, track] of unique(tracks)) {
    const seconds = incoming.get(key)?.ytStartSeconds;
    if (track && seconds != null && seconds < item.durationSeconds &&
        seconds < (replay(entry).durationSeconds ?? Infinity)) changes.set(track, seconds);
  }
  // A partial list must not move a chapter past an unchanged neighbour.
  let last = -1;
  for (const track of tracks) {
    const time = changes.get(track) ?? track.ytStartSeconds;
    if (time == null || time >= item.durationSeconds) continue;
    if (time <= last) return;
    last = time;
  }
  for (const [track, seconds] of changes) track.ytStartSeconds = seconds;
}

function verify(job, raw, now) {
  const { entry, id } = job;
  if (!raw) return { reason: "missing" };
  if (job.minimal) {
    const state = videoAvailability(raw);
    if (state === "available") return { available: true };
    return { reason: state === "unavailable" ? "visibility" : "unavailable" };
  }
  if (raw.id !== id || raw.snippet?.channelId !== sources[entry.show].channel) return { reason: "identity" };
  let item;
  try {
    item = videoItem(entry.show, raw, now);
  } catch {
    // A malformed duration or status should not invalidate the other IDs.
    return { reason: "layout" };
  }
  if (raw.status?.privacyStatus !== "public") return { reason: "visibility" };
  if (!titleVerified(entry) && (typeof raw.snippet.title !== "string" || item?.title === "(title withheld)")) return { reason: "title" };
  if (!item) return { reason: "length" };
  if (!item.published) return { reason: "publication" };
  const number = numberOf(entry.show, item.title);
  if (!titleVerified(entry) && (excerpt.test(item.title) || number && entry.number && number !== entry.number)) return { reason: "conflict" };
  if (replay(entry)?.target === id) {
    if (!item.playable) return { reason: "unavailable" };
    refreshChapters(entry, item);
    for (const t of entry.tracklist ?? []) {
      if (t.ytStartSeconds >= item.durationSeconds) t.ytStartSeconds = null;
    }
  }
  return { item };
}

export async function refreshVideos(snapshot, client, report, observed) {
  const { now, config, previous } = report;
  const jobs = knownVideos(snapshot, previous, now, config);
  report.videoDisplay = [];
  if (!jobs.length && !previous.videoChecks?.length) return;
  const queue = plan(jobs, observed, now, config);
  const summary = report.run.refresh = { total: jobs.length, reused: jobs.filter(j => observed.get(j.id) !== undefined).length,
    batches: 0, requested: 0, verified: 0, rejected: 0, remaining: 0, overdue: 0, expired: 0, oldestDays: 0 };
  for (const [minimal, jobs] of Map.groupBy(queue, job => job.minimal)) {
    for (let i = 0; i < jobs.length; i += videoLimit) {
      const batch = jobs.slice(i, i + videoLimit).map(j => j.id);
      const result = await report.check("workflow", "youtube-refresh", null, async info => {
        const rows = await readVideos(client, batch, info, observed, true, minimal);
        info.accepted = rows.length;
        return rows;
      });
      summary.batches++;
      summary.requested += batch.length;
      if (!result) break;
    }
  }
  const active = new Set();
  for (const job of jobs) {
    const { id, ref, entry } = job;
    const issue = ["video-refresh", entry.show, "youtube-refresh", key(entry), ref].join("/");
    active.add(issue);
    const raw = observed.get(id);
    let display = job.minimal ? null : report.display?.get(id);
    if (raw !== undefined) {
      const { item, reason, available } = verify(job, raw, now);
      job.attempted = +now;
      if (available || item) {
        job.verified = +now;
        summary.verified++;
        if (item) {
          const { edition } = classify(entry.show, item) ?? {};
          if (item.playable && !replayVerified(entry)) checkRange(report, entry, "youtube", item.durationSeconds, ref, edition);
          display = { id, title: item.title,
            ...(item.playable && { durationSeconds: item.durationSeconds }),
            expires: +now + config.refreshExpiryDays * day };
        }
        report.resolve(issue);
      } else {
        if (["missing", "unavailable", "visibility", "identity", "conflict"].includes(reason)) display = null;
        summary.rejected++;
        if (report.issues.has(issue) && report.issues.get(issue).reason !== reason) report.resolve(issue);
        const count = (report.issues.get(issue)?.count ?? 0) + 1;
        report.issue("video-refresh", entry.show, "youtube-refresh", entry, { ref, reason },
          count >= config.failures);
      }
    }
    if (display && display.expires > +now && display.expires <= job.verified + config.refreshExpiryDays * day) {
      if (detailLocked(entry, "title")) delete display.title;
      if (detailLocked(entry, "youtube")) delete display.durationSeconds;
      if (display.title || display.durationSeconds) report.videoDisplay.push(display);
    }
    const age = (+now - (job.verified || job.since)) / day;
    if (!job.verified) summary.remaining++;
    if (age >= config.refreshDays) summary.overdue++;
    if (age >= config.refreshExpiryDays) summary.expired++;
    summary.oldestDays = Math.max(summary.oldestDays, Math.floor(age));
  }
  const refs = new Set(jobs.map(job => job.ref));
  // Leaving the window is not proof that an outstanding finding was fixed.
  const current = new Set(jobs.map(job => key(job.entry)));
  for (const issue of report.issues.values()) {
    if (!current.has(issue.episode)) continue;
    if (issue.code === "range" && issue.operation === "youtube" && !refs.has(issue.ref)) report.resolve(issue.key);
    if (issue.code === "video-refresh" && !active.has(issue.key)) report.resolve(issue.key);
  }
  if (summary.overdue) report.issue("refresh-delay", "workflow", "youtube-refresh", null,
    { overdue: summary.overdue, expired: summary.expired, oldestDays: summary.oldestDays }, !!summary.expired);
  else report.resolve("refresh-delay/workflow/youtube-refresh");
  if (!jobs.length || !queue.length && summary.verified === jobs.length) report.resolve("source/workflow/youtube-refresh");
  report.videoChecks = jobs.map(j => [j.ref, j.since, j.attempted, j.verified]);
  report.videoDigest = displayDigest(report.videoDisplay);
}
