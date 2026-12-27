import fs from "node:fs/promises";
import { settings, sources, windows, iso, day } from "./config.mjs";
import { key, prepare, matchItems, streams, scheduleCheck } from "./occurrences.mjs";
import { preserveTracks, detailLocked, assisted } from "./review.mjs";
import { applyVerification, checkCount } from "./ranges.mjs";
import { checkedList } from "./parsers.mjs";
import { isDeepStrictEqual } from "node:util";
import { Monitor, previousRuns, validateReport } from "./monitor.mjs";
import { requests } from "./request.mjs";
import { refreshVideos } from "./video-refresh.mjs";
import { readDisplay } from "./video-display.mjs";
import { youtube, gdjb, podcast, replay, articles, primary } from "./providers.mjs";
import { updateSnapshot } from "./snapshot-files.mjs";

// Keep the publisher order. A reviewed credit may survive at its own position.
const publishedFields = ({ manual, verified, resolution, ytStartSeconds, ...fields }) => fields;
export function saveTracklist(entry, { url, tracks }, report) {
  const existing = entry.tracklist;
  checkCount(entry, tracks, url, report);
  const candidate = preserveTracks(entry, tracks);
  const partial = existing && tracks.length < existing.length;
  let unsafe = !candidate || existing && !entry.tracklistSource;
  if (!unsafe && candidate !== tracks) {
    try {
      checkedList(candidate);
      if (candidate.some(t => t.ytStartSeconds >= entry.replays?.youtube?.durationSeconds)) unsafe = true;
    } catch {
      unsafe = true;
    }
  }
  const positions = [], adapted = [];
  if (!unsafe) candidate.forEach((row, i) => {
    const proposed = publishedFields(tracks[i]), saved = publishedFields(row);
    const fields = [...new Set([...Object.keys(saved), ...Object.keys(proposed)])]
      .filter(f => !isDeepStrictEqual(saved[f], proposed[f]));
    if (!fields.length) return;
    const manual = fields.every(f => assisted(row, f) ||
      entry.manual?.includes("tracklist"));
    (manual ? adapted : positions).push(i + 1);
  });
  if (adapted.length) report.event(entry.show, "tracklist", entry, "adapted", { positions: adapted });
  if (partial || unsafe || positions.length) {
    report.issue("protected", entry.show, "tracklist", entry, {
      reason: partial ? "fragment" : "manual", ...(positions.length && { positions }),
      tracks: existing?.length ?? 0, proposed: tracks.length,
    });
  } else report.resolve("protected/" + entry.show + "/tracklist/" + key(entry));
  if (unsafe || partial || entry.tracklistSource === url && isDeepStrictEqual(existing, candidate)) return;
  entry.tracklist = candidate;
  entry.tracklistSource = url;
  if (entry.additionalSources?.includes(url)) {
    entry.additionalSources = entry.additionalSources.filter(u => u !== url);
    if (!entry.additionalSources.length) delete entry.additionalSources;
  }
}

function deadlines(entry, report, now, config) {
  const { show } = entry;
  const { due, open, age } = windows(entry, now, config);
  const expired = due && !open;
  const podcast = TranceShows.shows[show].podcast;
  const confirmed = podcast ? entry.releasedAt : entry.actualStart || entry.announcedStart ||
    (show === "gdjb" && entry.guid);
  const supported = confirmed || entry.guid || entry.streams?.youtube || entry.tracklist || entry.replays;
  if (!detailLocked(entry, "hidden")) {
    if (expired && !supported && !entry.extra) entry.hidden = true;
    else delete entry.hidden;
  }
  if (entry.status === "CANCELLED" || expired) {
    for (const issue of report.issues.values()) {
      if (issue.episode === key(entry) && (issue.code === "source" || entry.status === "CANCELLED")) report.resolve(issue.key);
    }
  }
  if (!entry.status) return;
  function finding(code, needed) {
    const id = [code, show, "deadline", key(entry)].join("/");
    if (!needed) report.resolve(id);
    else if (!report.issues.has(id)) report.issue(code, show, "deadline", entry);
  }
  // Allow a day for late releases. An unconfirmed slot is one issue,
  // even if there is no tracklist either.
  finding("unconfirmed", open && age >= 1 && !confirmed && !entry.extra);
  finding("missing-evidence", expired && !supported);
  finding("missing-list", expired && !!supported && !entry.tracklist);
}

function context(show, archive, now, report, config) {
  const { id } = show;
  const result = prepare(show, archive, now, config);
  if (result.uncertain) {
    report.issue("rule", id, "schedule", null, {}, true);
    return;
  }
  report.resolve("rule/" + id + "/schedule");
  const entries = archive.filter(e => e.show === id && (e.status ||
    +now - Date.parse(e.date) < (config.collectionDays + 2) * day));
  const restored = result.added.filter(e => windows(e, now, config).due);
  if (report.gap || restored.length) {
    const dates = restored.map(e => ({ date: e.date, ...windows(e, now, config) }));
    report.run.recovery.push({ show: id, ...report.gap, restored: dates.length,
      dates: dates.map(({ age, ...date }) => date), expired: dates.filter(d => !d.open).length });
    if (dates.some(d => !d.open)) report.issue("gap", id, "recovery", null,
      { from: restored[0].date, to: restored.at(-1).date, restored: restored.length });
  }
  return { show, entries, archive, matches: new Map() };
}

function attach(ctx, items, now, report, config) {
  const size = ctx.entries.length;
  const plans = matchItems(ctx.show, ctx.entries, items, now, report, config);
  ctx.archive.push(...ctx.entries.slice(size)); // Off-slot extras discovered by this provider.
  for (const { entry, item } of plans) {
    if (!ctx.matches.has(entry)) ctx.matches.set(entry, []);
    ctx.matches.get(entry).push(item);
  }
}

export async function collect(snapshot, client, report, now, config = settings) {
  const { shows, episodes } = snapshot;
  const original = JSON.stringify(shows.shows);
  for (const issue of report.issues.values()) {
    if (issue.code === "range") applyVerification(issue, episodes.find(e => key(e) === issue.episode));
  }
  const before = new Map(episodes
    .map(e => [key(e), structuredClone(e)]));
  let contexts, videos;
  const observed = new Map();
  await report.step("schedule", async () => {
    // Only initial activation may create rows. Managed snapshots already have
    // the full roster and closed shows never enter provider or schedule work.
    if (!shows.shows.some(s => s.firstSlot)) {
      const roster = JSON.parse(await fs.readFile(new URL("../data/shows.json", import.meta.url), "utf8"));
      for (const registration of roster.shows) {
        const { id, name, host, category, color } = registration;
        const row = shows.shows.find(s => s.id === id);
        if (row) row.color = color;
        else if (category === "archive") shows.shows.push(registration);
        else shows.shows.push({ id, name, host, color });
      }
    }
    contexts = shows.shows.filter(show => sources[show.id])
      .map(show => context(show, episodes, now, report, config)).filter(Boolean);
    report.run.shows = contexts.length;
  });
  await report.step("details", async () => {
    videos = await youtube(client, contexts, report, now, config, observed);
    for (const ctx of contexts) {
      const { id } = ctx.show;
      if (sources[id].details === "gdjb") {
        const events = await gdjb(client, report);
        ctx.playerAvailable = !!events;
        if (events) attach(ctx, events, now, report, config);
      }
      if (sources[id].details === "youtube") attach(ctx, videos.get(id), now, report, config);
      if (sources[id].feed) attach(ctx, await podcast(client, id, report), now, report, config);
      if (sources[id].details === "rss" && videos.has(id)) attach(ctx, videos.get(id), now, report, config);
    }
  });
  await report.step("streams", () => {
    for (const { show, entries, playerAvailable } of contexts) {
      streams(show, entries, now, playerAvailable);
      for (const entry of entries) {
        if (!entry.status || entry.tracklist) continue;
        if (entry.status === "CANCELLED" || TranceSchedule.reference(entry) <= +now || !sources[show.id].streams.length) continue;
        report.event(show.id, "streams", entry, entry.streams ? "accepted" : "pending");
      }
    }
  });
  await report.step("replays", async () => {
    for (const ctx of contexts) {
      const { show: { id }, entries, matches } = ctx;
      for (const e of entries) {
        if (!windows(e, now, config).open) continue;
        for (const provider of sources[id].replays) {
          const item = matches.get(e)?.find(x => x.provider === provider);
          if (item && (!item.published || Date.parse(item.published) <= +now)) await replay(client, e, item, report);
          else report.event(id, provider + "-replay", e, "pending");
        }
      }
    }
  });
  await report.step("tracklists", async () => {
    for (const { show, entries, matches, playerAvailable } of contexts) {
      const { id } = show;
      const links = sources[id].index ? await articles(client, id, report) : null;
      for (const e of entries) {
        if (windows(e, now, config).open && e.status) {
          const list = await primary(client, e, matches.get(e) ?? [], links, report);
          if (list) saveTracklist(e, list, report);
        }
        deadlines(e, report, now, config);
      }
      const check = scheduleCheck(id, entries, now, config);
      report.event(id, "schedule", null, check.part ? "warning" : "accepted", check);
      if (check.part) report.issue("shift", id, "schedule", null, check);
      else report.resolve("shift/" + id + "/schedule");
      const added = prepare(show, episodes, now, config).added;
      entries.push(...added);
      streams(show, added, now, playerAvailable);
      for (const r of report.run.recovery.filter(r => r.show === id)) {
        r.unresolved = entries.filter(e => windows(e, now, config).due && !e.tracklist).length;
      }
    }
  });
  // API titles may be used for matching, but never replace an independent
  // episode name in the permanent snapshot.
  for (const [entry, title] of report.videoTitles) {
    if (title && title !== entry.show.toUpperCase() + " " + (entry.originalDate ?? entry.date)) entry.title = title;
    else entry.title = TranceShows.defaultTitle(entry);
  }
  report.videoTitles.clear();
  for (const entry of episodes) {
    if (entry.status && entry.tracklist && !entry.title && !detailLocked(entry, "title"))
      entry.title = TranceShows.defaultTitle(entry);
  }
  await report.step("youtube-refresh", () => refreshVideos(snapshot, client, report, observed));
  report.changes(before, episodes);
  const changed = original !== JSON.stringify(shows.shows) || report.run.changes.length > 0;
  if (changed) shows.updatedAt = iso(now);
  return { changed };
}

export async function mainUpdate({ directory = "./data", now = new Date(), fetchImpl = fetch, apiKey,
    config = settings, pause, env = process.env } = {}) {
  const client = requests(fetchImpl, apiKey, pause);
  let report = new Monitor({}, now, config, env);
  try {
    const result = await updateSnapshot(directory, async snapshot => {
      report = new Monitor(snapshot.monitoring ?? {}, now, config, env);
      const display = readDisplay(directory, snapshot.monitoring?.videoDigest, now);
      if (!display) report.issue("display", "workflow", "youtube-refresh");
      else report.resolve("display/workflow/youtube-refresh");
      report.display = new Map((display ?? []).map(row => [row.id, row]));
      if (env.GITHUB_ACTIONS === "true" && env.GITHUB_REPOSITORY === "lgprgr/trance-broadcast-tracker") {
        await report.step("previous-run", () => previousRuns(report, fetchImpl));
      }
      const result = await collect(snapshot, client, report, now, config);
      return { ...result, report, stats: client.stats };
    });
    const { run, issues } = result.report;
    const degraded = run.errors > 0 || run.shows === 0 || issues.has("source/workflow/youtube") ||
      run.checks.some(c => c.outcome === "rejected") && !run.checks.some(c => c.outcome !== "rejected" && c.status === 200);
    return { changed: result.changed, degraded, run, issues: [...issues.values()],
      summary: [run.status + " · " + run.shows + " shows · " + run.requests + " requests · " +
        run.warnings + (run.warnings === 1 ? " warning · " : " warnings · ") + run.errors + " maintenance issues",
        ...[...issues.values()].slice(0, 40).map(i =>
          [i.key, i.reason, i.status, i.level].filter(Boolean).join(" "))] };
  } catch (error) {
    const failure = report.finish("failed", client.stats);
    validateReport(failure);
    if (env.GITHUB_STEP_SUMMARY) await fs.appendFile(env.GITHUB_STEP_SUMMARY,
      "Update failed. The candidate was not published. Check validation, write access and the last saved snapshot.\n\n" +
      JSON.stringify(failure.runs.at(-1)).slice(0, 12000) + "\n");
    throw error;
  }
}
