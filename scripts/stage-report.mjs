import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { directories, validateReport } from "./monitor.mjs";
import { settings } from "./config.mjs";
import { applyVerification, verification } from "./ranges.mjs";
import { key } from "./occurrences.mjs";
import { digest } from "./parsers.mjs";
import { readDisplay, displayDigest, displayFile } from "./video-display.mjs";

const directory = process.argv[2];
const file = join(directory, "shows.json");
const manifest = JSON.parse(readFileSync(file, "utf8"));
const report = existsSync("data/monitoring.json") ?
  JSON.parse(readFileSync("data/monitoring.json", "utf8")) : { runs: [], issues: [] };
validateReport(report);
delete report.videoChecks;
const asOf = Math.max(Date.now(), Date.parse(report.lastSave) || 0);
const display = readDisplay("data", report.videoDigest, asOf) ?? [];
delete report.videoDigest;
writeFileSync(displayFile(directory), JSON.stringify(display));
if (display.length) manifest.videoDigest = displayDigest(display);
if (report.lastSave && Date.parse(report.lastSave) > Date.parse(manifest.checkedAt)) manifest.checkedAt = report.lastSave;
const archive = JSON.parse(readFileSync(join(directory, "episodes.json"), "utf8"));
const entries = new Map([...archive, ...manifest.shows.flatMap(s => s.occurrences ?? [])].map(e => [key(e), e]));
for (const issue of report.issues) {
  const entry = entries.get(issue.episode);
  if (entry) Object.assign(issue, { date: entry.date, number: entry.number });
  if (entry && verification(issue)) {
    applyVerification(issue, entry);
    issue.flag = verification(issue);
  }
  if (entry && (issue.code === "video-refresh" || issue.operation === "youtube" && issue.code === "range")) {
    issue.videoId = [entry.broadcast?.videoId, entry.videoId].find(id => id && digest(id) === issue.ref);
    if (issue.videoId && issue.code === "video-refresh" && issue.level === "maintenance" &&
        ["missing", "visibility"].includes(issue.reason)) (manifest.unavailableVideos ??= []).push(issue.videoId);
  }
}
report.version = settings.version;
report.series = manifest.shows.map(({ id, category, occurrences = [] }) => {
  const open = occurrences.filter(e => e.status !== "CANCELLED" && !e.hidden);
  const latest = archive.filter(e => e.show === id && e.status !== "CANCELLED").map(e => e.date).sort().at(-1);
  const future = open.filter(e => TranceSchedule.reference(e) > asOf).sort((a, b) =>
    TranceSchedule.reference(a) - TranceSchedule.reference(b));
  const first = future[0];
  const next = category === "podcast" ? first?.date : first?.startsAt ?? first?.expectedStart;
  return { id, category, ...directories[id], latest, next, status: first?.releasedAt ? "CONFIRMED" : first?.status,
    waiting: open.filter(e => TranceSchedule.reference(e) <= asOf).length };
});
validateReport(report);
manifest.episodeDigest = createHash("sha256").update(JSON.stringify(archive)).digest("hex");
writeFileSync(file, JSON.stringify(manifest) + "\n");
writeFileSync(join(directory, "monitoring.json"), JSON.stringify(report) + "\n");
