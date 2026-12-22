// Optional preparation in the existing writer's disposable checkout. The public
// monitor can only generate a proposal. A GitHub writer must submit it on main.
import { pathToFileURL } from "node:url";
import { readFileSync, writeFileSync } from "node:fs";
import { key } from "./occurrences.mjs";
import { verification } from "./ranges.mjs";
import { canAcknowledge, evidence, missingFields, recordFields, recording, recordStamp } from "./decisions.mjs";
import { validateReport } from "./monitor.mjs";
import { validateSnapshot } from "./snapshot.mjs";
import { aggregateStats } from "./credits.mjs";

export function applyBatch(snapshot, text) {
  if (!text || text.length > 60000) throw Error("Invalid size");
  const batch = JSON.parse(text);
  if (!Array.isArray(batch) || !batch.length) throw Error("Empty batch");
  const entries = new Map(snapshot.episodes.map(e => [key(e), e]));
  const issues = snapshot.monitoring.issues;
  const seen = new Set();
  const changes = batch.map(row => {
    if (!Array.isArray(row) || !row.every(s => typeof s === "string")) throw Error("Invalid decision");
    const [action, id, field, stamp, value] = row;
    const target = JSON.stringify([id, field]);
    if (seen.has(target)) throw Error("Duplicate decision");
    seen.add(target);
    const entry = entries.get(id);
    if (action === "save") {
      const issue = issues.find(i => i.episode === id && evidence(i) === stamp);
      if (!entry || !issue || row.length !== 5 || !missingFields(entry, issue).includes(field) ||
          !value.trim() || value.length > 160 ||
          /[<>\\\p{Cc}\p{Cf}]|https?:|www\.|@|bearer|password|secret|api[_ -]?key|authorization|[a-z0-9_-]{32}/iu.test(value))
        throw Error("Invalid or stale recovery");
      return () => {
        entry[field] = value.trim();
        (entry.manual ??= []).push(field);
      };
    }
    if (row.length !== 4 || !["verify", "undo"].includes(action)) throw Error("Invalid action");
    const undo = action === "undo";
    if (field === "finding") {
      const issue = issues.find(i => i.key === id);
      if (!issue || !canAcknowledge(issue) || evidence(issue) !== stamp ||
          (issue.level === "verified") !== undo) throw Error("Stale finding");
      return () => { issue.level = undo ? "warning" : "verified"; };
    }
    if (!entry) throw Error("Unknown episode");
    const match = field.match(/^track\.([1-9]\d*)\.(\w+)$/);
    const index = match && Number(match[1]) - 1;
    const item = match ? entry.tracklist?.[index] : entry;
    const flag = match ? match[2] : field;
    if (!item || !!item.verified?.includes(flag) !== undo) throw Error("Stale state");
    if (field.includes(":")) {
      const issue = issues.find(i => i.episode === id && i.first === stamp && verification(i) === flag);
      if (!issue || issue.operation === "youtube" && !recording(entry, issue.ref)) throw Error("Stale deviation");
    } else {
      const fromEpisode = (issues.some(i => i.episode === id) || entry.manual || entry.verified) &&
        recordStamp(entry) === stamp;
      const fromReview = (item.manual || item.resolution || undo) && recordStamp(item) === stamp;
      if (!(fromEpisode || fromReview) || !recordFields(item, !!match).includes(flag))
        throw Error("Stale field");
    }
    return () => {
      if (!undo) (item.verified ??= []).push(flag);
      else {
        item.verified = item.verified.filter(v => v !== flag);
        if (!item.verified.length) delete item.verified;
      }
    };
  });
  for (const change of changes) change();
  return changes.length;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const files = ["episodes", "shows", "stats", "monitoring"];
    const snapshot = Object.fromEntries(files.map(name =>
      [name, JSON.parse(readFileSync("data/" + name + ".json", "utf8"))]));
    validateSnapshot(snapshot, { aggregateStats });
    validateReport(snapshot.monitoring);
    const count = applyBatch(snapshot, process.env.REVIEW_BATCH);
    validateReport(snapshot.monitoring);
    snapshot.shows.updatedAt = new Date().toISOString();
    snapshot.stats = aggregateStats(snapshot.episodes, snapshot.shows.updatedAt);
    validateSnapshot(snapshot, { aggregateStats });
    for (const name of ["episodes", "stats", "shows"])
      writeFileSync("data/" + name + ".json", JSON.stringify(snapshot[name], null, 2) + "\n");
    writeFileSync("data/monitoring.json", JSON.stringify(snapshot.monitoring) + "\n");
    console.log("Validated", count, "review decisions. Publication follows normal collection checks.");
  } catch {
    console.error("::error::Review batch is stale or invalid. Refresh Monitoring, check the selected entries and copy again. Nothing was published.");
    process.exitCode = 1;
  }
}
