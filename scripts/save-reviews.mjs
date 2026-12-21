import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { updateSnapshot } from "./snapshot-files.mjs";
import { aggregateStats, episodeSources } from "./update-data.mjs";
import { applyReviews } from "./reviews.mjs";

export async function saveReviews(directory, batch, now = new Date()) {
  const review = new Map();
  return updateSnapshot(directory, { aggregateStats, episodeSources, review }, snapshot => {
    const changed = applyReviews(snapshot, batch, now, review);
    if (changed) {
      snapshot.shows.updatedAt = now.toISOString();
      snapshot.stats = aggregateStats(snapshot.episodes, snapshot.shows.updatedAt);
    }
    return { changed };
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    // Never substitute workflow input into shell code or copy it to logs.
    const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
    if (process.env.GITHUB_EVENT_NAME !== "workflow_dispatch" || process.env.GITHUB_REF !== "refs/heads/main" ||
        !event.sender?.id || event.sender.id !== event.repository.owner.id ||
        event.repository.full_name !== "lgprgr/trance-broadcast-tracker" ||
        process.env.GITHUB_TRIGGERING_ACTOR !== event.repository.owner.login) throw Error();
    const batch = JSON.parse(event.inputs.changes);
    await saveReviews("data", batch);
    console.log("Validated " + batch.changes.length + " choices. Publication still pending.");
  } catch {
    console.error("::error::Cannot save this batch. Refresh the monitor and check for changed sources, duplicate selections or invalid text. No changes published.");
    process.exitCode = 1;
  }
}
