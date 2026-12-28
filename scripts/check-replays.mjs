import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { settings, sources, windows, day, iso } from "./config.mjs";
import { digest, numberOf } from "./parsers.mjs";
import { detailLocked, verified } from "./review.mjs";
import { allowedTarget } from "./snapshot.mjs";
import { readEpisodes } from "./episode-files.mjs";
import { readVideos, videoItem, videoLimit } from "./providers.mjs";
import { readDisplay, displayDigest } from "./video-display.mjs";
import { refreshChapters } from "./video-refresh.mjs";
import { requests } from "./request.mjs";

const states = [null, "available", "unavailable", "mismatch"];
const reasons = ["timeout","rate-limit","offline","response","access","api-key","metadata"];
export const passive = state => state === "unavailable" || state === "mismatch";
export const linkKey = ({ provider, target }) => digest(JSON.stringify([provider, target]));

export function readChecks(directory) {
  const file = join(directory, "replay_checks.json");
  const data = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : { checks: {}, retry: {} };
  assert.ok(Object.keys(data).every(k => ["start","cutoff","checks","retry","videoDigest","run","attempt"].includes(k)) &&
    [data.checks, data.retry].every(d => d && Object.getPrototypeOf(d) === Object.prototype), "Invalid replay report");
  if (data.videoDigest !== undefined) assert.match(data.videoDigest, /^[a-f0-9]{64}$/);
  for (const k of ["run","attempt"]) if (data[k] !== undefined) assert.match(data[k], /^[1-9][0-9]{0,17}$/);
  for (const [key, row] of Object.entries(data.checks)) {
    assert.ok(/^[a-f0-9]{24}$/.test(key) && states.includes(row.state) &&
      iso(Date.parse(row.checkedAt)) === row.checkedAt && Object.keys(row).length === 2, "Invalid replay check");
  }
  for (const [key, reason] of Object.entries(data.retry))
    assert.ok(data.checks[key] && reasons.includes(reason), "Invalid retry");
  if (data.start || data.cutoff || Object.keys(data.checks).length) {
    assert.ok(iso(Date.parse(data.start)) === data.start && iso(Date.parse(data.cutoff)) === data.cutoff &&
      data.cutoff <= data.start && Object.values(data.checks).every(c => c.checkedAt <= data.start), "Invalid replay run");
  }
  return data;
}

// Selection and publication use the main writer's exact cutoff. The checker
// never visits a stream-only URL or a tracklist citation.
export function inventory(episodes, cutoff, config = settings) {
  const unique = new Map();
  for (const entry of episodes) {
    if (entry.status === "CANCELLED" || windows(entry, cutoff, config).active) continue;
    for (const item of entry.replays) {
      assert.ok(allowedTarget(entry.show, item.provider, item.target), "Invalid playback target");
      const key = linkKey(item);
      if (!unique.has(key)) unique.set(key, { entry, item, key });
    }
  }
  return [...unique.values()];
}

export function batch(items, data, budget) {
  if (!items.length) return [];
  const age = job => Date.parse(data.checks[job.key]?.checkedAt) || 0;
  const regular = [], retries = [];
  for (const job of [...items].sort((a,b) => age(a) - age(b) ||
      a.entry.date.localeCompare(b.entry.date) || a.key.localeCompare(b.key))) {
    (data.retry[job.key] || passive(data.checks[job.key]?.state) ? retries : regular).push(job);
  }
  // Never let permanent removals block a new pass. Even a budget of one
  // rotates by last attempt when there is work on both sides.
  if (budget === 1 && regular.length && retries.length) return [age(regular[0]) <= age(retries[0]) ? regular[0] : retries[0]];
  // Increase the retry share when many links fail. Both sets must cycle.
  const count = Math.max(budget - regular.length, Math.min(budget - 1,
    Math.ceil(budget * Math.max(0.2, retries.length / items.length))));
  const first = retries.slice(0, count);
  // Start with the oldest attempt across both groups. Persistent errors
  // must not trip the service pause before any fresh links can be tried.
  return first.concat(regular.slice(0, budget - first.length)).sort((a,b) => age(a) - age(b));
}

async function page(item, fetchImpl) {
  const { provider, target } = item;
  const audio = ["podcast", "archiveAudio"].includes(provider);
  const url = provider === "mixcloud" ? "https://api.mixcloud.com" + new URL(target).pathname :
    provider === "soundcloud" ? "https://soundcloud.com/oembed?format=json&url=" + encodeURIComponent(target) : target;
  const response = await fetchImpl(url, { method: audio ? "HEAD" : "GET",
    signal: AbortSignal.timeout(9000), redirect: "follow" });
  const type = response.headers.get("content-type") ?? "";
  try {
    if (response.status === 429 || response.headers.has("retry-after")) return "rate-limit";
    if (response.status === 401 || response.status === 403) return "access";
    if ([404,410].includes(response.status) && !response.redirected) return "unavailable";
    if (!response.ok) return "response";
    if (audio) return /^audio\//i.test(type) && response.headers.get("content-length") !== "0" ? "available" : "response";
    if (+response.headers.get("content-length") > 3000000) return "response";
    const reader = response.body?.getReader();
    if (!reader) return "response";
    const chunks = [];
    let total = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if ((total += value.length) > 3000000) return "response";
        chunks.push(value);
      }
    } finally { await reader.cancel(); reader.releaseLock(); }
    const body = Buffer.concat(chunks).toString();
    if (provider === "podcastPage") {
      const canonical = body.match(/<link rel="canonical" href="([^"]+)"/i)?.[1];
      if (!canonical || !/twitter:player/i.test(body)) return "response";
      return canonical === target ? "available" : /^https:\/\/gdjb\.podbean\.com\/e\/[\w-]+\/$/.test(canonical) ? "mismatch" : "response";
    }
    const data = JSON.parse(body);
    if (provider === "mixcloud") {
      if (!data.key || !(data.audio_length > 0)) return "response";
      return decodeURI(data.key).toLowerCase() === decodeURI(new URL(target).pathname).toLowerCase() ? "available" : "mismatch";
    }
    // Only the player's URL parameter is encoded. The iframe can have width="100%".
    const src = data.html?.match(/<iframe\b[^>]*\bsrc=["']([^"']+)["']/i)?.[1];
    if (data.provider_name !== "SoundCloud" || data.type !== "rich" || !src) return "response";
    const player = new URL(src.replaceAll("&amp;", "&"));
    return player.origin === "https://w.soundcloud.com" && /^\/player\/?$/.test(player.pathname) &&
      /^https:\/\/api\.soundcloud\.com\/tracks\/\d+$/.test(player.searchParams.get("url")) ? "available" : "response";
  } finally { await response.body?.cancel(); }
}

function videoResult(job, raw, now, minimal) {
  if (!raw || raw.status?.privacyStatus === "private" ||
      ["deleted", "rejected"].includes(raw.status?.uploadStatus)) return { result: "unavailable" };
  const restriction = raw.contentDetails?.regionRestriction;
  if (raw.status?.uploadStatus !== "processed" || !["public","unlisted"].includes(raw.status?.privacyStatus) ||
      !minimal && !raw.contentDetails || restriction?.allowed?.length || restriction?.blocked?.includes("US"))
    return { result: "access" };
  if (minimal) return { result: "available" };
  const { entry, item: { target: id } } = job;
  const channel = sources[entry.show]?.channel;
  if (channel && raw.snippet?.channelId && raw.snippet.channelId !== channel) return { result: "mismatch" };
  if (!channel || raw.status.privacyStatus === "unlisted") return { result: "metadata" };
  const item = videoItem(entry.show, raw, now);
  if (!item?.playable || item.title === "(title withheld)") return { result: "metadata" };
  const number = numberOf(entry.show, item.title);
  if (number && entry.number && number !== entry.number) return { result: "metadata" };
  const display = { id, expires: +now + settings.refreshExpiryDays * day };
  if (!detailLocked(entry, "title")) display.title = item.title;
  if (!detailLocked(entry, "youtube")) display.durationSeconds = item.durationSeconds;
  // Refresh offsets in a short-lived overlay only. Bind each to the same
  // position AND credit so that a later backfill cannot shift it to a new play.
  const copy = structuredClone(entry);
  refreshChapters(copy, item);
  const chapters = copy.tracklist.flatMap((row, i) =>
    row.ytStartSeconds != null && row.ytStartSeconds !== entry.tracklist[i].ytStartSeconds ?
      [[digest(JSON.stringify([i, row.artist, row.title])), row.ytStartSeconds]] : []);
  if (chapters.length) display.chapters = chapters;
  return { result: "available", display: display.title || display.durationSeconds || chapters.length ? display : undefined };
}

// When the main writer hands a video to the archive, only a subsequent
// definite result can retire a finding for that exact ID.
export function completedCheck(issue, entry, data) {
  if (issue.code !== "video-refresh" || !entry) return false;
  const item = entry.replays.find(r => r.provider === "youtube" && digest(r.target) === issue.ref);
  if (!item) return false;
  const key = linkKey(item);
  const result = data.checks[key];
  return !!result?.state && !data.retry[key] && result.checkedAt > issue.last;
}

export async function checkReplays({ episodes, previous, cutoff, now = new Date(), config = settings,
    client = requests(), fetchImpl = fetch, display = [], pause = ms => new Promise(resolve => setTimeout(resolve, ms)) }) {
  const jobs = inventory(episodes, cutoff, config);
  const start = iso(now);
  const data = { start, cutoff: iso(cutoff), checks: {}, retry: {} };
  const saved = new Map(display.filter(r => r.expires > +now).map(r => [r.id, r]));
  const existing = new Set();
  for (const { key, item } of jobs) {
    if (previous.checks[key]) data.checks[key] = previous.checks[key];
    if (previous.retry[key]) data.retry[key] = previous.retry[key];
    if (item.provider === "youtube") existing.add(item.target);
  }
  function record(job, result, overlay) {
    const { key, item } = job;
    const known = states.includes(result);
    data.checks[key] = { checkedAt: start, state: known ? result : data.checks[key]?.state ?? null };
    if (!known) data.retry[key] = result;
    else delete data.retry[key];
    if (item.provider === "youtube" && known) {
      saved.delete(item.target);
      if (overlay) saved.set(item.target, overlay);
    }
  }
  await Promise.all([...Map.groupBy(jobs, job => job.item.provider)].map(async ([provider, items]) => {
    let budget = config.replayBudgets[provider];
    assert.ok(Number.isSafeInteger(budget) && budget > 0, "Missing replay budget");
    if (provider === "youtube") {
      // Grow with the archive, allowing for retry slots and missed runs.
      budget = Math.max(budget, Math.ceil(items.length / (config.utcHours.length * config.refreshDays * 0.75)));
      const selected = batch(items, data, budget);
      for (const [minimal, group] of Map.groupBy(selected, ({ entry }) =>
          verified(entry, "episode") || verified(entry, "title") &&
          (verified(entry, "youtube") || verified(entry, "replays")))) {
        for (let i = 0; i < group.length; i += videoLimit) {
          const chunk = group.slice(i, i + videoLimit), observed = new Map();
          try {
            await readVideos(client, chunk.map(j => j.item.target), {}, observed, true, minimal);
          } catch (error) {
            if (error.code !== "deferred") for (const job of chunk)
              record(job, reasons.includes(error.code) ? error.code : "response");
            return;
          }
          for (const job of chunk) {
            try {
              const { result, display } = videoResult(job, observed.get(job.item.target), now, minimal);
              record(job, result, display);
            } catch { record(job, "metadata"); }
          }
        }
      }
      return;
    }
    let failures = 0;
    for (const job of batch(items, data, budget)) {
      let result;
      try { result = await page(job.item, fetchImpl); }
      catch (error) { result = error.name === "TimeoutError" ? "timeout" : "response"; }
      record(job, result);
      failures = states.includes(result) ? 0 : failures + 1;
      if (result === "rate-limit" || result === "access" || failures >= config.failures) break;
      await pause(350);
    }
  }));
  return { data, display: [...saved.values()].filter(row => existing.has(row.id)) };
}

export function replayReport(episodes, data, now = Date.now()) {
  const jobs = inventory(episodes, new Date(data.cutoff ?? now));
  const issues = [], unavailable = [];
  const providers = Object.entries(settings.replayBudgets).map(([provider, budget]) => {
    const rows = jobs.filter(j => j.item.provider === provider);
    let checked = 0, down = 0, retrying = 0, overdue = 0, attempted = 0;
    for (const { key, entry, item } of rows) {
      const result = data.checks[key];
      if (!result) {
        if (provider === "youtube" && data.start && now - Date.parse(data.start) >= settings.refreshDays * day) overdue++;
        continue;
      }
      if (result.checkedAt === data.start) attempted++;
      if (result.state) checked++;
      const retry = data.retry[key];
      if (retry) retrying++;
      const late = provider === "youtube" && now - Date.parse(result.checkedAt) >= settings.refreshDays * day;
      if (late) overdue++;
      if (passive(result.state)) { unavailable.push(item.target); down++; }
      if (retry || passive(result.state) || late) issues.push({ episode: entry.id, provider,
        part: item.part, reason: retry ?? (late ? "overdue" : result.state), checkedAt: result.checkedAt });
    }
    return { provider, budget, total: rows.length, checked, down, retrying, attempted, overdue };
  });
  return { start: data.start, providers, issues, unavailable };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const previous = readChecks("data");
  const file = "data/archive-display.json";
  const now = new Date();
  const display = readDisplay("data", previous.videoDigest, now, file) ?? [];
  const cutoff = new Date(JSON.parse(readFileSync("data/monitoring.json")).lastSave);
  const episodes = readEpisodes("data");
  const result = await checkReplays({ episodes, previous, cutoff, now, display });
  result.data.videoDigest = displayDigest(result.display);
  result.data.run = process.env.GITHUB_RUN_ID;
  result.data.attempt = process.env.GITHUB_RUN_ATTEMPT;
  writeFileSync(file, JSON.stringify(result.display));
  writeFileSync("data/replay_checks.json", JSON.stringify(result.data, null, 2) + "\n");
  for (const p of replayReport(episodes, result.data, +now).providers)
    console.log(p.provider, p.attempted, "attempted,", p.checked + "/" + p.total, "checked,", p.down, "passive,", p.retrying, "retrying");
}
