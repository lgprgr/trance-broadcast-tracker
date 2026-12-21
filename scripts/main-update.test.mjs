import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { day, settings, sources, windows, iso } from "./config.mjs";
import { prepare, matchItems, streams, shiftWarning, classify } from "./occurrences.mjs";
import { Monitor, validateReport, explainIssues, publicTitle } from "./monitor.mjs";
import { requests, SourceError } from "./request.mjs";
import { combine, reconcile } from "./reconcile.mjs";
import { parseFeed, rssTracks, cueListings, cueTracks, parseNotes, articleTracks } from "./parsers.mjs";
import { youtube, videoItem, compareListings, secondary, gdjb } from "./providers.mjs";
import { collect } from "./main-update.mjs";
import { aggregateStats } from "./update-data.mjs";

const start = new Date("2026-12-20T15:00:00Z");
const later = days => new Date(+start + days * day);
const fakeClient = fn => requests(fn, "fixture-secret", async () => {});
const empty = async url => url.includes("youtube.googleapis.com") ? Response.json({ items: [] }) :
  new Response(null, { status: 404 });
const rows = (n = 12, timed = false) => Array.from({ length: n }, (_, i) =>
  ({ artist: "Artist", title: "Song " + i, ...(timed && { startSeconds: i * 60 }) }));
const source = tracks => ({ tracks, url: "https://cuenation.com/" });
const titles = {
  asot: "A State Of Trance", abgt: "Group Therapy", fsoe: "Future Sound of Egypt",
  gdjb: "Global DJ Broadcast", vonyc: "VONYC Sessions", resonation: "Resonation Radio",
  prismatic: "PRISMATIC by Tiësto", ptr: "Pure Trance Radio", perfecto: "Planet Perfecto", sunsets: "Sun:Sets",
};
function setup(id, now = start) {
  const show = { id };
  prepare(show, [], now);
  const entries = [...show.occurrences];
  const report = new Monitor({}, now);
  const accept = (...items) => matchItems(show, entries, items, now, report);
  return { show, entries, report, accept };
}
const event = (title, scheduled, external = "abcdefghijk", extra = {}) =>
  ({ title, scheduled, external, provider: "youtube", ...extra });

test("ten active series, empty activation, exact two regular slots and no invented metadata", () => {
  assert.equal(Object.keys(sources).length, 10);
  for (const id of Object.keys(sources)) {
    const { show, entries } = setup(id);
    assert.equal(entries.length, 2);
    assert.equal(prepare(show, [], start).added.length, 0);
    assert.equal(prepare(show, [], new Date(TranceSchedule.reference(entries[0]))).added.length, 1);
    for (const e of entries) {
      assert.equal(e.number, null);
      assert.ok(!e.title && !e.streams && !e.broadcast);
      assert.equal(e.status, "EXPECTED");
    }
    assert.equal(sources[id].streams.length, TranceShows.shows[id].podcast ? 0 : 1);
  }
  assert.ok(!sources.tatw && !sources.mi);
});

test("start and end use local clocks, midnight rollover, confirmed overrides and actual end", () => {
  const { show, entries, accept } = setup("fsoe");
  const [first, second] = entries;
  assert.equal(iso(TranceSchedule.reference(first)), "2026-12-23T23:00:00.000Z");
  assert.equal(iso(TranceSchedule.regularStart("fsoe", "2027-04-07")), "2027-04-07T20:00:00.000Z");
  const item = event("Future Sound of Egypt 994", first.expectedStart);
  accept(item);
  accept({ ...item, scheduled: second.expectedStart });
  assert.equal(first.date, second.date);
  assert.equal(first.originalDate, "2026-12-23");
  assert.equal(first.id, "fsoe-2026-12-23");
  assert.equal(prepare(show, [], later(5)).added.length, 0);
  accept({ ...item, scheduledEnd: "2026-12-24T01:30:00Z" });
  assert.equal(iso(TranceSchedule.reference(first)), "2026-12-24T01:30:00.000Z");
  accept({ ...item, actualEnd: "2026-12-23T23:05:00Z" });
  assert.equal(iso(TranceSchedule.reference(first)), "2026-12-23T23:05:00.000Z");
  assert.equal(second.status, "EXPECTED");
});

test("Friday podcasts have no visitor-dependent time, can arrive early, and do not inherit a live slot", () => {
  const { show, entries, accept } = setup("prismatic");
  const [entry] = entries;
  const boundary = Date.parse("2026-12-26T00:00Z");
  for (const zone of ["Asia/Tokyo", "America/New_York"]) {
    const card = TranceSchedule.calendar(show, boundary - 1, zone).upcoming;
    assert.equal(card.date, "2026-12-25");
    assert.equal(card.live, false);
    assert.equal(TranceSchedule.calendar(show, boundary, zone).pending[0].id, entry.id);
  }
  const released = "2026-12-24T09:00:00.000Z";
  matchItems(show, entries, [{ provider: "rss", external: "guid", published: released,
    title: "Episode 051", number: 51 }], new Date(released), new Monitor({}, start));
  assert.equal(entry.releasedAt, released);
  assert.equal(entry.date, "2026-12-24");
  assert.equal(prepare(show, [], later(4)).added.length, 1);
  assert.equal(entries[1].number, null);
  accept(event("PRISMATIC by Tiësto 051", undefined, "12345678901", { published: iso(start) }));
  assert.equal(entry.releasedAt, released);
  assert.equal(entry.status, "EXPECTED");
  streams(show, entries, start);
  assert.ok(!entry.streams);
});

test("late podcast claims its prepared date, with a skipped release still pending", () => {
  const { show, entries } = setup("ptr");
  const item = { provider: "rss", external: "guid", title: "Pure Trance Radio 498",
    published: "2027-01-01T11:00:00Z" };
  matchItems(show, entries, [item], later(13), new Monitor({}, later(13)));
  assert.equal(entries[0].number, null);
  assert.equal(entries[1].number, 498);
  assert.equal(entries[1].originalDate, "2026-12-31");
  assert.equal(entries[1].date, "2027-01-01");
});

test("all ten series distinguish specials, unrelated uploads and teasers", () => {
  for (const [id, title] of Object.entries(titles)) {
    const provider = id === "gdjb" || id === "sunsets" ? "rss" : "youtube";
    assert.equal(classify(id, { provider, title: title + " Anniversary Special" }).special, true, id);
    assert.ok(!classify(id, { provider, title: title + " Preview" }));
    assert.ok(!classify(id, { provider: "youtube", title: "Artist live at the club" }));
    assert.ok(!classify(id, { provider: "youtube", title: "Another Show 707" }));
  }
});

test("replacement and two distinct extras remain chronological, an ambiguous item is held", () => {
  const { show, entries, report, accept } = setup("abgt");
  const regular = event("Group Therapy Best Of 2026 pt.1", entries[0].expectedStart);
  const extra = event("Group Therapy Anniversary Special", "2026-12-22T18:00:00Z", "12345678901");
  const extra2 = event("Journey to ABGT800", "2026-12-23T19:00:00Z", "12345678902");
  accept(regular, extra, extra2, event("Group Therapy mystery", entries[1].expectedStart, "12345678903"));
  accept(regular, extra, extra2);
  assert.equal(entries.length, 4);
  assert.equal(entries[0].special, true);
  assert.equal(entries.filter(e => !e.extra).length, 2);
  assert.ok([...report.issues.values()].some(i => i.code === "ambiguous"));
  assert.equal(TranceSchedule.calendar(show, +start, "UTC").upcoming.title, extra.title);
  const undated = event("Group Therapy Countdown Special", undefined, "12345678904", { upcoming: true });
  accept(undated);
  assert.equal(entries.at(-1).date, undefined);
  assert.ok(Number.isNaN(TranceSchedule.reference(entries.at(-1))));
  accept({ ...undated, scheduled: "2026-12-21T18:00:00Z" });
  assert.equal(entries.length, 5);
  assert.equal(TranceSchedule.calendar(show, +start, "UTC").upcoming.title, undated.title);
});

test("a cancellation keeps its ID, while identical polls never masquerade as a recurring shift", () => {
  const { show, entries, accept } = setup("asot");
  const cancelled = event("A State of Trance 1309 cancelled", entries[0].expectedStart);
  accept(cancelled);
  assert.equal(entries[0].status, "CANCELLED");
  assert.equal(windows(entries[0], later(7)).secondary, false);
  assert.equal(prepare(show, [], start).added.length, 1);
  assert.equal(prepare(show, [], start).added.length, 0);
  const [a, b, c] = prepare(show, [], later(32)).added;
  const observed = (e, minutes = 60) => ({ ...e, startsAt: iso(Date.parse(e.expectedStart) + minutes * 60000) });
  assert.ok(!shiftWarning("asot", [observed(a)]));
  assert.ok(!shiftWarning("asot", [observed(a), observed(b, 30), observed(c)]));
  assert.equal(shiftWarning("asot", [observed(a), observed(b), observed(c)]).minutes, 60);
});

test("all cutoffs exclude the exact millisecond and use independently configured windows", () => {
  const { entries: [e] } = setup("vonyc");
  const end = TranceSchedule.reference(e);
  assert.equal(windows(e, end - 1).due, false);
  for (const [field, days] of [["replay", 15], ["primary", 15], ["secondary", 65]]) {
    for (const offset of [-1, 0, 1]) assert.equal(windows(e, end + days * day + offset)[field], offset < 0);
  }
  const w = windows(e, end + day, { ...settings, replayDays: 1, primaryDays: 4 });
  assert.ok(w.primary && !w.replay);
});

test("secondary timing including zero, supplementation, manual locks and partial official takeover", () => {
  const p = rows(), s = rows(12, true);
  p[2] = { artist: "Artist", title: "ID" };
  s.splice(5, 0, { artist: "Guest", title: "Extra", startSeconds: 299 });
  const entry = { id: "test", show: "resonation" };
  reconcile(entry, { SEC: source(s) }, start);
  reconcile(entry, { PRI: source(p) }, later(1));
  assert.equal(entry.tracklist.length, 13);
  assert.equal(entry.tracklist[2].identifiedBy, "SEC");
  assert.equal(entry.tracklist[5].title, "Extra");
  assert.equal(entry.tracklist[0].startSeconds, 0);
  assert.equal(entry.tracklist[6].startSeconds, 300);
  assert.equal(entry.timing, "SEC");
  assert.ok(!TranceStats.hasChapter(entry, entry.tracklist[0]));
  entry.broadcast = { videoId: "12345678901", durationSeconds: 4500 };
  assert.ok(TranceStats.hasChapter(entry, entry.tracklist[0]));
  const timed = structuredClone(p);
  timed[7].startSeconds = 754;
  reconcile(entry, { PRI: source(timed) }, later(2));
  assert.equal(entry.timing, "PRI");
  assert.deepEqual(entry.tracklist.filter(t => t.startSeconds != null).map(t => t.startSeconds), [754]);
  assert.equal(entry.tracklist[8].startSeconds, 754);
  assert.equal(entry.tracklist[5].title, "Extra");
  reconcile(entry, { SEC: source(s) }, later(3));
  assert.equal(entry.timing, "PRI");
  entry.tracklist[2].title = "Manual credit";
  assert.throws(() => reconcile(entry, { PRI: source(timed) }, later(4)), /manual/);
  assert.equal(entry.tracklist[2].title, "Manual credit");
});

test("conflicting remixes, repeated plays and major losses cannot silently change credits", () => {
  const pri = rows(), sec = rows(12, true);
  pri[4].title += " (Official Remix)";
  sec[4].title += " (Club Remix)";
  pri[8] = pri[7];
  sec[8].title = sec[7].title;
  const result = combine(pri, sec, "vonyc");
  assert.equal(result.tracks[4].title, pri[4].title);
  assert.equal(result.tracks[4].startSeconds, undefined);
  assert.equal(result.tracks[8].startSeconds, 480);
  assert.ok(result.conflicts);
  const entry = { id: "test", show: "vonyc" };
  reconcile(entry, { PRI: source(pri) }, start);
  const before = structuredClone(entry);
  const next = reconcile(entry, { PRI: source(pri.slice(0, 4)) }, later(1));
  assert.deepEqual(next.rejected, ["PRI"]);
  assert.deepEqual(entry, before);
});

test("feed structure, channel, contents and media are independently checked", () => {
  const body = rows().map((t, i) => (i + 1) + " Artist - " + t.title).join("<br>");
  const xml = '<rss xmlns:itunes="urn:itunes" xmlns:content="urn:content"><channel>' +
    '<title>Perfecto Podcast</title><itunes:author>Paul Oakenfold</itunes:author>' +
    '<item><title>Planet Perfecto Podcast 842</title><guid>842</guid><pubDate>Thu, 17 Dec 2026 08:00:00 +0000</pubDate>' +
    '<itunes:duration>58:01</itunes:duration><enclosure url="https://traffic.libsyn.com/episode.mp3?dest-id=13439" type="audio/mpeg"/>' +
    '<content:encoded><![CDATA[Playlist: Episode 841<br>' + body + '</content:encoded></item></channel></rss>'.replace('</content:', ']]></content:');
  const [item] = parseFeed("perfecto", xml).items;
  assert.ok(item.audio);
  assert.throws(() => rssTracks("perfecto", item), /conflict/);
  assert.equal(rssTracks("perfecto", parseFeed("perfecto", xml.replace("Episode 841", "Episode 842")).items[0]).length, 12);
  assert.throws(() => parseFeed("perfecto", xml.slice(1)), /xml/);
  assert.throws(() => parseFeed("perfecto", xml.replace("Paul Oakenfold", "Artist")), /publisher/);
  assert.ok(!parseFeed("perfecto", xml.replace("traffic.libsyn.com", "example.org")).items[0].audio);
});

test("ten CueNation identifiers and all primary formats retain supplied times", () => {
  for (const [id, title] of Object.entries(titles)) {
    const name = title + (id === "gdjb" ? "" : " 123") + " (2026-12-25)";
    const listing = cueListings(id, '<a href="/?page=tracklist&amp;folder=' + sources[id].cue +
      '&amp;filename=episode.cue" title="' + name + '">')[0];
    const html = '<title>' + name + '</title>' + rows().map((t, i) =>
      '<tr><td class="timeindex grayed">[' + i + ':00]</td><td class="performertitle">Artist - ' + t.title + '</td></tr>').join("");
    assert.equal(cueTracks(id, html, listing)[0].startSeconds, 0);
  }
  const lines = rows().map((t, i) => i + ":00 Artist - " + t.title);
  assert.equal(parseNotes("abgt", lines.join("\n"))[0].startSeconds, 0);
  assert.equal(parseNotes("resonation", lines.join("<br>"))[1].startSeconds, 60);
  const html = lines.map(line => "<li>" + line + "</li>").join("");
  assert.equal(articleTracks({ show: "asot", number: 1308 }, "<title>ASOT 1308</title><ol>" + html + "</ol>")[1].startSeconds, 60);
  const url = "https://futuresoundofegypt.com/blogs/blog/future-sound-of-egypt-994-with-aly-fila";
  assert.equal(articleTracks({ show: "fsoe", number: 994 }, '<link rel="canonical" href="' +
    url + '"><div class="article__content rte">' + html + '</div>', url)[1].startSeconds, 60);
});


function fixture() {
  const snapshot = { shows: { shows: [], updatedAt: iso(start) }, episodes: [], stats: aggregateStats([], iso(start)) };
  let previous = {};
  return { snapshot, async run(now, fetchImpl = empty) {
    const report = new Monitor(previous, now);
    const client = fakeClient(fetchImpl);
    const result = await collect(snapshot, client, report, now);
    previous = report.finish(result.changed ? "saved" : "no-change", client.stats);
    validateReport(previous);
    return { report, result, previous };
  } };
}

test("a skipped threshold, day 30 secondary restoration and a gap beyond day 65 keep the same managed identity", async () => {
  const { snapshot, run } = fixture();
  const first = await run(start);
  assert.equal(first.report.run.created, 20);
  const find = id => snapshot.shows.shows.find(s => s.id === id);
  const entry = find("vonyc").occurrences[0], reference = TranceSchedule.reference(entry);
  const at = n => new Date(reference + n * day);
  const confirmed = find("abgt").occurrences[0];
  Object.assign(confirmed, { title: "Group Therapy 709", status: "CONFIRMED",
    videoId: "12345678901", startsAt: confirmed.expectedStart });
  const before = await run(new Date(+at(15) - 1));
  assert.ok(!entry.hidden);
  assert.ok(before.report.run.checks.some(c => c.episode === entry.id && c.operation === "youtube-replay"));
  const expired = await run(at(16));
  assert.equal(entry.hidden, true);
  assert.ok(!expired.report.run.checks.some(c => c.episode === entry.id && c.operation.includes("primary")));
  assert.ok(expired.previous.issues.some(i => i.episode === entry.id && i.code === "missing-primary"));
  const title = "Vonyc Sessions 1050 (2026-12-20)";
  const fetchCue = async url => {
    if (url.includes("folder=vonyc")) {
      if (url.includes("page=cues")) return new Response('<a href="/?page=tracklist&amp;folder=vonyc&amp;filename=1050.cue" title="' + title + '">');
      return new Response('<title>' + title + '</title>' + rows().map(t =>
        '<tr><td class="performertitle">Artist - ' + t.title + '</td></tr>').join(""));
    }
    return empty(url);
  };
  const restored = await run(at(30), fetchCue);
  assert.equal(snapshot.episodes.length, 1);
  assert.equal(snapshot.episodes[0].id, entry.id);
  assert.ok(!entry.hidden && !find("vonyc").occurrences.includes(entry));
  assert.equal(TranceSchedule.reference(entry), reference);
  assert.ok(restored.report.run.resolved.some(s => s.includes("missing-evidence") && s.includes(entry.id)));
  assert.ok(restored.previous.issues.some(i => i.episode === entry.id && i.code === "missing-primary"));
  assert.ok(!restored.report.run.checks.some(c => c.episode === entry.id && /replay|primary/.test(c.operation)));
  const lost = await run(at(110));
  assert.ok(lost.report.run.recovery.some(r => r.expired > 0));
  assert.equal(snapshot.episodes.length, 1);
  assert.ok(!confirmed.hidden);
  assert.ok(lost.previous.issues.some(i => i.episode === confirmed.id && i.code === "missing-list"));
  assert.ok(lost.previous.issues.some(i => i.code === "missing-evidence" && i.level === "maintenance" && i.missingList));
  assert.ok(!lost.report.run.checks.some(c => c.episode === entry.id));
  const saved = JSON.stringify(snapshot);
  assert.equal((await run(at(110))).result.changed, false);
  assert.equal(JSON.stringify(snapshot), saved);
});

function video(id, videoId, title, publishedAt, liveStreamingDetails) {
  return { id: videoId, snippet: { title, channelId: sources[id].channel, publishedAt, liveBroadcastContent: "none" },
    contentDetails: { duration: "PT1H" }, status: { privacyStatus: "public", uploadStatus: "processed" }, liveStreamingDetails };
}

test("batched metadata is reused, owner is mandatory and early or short videos are not replays", async () => {
  const { show, entries, report } = setup("resonation");
  const raw = video(show.id, "abcdefghijk", "Resonation Radio 317", iso(start),
    { scheduledStartTime: entries[0].expectedStart });
  entries[0].videoId = raw.id;
  const urls = [];
  const client = fakeClient(async (url, options) => {
    urls.push(url);
    assert.ok(!url.includes("fixture-secret"));
    assert.equal(options.headers["X-Goog-Api-Key"], "fixture-secret");
    return Response.json({ items: url.includes("/videos?") ? [raw] : [
      { id: { videoId: raw.id }, snippet: raw.snippet },
      { id: { videoId: "12345678901" }, snippet: { ...raw.snippet, title: "Unrelated live set" } },
    ] });
  });
  const results = await youtube(client, [{ show, entries }], report, start, settings);
  assert.equal(urls.length, 3);
  assert.equal(new URL(urls[2]).searchParams.get("id"), raw.id);
  assert.equal(results.get(show.id)[0].playable, false);
  assert.ok(!videoItem("prismatic", raw, start));
  assert.ok(!videoItem(show.id, { ...raw, contentDetails: { duration: "PT6M" } }, later(10)));
  assert.ok(!videoItem(show.id, { ...raw, status: { privacyStatus: "private" } }, later(10)));
});

test("RSS first, then YouTube and a replacement yield one play history, direct PRI times, and one saved release", async () => {
  const { snapshot, run } = fixture();
  await run(start);
  const number = 317, title = "Resonation Radio 317";
  const published = "2026-12-23T19:00:00.000Z";
  const audio = "https://corstenscountdown.radiopush.net/episode.m4a";
  let videoId, feedUnavailable = false;
  const feed = '<rss xmlns:itunes="urn:itunes"><channel><title>Resonation Radio</title>' +
    '<itunes:author>Ferry Corsten</itunes:author><item><title>' + title + '</title><guid>317</guid>' +
    '<itunes:duration>3456</itunes:duration><pubDate>' + published + '</pubDate><enclosure type="audio/x-m4a" url="' +
    audio + '"/><description><![CDATA[Tracklist:<br>' + rows().map((t, i) => i + ':00 Artist - ' +
      t.title + '<br>').join("") + ']]></description></item></channel></rss>';
  const request = async url => {
    if (url === sources.resonation.feed) return feedUnavailable ? new Response(" ") : new Response(feed);
    if (url === audio) return new Response("ID3 audio", { status: 206, headers: {
      "content-type": "audio/mp4", "content-range": "bytes 0-8/45900000" } });
    if (videoId && url.includes("youtube.googleapis.com")) {
      const raw = video("resonation", videoId, title, published,
        { scheduledStartTime: published, actualEndTime: "2026-12-23T20:00:00Z" });
      if (url.includes("/videos?")) return Response.json({ items: [raw] });
      if (url.includes(sources.resonation.channel)) return Response.json({
        items: [{ id: { videoId }, snippet: raw.snippet }] });
    }
    return empty(url);
  };
  await run(later(4), request);
  const [entry] = snapshot.episodes;
  assert.equal(entry.number, number);
  assert.equal(entry.podcast.url, audio);
  assert.equal(entry.timing, "PRI");
  assert.equal(entry.tracklist[1].startSeconds, 60);
  assert.ok(!TranceStats.hasChapter(entry, entry.tracklist[1]));
  videoId = "abcdefghijk";
  await run(later(5), request);
  assert.ok(TranceStats.hasChapter(entry, entry.tracklist[1]));
  assert.equal(entry.broadcast.videoId, videoId);
  videoId = "b1234567890";
  feedUnavailable = true;
  await run(later(6), request);
  assert.equal(entry.broadcast.videoId, videoId);
  assert.equal(entry.podcast.url, audio);
  assert.equal(entry.tracklist[1].startSeconds, 60);
  assert.equal(snapshot.episodes.length, 1);
  assert.equal(snapshot.stats.years["2026"].totalTrackplays, 12);
  assert.equal(TranceStats.playHistory(snapshot.episodes, "2026", snapshot.stats.years["2026"].tracks[0]).length, 1);
});

test("monitor counts distinct executions, isolates failures, records recovery and prunes only old details", async () => {
  let previous = {};
  const fail = () => { throw new Error("authorization: Bearer fixture-secret https://site.test/?token=bad"); };
  for (let i = 0; i < 4; i++) {
    const report = new Monitor(previous, later(i));
    for (let n = 0; n < 2; n++) await report.check("ptr", "rss-feed", null, fail);
    await report.check("ptr", "cue-index", null, async () => true);
    previous = report.finish("no-change");
    const [issue] = previous.issues.filter(x => x.code === "source");
    assert.equal(issue.count, i + 1);
    assert.equal(issue.level, i < 2 ? "warning" : "maintenance");
    assert.ok(!JSON.stringify(previous).includes("fixture-secret"));
  }
  const gap = new Monitor(previous, later(98));
  const output = gap.finish("no-change");
  assert.equal(output.runs.length, 1);
  assert.ok(output.issues.some(i => i.code === "source"));
  const recovery = new Monitor(output, later(98));
  await recovery.check("ptr", "rss-feed", null, async () => true);
  assert.deepEqual(recovery.run.resolved, ["gap/workflow/schedule", "source/ptr/rss-feed"]);
  assert.ok(!publicTitle("Show 4 https://example.test/?token=hidden").includes("hidden"));
  assert.throws(() => validateReport({ runs: [], issues: [], cookie: "foo" }));
  const failed = recovery.finish("failed");
  assert.equal(failed.lastSave, output.lastSave);
  assert.equal(failed.runs.at(-1).status, "failed");
});

test("a retry and a reused failure make one issue, while blank bodies and invalid layouts cannot erase good data", async () => {
  let calls = 0;
  const client = fakeClient(async () => { calls++; throw new DOMException("secret", "TimeoutError"); });
  const report = new Monitor({}, start);
  const action = () => client.get("https://cuenation.com/");
  await report.check("gdjb", "cue-index", null, action);
  await report.check("gdjb", "cue-index", null, action);
  assert.equal(calls, 2);
  assert.equal([...report.issues.values()][0].count, 1);
  assert.equal([...report.issues.values()][0].reason, "timeout");
  await assert.rejects(fakeClient(async () => new Response(" ")).get("https://cuenation.com/"), /empty/);
  assert.throws(() => cueListings("gdjb", "<h1>Success</h1>"), SourceError);
});

test("the sole schedule agrees with monitoring and Pages explicitly stages the unlinked monitor", async () => {
  const workflows = new URL("../.github/workflows/", import.meta.url);
  const contents = await Promise.all((await fs.readdir(workflows)).filter(n => n.endsWith(".yml"))
    .map(n => fs.readFile(new URL(n, workflows), "utf8")));
  const cron = contents.flatMap(s => [...s.matchAll(/cron:\s*"(.+)"/g)].map(m => m[1]));
  assert.deepEqual(cron, [settings.minute + " " + settings.utcHours.join(",") + " * * *"]);
  assert.equal(settings.utcHours[1] - settings.utcHours[0], 12);
  assert.ok(contents.some(s => s.includes("workflow_dispatch:") && s.includes("cancel-in-progress: false") &&
    s.includes("uses: ./.github/workflows/pages.yml") && s.includes("data/monitoring.json")));
  assert.ok(contents.some(s => s.includes("cp monitoring.html monitoring.js") && s.includes("sha256sum -c")));
  for (const file of ["index.html", "app.js"]) assert.doesNotMatch(await fs.readFile(file, "utf8"), /monitoring\.html/);
  const html = await fs.readFile("monitoring.html", "utf8");
  assert.match(html, /noindex/);
  assert.doesNotMatch(html + await fs.readFile("monitoring.js", "utf8"), /innerHTML|api_key|github_token/i);
});


test("legacy credit annotations and automatic secondary timings survive repeated checks and official takeover", () => {
  const entry = { show: "fsoe", number: 993, date: "2026-12-16", tracklist: rows(),
    sources: ["https://futuresoundofegypt.com/blogs/blog/episode"] };
  entry.tracklist[3].guest = "Verified guest";
  const SEC = source(rows(12, true));
  reconcile(entry, { SEC }, start);
  assert.equal(entry.timing, "SEC");
  const saved = JSON.stringify(entry);
  reconcile(entry, { SEC }, later(1));
  assert.equal(JSON.stringify(entry), saved);
  const official = rows();
  official[7].startSeconds = 11;
  reconcile(entry, { PRI: source(official) }, later(2));
  assert.deepEqual(entry.tracklist.filter(t => t.startSeconds != null).map(t => t.startSeconds), [11]);
  assert.equal(entry.tracklist[3].guest, "Verified guest");
});

test("an assigned replay ID changes without reviving an old stream or a second occurrence", () => {
  const { show, entries, accept } = setup("resonation");
  const first = entries[0], title = "Resonation Radio 317";
  accept(event(title, first.expectedStart));
  streams(show, entries, start);
  assert.ok(first.streams.youtube);
  const other = event(title, first.expectedStart, "abc12345678");
  matchItems(show, entries, [other], later(4), new Monitor({}, later(4)));
  assert.equal(first.videoId, other.external);
  assert.equal(first.streams.youtube, first.videoId);
  assert.equal(entries.length, 2);
});

test("a previous failure before saving and a verified deployment are reported separately", async () => {
  const { previousRuns } = await import("./monitor.mjs");
  const prior = new Monitor({}, start, settings, { GITHUB_RUN_ID: "8", GITHUB_RUN_ATTEMPT: "1" }).finish("saved");
  const monitor = new Monitor(prior, later(1), settings, { GITHUB_RUN_ID: "10", GITHUB_RUN_ATTEMPT: "1" });
  await previousRuns(monitor, async url => Response.json(url.endsWith("/jobs") ? {
    jobs: [{ name: "deploy / deploy", steps: [{ name: "Verify published files", conclusion: "success" }] }],
  } : { workflow_runs: [9, 8].map(id => ({ id, run_attempt: 1, status: "completed",
    conclusion: "failure", created_at: iso(later(0.5)) })) }));
  const next = monitor.finish("no-change");
  assert.ok(next.issues.some(i => i.code === "missing-report" && i.level === "maintenance"));
  assert.equal(next.runs[0].deployment, "verified");
  validateReport(next);
});

test("provider throttling does not count unattempted checks as new failures", async () => {
  const report = new Monitor({}, start);
  const client = fakeClient(async () => new Response(null, { status: 429 }));
  for (const id of ["asot", "gdjb"]) {
    await report.check(id, "cue-index", null, () => client.get("https://cuenation.com/?folder=" + id));
  }
  assert.equal(client.stats.requests, 1);
  assert.equal(report.issues.size, 1);
  assert.equal(report.run.checks.at(-1).outcome, "skipped");
});

test("all ten retain regular replacements, off-slot specials and a unique identity across listings", () => {
  for (const [id, title] of Object.entries(titles)) {
    const { show, entries } = setup(id);
    const podcast = TranceShows.shows[id].podcast;
    const scheduled = entries[0].expectedStart;
    const provider = sources[id].details ?? "rss";
    const item = { provider, external: "12345678901", scheduled,
      title: title + " Anniversary Special", published: entries[0].date + "T12:00:00Z" };
    const now = later(6);
    const report = new Monitor({}, now);
    const extra = { ...item, title: title + " Extra Festival Special", external: "22222222222",
      published: "2026-12-22T16:00:00Z", scheduled: podcast ? undefined : "2026-12-22T16:00:00Z" };
    for (let run = 0; run < 2; run++) {
      matchItems(show, entries, [item, extra], now, report);
    }
    assert.equal(entries[0].special, true, id);
    assert.equal(entries.length, 3, id);
    assert.ok(entries[2].extra);
    if (sources[id].replays.length === 2) {
      const other = provider === "rss" ? "youtube" : "rss";
      matchItems(show, entries, [{ ...extra, scheduled: undefined,
        provider: other, external: "33333333333" }], now, report);
      assert.equal(entries.length, 3, id);
    }
    const conflict = { ...item, external: "44444444444", title: title + " Year Mix" };
    matchItems(show, entries, [conflict], now, report);
    assert.ok([...report.issues.values()].some(i => i.code === "ambiguous"), id);
    assert.equal(entries[0].title, item.title);
    assert.equal(entries.length, 3);
  }
});

test("an incomplete refresh cannot erase specific credits, labels or exact supplied times", () => {
  const entry = { id: "test", show: "resonation" };
  const pri = rows(12, true);
  pri[2].label = "Label";
  reconcile(entry, { PRI: source(pri) }, start);
  const fresh = rows(12, true);
  delete fresh[2].startSeconds;
  fresh[5].title = "Corrected title";
  reconcile(entry, { PRI: source(fresh) }, later(1));
  assert.equal(entry.tracklist[2].label, "Label");
  assert.equal(entry.tracklist[2].startSeconds, 120);
  assert.equal(entry.tracklist[5].title, fresh[5].title);
  fresh[3] = { artist: "ID", title: "ID" };
  assert.deepEqual(reconcile(entry, { PRI: source(fresh) }, later(2)).rejected, ["PRI"]);
  assert.equal(entry.tracklist[3].title, "Song 3");
});

test("an ended schedule alone cannot establish replay availability", () => {
  const raw = video("resonation", "12345678901", "Resonation Radio 317", iso(start),
    { scheduledStartTime: iso(start) });
  assert.equal(videoItem("resonation", raw, later(1)).playable, false);
  raw.liveStreamingDetails.actualEndTime = iso(+start + 3600000);
  assert.equal(videoItem("resonation", raw, later(1)).playable, true);
});

test("a missing prepared slot is repairable at startup and mandatory before promotion", async () => {
  const { validateSnapshot } = await import("./snapshot.mjs");
  const { snapshot, run } = fixture();
  await run(start);
  const show = snapshot.shows.shows.find(s => s.id === "prismatic");
  const missing = show.occurrences.pop();
  const checks = { aggregateStats };
  assert.throws(() => validateSnapshot(snapshot, checks), /Missing prepared slots/);
  validateSnapshot(snapshot, { ...checks, repairSchedule: true });
  await run(start);
  assert.deepEqual(show.occurrences.at(-1), missing);
  validateSnapshot(snapshot, checks);
  assert.equal((await run(start)).result.changed, false);
});

test("a completed replacement video and its unavailable announcement share one record", () => {
  const { show, entries, accept } = setup("resonation");
  const first = entries[0];
  const stream = event("Resonation Radio 317", first.expectedStart, "12345678901", { playable: false });
  accept(stream);
  const replacement = event(stream.title, undefined, "12345678902", {
    playable: true, published: "2026-12-24T01:00:00Z" });
  const matches = matchItems(show, entries, [replacement, stream], later(5), new Monitor({}, later(5)));
  assert.equal(matches.length, 1);
  assert.equal(matches[0].entry, first);
  assert.equal(first.videoId, stream.external);
  assert.equal(matches[0].item.external, replacement.external);
  assert.equal(entries.length, 2);
});

test("an ordinary missing listing and a protected edit do not create a retrieval failure", async () => {
  const report = new Monitor({}, start);
  await report.check("asot", "article-primary", null, () => { throw new SourceError("http", 404); }, true);
  await report.check("asot", "reconcile", null, () => { throw new SourceError("manual"); });
  assert.deepEqual(report.run.checks.map(c => c.outcome), ["pending", "skipped"]);
  assert.equal(report.issues.size, 0);
  await report.check("asot", "reconcile", null, () => { throw new SourceError("conflict"); });
  assert.equal(report.failed.size, 0);
  assert.equal([...report.issues.values()][0].code, "discrepancy");
  report.ambiguous("ptr", { title: "Pure Trance Radio Special", external: "abc", provider: "rss" }, []);
  const saved = report.finish("no-change");
  assert.equal(saved.runs.at(-1).findings.length, 2);
  validateReport(saved);
});

function cueIndex(folder, title) {
  return new Response('<a href="/?page=tracklist&amp;folder=' + folder + '&amp;filename=episode.cue" title="' + title + '">');
}

test("all nine numbered shows compare listings on activation without fetching historical details", async () => {
  const { run, snapshot } = fixture();
  const calls = [];
  const activation = later(1);
  const delayed = video("perfecto", "video000842", "Planet Perfecto 842", iso(activation));
  const collectSample = async url => {
    calls.push(url);
    if (url.includes(sources.perfecto.channel)) return Response.json({
      items: [{ id: { videoId: delayed.id }, snippet: delayed.snippet }],
    });
    if (url.includes("/videos?")) return Response.json({ items: [delayed] });
    if (url === sources.perfecto.feed) return new Response(
      '<rss xmlns:itunes="urn:itunes"><channel><title>Perfecto Podcast</title>' +
      '<itunes:author>Paul Oakenfold</itunes:author><item><title>Planet Perfecto Podcast 842</title>' +
      '<guid>842</guid><pubDate>Thu, 17 Dec 2026 08:00:00 +0000</pubDate></item></channel></rss>');
    if (url.includes("folder=planetperfecto")) return cueIndex("planetperfecto", "Planet Perfecto 834 (2026-10-26)");
    return empty(url);
  };
  const { report, previous } = await run(activation, collectSample);
  assert.equal(calls.filter(u => u.includes("page=cues")).length, 9);
  assert.equal(calls.filter(u => u === sources.perfecto.feed).length, 1);
  assert.ok(!calls.some(u => u.includes("page=tracklist")));
  assert.equal(report.run.checks.filter(c => c.operation === "episode-numbers").length, 9);
  assert.equal(previous.issues.find(i => i.code === "source-gap").difference, 8);
  const queue = snapshot.shows.shows.find(s => s.id === "perfecto").occurrences;
  assert.deepEqual(queue.map(e => e.number), [null, null]);
  assert.ok(report.run.checks.some(c => c.show === "perfecto" && c.reason === "before-activation"));
  const second = await run(later(1.5), collectSample);
  assert.equal(second.result.changed, false);
  assert.equal(second.previous.issues.find(i => i.code === "source-gap").difference, 8);
  assert.equal(snapshot.episodes.length, 0);
});

test("GDJB player needs both a live schedule and show identity, never confirms a generic slot", async () => {
  const marker = '<p class="gdjb-live-schedule">Every Thursday</p>';
  for (const [html, ok] of [
    [marker + '<h1>Global <b>DJ</b>&nbsp;Broadcast</h1>', true],
    [marker + 'Markus Schulz <audio id="gdjb-audio"></audio>', true],
    [marker, false], ["Global DJ Broadcast", false],
  ]) {
    const show = { id: "gdjb" }, report = new Monitor({}, start);
    assert.deepEqual(await gdjb(fakeClient(() => new Response(html)), show, report), []);
    assert.equal(!!show.player, ok);
    assert.equal(report.failed.size, ok ? 0 : 1);
  }
});

test("source gap uses the published RSS number despite held notes, survives outages and clears below three", async () => {
  const { run, snapshot } = fixture();
  await run(start);
  const feed = '<rss xmlns:itunes="urn:itunes"><channel><title>Perfecto Podcast</title>' +
    '<itunes:author>Paul Oakenfold</itunes:author><item><title>Planet Perfecto Podcast 842</title>' +
    '<guid>842</guid><pubDate>Thu, 24 Dec 2026 08:00:00 +0000</pubDate>' +
    '<description>Playlist: Episode 841</description></item></channel></rss>';
  let cue = 834, feedDown = false;
  const calls = [];
  const request = async url => {
    calls.push(url);
    if (url === sources.perfecto.feed) return new Response(feedDown ? "broken XML" : feed);
    if (url.includes("folder=planetperfecto")) return cue ?
      cueIndex("planetperfecto", "Paul Oakenfold - Planet Perfecto " + cue + " (2026-10-26)") : empty(url);
    return empty(url);
  };
  const check = async () => {
    calls.length = 0;
    const { previous, report } = await run(later(5), request);
    assert.equal(calls.filter(u => u === sources.perfecto.feed).length, 1);
    assert.equal(calls.filter(u => u.includes("folder=planetperfecto")).length, 1);
    assert.equal(snapshot.episodes.length, 0);
    return { findings: previous.issues.filter(i => i.code === "source-gap"), report };
  };
  const first = await check();
  assert.ok(first.report.run.checks.some(c => c.operation === "rss-primary" && c.reason === "conflict"));
  const [warning] = first.findings;
  assert.equal(warning.show, "perfecto");
  assert.equal(warning.primaryNumber, 842);
  assert.equal(warning.secondaryNumber, 834);
  assert.equal(warning.behind, "SEC");
  assert.equal(warning.difference, 8);
  assert.equal(warning.level, "warning");
  const before = structuredClone(snapshot);
  cue = 838;
  const repeat = await check();
  assert.equal(repeat.findings.length, 1);
  assert.equal(repeat.findings[0].count, 2);
  assert.equal(repeat.findings[0].difference, 4);
  cue = null;
  assert.deepEqual((await check()).findings, repeat.findings);
  feedDown = true;
  cue = 840;
  assert.deepEqual((await check()).findings, repeat.findings);
  feedDown = false;
  const recovered = await check();
  assert.equal(recovered.findings.length, 0);
  assert.ok(recovered.report.run.resolved.includes(warning.key));
  assert.deepEqual(snapshot, before);
});

test("numbered article and verified recent YouTube listings are compared in both directions", async () => {
  const { run } = fixture();
  await run(start);
  const videoList = [
    video("prismatic", "abcd1234567", "PRISMATIC by Tiësto 050", iso(later(-2))),
    video("prismatic", "abcd1234568", "PRISMATIC by Tiësto 060", iso(start),
      { scheduledStartTime: iso(later(12)) }),
    video("prismatic", "abcd1234569", "PRISMATIC by Tiësto Extra Special", iso(later(-1))),
  ];
  const { previous } = await run(later(6), async url => {
    if (url === sources.asot.index) return new Response('<a href="https://www.astateoftrance.com/listen-now-asot-1308/">');
    if (url.includes("folder=asot")) return cueIndex("asot", "ASOT 1312 (2026-12-15)");
    if (url.includes("folder=prismatic")) return cueIndex("prismatic", "PRISMATIC 046 (2026-11-12)");
    if (url.includes(sources.prismatic.channel)) return Response.json({
      items: videoList.map(v => ({ id: { videoId: v.id }, snippet: v.snippet })),
    });
    if (url.includes("/videos?")) return Response.json({ items: videoList });
    return empty(url);
  });
  const results = previous.issues.filter(i => i.code === "source-gap")
    .map(i => [i.show, i.provider, i.primaryNumber, i.secondaryNumber, i.behind, i.difference]);
  assert.deepEqual(results, [["asot", "article", 1308, 1312, "PRI", 4], ["prismatic", "youtube", 50, 46, "SEC", 4]]);
});

test("source gaps exclude date-only series, unnumbered, cancelled, unreleased and extra items", () => {
  const report = new Monitor({}, start);
  const pri = [{ number: 30 }, { number: 39 }, { number: 40 }, { number: 50, published: iso(later(1)) },
    { number: 51, upcoming: true }, { title: "Planet Perfecto Anniversary Special" }];
  const entries = [{ number: 39, status: "CANCELLED" }, { number: 40, extra: true }];
  const sec = [{ number: 27 }, { number: 70, date: "2027-01-01" }];
  compareListings("gdjb", [], [{ number: 300 }], sec, report);
  assert.equal(report.run.checks.length, 0);
  compareListings("perfecto", entries, pri, sec, report);
  assert.equal(report.run.checks.at(-1).difference, 3);
  assert.equal(report.issues.size, 1);
  compareListings("perfecto", entries, [], sec, report);
  assert.equal(report.run.checks.at(-1).outcome, "skipped");
  const custom = new Monitor({}, start, { ...settings, episodeGapWarning: 4 });
  compareListings("perfecto", entries, pri, sec, custom);
  assert.equal(custom.issues.size, 0);
  validateReport(custom.finish("no-change"));
});

test("a local feed reader stall gets one retry on the original bytes and a distinct timeout reason", () => {
  const stalled = Object.assign(new Error("reader stalled"), { code: "ETIMEDOUT" });
  let first, calls = 0;
  const run = (command, args, options) => {
    calls++;
    if (!first) {
      first = options.input;
      throw stalled;
    }
    assert.equal(options.input, first);
    return JSON.stringify({ title: "Perfecto Podcast", author: "Paul Oakenfold", items: [
      { title: "Planet Perfecto 842", guid: "842", published: iso(start), media: {} },
    ] });
  };
  assert.equal(parseFeed("perfecto", "<rss/>", run).items[0].number, 842);
  assert.equal(calls, 2);
  calls = 0;
  assert.throws(() => parseFeed("perfecto", "<rss/>", () => { calls++; throw stalled; }), /xml-timeout/);
  assert.equal(calls, 2);
  calls = 0;
  assert.throws(() => parseFeed("perfecto", "<rss/>", () => { calls++; return "invalid"; }), /^Error: xml$/);
  assert.equal(calls, 1);
});

test("monitor compares matching sections, preserves original positions and screens public links and credits", () => {
  const PRI = rows(4), SEC = rows(4);
  PRI[1].title = "Track (Original Mix)";
  SEC[1].title = "Track (Club Mix)";
  SEC.splice(1, 0, { artist: "Intro", title: "https://example.test/?token=hidden" });
  const entry = { show: "asot", number: 1306, date: "2026-12-03",
    trackSources: { PRI: { tracks: PRI, legacy: true }, SEC: { tracks: SEC } } };
  const issues = [{ show: "asot", episode: "asot-1306", code: "discrepancy", conflicts: 1 }];
  const [result] = explainIssues(issues, [entry]);
  assert.equal(result.comparison.groups.length, 1);
  const [group] = result.comparison.groups;
  assert.deepEqual(group.pri.map(t => t.position), [2]);
  assert.deepEqual(group.sec.map(t => t.position), [2, 3]);
  assert.equal(group.sec[0].title, "(title withheld)");
  assert.match(group.sec[1].title, /Club Mix/);
  assert.match(group.pri[0].title, /Original Mix/);
  assert.ok(result.comparison.legacy);
  assert.equal(issues[0].comparison, undefined);
  assert.equal(explainIssues(issues, [])[0].comparison, undefined);
  assert.doesNotMatch(JSON.stringify(result), /hidden|example.test/);
  validateReport({ runs: [], issues: [result] });
  assert.throws(() => validateReport({ runs: [], issues: [{ ...result, cueLink: "https://example.test/" }] }));
});

test("multiple CueNation editions include safe listing names without selecting or fetching a candidate", async () => {
  const report = new Monitor({}, start);
  const entry = { show: "asot", number: 1300, date: "2026-10-22" };
  const candidates = ["ASOT 1300 XXL", "ASOT 1300 (ADE Edition)", "private@example.test"].map(title =>
    ({ number: 1300, title, url: "https://example.test/?untrusted" }));
  await secondary(null, entry, candidates, report);
  const result = report.finish("no-change");
  validateReport(result);
  assert.equal(result.issues[0].countCandidates, 3);
  assert.deepEqual(result.issues[0].listings.map(c => c.title), ["ASOT 1300 XXL", "ASOT 1300 (ADE Edition)", "(title withheld)"]);
  assert.doesNotMatch(JSON.stringify(result), /example.test|untrusted/);
});

test("a blocked change records only the protected position and the proposed source credit", async () => {
  const report = new Monitor({}, start);
  const entry = { show: "asot", number: 1304, tracklist: rows(12) };
  const before = structuredClone(entry);
  const SEC = source([{ artist: "Artist", title: "Intro", extra: "private" }, ...rows(12)]);
  await report.check("asot", "reconcile", entry, () => reconcile(entry, { SEC }, start));
  assert.deepEqual(entry, before);
  const saved = report.finish("no-change");
  validateReport(saved);
  const { blocked } = saved.issues[0];
  assert.equal(blocked.current.position, 1);
  assert.equal(blocked.proposed.position, 1);
  assert.equal(blocked.provider, "SEC");
  assert.match(blocked.proposed.title, /Intro/);
  assert.doesNotMatch(JSON.stringify(saved), /private/);
});
