import fs from "node:fs/promises";
import { join } from "node:path";
import { validateReport } from "./monitor.mjs";
import { validateSnapshot } from "./snapshot.mjs";
import { changedFiles, checkEpisodeFiles, parseEpisodes, readEpisodeFiles } from "./episode-files.mjs";

// Publish the schedule (and its new version) last. A rename is atomic only
// for one file, so retain the entire starting set until promotion succeeds.
const decode = files => ({ shows: JSON.parse(files["shows.json"]), episodes: parseEpisodes(files) });

export async function updateSnapshot(directory, collect) {
  const work = join(directory, ".update-data");
  const recovery = `Check for another updater. If interrupted, verify the archive and schedule in ${directory} ` +
    `or recover the complete original set from ${work}/before, then move ${work} aside and retry.`;
  try {
    await fs.mkdir(work);
  } catch (error) {
    if (error.code === "EEXIST") throw new Error(recovery, { cause: error });
    throw error;
  }

  let keepBackup = false;
  try {
    const original = readEpisodeFiles(directory);
    const schedule = join(directory, "shows.json");
    if (!(await fs.lstat(schedule)).isFile()) throw Error("Expected a regular schedule file");
    original["shows.json"] = await fs.readFile(schedule, "utf8");
    const snapshot = decode(original);
    const monitorPath = join(directory, "monitoring.json");
    const readReport = () => fs.readFile(monitorPath, "utf8").catch(error => {
      if (error.code !== "ENOENT") throw error;
    });
    original["monitoring.json"] = await readReport();
    if (original["monitoring.json"]) {
      snapshot.monitoring = JSON.parse(original["monitoring.json"]);
      validateReport(snapshot.monitoring);
    }
    // A missing queue slot can be reconstructed within the current window.
    validateSnapshot(snapshot, { repairSchedule: true });
    const result = await collect(snapshot);
    const changed = [];
    const candidate = { ...original };
    if (result.changed) {
      for (const [name, text] of changedFiles(snapshot, original)) {
        changed.push(name);
        const staged = join(work, name);
        await fs.writeFile(staged, text);
        candidate[name] = await fs.readFile(staged, "utf8");
      }
    }
    await result.report.step("validate", () => {
      validateSnapshot(decode(candidate), { previous: parseEpisodes(original), scheduleAt: result.report.run.start, config: result.report.config });
    });
    // The report is promoted last. A saved result is public only if the
    // complete commit actually reaches main. Push and Pages are tracked in CI.
    const report = result.report.finish(result.changed ? "saved" : "no-change", result.stats);
    validateReport(report);
    await fs.writeFile(join(work, "monitoring.json"), JSON.stringify(report) + "\n");
    // The optional, unversioned file is promoted under the same writer lock.
    // The previous report's digest rejects a mismatched file on recovery.
    const display = join(directory, "video-display.json");
    const oldDisplay = await fs.lstat(display).catch(error => {
      if (error.code !== "ENOENT") throw error;
    });
    if (oldDisplay && !oldDisplay.isFile()) throw Error("Unexpected display file");
    const stagedDisplay = join(work, "video-display.json");
    await fs.writeFile(stagedDisplay, JSON.stringify(result.report.videoDisplay ?? []));
    changed.push("monitoring.json");

    // A check-only run needs no backup of the core archive.
    const before = join(work, "before");
    checkEpisodeFiles(directory);
    if (result.changed) await fs.mkdir(before);
    for (const name of Object.keys(original)) {
      const file = join(directory, name);
      if (name === "monitoring.json" && !original[name]) {
        if (await readReport() != null) throw new Error("Monitoring changed during update");
        continue;
      }
      if (await fs.readFile(file, "utf8") !== original[name]) throw new Error("Changed during collection: " + file);
      if (changed.includes(name)) await fs.access(file, fs.constants.W_OK);
      if (result.changed) await fs.writeFile(join(before, name), original[name]);
    }
    const promoted = [];
    let replaced = false;
    try {
      for (const name of changed) {
        if (name === "monitoring.json") {
          if (oldDisplay) await fs.copyFile(display, join(work, "previous-display"));
          await fs.rename(stagedDisplay, display);
          replaced = true;
        }
        await fs.rename(join(work, name), join(directory, name));
        promoted.push(name);
      }
    } catch (error) {
      try {
        for (const name of promoted) {
          await fs.copyFile(join(before, name), join(work, name));
          await fs.rename(join(work, name), join(directory, name));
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
