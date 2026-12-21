import { pathToFileURL } from "node:url";
import { appendFile } from "node:fs/promises";
import { mainUpdate } from "./main-update.mjs";

export { aggregateStats, earlyAsotDate, fetchASOTEpisode, parseABGTTracklist, parseTracklist, fsoeEpisode } from "./credits.mjs";
export { mainUpdate as updateData };

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let result;
  try {
    result = await mainUpdate();
  } catch {
    console.error("::error::Update failed before publication. Check snapshot validation and report generation.");
    process.exit(1);
  }
  const { summary, degraded } = result;
  const report = summary.map((line) => `- ${line}\n`).join("");
  console.log(report);
  if (process.env.GITHUB_STEP_SUMMARY) {
    await appendFile(process.env.GITHUB_STEP_SUMMARY, report);
  }
  if (process.env.GITHUB_OUTPUT) {
    await appendFile(process.env.GITHUB_OUTPUT, "degraded=" + degraded + "\n");
  }
  if (degraded) {
    console.warn("::warning::Collection needs attention. See the sanitized update summary.");
    if (!process.env.GITHUB_OUTPUT) process.exitCode = 1;
  }
}
