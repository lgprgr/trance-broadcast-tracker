import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { publicTitle } from "./monitor.mjs";
import { day, settings } from "./config.mjs";

// Keep the rolling file separate from the four versioned JSON files. The
// writer and Pages both accept only the file paired with the saved report.
export const displayFile = directory => join(directory, "video-display.json");
export const displayDigest = rows => createHash("sha256").update(JSON.stringify(rows)).digest("hex");

export function readDisplay(directory, expected, now) {
  if (!expected) return [];
  try {
    const rows = JSON.parse(readFileSync(displayFile(directory), "utf8"));
    if (!Array.isArray(rows) || displayDigest(rows) !== expected) return;
    const seen = new Set();
    for (const row of rows) {
      const { id, title, durationSeconds, expires } = row;
      // Accept the previous writer's digest-matched display file during rollover.
      // Discard its two redundant text fragments before serving or saving it.
      for (const field of ["guest", "edition"]) {
        if (!(field in row)) continue;
        if (typeof row[field] !== "string" || !title?.includes(row[field])) return;
        delete row[field];
      }
      if (Object.keys(row).some(k => !["id", "title", "durationSeconds", "expires"].includes(k)) ||
          typeof id !== "string" || !/^[\w-]{11}$/.test(id) || seen.has(id) ||
          !title || title !== publicTitle(title) || !Number.isSafeInteger(expires) ||
          expires > +now + settings.refreshExpiryDays * day ||
          durationSeconds !== undefined && (!Number.isSafeInteger(durationSeconds) || durationSeconds <= 0)) return;
      seen.add(id);
    }
    return rows.filter(row => row.expires > +now);
  } catch {
    // A missing, expired or malformed artifact must never block the archive.
    return;
  }
}
