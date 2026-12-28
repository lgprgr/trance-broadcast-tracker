// Display calculations only. The writer owns all collection and review decisions.
const day = 86400000;
const changed = (run, ...fields) => run.changes?.filter(c => c.fields?.some(f => fields.includes(f))).length;
export function activity(run) {
  const checks = run.checks ?? [];
  const count = predicate => run.checks ? checks.filter(predicate).length : null;
  const tracks = checks.filter(c => c.operation.endsWith("-primary") && c.outcome === "accepted");
  const matched = checks.filter(c => c.outcome === "matched");
  return {
    shifts: count(c => c.operation === "schedule" && c.outcome === "warning"),
    schedules: count(c => c.operation === "schedule"),
    matches: run.checks ? new Set(matched.map(c => c.episode)).size : null,
    details: changed(run, "title", "date", "number", "announcedStart", "announcedEnd", "actualStart", "actualEnd",
      "releasedAt", "special", "status"),
    streams: count(c => c.operation === "streams"),
    streamChanges: changed(run, "streams"),
    replays: count(c => c.operation.endsWith("-replay")),
    tracklists: count(c => c.operation.endsWith("-primary")),
    timestamps: run.checks ? tracks.reduce((n, c) => n + (c.timed ?? 0), 0) : null,
  };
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

export function forecast(report, now) {
  const { schedule, limits, window } = report;
  const progress = report.runs.at(-1)?.refresh;
  if (!progress?.total || !window) return;
  const { remaining, total, overdue, expired } = progress;
  const target = window.firstDueBase + limits.refreshDays * day;
  const expiry = window.firstDueBase + limits.expiryDays * day;
  // Estimate routine archive progress, excluding repeated discovery checks and catch-up requests.
  const slots = schedule.utcHours.length;
  const batch = Math.max(limits.batch, Math.ceil(total / (limits.refreshDays * slots)));
  const retry = Math.min(window.retrying, Math.max(1, Math.floor(batch / 5)));
  const pace = Math.max(1, batch - retry);
  const runs = Math.ceil((remaining || total) / pace);
  let finish = nextSlot(schedule, now);
  for (let n = 1; n < runs; n++) finish = nextSlot(schedule, finish);
  const unanswered = Math.max(0, progress.requested + progress.reused - progress.verified - progress.rejected);
  const state = expired || now >= expiry ? "Expired" : overdue || now >= target ? "Overdue" :
    unanswered || (remaining ? finish > target : runs > limits.refreshDays * slots) ? "At risk" :
    window.retrying || progress.rejected ? "Retrying" : "On track";
  return { state, unanswered, target, expiry, batch, pace, runs, finish, days: runs / slots };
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

export function groupRun(run) {
  const shows = new Map();
  for (const type of ["findings", "changes", "checks"]) {
    for (const row of run[type] ?? []) {
      if (!shows.has(row.show)) shows.set(row.show, { show: row.show, findings: [], changes: [], checks: [] });
      shows.get(row.show)[type].push(row);
    }
  }
  return [...shows.values()];
}
