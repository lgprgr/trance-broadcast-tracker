import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { validateReport } from "./monitor.mjs";
import { reviewModel } from "./reviews.mjs";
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
report.issues = reviewModel(report, [...archive, ...manifest.shows.flatMap(s => s.occurrences ?? [])]).issues;
validateReport(report);
manifest.episodeDigest = createHash("sha256").update(JSON.stringify(archive)).digest("hex");
writeFileSync(file, JSON.stringify(manifest) + "\n");
writeFileSync(join(directory, "monitoring.json"), JSON.stringify(report) + "\n");
