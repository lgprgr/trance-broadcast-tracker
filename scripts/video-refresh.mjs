import { day, sources } from "./config.mjs";
import { digest, numberOf } from "./parsers.mjs";
import { checkRange } from "./ranges.mjs";
import { detailLocked } from "./review.mjs";
import { classify, excerpt, key } from "./occurrences.mjs";
import { readVideos, videoItem, videoLimit } from "./providers.mjs";
import { displayDigest } from "./video-display.mjs";

// One checkpoint per recording, independent of array order, schedule slots,
// and report retention. Only a successful verification advances verified.
function knownVideos(snapshot, previous, now) {
  const saved = new Map((previous.videoChecks ?? []).map(row => [row[0], row]));
  const jobs = new Map();
  for (const entry of snapshot.episodes) {
    if (entry.status === "CANCELLED" || !sources[entry.show]?.channel) continue;
    for (const id of [entry.broadcast?.videoId, entry.videoId]) {
      if (!id || jobs.has(id)) continue;
      const ref = digest(id);
      const [, since, attempted, verified] = saved.get(ref) ?? [ref, +now, 0, 0];
      jobs.set(id, { id, entry, ref, since, attempted, verified });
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

function verify(job, raw, now) {
  const { entry, id } = job;
  if (!raw) return { reason: "missing" };
  if (raw.id !== id || raw.snippet?.channelId !== sources[entry.show].channel) return { reason: "identity" };
  let item;
  try {
    item = videoItem(entry.show, raw, now);
  } catch {
    // A malformed duration or status should not invalidate the other IDs.
    return { reason: "layout" };
  }
  if (raw.status?.privacyStatus !== "public") return { reason: "visibility" };
  if (typeof raw.snippet.title !== "string" || item?.title === "(title withheld)") return { reason: "title" };
  if (!item) return { reason: "length" };
  if (!item.published) return { reason: "publication" };
  const number = numberOf(entry.show, item.title);
  if (excerpt.test(item.title) || number && entry.number && number !== entry.number) return { reason: "conflict" };
  if (entry.broadcast?.videoId === id) {
    if (!item.playable) return { reason: "unavailable" };
    const positions = entry.tracklist?.flatMap((t, i) => t.startSeconds >= item.durationSeconds ? [i + 1] : []);
    if (positions?.length) return { reason: "timestamp", positions };
  }
  return { item };
}

export async function refreshVideos(snapshot, client, report, observed) {
  const { now, config, previous } = report;
  const jobs = knownVideos(snapshot, previous, now);
  report.videoDisplay = [];
  if (!jobs.length && !previous.videoChecks?.length) return;
  const queue = plan(jobs, observed, now, config);
  const summary = report.run.refresh = { total: jobs.length, reused: jobs.filter(j => observed.get(j.id) !== undefined).length,
    batches: 0, requested: 0, verified: 0, rejected: 0, remaining: 0, overdue: 0, expired: 0, oldestDays: 0 };
  for (let i = 0; i < queue.length; i += videoLimit) {
    const batch = queue.slice(i, i + videoLimit).map(j => j.id);
    const result = await report.check("workflow", "youtube-refresh", null, async info => {
      const rows = await readVideos(client, batch, info, observed, true);
      info.accepted = rows.length;
      return rows;
    });
    summary.batches++;
    summary.requested += batch.length;
    if (!result) break;
  }
  const active = new Set();
  for (const job of jobs) {
    const { id, ref, entry } = job;
    const issue = ["video-refresh", entry.show, "youtube-refresh", key(entry), ref].join("/");
    active.add(issue);
    const raw = observed.get(id);
    let display = report.display?.get(id);
    if (raw !== undefined) {
      const { item, reason, positions } = verify(job, raw, now);
      job.attempted = +now;
      if (item) {
        job.verified = +now;
        summary.verified++;
        const { guest, edition } = classify(entry.show, item) ?? {};
        if (item.playable) checkRange(report, entry, "youtube", item.durationSeconds, ref, edition);
        display = { id, title: item.title, ...(guest && { guest }), ...(edition && { edition }),
          ...(item.playable && { durationSeconds: item.durationSeconds }),
          expires: +now + config.refreshExpiryDays * day };
        report.resolve(issue);
      } else {
        if (["missing", "unavailable", "visibility", "identity", "conflict"].includes(reason)) display = null;
        summary.rejected++;
        if (report.issues.has(issue) && report.issues.get(issue).reason !== reason) report.resolve(issue);
        const count = (report.issues.get(issue)?.count ?? 0) + 1;
        report.issue("video-refresh", entry.show, "youtube-refresh", entry, { ref, reason, ...(positions && { positions }) },
          count >= config.failures);
      }
    }
    if (display && !detailLocked(entry, "broadcast") && !detailLocked(entry, "title") && display.expires > +now &&
        display.expires <= job.verified + config.refreshExpiryDays * day) report.videoDisplay.push(display);
    const age = (+now - (job.verified || job.since)) / day;
    if (!job.verified) summary.remaining++;
    if (age >= config.refreshDays) summary.overdue++;
    if (age >= config.refreshExpiryDays) summary.expired++;
    summary.oldestDays = Math.max(summary.oldestDays, Math.floor(age));
  }
  const refs = new Set(jobs.map(job => job.ref));
  for (const issue of report.issues.values()) {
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
