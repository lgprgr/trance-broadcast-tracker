import fs from "node:fs/promises";
import { join } from "node:path";
import { validateSnapshot } from "./snapshot.mjs";

// Publish the schedule (and its new version) last. A rename is atomic only
// for one file, so retain the entire starting set until promotion succeeds.
const files = ["episodes", "stats", "shows"];
const path = (directory, name) => join(directory, name + ".json");

export async function updateSnapshot(directory, checks, collect) {
  const work = join(directory, ".update-data");
  const recovery = `Check for another updater. If interrupted, verify the three files in ${directory} ` +
    `or recover the complete original set from ${work}/before, then move ${work} aside and retry.`;
  try {
    await fs.mkdir(work);
  } catch (error) {
    if (error.code === "EEXIST") throw new Error(recovery, { cause: error });
    throw error;
  }

  let keepBackup = false;
  try {
    const original = {}, snapshot = {};
    for (const name of files) {
      const file = path(directory, name);
      if (!(await fs.lstat(file)).isFile()) throw new Error("Expected a regular file at " + file);
      original[name] = await fs.readFile(file, "utf8");
      snapshot[name] = JSON.parse(original[name]);
    }
    validateSnapshot(snapshot, checks);
    const result = await collect(snapshot);
    const changed = result.changed ? files : ["shows"];
    const candidate = {};
    for (const name of files) {
      if (changed.includes(name)) {
        const staged = path(work, name);
        await fs.writeFile(staged, JSON.stringify(snapshot[name], null, 2) + "\n");
        candidate[name] = JSON.parse(await fs.readFile(staged, "utf8"));
      } else {
        candidate[name] = JSON.parse(original[name]);
      }
    }
    validateSnapshot(candidate, checks, result.changed ? JSON.parse(original.episodes) : undefined);

    // A check-only run needs just one atomic rename and no rollback set.
    const before = join(work, "before");
    if (result.changed) await fs.mkdir(before);
    for (const name of files) {
      const file = path(directory, name);
      if (await fs.readFile(file, "utf8") !== original[name]) throw new Error("Changed during collection: " + file);
      if (changed.includes(name)) await fs.access(file, fs.constants.W_OK);
      if (result.changed) await fs.writeFile(path(before, name), original[name]);
    }
    const promoted = [];
    try {
      for (const name of changed) {
        await fs.rename(path(work, name), path(directory, name));
        promoted.push(name);
      }
    } catch (error) {
      try {
        for (const name of promoted) {
          await fs.copyFile(path(before, name), path(work, name));
          await fs.rename(path(work, name), path(directory, name));
        }
      } catch (rollback) {
        keepBackup = true;
        throw new AggregateError([error, rollback], recovery);
      }
      throw error;
    }
    return result;
  } finally {
    if (!keepBackup) await fs.rm(work, { recursive: true, force: true });
  }
}
