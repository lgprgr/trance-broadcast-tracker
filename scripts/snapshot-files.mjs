import fs from "node:fs/promises";
import { join } from "node:path";
import { validateReport } from "./monitor.mjs";
import { validateSnapshot } from "./snapshot.mjs";

// Publish the schedule (and its new version) last. A rename is atomic only
// for one file, so retain the entire starting set until promotion succeeds.
const core = ["episodes", "stats", "shows"];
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
    const files = [...core];
    for (const name of files) {
      const file = path(directory, name);
      if (!(await fs.lstat(file)).isFile()) throw new Error("Expected a regular file at " + file);
      original[name] = await fs.readFile(file, "utf8");
      snapshot[name] = JSON.parse(original[name]);
    }
    const monitorPath = path(directory, "monitoring");
    const readReport = () => fs.readFile(monitorPath, "utf8").catch(error => {
      if (error.code !== "ENOENT") throw error;
    });
    original.monitoring = await readReport();
    if (original.monitoring) {
      snapshot.monitoring = JSON.parse(original.monitoring);
      validateReport(snapshot.monitoring);
    }
    // A missing queue slot can be reconstructed from the saved boundary.
    validateSnapshot(snapshot, { ...checks, repairSchedule: true });
    const result = await collect(snapshot);
    const changed = result.changed ? core.filter(name =>
      JSON.stringify(snapshot[name]) !== JSON.stringify(JSON.parse(original[name]))) : [];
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
    const validate = () => validateSnapshot(candidate, checks, JSON.parse(original.episodes));
    if (checks.review) validate();
    else await result.report.step("validate", validate);
    // The report is promoted last. A saved result is public only if the
    // complete commit actually reaches main. Push and Pages are tracked in CI.
    const report = checks.review ? snapshot.monitoring :
      result.report.finish(result.changed ? "saved" : "no-change", result.stats);
    validateReport(report);
    await fs.writeFile(path(work, "monitoring"), JSON.stringify(report) + "\n");
    // The optional, unversioned file is promoted under the same writer lock.
    // The previous report's digest rejects a mismatched file on recovery.
    const display = path(directory, "video-display");
    const oldDisplay = await fs.lstat(display).catch(error => {
      if (error.code !== "ENOENT") throw error;
    });
    if (oldDisplay && !oldDisplay.isFile()) throw Error("Unexpected display file");
    const stagedDisplay = path(work, "video-display");
    if (!checks.review) await fs.writeFile(stagedDisplay, JSON.stringify(result.report.videoDisplay ?? []));
    files.push("monitoring");
    changed.push("monitoring");

    // A check-only run needs no backup of the core archive.
    const before = join(work, "before");
    if (result.changed) await fs.mkdir(before);
    for (const name of files) {
      const file = path(directory, name);
      if (name === "monitoring" && !original[name]) {
        if (await readReport() != null) throw new Error("Monitoring changed during update");
        continue;
      }
      if (await fs.readFile(file, "utf8") !== original[name]) throw new Error("Changed during collection: " + file);
      if (changed.includes(name)) await fs.access(file, fs.constants.W_OK);
      if (result.changed) await fs.writeFile(path(before, name), original[name]);
    }
    const promoted = [];
    let replaced = false;
    try {
      for (const name of changed) {
        if (name === "monitoring" && !checks.review) {
          if (oldDisplay) await fs.copyFile(display, join(work, "previous-display"));
          await fs.rename(stagedDisplay, display);
          replaced = true;
        }
        await fs.rename(path(work, name), path(directory, name));
        promoted.push(name);
      }
    } catch (error) {
      try {
        for (const name of promoted) {
          await fs.copyFile(path(before, name), path(work, name));
          await fs.rename(path(work, name), path(directory, name));
        }
        if (replaced && oldDisplay) await fs.rename(join(work, "previous-display"), display);
        else if (replaced) await fs.unlink(display);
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
