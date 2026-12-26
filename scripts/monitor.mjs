import { day, iso, settings, sources, gdjbPlayer } from "./config.mjs";
import { canAcknowledge, evidence as signature } from "./decisions.mjs";
import { applyVerification } from "./ranges.mjs";
import { key } from "./occurrences.mjs";
import { digest } from "./parsers.mjs";
import { SourceError } from "./request.mjs";

const reasons = new Set(["api-key", "http", "empty", "oversize", "timeout", "offline", "rate-limit",
  "fragment", "credit", "duplicate", "numbering", "layout", "publisher", "xml", "xml-timeout", "media", "conflict",
  "unconfirmed", "manual", "identity", "parser", "timestamp"]);
export function publicTitle(value) {
  if (typeof value !== "string" || /https?:|www\.|[?=@<>\\]|token|cookie|secret|authorization|bearer|password|api[ _-]?key|[a-z0-9_-]{26}/i.test(value)) {
    return "(title withheld)";
  }
  return value.replace(/[^\p{L}\p{N} .,:+&()#–—'-]/gu, " ").trim().slice(0, 100).trimEnd() || "(title withheld)";
}
const runNumber = value => /^\d{1,18}$/.test(value) ? String(value) : "0";

// Browsable publisher pages for people. Collection still uses the configured feeds.
const podcastPages = {
  gdjb: "https://gdjb.podbean.com/",
  resonation: "https://radiopush.co/show/resonation-radio/",
  prismatic: "https://shows.acast.com/clublife-by-tiesto",
  ptr: "https://richve.podbean.com/",
  perfecto: "https://oakenfold.libsyn.com/",
  sunsets: "https://podcasts.apple.com/us/podcast/chicane-presents-sun-sets/id745185047",
};
export const directories = Object.fromEntries(Object.entries(sources).map(([id, s]) => {
  const videoLink = s.channel && "https://www.youtube.com/channel/" + s.channel;
  const feedLink = podcastPages[id];
  return [id, {
    officialLink: s.primary === "youtube" ? videoLink : s.index ?? feedLink,
    detailsLink: s.details === "youtube" ? videoLink : s.details === "gdjb" ? gdjbPlayer : feedLink,
    ...(videoLink && { videoLink }), ...(feedLink && { feedLink }), primaryType: s.primary,
  }];
}));

export function nextRun(time, config = settings) {
  const base = Math.floor(+time / day) * day;
  return [...config.utcHours, 24 + config.utcHours[0]].map(h => base + (h * 60 + config.minute) * 60000)
    .find(t => t > +time);
}

export class Monitor {
  constructor(previous, now, config = settings, env = process.env) {
    this.now = now;
    this.config = config;
    this.previous = previous;
    this.issues = new Map((previous.issues ?? []).map(issue => [issue.key, issue]));
    this.started = performance.now();
    this.seen = new Set();
    this.failed = new Set();
    this.videoTitles = new Map();
    this.run = {
      id: runNumber(env.GITHUB_RUN_ID), attempt: runNumber(env.GITHUB_RUN_ATTEMPT),
      trigger: ["schedule", "workflow_dispatch"].includes(env.GITHUB_EVENT_NAME) ? env.GITHUB_EVENT_NAME : "local",
      revision: /^[a-f0-9]{40}$/.test(env.REVISION) ? env.REVISION : "local",
      start: iso(now), config: config.version, steps: [], checks: [], changes: [], recovery: [],
      resolved: [], shows: 0, created: 0, updated: 0, replays: 0, tracks: 0, times: 0,
      deployment: "unverified", save: "proposed",
    };
    const last = previous.lastSave && Date.parse(previous.lastSave);
    if (last && nextRun(nextRun(last, config), config) <= +now) {
      this.gap = { from: iso(last), to: iso(now) };
      this.issue("gap", "workflow", "schedule", null, this.gap);
    } else this.resolve("gap/workflow/schedule");
  }
  async step(name, fn) {
    const start = performance.now();
    const row = { name, status: "failed" };
    this.run.steps.push(row);
    const failed = this.failed.size;
    try {
      const result = await fn();
      row.status = this.failed.size === failed ? "ok" : "partial";
      return result;
    } finally {
      row.ms = Math.round(performance.now() - start);
    }
  }
  issue(code, show, operation, entry, evidence = {}, maintenance = false) {
    const episode = entry ? key(entry) : "";
    const id = [code, show, operation, episode, evidence.ref].filter(Boolean).join("/");
    const old = this.issues.get(id);
    const count = (old?.count ?? 0) + (this.seen.has(id) ? 0 : 1);
    this.seen.add(id);
    const issue = { key: id, code, show, operation, episode, first: old?.first ?? this.run.start,
      last: this.run.start, count, level: maintenance || code === "source" && count >= this.config.failures
        ? "maintenance" : "warning", ...evidence };
    if (old?.level === "verified" && canAcknowledge(issue) && signature(issue) === signature(old)) issue.level = "verified";
    applyVerification(issue, entry);
    this.issues.set(id, issue);
  }
  resolve(id) {
    if (this.issues.delete(id)) this.run.resolved.push(id);
  }
  ambiguous(show, item, candidates, reason = "conflict") {
    this.issue("ambiguous", show, item.provider, null, { ...(item.provider !== "youtube" && { title: publicTitle(item.title) }),
      ref: item.provider === "youtube" && /^[\w-]{11}$/.test(item.external) ? item.external : digest(item.external),
      reason, candidates: candidates.map(key).slice(0, 4) });
  }
  matched(show, item, entry) {
    const ref = item.provider === "youtube" ? item.external : digest(item.external);
    this.resolve(["ambiguous", show, item.provider, ref].join("/"));
    this.event(show, item.provider, entry, "matched", { ref });
  }
  event(show, operation, entry, outcome, details = {}) {
    this.run.checks.push({ show, operation, ...(entry && { episode: key(entry) }), outcome, ...details });
  }
  async check(show, operation, entry, action, missingOK = false) {
    const id = ["source", show, operation, entry && key(entry)].filter(Boolean).join("/");
    const info = {};
    try {
      const result = await action(info);
      if (!this.failed.has(id)) this.resolve(id);
      if (operation.startsWith("youtube-")) this.resolve("source/workflow/youtube");
      this.event(show, operation, entry, result == null ? "pending" : "accepted", info);
      return result;
    } catch (error) {
      if (error instanceof SourceError && error.code === "deferred") {
        this.event(show, operation, entry, "skipped", { reason: "provider-paused" });
        return;
      }
      const failure = error instanceof SourceError && reasons.has(error.code) ? error : new SourceError("parser");
      const detail = { ...info, reason: failure.code, status: failure.status || info.status || 0,
        retries: failure.retries || info.retries || 0 };
      if (missingOK && failure.status === 404) {
        this.event(show, operation, entry, "pending", detail);
        if (!this.failed.has(id)) this.resolve(id);
      } else {
        this.failed.add(id);
        this.event(show, operation, entry, "rejected", detail);
        if (failure.code === "api-key") this.issue("source", "workflow", "youtube", null, detail);
        else this.issue("source", show, operation, entry, detail);
      }
    }
  }
  changes(before, after) {
    for (const entry of after) {
      const prior = before.get(key(entry));
      const fields = [...new Set([...Object.keys(prior ?? {}), ...Object.keys(entry)])]
        .filter(k => JSON.stringify(prior?.[k]) !== JSON.stringify(entry[k]));
      if (!fields.length) continue;
      this.run[prior ? "updated" : "created"]++;
      if (entry.broadcast?.videoId && entry.broadcast.videoId !== prior?.broadcast?.videoId) this.run.replays++;
      if (entry.podcast?.url && entry.podcast.url !== prior?.podcast?.url) this.run.replays++;
      if (fields.includes("tracklist")) this.run.tracks++;
      const times = e => e?.tracklist?.map(t => t.startSeconds ?? null) ?? [];
      if ([...times(prior), ...times(entry)].some(n => n !== null) &&
          JSON.stringify(times(prior)) !== JSON.stringify(times(entry))) this.run.times++;
      const allowed = ["title", "date", "number", "startsAt", "endsAt", "actualStart", "actualEnd",
        "streams", "releasedAt", "status", "hidden", "videoId", "broadcast", "podcast", "tracklist",
        "tracklistSource", "sources", "verified", "manual", "guest", "edition", "special", "evidence", "originalDate"];
      this.run.changes.push({ show: entry.show, episode: key(entry), action: prior ? "updated" : "created",
        fields: allowed.filter(k => fields.includes(k)), tracks: entry.tracklist?.length ?? 0,
        timed: times(entry).filter(n => n !== null).length });
    }
  }
  finish(save, stats = {}) {
    const { run, config } = this;
    const failed = save === "failed";
    if (failed) this.issue("unsafe", "workflow", "save", null, {}, true);
    else this.resolve("unsafe/workflow/save");
    run.save = save;
    run.ms = Math.round(performance.now() - this.started);
    run.finish = iso(+this.now + run.ms);
    run.requests = stats.requests ?? 0;
    run.retries = stats.retries ?? 0;
    const issues = [...this.issues.values()];
    run.errors = issues.filter(i => i.level === "maintenance").length;
    run.warnings = issues.filter(i => i.level === "warning").length;
    run.findings = issues.filter(i => this.seen.has(i.key));
    run.status = failed ? "failed" : run.errors ? "maintenance" : run.warnings ? "warning" : "healthy";
    const runs = (this.previous.runs ?? []).filter(r => Date.parse(r.start) > +this.now - day * config.historyDays);
    return { generated: run.finish, lastSave: failed ? this.previous.lastSave : run.start,
      schedule: { utcHours: config.utcHours, minute: config.minute }, next: iso(nextRun(this.now, config)),
      ...(this.videoChecks && !failed && { videoChecks: this.videoChecks }),
      ...(this.videoDigest && !failed && { videoDigest: this.videoDigest }),
      issues, runs: [...runs, run] };
  }
}


// Validate the full rolling file before reuse and again at the Pages boundary.
// Provider-controlled titles are the only free text. All other strings are
// public identifiers, enums or UTC calendar values.
const fields = new Set((
  "window firstDueBase oldest newest retrying batch refreshDays expiryDays historyDays scheduled savedCredits savedTimes savedTracklists " +
  "stamp record creditFields confirmed options missing original position checkedAt edits reviewed feedLink videoLink limits " +
  "minutes minTracks maxTracks tolerance collectionDays scheduleStart scheduleEnd sampleSize failures consecutive misses latestCount latestTimed " +
  "positions minimum maximum flag checked streak missed sample part proposed open category color series waiting latest primaryType officialLink detailsLink version " +
  "generated lastSave schedule next issues findings runs utcHours minute key code show operation episode first last count " +
  "level reason status retries accepted examined skipped rejected timed ref candidates title " +
  "number notesNumber videoId " +
  "refresh total requested reused verified remaining overdue expired batches oldestDays " +
  "expected observed from to restored id attempt trigger revision start config steps " +
  "checks changes recovery resolved shows created updated replays tracks times deployment save name ms outcome " +
  "action fields dates unresolved date due finish requests errors warnings"
).split(" "));
export function validateReport(report) {
  function valid(value, field) {
    if (field === "color") {
      if (!TranceShows.validColor(value)) throw Error("Invalid show color");
      return;
    }
    if (field === "videoId" && value !== undefined && !/^[\w-]{11}$/.test(value)) throw Error("Invalid recording");
    if (["officialLink", "detailsLink", "feedLink", "videoLink"].includes(field)) {
      if (!Object.values(directories).some(row => row[field] === value)) throw Error("Unknown public directory");
      return;
    }
    if (value == null || typeof value === "boolean" || Number.isFinite(value)) return;
    if (Array.isArray(value)) return value.forEach(v => valid(v, field));
    if (typeof value === "string") {
      if (field === "title" ? value === publicTitle(value) :
          /^[\w./:+-]{0,200}$/.test(value) && !/\/\/|token|password|secret|cookie|bearer|authorization/i.test(value)) return;
    } else if (typeof value === "object") {
      for (const [k, child] of Object.entries(value)) {
        if (!fields.has(k)) throw Error("Unexpected monitoring field");
        valid(child, k);
      }
      return;
    }
    throw Error("Invalid public monitoring value");
  }
  if (!Array.isArray(report.runs) || !Array.isArray(report.issues)) throw Error("Invalid history");
  const { videoChecks, videoDigest, ...history } = report;
  if (videoDigest !== undefined && (typeof videoDigest !== "string" || !/^[a-f0-9]{64}$/.test(videoDigest))) {
    throw Error("Invalid video display digest");
  }
  if (videoChecks !== undefined) {
    // Current scheduler state only. Never copy it into per-run history.
    if (!Array.isArray(videoChecks)) throw Error("Invalid video checks");
    const seen = new Set();
    for (const row of videoChecks) {
      if (!Array.isArray(row) || row.length !== 4) throw Error("Invalid video checkpoint");
      const [ref, since, attempted, verified] = row;
      if (typeof ref !== "string" || !/^[a-f0-9]{24}$/.test(ref) || seen.has(ref) ||
          ![since, attempted, verified].every(n => Number.isSafeInteger(n) && n >= 0 && n <= Date.parse(report.generated)) ||
          verified > attempted || attempted && attempted < since || verified && verified < since) {
        throw Error("Invalid video checkpoint");
      }
      seen.add(ref);
    }
  }
  valid(history);
}


// A failed checkout or push cannot publish its own report. Check the
// previous attempt on the next run, using only public Actions status fields.
export async function previousRuns(report, fetchImpl) {
  const { previous, run } = report;
  if (!previous.runs?.length || run.id === "0") return;
  const api = "https://api.github.com/repos/lgprgr/trance-broadcast-tracker/actions/";
  async function read(path) {
    const response = await fetchImpl(api + path, { signal: AbortSignal.timeout(8000), redirect: "error" });
    if (!response.ok) throw new SourceError("http", response.status);
    return response.json();
  }
  try {
    const { workflow_runs: attempts } = await read("workflows/update-data.yml/runs?branch=main&per_page=10");
    const saved = previous.runs.at(-1);
    for (const attempt of attempts) {
      const id = runNumber(attempt.id), n = runNumber(attempt.run_attempt);
      if (id === "0" || id === run.id && n === run.attempt || attempt.status !== "completed") continue;
      if (id === saved.id && n === saved.attempt) {
        const { jobs } = await read("runs/" + id + "/attempts/" + n + "/jobs");
        const verification = jobs.flatMap(j => j.steps ?? []).find(s => s.name === "Verify published files");
        const failed = jobs.some(j => /deploy/.test(j.name) && j.conclusion === "failure");
        saved.deployment = verification?.conclusion === "success" ? "verified" : failed ? "failed" : "unverified";
        if (failed) report.issue("deployment", "workflow", "pages", null, {}, true);
        else if (saved.deployment === "verified") report.resolve("deployment/workflow/pages");
        // A subsequent published report closes earlier missing-report alerts.
        // Keep the original incident and recovery recorded in the run history.
        for (const issue of previous.issues ?? []) {
          if (issue.code === "missing-report") report.resolve(issue.key);
        }
        break;
      }
      if (Date.parse(attempt.created_at) < Date.parse(saved.start)) break;
      const cancelled = attempt.conclusion === "cancelled";
      report.event("workflow", "missing-report", null, cancelled ? "cancelled" :
        attempt.conclusion === "failure" ? "failed" : "unverified", { id, attempt: n });
      report.issue("missing-report", "workflow", "actions", null,
        { ref: id + "-" + n, reason: cancelled ? "cancelled" : "unverified" }, !cancelled);
    }
  } catch {
    report.event("workflow", "actions", null, "unverified");
  }
}
