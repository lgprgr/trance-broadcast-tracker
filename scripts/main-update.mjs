import fs from "node:fs/promises";
import { settings, sources, windows, iso, day } from "./config.mjs";
import { key, prepare, matchItems, streams, shiftWarning, classify } from "./occurrences.mjs";
import { hasPrimary, reconcile } from "./reconcile.mjs";
import { Monitor, previousRuns, validateReport } from "./monitor.mjs";
import { requests } from "./request.mjs";
import { refreshVideos } from "./video-refresh.mjs";
import { readDisplay } from "./video-display.mjs";
import { youtube, gdjb, podcast, replay, articles, primary, cues, secondary, compareListings } from "./providers.mjs";
import { updateSnapshot } from "./snapshot-files.mjs";
import { aggregateStats, episodeSources } from "./update-data.mjs";

function deadlines(entry, report, now, config) {
  const { show } = entry;
  const w = windows(entry, now, config);
  const evidence = entry.evidence || entry.status === "CONFIRMED" || entry.tracklist?.length ||
    entry.broadcast || entry.podcast || entry.streams?.youtube;
  if (w.due && !w.primary && !evidence && !entry.extra) entry.hidden = true;
  else delete entry.hidden;
  function finding(code, needed, detail = {}, urgent = false) {
    const id = [code, show, "deadline", key(entry)].join("/");
    if (!needed) report.resolve(id);
    else if (!report.issues.has(id) || urgent && report.issues.get(id).level !== "maintenance" ||
        detail.reason && detail.reason !== report.issues.get(id).reason) {
      report.issue(code, show, "deadline", entry, detail, urgent);
    }
  }
  const expired = w.due && !w.secondary;
  const hasList = !!entry.tracklist;
  const failed = [...report.issues.values()].some(i => i.show === show && i.code === "source" &&
    (!i.episode || i.episode === key(entry)) &&
    (i.operation.endsWith("primary") || ["article-index", "youtube-metadata", "rss-feed"].includes(i.operation)));
  finding("missing-primary", w.due && !w.primary && !hasPrimary(entry) && !(expired && entry.hidden),
    { reason: failed ? "failed" : hasList ? "secondary-only" : "pending" });
  finding("missing-evidence", entry.hidden, { missingList: !hasList }, expired);
  finding("missing-list", expired && !hasList && !entry.hidden);
}

function context(show, archive, now, report, config) {
  const { id } = show;
  const result = prepare(show, archive, now, config);
  if (result.uncertain) {
    report.issue("rule", id, "schedule", null, {}, true);
    return;
  }
  report.resolve("rule/" + id + "/schedule");
  const entries = [...archive.filter(e => e.show === id && (e.id ||
    +now - Date.parse(e.date) < (Math.max(config.secondaryDays, config.primaryDays, config.replayDays) + 2) * day)),
    ...show.occurrences];
  const restored = result.added.filter(e => windows(e, now, config).due);
  if (report.gap || restored.length) {
    const dates = restored.map(e => ({ date: e.date, ...windows(e, now, config) }));
    report.run.recovery.push({ show: id, ...report.gap, restored: dates.length,
      dates: dates.map(({ age, ...date }) => date), expired: dates.filter(d => !d.secondary).length });
    if (dates.some(d => !d.primary)) report.issue("gap", id, "recovery", null,
      { from: restored[0].date, to: restored.at(-1).date, restored: restored.length });
  }
  return { show, entries, matches: new Map(), updates: new Map() };
}

function attach(ctx, items, now, report, config) {
  const plans = matchItems(ctx.show, ctx.entries, items, now, report, config);
  for (const { entry, item } of plans) {
    if (!ctx.matches.has(entry)) ctx.matches.set(entry, []);
    ctx.matches.get(entry).push(item);
  }
}

export async function collect(snapshot, client, report, now, config = settings) {
  const { shows, episodes } = snapshot;
  const original = JSON.stringify(shows.shows);
  const before = new Map([...episodes, ...shows.shows.flatMap(s => s.occurrences ?? [])]
    .filter(e => e.id || +now - Date.parse(e.date) < (Math.max(config.primaryDays, config.secondaryDays, config.replayDays) + 2) * day)
    .map(e => [key(e), structuredClone(e)]));
  let contexts, videos;
  const observed = new Map();
  await report.step("schedule", () => {
    for (const id of Object.keys(sources)) {
      if (!shows.shows.some(s => s.id === id)) {
        const { name, host } = TranceShows.shows[id];
        shows.shows.push({ id, name, host, cadence: "Weekly" });
      }
    }
    contexts = shows.shows.map(show => context(show, episodes, now, report, config)).filter(Boolean);
    report.run.shows = contexts.length;
  });
  await report.step("details", async () => {
    videos = await youtube(client, contexts, report, now, config, observed);
    for (const ctx of contexts) {
      const { id } = ctx.show;
      if (sources[id].details === "gdjb") attach(ctx, await gdjb(client, ctx.show, report), now, report, config);
      if (sources[id].details === "youtube") attach(ctx, videos.get(id), now, report, config);
      const shift = shiftWarning(id, ctx.entries, config);
      if (shift) report.issue("shift", id, "details", null, shift, true);
      else report.resolve("shift/" + id + "/details");
    }
  });
  await report.step("streams", () => {
    for (const { show, entries } of contexts) {
      streams(show, entries, now);
      for (const entry of show.occurrences) {
        if (entry.status === "CANCELLED" || TranceSchedule.reference(entry) <= +now || !sources[show.id].details) continue;
        report.event(show.id, "streams", entry, entry.streams ? "accepted" : "pending");
      }
    }
  });
  await report.step("replays", async () => {
    for (const ctx of contexts) {
      const { show: { id }, entries, matches } = ctx;
      const collectAudio = TranceShows.shows[id].podcast || entries.some(e => {
        const w = windows(e, now, config);
        return w.replay || w.primary;
      });
      // A numbered show can have a source gap before its first managed
      // episode. Inspect the listing without importing earlier releases.
      const numberedFeed = sources[id].primary === "rss" && !TranceShows.shows[id].dateBased;
      const audio = sources[id].feed && (collectAudio || numberedFeed) ? await podcast(client, id, report) : [];
      if (sources[id].primary === "rss") ctx.primaryListing = audio;
      if (sources[id].primary === "youtube") ctx.primaryListing = videos.get(id);
      if (collectAudio && audio.length) attach(ctx, audio, now, report, config);
      if (TranceShows.shows[id].podcast && videos.has(id)) {
        // The video can premiere days after the podcast. A pre-activation
        // release still counts for monitoring, but cannot claim a new slot.
        const earlier = new Set(audio.filter(item => item.number &&
          item.published.slice(0, 10) < ctx.show.firstSlot &&
          item.published.slice(0, 10) < ctx.show.activatedAt.slice(0, 10)).map(item => item.number));
        const eligible = videos.get(id).filter(item => !earlier.has(classify(id, item)?.number));
        if (eligible.length < videos.get(id).length) report.event(id, "youtube", null, "skipped",
          { reason: "before-activation", skipped: videos.get(id).length - eligible.length });
        attach(ctx, eligible, now, report, config);
      }
      for (const e of entries) {
        if (!windows(e, now, config).replay) continue;
        for (const provider of sources[id].replays) {
          const item = matches.get(e)?.find(x => x.provider === provider);
          if (item && (!item.published || Date.parse(item.published) <= +now)) await replay(client, e, item, report);
          else report.event(id, provider + "-replay", e, "pending");
        }
      }
    }
  });
  await report.step("primary", async () => {
    for (const ctx of contexts) {
      const { show: { id }, entries, matches, updates } = ctx;
      const due = entries.filter(e => windows(e, now, config).primary);
      const links = sources[id].index ? await articles(client, id, report) : null;
      if (links) ctx.primaryListing = Array.from(links.keys(), number => ({ number }));
      for (const e of due) {
        const PRI = await primary(client, e, matches.get(e) ?? [], links, report);
        if (PRI) updates.set(e, { PRI });
      }
    }
  });
  await report.step("secondary", async () => {
    for (const { show, entries, updates, primaryListing } of contexts) {
      const { id } = show;
      const due = entries.filter(e => windows(e, now, config).secondary);
      const list = due.length || !TranceShows.shows[id].dateBased ? await cues(client, id, report) : null;
      compareListings(id, entries, primaryListing, list, report);
      for (const e of due) {
        const SEC = await secondary(client, e, list, report);
        if (SEC && (!SEC.number || !entries.some(other => other !== e && other.number === SEC.number))) {
          report.resolve("ambiguous/" + id + "/cue-number/" + key(e));
          updates.set(e, { ...updates.get(e), SEC });
        } else if (SEC) report.issue("ambiguous", id, "cue-number", e);
      }
      for (const [entry, data] of updates) {
        const result = await report.check(id, "reconcile", entry, async info => {
          const result = reconcile(entry, data, now);
          info.accepted = entry.tracklist.length;
          info.rejected = result.rejected.length;
          return result;
        });
        if (!result) continue;
        if (data.SEC?.number && entry.id && !entry.number && !result.rejected.includes("SEC")) {
          entry.number = data.SEC.number;
        }
        if (result.conflicts || result.rejected.length) {
          report.issue("discrepancy", id, "reconcile", entry,
            { conflicts: result.conflicts, rejected: result.rejected });
        } else report.resolve("discrepancy/" + id + "/reconcile/" + key(entry));
      }
      for (const e of entries) {
        if (e.status === "CANCELLED") {
          for (const issue of report.issues.values()) if (issue.episode === key(e)) report.resolve(issue.key);
        }
        deadlines(e, report, now, config);
        if (e.tracklist && show.occurrences.includes(e)) episodes.push(e);
      }
      show.occurrences = show.occurrences.filter(e => !e.tracklist);
      const added = prepare(show, episodes, now, config).added;
      entries.push(...added);
      streams(show, added, now);
      for (const r of report.run.recovery.filter(r => r.show === id)) {
        r.unresolved = entries.filter(e => windows(e, now, config).due && !e.tracklist).length;
      }
    }
  });
  // API titles may be used for matching, but never replace an independent
  // episode name in the permanent snapshot.
  for (const [entry, title] of report.videoTitles) {
    if (title) entry.title = title;
    else delete entry.title;
  }
  report.videoTitles.clear();
  await report.step("youtube-refresh", () => refreshVideos(snapshot, client, report, observed));
  report.changes(before, contexts.flatMap(c => c.entries));
  const changed = original !== JSON.stringify(shows.shows) || report.run.changes.length > 0;
  await report.step("statistics", () => {
    if (changed) {
      shows.updatedAt = shows.checkedAt = iso(now);
      snapshot.stats = aggregateStats(episodes, shows.updatedAt);
    }
  });
  return { changed };
}

export async function mainUpdate({ directory = "./data", now = new Date(), fetchImpl = fetch, apiKey,
    config = settings, pause, env = process.env } = {}) {
  const client = requests(fetchImpl, apiKey, pause);
  let report = new Monitor({}, now, config, env);
  try {
    const result = await updateSnapshot(directory, { aggregateStats, episodeSources }, async snapshot => {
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
    const degraded = run.errors > 0 || run.shows === 0 ||
      run.checks.some(c => c.outcome === "rejected") && !run.checks.some(c => c.outcome !== "rejected" && c.status === 200);
    return { changed: result.changed, degraded, run, issues: [...issues.values()],
      summary: [run.status + " · " + run.shows + " shows · " + run.requests + " requests · " +
        run.warnings + " warnings · " + run.errors + " maintenance issues",
        ...[...issues.values()].slice(0, 40).map(i => i.code === "source-gap"
          ? i.show + " · PRI #" + i.primaryNumber + " · CueNation #" + i.secondaryNumber +
            " · " + i.behind + " behind by " + i.difference
          : [i.key, i.reason, i.status, i.level].filter(Boolean).join(" "))] };
  } catch (error) {
    const failure = report.finish("failed", client.stats);
    validateReport(failure);
    if (env.GITHUB_STEP_SUMMARY) await fs.appendFile(env.GITHUB_STEP_SUMMARY,
      "Update failed. The candidate was not published. Check validation, write access and the last saved snapshot.\n\n" +
      JSON.stringify(failure.runs.at(-1)).slice(0, 12000) + "\n");
    throw error;
  }
}
