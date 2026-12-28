import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { directories, validateReport } from "./monitor.mjs";
import { refreshWindow } from "../monitor-model.js";
import { settings } from "./config.mjs";
import { replay, stream, listed } from "../shows.js";
import { readChecks, replayReport, linkKey, completedCheck } from "./check-replays.mjs";
import { digest } from "./parsers.mjs";
import { detailLocked, availabilityOnly } from "./review.mjs";
import { applyVerification, minutesFor, trackRange } from "./ranges.mjs";
import { key } from "./occurrences.mjs";
import { readDisplay, displayDigest, displayFile } from "./video-display.mjs";
import { readEpisodes, splitEpisodes } from "./episode-files.mjs";

const directory = process.argv[2];
const file = join(directory, "shows.json");
const manifest = JSON.parse(readFileSync("data/shows.json", "utf8"));
const archive = readEpisodes("data");
const files = splitEpisodes(archive);
manifest.episodeDigests = {};
for (const show of manifest.shows) {
  const { id } = show;
  const name = TranceShows.episodeFile(id);
  show.years = TranceShows.recordedYears(files[name]);
  const json = JSON.stringify(files[name]);
  manifest.episodeDigests[id] = createHash("sha256").update(json).digest("hex");
  writeFileSync(join(directory, name), json + "\n");
}
const report = existsSync("data/monitoring.json") ?
  JSON.parse(readFileSync("data/monitoring.json", "utf8")) : { runs: [], issues: [] };
validateReport(report);
report.window = refreshWindow(report.videoChecks);
delete report.videoChecks;
const asOf = Math.max(Date.now(), Date.parse(report.lastSave) || 0);
const checks = readChecks("data");
const playback = replayReport(archive, checks, asOf);
const disabled = new Set(playback.unavailable);
const old = readDisplay("data", checks.videoDigest, asOf, "data/archive-display.json") ?? [];
const byId = new Map(archive.map(entry => [replay(entry)?.target, entry]));
const rows = new Map();
for (const entry of archive) if (stream(entry)) byId.set(stream(entry), entry);
const current = readDisplay("data", report.videoDigest, asOf) ?? [];
for (const row of [...old, ...current]) {
  const entry = byId.get(row.id);
  if (!entry || disabled.has(row.id) || availabilityOnly(entry)) continue;
  if (detailLocked(entry, "title")) delete row.title;
  if (detailLocked(entry, "youtube")) delete row.durationSeconds;
  if (row.chapters) {
    const positions = new Map(entry.tracklist.map((t,i) => [digest(JSON.stringify([i,t.artist,t.title])),i]));
    row.chapters = row.chapters.filter(([key]) => positions.has(key)).map(([key,s]) => [positions.get(key),s]);
  }
  if (row.title || row.durationSeconds || row.chapters?.length) rows.set(row.id, row);
}

const display = [...rows.values()];
delete report.videoDigest;
writeFileSync(displayFile(directory), JSON.stringify(display));
if (display.length) manifest.videoDigest = displayDigest(display);
if (report.lastSave) manifest.checkedAt = report.lastSave;
const entries = new Map(archive.map(e => [key(e), e]));
report.issues = report.issues.filter(i => !completedCheck(i, entries.get(i.episode), checks));
for (const issue of report.issues) {
  const entry = entries.get(issue.episode);
  applyVerification(issue, entry);
  if (entry) Object.assign(issue, { date: entry.date, number: entry.number });
  if (issue.code === "ambiguous" && issue.operation === "youtube" && /^[\w-]{11}$/.test(issue.ref))
    issue.videoId = issue.ref;
  if (entry && (issue.code === "video-refresh" || issue.operation === "youtube" && issue.code === "range")) {
    issue.videoId = [replay(entry)?.target, stream(entry)].find(id => id && digest(id) === issue.ref);
    if (issue.videoId && issue.code === "video-refresh" && ["missing", "visibility", "identity"].includes(issue.reason) &&
        !checks.checks[linkKey({ provider: "youtube", target: issue.videoId })]) disabled.add(issue.videoId);
  }
}
manifest.unavailableTargets = [...disabled].sort();
report.record = manifest.updatedAt;
report.limits = { historyDays: settings.historyDays, batch: settings.refreshBatch, refreshDays: settings.refreshDays,
  expiryDays: settings.refreshExpiryDays, tolerance: settings.toleranceMinutes, collectionDays: settings.collectionDays,
  failures: settings.failures, consecutive: settings.consecutive, misses: settings.misses, sampleSize: settings.sample };
report.version = settings.version;
report.series = TranceSchedule.calendarShows(manifest.shows, archive).map(({ id, category, color, occurrences = [] }) => {
  const open = occurrences.filter(e => e.status !== "CANCELLED");
  const saved = files[TranceShows.episodeFile(id)].filter(listed);
  const credits = saved.flatMap(e => e.tracklist).filter(t => !TranceStats.isAsotTheme(t));
  const summary = { id, category, color, savedTracklists: saved.length, savedCredits: credits.length,
    savedTimes: credits.filter(t => t.ytStartSeconds != null).length };
  if (category === "archive") return { ...summary, scheduled: 0, waiting: 0 };
  const future = open.filter(e => TranceSchedule.reference(e) > asOf).sort((a, b) =>
    TranceSchedule.reference(a) - TranceSchedule.reference(b));
  const first = future[0];
  const next = category === "podcast" ? first?.date : first?.announcedStart ?? first?.expectedStart;
  const [minTracks, maxTracks] = trackRange(id);
  return { ...summary, ...directories[id], minutes: minutesFor(id), minTracks, maxTracks,
    scheduleStart: future.find(e => !e.extra)?.expectedStart,
    scheduled: open.filter(e => TranceSchedule.reference(e) > Date.parse(report.lastSave)).length,
    next, status: first?.releasedAt ? "CONFIRMED" : first?.status,
    waiting: open.filter(e => TranceSchedule.reference(e) <= asOf).length };
});
validateReport(report);
if (report.runs.at(-1)?.config >= 9 && checks.cutoff !== report.lastSave)
  playback.issues.unshift({ episode: "workflow", reason: "no-result", checkedAt: report.lastSave });
report.playback = { start: playback.start, providers: playback.providers, issues: playback.issues };
writeFileSync(file, JSON.stringify(manifest) + "\n");
writeFileSync(join(directory, "monitoring.json"), JSON.stringify(report) + "\n");
