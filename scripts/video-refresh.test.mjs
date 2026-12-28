import { roster } from "../shows.js";
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { day, iso, settings, sources } from "./config.mjs";
import { Monitor, validateReport } from "./monitor.mjs";
import { refreshVideos } from "./video-refresh.mjs";
import { readDisplay, displayFile, displayDigest } from "./video-display.mjs";
import { requests } from "./request.mjs";
import { youtube } from "./providers.mjs";
import { collect } from "./main-update.mjs";

const start = new Date("2026-12-20T17:17:00Z");
const at = days => new Date(+start + day * days);
const video = n => "abc" + String(n).padStart(8, "0");
const episode = n => ({ id: "abgt-" + iso(at(n - 3000)).slice(0, 10), show: "abgt", number: n, date: iso(at(n - 3000)).slice(0, 10),
  tracklist: [{ artist: "Original", title: "Original", ytStartSeconds: 42 }],
  title: "Curated", replays: [{ provider:"youtube", target: video(n), durationSeconds:7000 }] });
const raw = id => ({ id, snippet: { channelId: sources.abgt.channel, title: "Group Therapy " + Number(id.slice(3)) + " with Guest",
  publishedAt: iso(at(-20)), description: "Unpublished diagnostic marker" },
  status: { privacyStatus: "public", uploadStatus: "processed" }, contentDetails: { duration: "PT2H" } });
const ok = ids => Response.json({ items: ids.map(raw) });

// Exercise the large-queue cases with a deliberately wide test window.
function fixture(total, config = settings, collectionDays = 4000) {
  config = { ...config, collectionDays };
  const snapshot = { episodes: Array.from({ length: total }, (_, i) => episode(i + 1)), shows: { shows: [] } };
  let saved = {}, display = [];
  return { snapshot, async run(now, provide = ok, observed = new Map()) {
    const calls = [];
    const client = requests(async (url, opts) => {
      const u = new URL(url);
      assert.equal(u.pathname, "/youtube/v3/videos");
      assert.equal(opts.headers["X-Goog-Api-Key"], "test-value");
      const ids = u.searchParams.get("id").split(",");
      assert.ok(ids.length <= 50 && new Set(ids).size === ids.length);
      assert.match(u.searchParams.get("fields"), /description/);
      calls.push(ids);
      return provide(ids);
    }, "test-value", async () => {});
    const report = new Monitor(saved, now, config, {});
    report.display = new Map(display.map(row => [row.id, row]));
    await refreshVideos(snapshot, client, report, observed);
    saved = JSON.parse(JSON.stringify(report.finish("no-change", client.stats)));
    validateReport(saved);
    display = report.videoDisplay;
    assert.doesNotMatch(JSON.stringify(saved), /Curated|with Guest|test-value|Unpublished diagnostic marker/);
    return { calls, saved, display, progress: report.run.refresh };
  } };
}

test("recordings leave automatic refresh at the same boundary as episode collection", async () => {
  const { snapshot, run } = fixture(1, settings, settings.collectionDays);
  const entry = snapshot.episodes[0];
  entry.date = "2026-12-18";
  entry.id = "abgt-" + entry.date;
  const end = TranceSchedule.reference(entry);
  const cutoff = end + settings.collectionDays * day;
  assert.equal((await run(new Date(cutoff - 1))).calls.length, 1);
  const before = structuredClone(entry);
  const ignored = await run(new Date(cutoff), ok, new Map([[video(1), raw(video(1))]]));
  assert.equal(ignored.progress.total, 0);
  assert.equal(ignored.calls.length, 0);
  assert.deepEqual(ignored.display, []);
  assert.deepEqual(entry, before);
});

test("1,643 unsorted IDs rotate newest first in 33 runs, across restarts and report pruning", async () => {
  const { snapshot, run } = fixture(1643, { ...settings, historyDays: 1 });
  snapshot.episodes.push(snapshot.episodes.shift());
  const before = structuredClone(snapshot);
  const seen = new Set();
  for (let n = 0; n < 34; n++) {
    const { calls, saved, progress, display } = await run(at(n / 2));
    assert.equal(calls.length, 1);
    if (n === 0) assert.deepEqual(calls[0].slice(0, 3), [video(1643), video(1642), video(1641)]);
    for (const id of calls[0]) seen.add(id);
    assert.equal(seen.size, Math.min(1643, (n + 1) * 50));
    assert.equal(progress.remaining, 1643 - seen.size);
    assert.equal(display.length, seen.size);
    assert.equal(progress.expired, 0);
    assert.ok(saved.runs.length <= 2);
    if (n === 33) assert.equal(calls[0][0], video(1636));
  }
  assert.deepEqual(snapshot, before);
});

test("new arrivals, replacement IDs, active reads, duplicates and approved recordings share one pass", async () => {
  const { run, snapshot } = fixture(55);
  const active = video(55);
  snapshot.episodes.at(-1).streams = [{provider:"youtube",target:active}];
  snapshot.episodes.at(-2).verified = { youtube: null };
  snapshot.episodes[0].status = "CANCELLED";
  const first = await run(start, ok, new Map([[active, raw(active)]]));
  assert.equal(first.progress.total, 54);
  assert.equal(first.progress.reused, 1);
  assert.equal(first.progress.verified, 51);
  assert.ok(!first.calls.flat().includes(active));
  const approvedReplay = first.display.find(d => d.id === video(54));
  assert.ok(approvedReplay.title);
  assert.equal(approvedReplay.durationSeconds, undefined);
  snapshot.episodes.at(-1).replays[0].target = video(56);
  delete snapshot.episodes.at(-1).streams;
  snapshot.episodes.at(-1).number = 56;
  snapshot.episodes.push(episode(57));
  const second = await run(at(0.5));
  assert.deepEqual(second.calls[0].slice(0, 5), [video(57), video(56), video(4), video(3), video(2)]);
  assert.ok(!second.display.some(r => r.id === active));
  assert.equal(second.progress.remaining, 0);
});

test("growth expands the budget and configurable larger passes still use at most 50 IDs per call", async () => {
  const growing = await fixture(2101).run(start);
  assert.deepEqual(growing.calls.map(batch => batch.length), [50, 1]);
  const { run } = fixture(1643, { ...settings, refreshBatch: 100 });
  for (let n = 1; n <= 17; n++) {
    const { calls, progress } = await run(at((n - 1) / 2));
    assert.equal(calls.length, 2);
    assert.equal(progress.remaining, Math.max(1643 - n * 100, 0));
  }
});

test("failed API calls do not advance success, overdue work catches up and stale labels expire", async () => {
  const { run } = fixture(106);
  await run(start);
  await run(at(0.5));
  const before = await run(at(1));
  const outage = () => new Response(null, { status: 403 });
  const failed = await run(at(23), outage);
  assert.deepEqual(failed.saved.videoChecks, before.saved.videoChecks);
  assert.equal(failed.progress.overdue, 106);
  assert.equal(failed.display.length, 106);
  assert.ok(failed.saved.issues.some(i => i.code === "refresh-delay"));
  await run(at(24), outage);
  const expired = await run(at(29), outage);
  assert.equal(expired.display.length, 0);
  assert.equal(expired.progress.expired, 106);
  assert.ok(expired.saved.issues.some(i => i.operation === "youtube-refresh" && i.level === "maintenance"));
  const restored = await run(at(29.5));
  assert.deepEqual(restored.calls.map(c => c.length), [50, 50]);
  assert.equal(restored.progress.overdue, 6);
  const healthy = await run(at(30));
  assert.equal(healthy.progress.overdue, 0);
  assert.equal(healthy.display.length, 106);
  assert.ok(!healthy.saved.issues.some(i => i.operation === "youtube-refresh"));
});

test("channel mentions and punctuation allow verification while contact details and URLs remain withheld", async () => {
  const { run } = fixture(5);
  const endings = [" (@astateoftrance )", " @astateoftrance", " 138?! Special", " name@example.com", " https://example.org/?key=abc"];
  const { display, progress } = await run(start, ids => Response.json({ items: ids.map(id => {
    const item = raw(id);
    item.snippet.title += endings[Number(id.slice(3)) - 1];
    return item;
  }) }));
  assert.equal(progress.verified, 3);
  assert.equal(progress.rejected, 2);
  assert.doesNotMatch(JSON.stringify(display), /@|astateoftrance|example|key=abc/);
});

test("ASOT suffixes keep editions and cannot bypass title screening or approve the archive", async () => {
  const suffixes = [" [@astateoftrance]", " [@A State of Trance]", " (@A State of Trance )",
    " [@astateoftrance  ]", " (@astateoftrance FOREVER Special)",
    " [@unknown]", " [name@example.org]", " https://example.org [@astateoftrance]",
    " token [@A State of Trance]", " [@astateoftrance.example]", " (@astateoftrance name@example.org)"];
  const { run, snapshot } = fixture(suffixes.length);
  for (const entry of snapshot.episodes) entry.show = "asot";
  const before = structuredClone(snapshot);
  const { progress, display, saved } = await run(start, ids => Response.json({ items: ids.map(id => {
    const item = raw(id);
    const n = Number(id.slice(3));
    item.snippet.channelId = sources.asot.channel;
    item.snippet.title = "A State of Trance Episode " + n + suffixes[n - 1];
    return item;
  }) }));
  assert.equal(progress.verified, 5);
  assert.equal(progress.rejected, suffixes.length - 5);
  assert.equal(display.find(row => row.id === video(5)).title, "A State of Trance Episode 5 (FOREVER Special)");
  assert.doesNotMatch(JSON.stringify(display), /@|example|token|astateoftrance/i);
  assert.equal(saved.issues.filter(i => i.reason === "title").length, suffixes.length - 5);
  assert.deepEqual(snapshot, before);
});

test("missing, private, wrong-channel, mismatched, truncated and malformed responses stay isolated", async () => {
  const { run, snapshot } = fixture(10);
  const before = structuredClone(snapshot);
  snapshot.episodes[4].tracklist[0].ytStartSeconds = 6700;
  const broken = ids => Response.json({ items: ids.filter(id => id !== video(1)).map(id => {
    const v = raw(id);
    if (id === video(2)) v.status.privacyStatus = "private";
    if (id === video(3)) v.snippet.channelId = sources.asot.channel;
    if (id === video(4)) v.snippet.title = "Group Therapy 6";
    if (id === video(5)) v.contentDetails.duration = "PT1H35M";
    if (id === video(6)) v.snippet.title = "password value";
    if (id === video(8)) v.contentDetails.duration = 12;
    if (id === video(9)) v.contentDetails.duration = "PT0S";
    if (id === video(10)) delete v.snippet.publishedAt;
    return v;
  }) });
  for (const t of [0, 0.5, 1]) {
    const result = await run(at(t), broken);
    assert.equal(result.display.length, 2);
    assert.equal(result.progress.rejected, 8);
    const problems = result.saved.issues.filter(i => i.code === "video-refresh");
    assert.equal(snapshot.episodes[4].tracklist[0].ytStartSeconds, null);
    assert.deepEqual(problems.map(i => i.reason).sort(),
      ["missing", "visibility", "identity", "conflict", "title", "layout", "length", "publication"].sort());
    if (t === 1) assert.ok(problems.every(i => i.level === "maintenance"));
  }
  const invalid = await run(at(1.5), () => ok([video(999)]));
  assert.equal(invalid.progress.verified, 0);
  const recovered = await run(at(2));
  assert.equal(recovered.saved.issues.length, 0);
  assert.equal(recovered.display.length, 10);
  assert.deepEqual(snapshot.episodes[1], before.episodes[1]);
});

test("the main collector shares the current lookup and keeps API presentation out of the stored snapshot", async () => {
  const snapshot = { episodes: [], shows: { ...structuredClone(roster), updatedAt: iso(start) } };
  const videoId = video(709);
  const time = iso(new Date("2026-12-25T19:00Z"));
  let prior = {}, current = [], count = 0;
  for (const days of [1, 6, 7]) {
    const now = at(days), report = new Monitor(prior, now, settings, {});
    report.display = new Map(current.map(r => [r.id, r]));
    const scheduled = days === 1;
    const client = requests(async url => {
      if (!url.includes("youtube.googleapis.com")) return new Response(null, { status: 404 });
      const item = raw(videoId);
      item.snippet.title += " ExclusiveTitle" + days;
      item.snippet.description = Array.from({ length: 12 }, (_, i) => i + ":00 Artist - Song " + i).join("\n");
      item.liveStreamingDetails = { scheduledStartTime: time,
        ...(!scheduled && { actualEndTime: "2026-12-25T21:00:00Z" }) };
      if (url.includes("videos?")) {
        count++;
        assert.equal(new URL(url).searchParams.get("id"), videoId);
        return Response.json({ items: [item] });
      }
      return Response.json({ items: url.includes(sources.abgt.channel) && url.includes("eventType") === scheduled
        ? [{ id: { videoId }, snippet: item.snippet }] : [] });
    }, "demo", async () => {});
    const { changed } = await collect(snapshot, client, report, now);
    if (days === 7) assert.equal(changed, false);
    current = report.videoDisplay;
    prior = report.finish(changed ? "saved" : "no-change", client.stats);
    validateReport(prior);
    assert.doesNotMatch(JSON.stringify([snapshot, prior]), /ExclusiveTitle|with Guest|"durationSeconds":\d/);
    assert.equal(current[0].title, itemTitle(days));
    assert.equal(current[0].durationSeconds, scheduled ? undefined : 7200);
    assert.equal(report.run.refresh.reused, 1);
    assert.equal(report.run.refresh.requested, 0);
    assert.equal(prior.videoDigest, displayDigest(current));
  }
  function itemTitle(n) { return "Group Therapy 709 with Guest ExclusiveTitle" + n; }
  assert.equal(count, 3);
  assert.equal(snapshot.episodes.find(e => e.tracklist?.length).replays[0].target, videoId);
  assert.equal(snapshot.episodes.find(e => e.tracklist?.length).tracklist.length, 12);
});

test("display files are optional, integrity checked, allowlisted and time limited", async t => {
  const dir = await mkdtemp(join(tmpdir(), "tbt-video-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const { display, saved } = await fixture(1).run(start);
  const path = displayFile(dir);
  assert.equal(readDisplay(dir, saved.videoDigest, start), undefined);
  await writeFile(path, JSON.stringify(display));
  assert.deepEqual(readDisplay(dir, saved.videoDigest, at(27)), display);
  assert.deepEqual(readDisplay(dir, saved.videoDigest, at(28)), []);
  const previous = [{ ...display[0], guest: "Guest" }];
  await writeFile(path, JSON.stringify(previous));
  assert.deepEqual(readDisplay(dir, displayDigest(previous), start), display);
  const corrupted = [{ ...display[0], token: "secret" }];
  await writeFile(path, JSON.stringify(corrupted));
  assert.equal(readDisplay(dir, saved.videoDigest, start), undefined);
  assert.equal(readDisplay(dir, displayDigest(corrupted), start), undefined);
  assert.throws(() => validateReport({ ...saved, videoChecks: [["private", 1, 1, 1]] }));
  assert.throws(() => validateReport({ ...saved, videoDigest: "untrusted" }));
  assert.throws(() => validateReport({ ...saved, videoChecks: [...saved.videoChecks, ...saved.videoChecks] }));
});

test("Actions transfers the temporary file separately and checks the published copy", async () => {
  const load = path => readFile(new URL("../" + path, import.meta.url), "utf8");
  const writer = await load(".github/workflows/update-data.yml");
  const pages = await load(".github/workflows/pages.yml");
  for (const yaml of [writer, pages]) assert.match(yaml, /uses: \.\/\.github\/actions\/restore-video-display/);
  assert.match(writer, /retention-days: 2/);
  assert.ok(settings.refreshExpiryDays + 2 <= 30);
  assert.doesNotMatch(writer, /git add.*video-display/);
  assert.match(pages, /sha256sum .*video-display/);
  assert.match(await load(".gitignore"), /^video-display\.json$/m);
});

test("short replay is a successful check, acceptance applies only to that recording and direction", async () => {
  const { snapshot, run } = fixture(1);
  const entry = snapshot.episodes[0];
  const shortened = ids => Response.json({ items: ids.map(id => ({ ...raw(id), contentDetails: { duration: "PT1H9M" } })) });
  const first = await run(start, shortened);
  assert.equal(first.progress.verified, 1);
  assert.equal(first.progress.rejected, 0);
  const issue = first.saved.issues[0];
  assert.equal(issue.reason, "short");
  assert.equal(issue.level, "warning");
  assert.doesNotMatch(JSON.stringify(first.saved), /durationSeconds|PT1H9M/);
  entry.verified = { ["youtube-short:" + issue.ref]: null };
  for (const t of [0.5, 1, 1.5]) {
    const next = await run(at(t), shortened);
    assert.equal(next.saved.runs.at(-1).status, "healthy");
    assert.equal(next.saved.issues[0].level, "verified");
    assert.equal(next.saved.issues[0].count, 1 + t * 2);
  }
  const changed = await run(at(2), ids => Response.json({ items: ids.map(id => ({
    ...raw(id), snippet: { ...raw(id).snippet, title: "Group Therapy 300" },
  })) }));
  assert.ok(changed.saved.issues.some(i => i.reason === "conflict" && i.level === "warning"));
  entry.replays[0].target = video(2);
  entry.number = 2;
  const replaced = await run(at(2.5), shortened);
  assert.equal(replaced.saved.issues.length, 1);
  assert.equal(replaced.saved.issues[0].level, "warning");
  assert.notEqual(replaced.saved.issues[0].ref, issue.ref);
  assert.equal((await run(at(3))).saved.issues.length, 0);
});

test("a disappeared video loses its temporary overlay while all saved details and credits survive", async () => {
  const { snapshot, run } = fixture(1);
  Object.assign(snapshot.episodes[0], { title: "Official programme Anniversary with Guest", special: true });
  const prior = structuredClone(snapshot);
  assert.equal((await run(start)).display.length, 1);
  for (const t of [0.5, 1, 1.5]) {
    const result = await run(at(t), () => ok([]));
    assert.equal(result.display.length, 0);
    assert.equal(result.saved.issues[0].reason, "missing");
    assert.equal(result.saved.issues[0].level, t === 1.5 ? "maintenance" : "warning");
    assert.deepEqual(snapshot, prior);
  }
  const recovered = await run(at(2));
  assert.equal(recovered.saved.issues.length, 0);
  assert.equal(recovered.display.length, 1);
  assert.deepEqual(snapshot, prior);
});

test("a routine recheck updates explicit replay offsets without edits to reviewed credits", async () => {
  const { snapshot, run } = fixture(1);
  const entry = snapshot.episodes[0];
  entry.verified = { tracklist:null };
  entry.streams = [{provider:"youtube",target:video(2)}];
  entry.tracklist.push({ artist: "DJ", title: "Again" }, { artist: "DJ", title: "Again" },
    { artist: "B", title: "Outro", ytStartSeconds: 360 });
  const source = ids => Response.json({ items: ids.map(id => {
    const item = raw(id);
    item.snippet.title = "Group Therapy 1";
    item.snippet.description = id === video(1)
      ? "00:00 Original - Original\n01:05 DJ - Again\n02:00 B - Other"
      : "04:00 Original - Original\n05:00 B - Outro";
    return item;
  }) });
  const original = structuredClone(entry);
  const { progress, saved } = await run(start, source);
  assert.equal(progress.verified, 2);
  original.tracklist[0].ytStartSeconds = 0;
  assert.deepEqual(entry, original);
  assert.doesNotMatch(JSON.stringify(saved), /Original - Original|DJ - Again/);
  await run(at(1), ids => Response.json({ items: ids.map(id => {
    const item = raw(id);
    item.snippet.description = "09:00 Original - Original";
    return item;
  }) }));
  assert.deepEqual(entry, original);
  await run(at(2));
  assert.deepEqual(entry, original);
});

test("reviewed releases bypass discovery details and refresh only saved replay availability", async () => {
  const entry = { ...episode(1), id:"abgt-2026-12-18", date:"2026-12-18", status:"RELEASED",
    verified:{ episode:null, tracklist:null }, streams:[{provider:"youtube",target:video(2)}] };
  const original = structuredClone(entry);
  for (const privacy of ["public", "private", null, "unlisted"]) {
    const calls = [], observed = new Map(), report = new Monitor({}, start, settings, {});
    report.display = new Map([[video(1), { id:video(1), title:"Old", expires:+at(1) }]]);
    const client = requests(async url => {
      const u = new URL(url);
      if (u.pathname.endsWith("/search")) return Response.json({items:[1,2].map(n => ({
        id:{videoId:video(n)}, snippet:raw(video(n)).snippet }))});
      calls.push([u.searchParams.get("id"), u.searchParams.get("fields")]);
      return Response.json({items:privacy ? [{id:video(1),status:{privacyStatus:privacy,uploadStatus:"processed"}}] : []});
    }, "fixture", async () => {});
    await youtube(client,[{show:{id:"abgt"},entries:[entry]}],report,start,settings,observed);
    assert.equal(observed.size,0);
    await refreshVideos({ episodes:[entry] },client,report,observed);
    assert.deepEqual(calls,[[video(1),"items(id,contentDetails(regionRestriction),status(privacyStatus,uploadStatus))"]]);
    assert.equal(report.run.refresh.verified, Number(["public","unlisted"].includes(privacy)));
    assert.deepEqual(report.videoDisplay,[]);
    assert.deepEqual(entry,original);
  }
});
