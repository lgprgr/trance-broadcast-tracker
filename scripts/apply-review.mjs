// Optional preparation in the existing writer's disposable checkout. The public
// monitor can only generate a proposal. A GitHub writer must submit it on main.
import { pathToFileURL } from "node:url";
import { readFileSync, writeFileSync } from "node:fs";
import { key } from "./occurrences.mjs";
import { verification } from "./ranges.mjs";
import { digest } from "./parsers.mjs";
import { validateSnapshot } from "./snapshot.mjs";
import { aggregateStats } from "./credits.mjs";

export function applyBatch(snapshot, text) {
  if (!text || text.length > 60000) throw Error("Invalid size");
  const batch = JSON.parse(text);
  if (!Array.isArray(batch) || !batch.length) throw Error("Empty batch");
  const entries = new Map([...snapshot.episodes, ...snapshot.shows.shows.flatMap(s => s.occurrences ?? [])]
    .map(e => [key(e), e]));
  const seen = new Set();
  const changes = batch.map(row => {
    if (!Array.isArray(row) || row.length !== 4) throw Error("Invalid decision");
    const [action, episode, flag, first] = row;
    const entry = entries.get(episode);
    const id = episode + "/" + flag;
    const issue = snapshot.monitoring.issues.find(i => i.episode === episode && i.first === first &&
      i.code === "range" && verification(i) === flag);
    if (!entry || !issue || seen.has(id) || !["verify", "undo"].includes(action) ||
        !!entry.verified?.includes(flag) !== (action === "undo")) throw Error("Stale decision");
    if (issue.operation === "youtube" &&
        ![entry.videoId, entry.broadcast?.videoId].some(v => v && digest(v) === issue.ref)) throw Error("Replaced recording");
    seen.add(id);
    return () => {
      if (action === "verify") (entry.verified ??= []).push(flag);
      else {
        entry.verified = entry.verified.filter(v => v !== flag);
        if (!entry.verified.length) delete entry.verified;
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
    const count = applyBatch(snapshot, process.env.REVIEW_BATCH);
    snapshot.shows.updatedAt = new Date().toISOString();
    snapshot.stats = aggregateStats(snapshot.episodes, snapshot.shows.updatedAt);
    validateSnapshot(snapshot, { aggregateStats });
    for (const name of ["episodes", "stats", "shows"])
      writeFileSync("data/" + name + ".json", JSON.stringify(snapshot[name], null, 2) + "\n");
    console.log("Validated", count, "review decisions. Publication follows normal collection checks.");
  } catch {
    console.error("::error::Review batch is stale or invalid. Refresh Monitoring, check the selected entries and copy again. Nothing was published.");
    process.exitCode = 1;
  }
}
