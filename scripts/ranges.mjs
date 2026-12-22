import { digest } from "./parsers.mjs";
import { key } from "./occurrences.mjs";

export function minutesFor(show) {
  const def = TranceShows.shows[show];
  return def.podcast ? def.durationMinutes : def.slot.durationMinutes ?? 120;
}

export const trackRange = show => minutesFor(show) === 60 ? [8, 30] : [15, 60];

// Special editions may run long. A long file or list alone proves nothing.
export function extended(entry, tolerance, edition) {
  const scheduled = Date.parse(entry.endsAt) - Date.parse(entry.startsAt);
  return !!(entry.special || entry.extra || edition ||
    scheduled > (minutesFor(entry.show) + tolerance) * 60000);
}

// Store only direction and recording identity for YouTube. The actual
// duration belongs to the expiring display file. A replacement gets a new key.
export function checkRange(report, entry, operation, value, ref, edition) {
  const minutes = minutesFor(entry.show);
  const tolerance = report.config.toleranceMinutes;
  const list = operation === "tracks";
  const [minimum, maximum] = list ? trackRange(entry.show) :
    [minutes - tolerance, minutes + tolerance];
  const amount = list ? value : value / 60;
  const reason = amount < minimum ? (list ? "few" : "short") :
    amount > maximum && !extended(entry, tolerance, edition) ? (list ? "many" : "long") : null;
  const prefix = ["range", entry.show, operation, key(entry)].join("/") + "/";
  for (const issue of report.issues.values()) {
    if (issue.key.startsWith(prefix) && (operation !== "youtube" || issue.ref === ref) &&
        (issue.reason !== reason || issue.ref !== ref)) report.resolve(issue.key);
  }
  if (reason) report.issue("range", entry.show, operation, entry, {
    reason, ref, minimum, maximum, ...(list ? { tracks: value } : operation === "rss" && { observed: Math.round(amount) }),
  });
}

export function checkCount(entry, tracks, url, report) {
  const count = tracks.filter(t => !TranceStats.isAsotTheme(t)).length;
  checkRange(report, entry, "tracks", count, digest(url + "/" + count));
}

export function verification(issue) {
  if (issue.code === "range") return issue.operation + "-" + issue.reason + ":" + issue.ref;
}

// Derive current status from the owner record, even between scheduled checks.
export function applyVerification(issue, entry) {
  const flag = verification(issue);
  if (flag) issue.level = entry?.verified?.includes(flag) ? "verified" : "warning";
}
