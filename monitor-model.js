// Display calculations only. The writer owns all collection and review decisions.
const day = 86400000;
export function activity(run) {
  if (!run.checks) return { matches: null, replays: null, tracklists: null };
  const matches = new Set();
  let replays = 0, tracklists = 0;
  for (const check of run.checks) {
    if (check.outcome === "matched") matches.add(check.episode);
    if (check.operation.endsWith("-replay")) replays++;
    if (check.operation.endsWith("-primary")) tracklists++;
  }
  return { matches: matches.size, replays, tracklists };
}

// Only aggregate timestamps go to Pages. Each video has its own rolling deadline.
export function refreshWindow(checks) {
  if (!checks?.length) return;
  const success = checks.map(row => row[3]).filter(Boolean);
  return {
    firstDueBase: Math.min(...checks.map(([, since,, verified]) => verified || since)),
    oldest: success.length ? Math.min(...success) : null,
    newest: success.length ? Math.max(...success) : null,
    retrying: checks.filter(([, , tried, verified]) => tried > verified).length,
  };
}
export function nextSlot(schedule, now) {
  const midnight = Math.floor(now / day) * day;
  return schedule.utcHours.map(h => midnight + (h * 60 + schedule.minute) * 60000)
    .map(t => t <= now ? t + day : t).sort((a, b) => a - b)[0];
}

const categories = {
  range: "Limits", shift: "Limits", source: "Sources", "video-refresh": "Sources",
  "missing-source": "Missing", "missing-list": "Missing", "missing-evidence": "Missing", unconfirmed: "Missing",
  ambiguous: "Matching", protected: "Matching",
};
export function category(issue) {
  if (["source","video-refresh"].includes(issue.code) &&
      ["identity","conflict","fragment","duplicate","numbering"].includes(issue.reason)) return "Matching";
  return categories[issue.code] ?? "System";
}
