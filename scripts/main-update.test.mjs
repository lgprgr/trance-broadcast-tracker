import { roster, replay } from "../shows.js";
import { episode as makeEpisode, credit } from "./model.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { day, settings, sources, windows, iso } from "./config.mjs";
import { prepare, matchItems, streams, scheduleCheck, classify } from "./occurrences.mjs";
import { Monitor, validateReport, publicTitle } from "./monitor.mjs";
import { requests, SourceError } from "./request.mjs";
import { parseFeed, rssTracks, parseNotes, articleTracks } from "./parsers.mjs";
import { youtube, videoItem, gdjb, primary } from "./providers.mjs";
import { collect, saveTracklist } from "./main-update.mjs";

const start = new Date("2026-12-20T15:00:00Z");
const later = days => new Date(+start + days * day);
const fakeClient = fn => requests(fn, "fixture-secret", async () => {});
const empty = async url => url.includes("youtube.googleapis.com") ? Response.json({ items: [] }) :
  new Response(null, { status: 404 });
const rows = (n = 12, timed = false) => Array.from({ length: n }, (_, i) =>
  ({ artist: "Artist", title: "Song " + i, ...(timed && { ytStartSeconds: i * 60 }) }));
const titles = {
  asot: "A State Of Trance", abgt: "Group Therapy", fsoe: "Future Sound of Egypt",
  gdjb: "Global DJ Broadcast", vonyc: "VONYC Sessions", resonation: "Resonation Radio",
  prismatic: "PRISMATIC by Tiësto", ptr: "Pure Trance Radio", perfecto: "Planet Perfecto", sunsets: "Sun:Sets",
};
function setup(id, now = start, upcoming = settings.upcoming) {
  const show = { id };
  const archive = [];
  prepare(show, archive, now, { ...settings, upcoming });
  // Matching fixtures focus on the two upcoming slots.
  const entries = archive.filter(e => TranceSchedule.reference(e) > +now);
  const report = new Monitor({}, now);
  const accept = (...items) => matchItems(show, entries, items, now, report);
  return { show, entries, archive, report, accept };
}
const event = (title, scheduled, external = "abcdefghijk", extra = {}) =>
  ({ title, scheduled, external, provider: "youtube", ...extra });

test("each active show gets the rolling window and two upcoming slots without invented metadata", () => {
  assert.equal(Object.keys(sources).length, 10);
  for (const id of Object.keys(sources)) {
    const { show, entries, archive } = setup(id);
    assert.equal(entries.length, 2);
    assert.equal(prepare(show, archive, start).added.length, 0);
    assert.equal(prepare(show, archive, new Date(TranceSchedule.reference(entries[0]))).added.length, 1);
    for (const e of archive) {
      assert.ok(windows(e, start).active);
      assert.equal(e.number, null);
      assert.ok(!e.title && !e.streams.length && !e.replays.length);
      assert.equal(e.status, "EXPECTED");
    }
    assert.equal(sources[id].streams.length, TranceShows.shows[id].podcast ? 0 : 1);
  }
  for (const id of ["tatw", "mi", "cc", "cl", "si", "gep", "efl"]) assert.ok(!sources[id]);
});

test("start and end use local clocks, midnight rollover, confirmed overrides and actual end", () => {
  const { show, entries, archive, accept } = setup("fsoe");
  const [first, second] = entries;
  assert.equal(iso(TranceSchedule.reference(first)), "2026-12-23T23:00:00.000Z");
  assert.equal(iso(TranceSchedule.regularStart("fsoe", "2027-04-07")), "2027-04-07T20:00:00.000Z");
  const item = event("Future Sound of Egypt 994", first.expectedStart);
  accept(item);
  accept({ ...item, scheduled: second.expectedStart });
  assert.equal(first.date, second.date);
  assert.equal(first.originalDate, "2026-12-23");
  assert.equal(first.id, "fsoe-2026-12-23");
  assert.equal(prepare(show, archive, later(5)).added.length, 0);
  accept({ ...item, scheduledEnd: "2026-12-24T01:30:00Z" });
  assert.equal(iso(TranceSchedule.reference(first)), "2026-12-24T01:30:00.000Z");
  accept({ ...item, actualEnd: "2026-12-23T23:05:00Z" });
  assert.equal(iso(TranceSchedule.reference(first)), "2026-12-23T23:05:00.000Z");
  assert.equal(second.status, "EXPECTED");
});

test("Friday podcasts have no visitor-dependent time, can arrive early, and do not inherit a live slot", () => {
  const { show, entries, archive, accept } = setup("prismatic");
  const [entry] = entries;
  const boundary = Date.parse("2026-12-26T00:00Z");
  for (const zone of ["Asia/Tokyo", "America/New_York"]) {
    const card = TranceSchedule.calendar(TranceSchedule.calendarShows([show], entries)[0], boundary - 1, zone).upcoming;
    assert.equal(card.date, "2026-12-25");
    assert.equal(card.live, false);
    assert.equal(TranceSchedule.calendar(TranceSchedule.calendarShows([show], entries)[0], boundary, zone).pending[0].id, entry.id);
  }
  const released = "2026-12-24T09:00:00.000Z";
  matchItems(show, entries, [{ provider: "rss", external: "guid", published: released,
    title: "Episode 051", number: 51 }], new Date(released), new Monitor({}, start));
  assert.equal(entry.releasedAt, released);
  assert.equal(entry.date, "2026-12-24");
  assert.equal(prepare(show, archive, later(4)).added.length, 1);
  assert.equal(entries[1].number, null);
  accept(event("PRISMATIC by Tiësto 051", undefined, "12345678901", { published: iso(start) }));
  assert.equal(entry.releasedAt, released);
  assert.equal(entry.status, "RELEASED");
  streams(show, entries, start);
  assert.ok(!entry.streams.length);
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
  assert.equal(TranceSchedule.calendar(TranceSchedule.calendarShows([show], entries)[0], +start, "UTC").upcoming.title, extra.title);
  const undated = event("Group Therapy Countdown Special", undefined, "12345678904", { upcoming: true });
  accept(undated);
  assert.equal(entries.length, 4); // Wait for a date before creating an ID.
  accept({ ...undated, scheduled: "2026-12-21T18:00:00Z" });
  assert.equal(entries.length, 5);
  assert.equal(TranceSchedule.calendar(TranceSchedule.calendarShows([show], entries)[0], +start, "UTC").upcoming.title, undated.title);
});

test("a cancellation keeps its ID and another slot is prepared", () => {
  const { show, entries, archive, accept } = setup("asot");
  const cancelled = event("A State of Trance 1309 cancelled", entries[0].expectedStart);
  accept(cancelled);
  assert.equal(entries[0].status, "CANCELLED");
  assert.equal(windows(entries[0], later(7)).open, false);
  assert.equal(prepare(show, archive, start).added.length, 1);
  assert.equal(prepare(show, archive, start).added.length, 0);
});

test("there is one configurable cutoff, including the exact start and excluding the exact end", () => {
  const { entries: [e] } = setup("vonyc");
  const end = TranceSchedule.reference(e);
  assert.equal(windows(e, end - 1).open, false);
  assert.equal(windows(e, end).open, true);
  for (const offset of [-1, 0, 1]) assert.equal(windows(e, end + settings.collectionDays * day + offset).open, offset < 0);
});

test("the requested window includes missed weeks, skips older gaps and respects an occupied original day", () => {
  const archive = [{ id: "asot-2026-12-03", show: "asot", date: "2026-12-04", originalDate: "2026-12-03" }];
  const show = { id: "asot" };
  const config = { ...settings, collectionDays: 30 };
  const now = new Date("2026-12-27T18:00:00Z");
  const added = prepare(show, archive, now, config).added;
  assert.deepEqual(added.map(e => e.date), ["2026-12-10", "2026-12-17", "2026-12-24", "2026-12-31", "2027-01-07"]);
  assert.equal(prepare(show, archive, now, config).added.length, 0);
  assert.deepEqual(prepare(show, [], now, { ...config, collectionDays: 7 }).added.map(e => e.date),
    ["2026-12-24", "2026-12-31", "2027-01-07"]);
  assert.deepEqual(prepare({ id: "efl" }, [], now, config).added, []);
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
  const info = {};
  assert.throws(() => rssTracks("perfecto", item, info), /conflict/);
  assert.equal(info.notesNumber, 841);
  assert.equal(rssTracks("perfecto", parseFeed("perfecto", xml.replace("Episode 841", "Episode 842")).items[0]).length, 12);
  assert.throws(() => parseFeed("perfecto", xml.slice(1)), /xml/);
  assert.throws(() => parseFeed("perfecto", xml.replace("Paul Oakenfold", "Artist")), /publisher/);
  assert.ok(!parseFeed("perfecto", xml.replace("traffic.libsyn.com", "example.org")).items[0].audio);
});

test("GDJB recovers the Classics Showcase separator typo without accepting arbitrary equals signs", () => {
  const item = {
    reference: "https://gdjb.podbean.com/e/classicsshowcase2027/",
    title: "Global DJ Broadcast Classics Showcase 2027",
    notes: "<p>21. Artist - First</p><p>22. Chicane featuring Moya Brennan = Saltwater (Tomski vs. Disco Citizens Remix)</p>" +
      "<p>23. Artist - Last</p>",
  };
  const tracks = rssTracks("gdjb", item);
  assert.deepEqual(tracks.map(t => t.title), ["First", "Saltwater (Tomski vs. Disco Citizens Remix)", "Last"]);
  assert.equal(tracks[1].artist, "Chicane featuring Moya Brennan");
  assert.throws(() => rssTracks("gdjb", { ...item, notes: item.notes.replace("Artist - First", "Artist = First") }),
    /Unrecognized GDJB credit/);
  assert.deepEqual(rssTracks("gdjb", { ...item, notes: item.notes.replace(" = ", " - ") }), tracks);
});

test("only YouTube descriptions contribute times, including zero", () => {
  const lines = rows().map((t, i) => i + ":00 Artist - " + t.title);
  assert.equal(parseNotes("abgt", lines.join("\n"))[0].ytStartSeconds, 0);
  assert.equal(parseNotes("resonation", lines.join("<br>"))[1].ytStartSeconds, 60);
  const html = lines.map(line => "<li>" + line + "</li>").join("");
  assert.equal(articleTracks({ show: "asot", number: 1308 }, "<title>ASOT 1308</title><ol>" + html + "</ol>")[1].ytStartSeconds, undefined);
  const url = "https://futuresoundofegypt.com/blogs/blog/future-sound-of-egypt-994-with-aly-fila";
  assert.equal(articleTracks({ show: "fsoe", number: 994 }, '<link rel="canonical" href="' +
    url + '"><div class="article__content rte">' + html + '</div>', url)[1].ytStartSeconds, undefined);
});


function fixture() {
  const snapshot = { shows: { ...structuredClone(roster), updatedAt: iso(start) }, episodes: [] };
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

test("missed checks recover regular slots and keep expired events out of collection", async () => {
  const { snapshot, run } = fixture();
  const first = await run(start);
  assert.equal(first.report.run.created, snapshot.episodes.length);
  const find = id => snapshot.episodes.find(e => e.show === id && TranceSchedule.reference(e) > +start);
  const entry = find("vonyc"), reference = TranceSchedule.reference(entry);
  const at = n => new Date(reference + n * day);
  const confirmed = find("abgt");
  Object.assign(confirmed, { title: "Group Therapy 709", status: "CONFIRMED",
    streams: [{provider:"youtube", target:"12345678901"}], announcedStart: confirmed.expectedStart });
  const before = await run(new Date(+at(settings.collectionDays) - 1));
  assert.equal(entry.status, "UNCONFIRMED");
  assert.ok(before.report.run.checks.some(c => c.episode === entry.id && c.operation === "youtube-replay"));
  const expired = await run(at(settings.collectionDays + 1));

  assert.equal(entry.status, "UNCONFIRMED");
  assert.ok(!expired.report.run.checks.some(c => c.episode === entry.id && c.operation.includes("primary")));
  assert.ok(expired.previous.issues.some(i => i.episode === entry.id && i.code === "missing-evidence"));
  assert.equal(TranceSchedule.reference(entry), reference);
  const lost = await run(at(110));
  assert.ok(lost.report.run.recovery.some(r => r.restored > 0));
  assert.ok(lost.report.run.recovery.every(r => r.dates.every(d => d.open)));
  assert.ok(snapshot.episodes.length > 20 && snapshot.episodes.every(e => !e.tracklist?.length));
  assert.equal(confirmed.status, "UNCONFIRMED");
  assert.ok(lost.previous.issues.some(i => i.episode === confirmed.id && i.code === "missing-evidence"));
  assert.ok(!lost.report.run.checks.some(c => c.episode === entry.id));
  const saved = JSON.stringify(snapshot);
  assert.equal((await run(at(110))).result.changed, false);
  assert.equal(JSON.stringify(snapshot), saved);
});

function video(id, videoId, title, publishedAt, liveStreamingDetails) {
  return { id: videoId, snippet: { title, channelId: sources[id].channel, publishedAt, liveBroadcastContent: "none" },
    contentDetails: { duration: "PT1H" }, status: { privacyStatus: "public", uploadStatus: "processed" }, liveStreamingDetails };
}

test("batched metadata is reused, owner is mandatory and early or undated live uploads are not replays", async () => {
  const { show, entries, report } = setup("resonation");
  const raw = video(show.id, "abcdefghijk", "Resonation Radio 317", iso(start),
    { scheduledStartTime: entries[0].expectedStart });
  entries[0].streams = [{provider:"youtube",target:raw.id}];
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
  assert.equal(videoItem(show.id, { ...raw, contentDetails: { duration: "PT6M" } }, later(10)).playable, false);
  assert.ok(!videoItem(show.id, { ...raw, status: { privacyStatus: "private" } }, later(10)));
});

test("RSS first, then YouTube and a replacement yield one play history, official times, and one saved release", async () => {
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
      raw.snippet.description = rows().map((t, i) => i + ":00 Artist - " + t.title).join("\n");
      if (url.includes("/videos?")) return Response.json({ items: [raw] });
      if (url.includes(sources.resonation.channel)) return Response.json({
        items: [{ id: { videoId }, snippet: raw.snippet }] });
    }
    return empty(url);
  };
  await run(later(4), request);
  const entry = snapshot.episodes.find(e => e.tracklist?.length);
  assert.equal(entry.number, number);
  assert.equal(replay(entry, "podcast").target, audio);
  assert.equal(entry.tracklistSource[0], sources.resonation.feed);
  assert.equal(entry.tracklist[1].ytStartSeconds, null);
  assert.ok(!TranceStats.hasChapter(entry, entry.tracklist[1]));
  videoId = "abcdefghijk";
  await run(later(5), request);
  assert.ok(TranceStats.hasChapter(entry, entry.tracklist[1]));
  assert.equal(replay(entry).target, videoId);
  videoId = "b1234567890";
  feedUnavailable = true;
  const conflict = await run(later(6), request);
  assert.equal(replay(entry).target, "abcdefghijk");
  assert.ok(conflict.previous.issues.some(i => i.reason === "conflict"));
  assert.equal(replay(entry, "podcast").target, audio);
  assert.equal(entry.tracklist[1].ytStartSeconds, 60);
  assert.equal(snapshot.episodes.filter(e => e.tracklist?.length).length, 1);
  const row = { ...entry.tracklist[0], perShow: { resonation: 1 } };
  assert.equal(TranceStats.playHistory(snapshot.episodes, "2026", row).length, 1);
});

test("monitor counts distinct executions, isolates failures, records recovery and prunes only old details", async () => {
  let previous = {};
  const fail = () => { throw new Error("authorization: Bearer fixture-secret https://site.test/?token=bad"); };
  for (let i = 0; i < 4; i++) {
    const report = new Monitor(previous, later(i));
    for (let n = 0; n < 2; n++) await report.check("ptr", "rss-feed", null, fail);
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
  const action = () => client.get(sources.gdjb.feed);
  await report.check("gdjb", "rss-feed", null, action);
  await report.check("gdjb", "rss-feed", null, action);
  assert.equal(calls, 2);
  assert.equal([...report.issues.values()][0].count, 1);
  assert.equal([...report.issues.values()][0].reason, "timeout");
  await assert.rejects(fakeClient(async () => new Response(" ")).get(sources.gdjb.feed), /empty/);
  assert.throws(() => parseFeed("gdjb", "<h1>Success</h1>"), SourceError);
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
  const update = await fs.readFile(new URL("update-data.yml", workflows), "utf8");
  const checker = await fs.readFile(new URL("check-replays.yml", workflows), "utf8");
  assert.match(update, /replays:\s+needs: update/);
  assert.ok(update.includes("revision: ${{ needs.update.outputs.revision }}"));
  assert.match(update, /deploy:\s+needs: \[update, replays\]\s+if: always\(\) && !cancelled\(\)/);
  assert.match(checker, /workflow_call:/);
  assert.ok(checker.includes("ref: ${{ inputs.revision }}"));
  assert.deepEqual(checker.match(/git add .+/g), ["git add data/replay_checks.json"]);
  assert.doesNotMatch(checker, /workflow_dispatch|force-push|--force|npm run update-data/);
  assert.ok(contents.some(s => s.includes("cp monitoring.html monitoring.js") && s.includes("sha256sum -c")));
  for (const file of ["index.html", "app.js"]) assert.doesNotMatch(await fs.readFile(file, "utf8"), /monitoring\.html/);
  const html = await fs.readFile("monitoring.html", "utf8");
  assert.match(html, /noindex/);
  assert.doesNotMatch(html + await fs.readFile("monitoring.js", "utf8"), /innerHTML|api_key|github_token/i);
});


test("an assigned replay ID changes without reviving an old stream or a second occurrence", () => {
  const { show, entries, accept } = setup("resonation");
  const first = entries[0], title = "Resonation Radio 317";
  accept(event(title, first.expectedStart));
  streams(show, entries, start);
  assert.ok(first.streams[0].target);
  const other = event(title, first.expectedStart, "abc12345678");
  matchItems(show, entries, [other], later(4), new Monitor({}, later(4)));
  assert.equal(first.streams[0].target, other.external);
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
    await report.check(id, "rss-feed", null, () => client.get("https://feed.podbean.com/" + id));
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
    const provider = sources[id].details;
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

test("an ended schedule alone cannot establish replay availability", () => {
  const raw = video("resonation", "12345678901", "Resonation Radio 317", iso(start),
    { scheduledStartTime: iso(start) });
  assert.equal(videoItem("resonation", raw, later(1)).playable, false);
  raw.liveStreamingDetails.actualEndTime = iso(+start + 3600000);
  assert.equal(videoItem("resonation", raw, later(1)).playable, true);
});

test("recent imported lists are checked and an old record cannot be changed by the writer", async () => {
  const { validateSnapshot } = await import("./snapshot.mjs");
  const { snapshot, run } = fixture();
  const copies = ["2026-12-17", iso(later(-settings.collectionDays - 7)).slice(0, 10)].map((date, i) => ({
    ...makeEpisode("asot", "asot-" + date, date), status: "RELEASED", number: 1308 - i, title: "Saved", tracklist: rows().map(credit),
  }));
  snapshot.episodes.push(...copies);
  const before = structuredClone(copies);
  const { report } = await run(start);
  const checked = report.run.checks.filter(c => c.operation === "article-primary").map(c => c.episode);
  assert.ok(checked.includes(copies[0].id));
  assert.ok(!checked.includes(copies[1].id));
  assert.deepEqual(copies[1], before[1]);
  validateSnapshot(snapshot, { previous: before });
  copies[1].title = "Unexpected rewrite";
  assert.throws(() => validateSnapshot(snapshot, { previous: before }), /outside collection window/);
});

test("extras use the rolling window even before the next regular slot", () => {
  const { show, entries, accept } = setup("abgt");
  assert.equal(entries[0].date, "2026-12-25");
  accept(event("Group Therapy Extra Special", "2026-10-19T19:00:00Z", "12345678901"),
    event("Group Therapy Extra Festival", "2026-12-22T19:00:00Z", "12345678902"));
  assert.deepEqual(entries.filter(e => e.extra).map(e => e.date), ["2026-12-22"]);
});

test("the roster keeps premiere dates and manual edits do not advance the schedule check", async () => {
  const { validateSnapshot } = await import("./snapshot.mjs");
  const { snapshot, run } = fixture();
  const { previous } = await run(start);
  const { shows } = snapshot;
  assert.ok(!("checkedAt" in shows));
  for (const show of shows.shows) {
    assert.equal(show.debut, TranceShows.shows[show.id].debut);
    assert.equal(!!show.finale, show.category === "archive");
    assert.deepEqual(Object.keys(show), Object.keys(roster.shows[0]));
  }
  shows.updatedAt = iso(later(12));
  snapshot.monitoring = previous;
  validateSnapshot(snapshot);
  assert.throws(() => validateSnapshot(snapshot, { scheduleAt: shows.updatedAt }), /Missing prepared slots/);
  delete shows.shows.find(s => s.id === "asot").debut;
  assert.throws(() => validateSnapshot(snapshot), /show debut/);
});

test("a failed GDJB check preserves existing links without copying them to new slots", async () => {
  const { snapshot, run } = fixture();
  const slots = () => snapshot.episodes.filter(e => e.show === "gdjb" && TranceSchedule.reference(e) > +start);
  const page = url => url.endsWith("/gdjb.html")
    ? new Response('<p class="gdjb-live-schedule">Global DJ Broadcast</p>') : empty(url);
  await run(start, page);
  assert.ok(slots().every(e => e.streams?.find(s => s.provider === "gdjb")));
  await run(later(5));
  assert.ok(slots()[1].streams[0].target);
  assert.ok(!slots()[2].streams.length);
  await run(later(5), page);
  assert.ok(slots()[2].streams[0].target);
});

test("collection leaves all seven archive registrations alone and rejects invalid rosters", async () => {
  const { validateSnapshot } = await import("./snapshot.mjs");
  const { snapshot, run } = fixture();
  await run(start);
  const closed = snapshot.shows.shows.filter(s => s.category === "archive");
  assert.equal(closed.length, 7);
  const before = structuredClone(closed);
  await run(later(2));
  assert.deepEqual(snapshot.shows.shows.filter(s => s.category === "archive"), before);
  assert.ok(!snapshot.episodes.some(e => closed.some(s => s.id === e.show)));
  validateSnapshot(snapshot);
  const efl = closed.find(s => s.id === "efl");
  for (const { id, finale } of closed) {
    const date = iso(Date.parse(finale) + day).slice(0, 10);
    assert.throws(() => validateSnapshot({ ...snapshot,
      episodes: [...snapshot.episodes, { show: id, date, id: id + "-" + date, tracklist: rows() }] }),
    /Outside show dates/);
  }
  efl.obsolete = "2027-01-01";
  assert.throws(() => validateSnapshot(snapshot), /Invalid archive registration/);
  delete efl.obsolete;
  efl.color = "red";
  assert.throws(() => validateSnapshot(snapshot), /Invalid show color/);
  snapshot.shows.shows = snapshot.shows.shows.filter(s => s !== efl);
  assert.throws(() => validateSnapshot(snapshot), /Unexpected show roster/);
});

test("a missing prepared slot is repairable at startup and mandatory before promotion", async () => {
  const { validateSnapshot } = await import("./snapshot.mjs");
  const { snapshot, run } = fixture();
  await run(start);
  const show = snapshot.shows.shows.find(s => s.id === "prismatic");
  const [missing] = snapshot.episodes.splice(snapshot.episodes.findLastIndex(e => e.show === show.id), 1);
  assert.throws(() => validateSnapshot(snapshot), /Missing prepared slots/);
  validateSnapshot(snapshot, { repairSchedule: true });
  await run(start);
  assert.deepEqual(snapshot.episodes.at(-1), missing);
  validateSnapshot(snapshot);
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
  assert.equal(first.streams[0].target, stream.external);
  assert.equal(matches[0].item.external, replacement.external);
  assert.equal(entries.length, 2);
});

test("GDJB player needs both a live schedule and show identity, never confirms a generic slot", async () => {
  const marker = '<p class="gdjb-live-schedule">Every Thursday</p>';
  for (const [html, ok] of [
    [marker + '<h1>Global <b>DJ</b>&nbsp;Broadcast</h1>', true],
    [marker + 'Markus Schulz <audio id="gdjb-audio"></audio>', true],
    [marker, false], ["Global DJ Broadcast", false],
  ]) {
    const { show, entries, report } = setup("gdjb");
    const events = await gdjb(fakeClient(() => new Response(html)), report);
    assert.deepEqual(events, ok ? [] : undefined);
    streams(show, entries, start, !!events);
    assert.equal(!!entries[0].streams?.find(s => s.provider === "gdjb"), ok);
    assert.equal(entries[0].status, "EXPECTED");
    assert.equal(report.failed.size, ok ? 0 : 1);
  }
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

test("broadcast drift counts episodes, prefers actual times and accepts a 15-minute margin", () => {
  const { entries } = setup("asot", start, 12);
  const since = entries.slice(0, 10);
  const at = (e, minutes) => iso(Date.parse(e.expectedStart) + minutes * 60000);
  const observed = since.map(e => ({ ...e, announcedStart: at(e, 60), actualStart: at(e, -15), actualEnd: at(e, 135) }));
  const check = (list = observed) => scheduleCheck("asot", list, later(98));
  assert.equal(check().missed, 0);
  const recent = observed.slice(-3);
  recent[0].actualStart = at(recent[0], 16);
  recent[1].actualEnd = at(recent[1], 104);
  recent[2].actualEnd = at(recent[2], 136);
  assert.equal(check(recent.slice(1)).part, undefined);
  assert.equal(check().part, "end");
  assert.equal(check().streak, 3);
  assert.equal(check().missed, 3);
  assert.equal(check().expected, at(recent[2], 120));
  assert.equal(check().observed, recent[2].actualEnd);
  assert.equal(check().part, "end");
  assert.equal(check([...recent, { ...since.at(-1), special: true }]).sample, 3);
  assert.equal(check([...recent, { ...since.at(-1), status: "CANCELLED" }]).sample, 3);
  assert.equal(check([{ ...since[0], announcedStart: at(since[0], 16) }]).missed, 1);
  assert.equal(check(since).checked, 0);
  assert.equal(scheduleCheck("asot", recent, start).sample, 0);
});

test("five separate podcast release date changes in ten slots raise a warning and age out", () => {
  const { entries } = setup("ptr", start, 12);
  const releases = entries.slice(0, 11).map((e, i) => ({
    ...e, releasedAt: iso(Date.parse(e.date) + (i < 10 && i % 2 === 0 ? day : 0) + 3600000),
  }));
  const check = list => scheduleCheck("ptr", list, later(100));
  assert.equal(check(releases.slice(0, 8)).part, undefined);
  const sample = check(releases.slice(0, 10));
  assert.equal(sample.part, "release");
  assert.equal(sample.missed, 5);
  assert.equal(sample.streak, 0);
  assert.equal(check(releases).part, undefined);
  assert.equal(check(releases).missed, 4);
});

test("the podcast feed owns the release date even when a video is published first", () => {
  const { entries, show } = setup("prismatic");
  const title = "PRISMATIC by Tiësto 051";
  const clip = event(title, undefined, "12345678901", { published: "2026-12-24T12:00:00Z" });
  const accept = item => matchItems(show, entries, [item], later(6), new Monitor({}, later(6)));
  assert.equal(accept(clip).length, 0);
  assert.ok(!entries[0].releasedAt && !entries[0].streams.length && !entries[0].number);
  const item = { title: "Episode 051", published: "2026-12-25T10:00:00Z", provider: "rss", external: "feed-51" };
  accept(item);
  assert.equal(accept(clip)[0].item.external, clip.external);
  assert.equal(entries[0].title, item.title);
  assert.equal(entries[0].streams.length, 0);
  assert.equal(entries[0].releasedAt, item.published);
  accept({ ...item, published: "2026-12-26T11:33:00Z" });
  assert.equal(entries[0].date, "2026-12-26");
  assert.equal(entries[0].originalDate, "2026-12-25");
  assert.ok(!entries[0].announcedStart);
});

test("complete lists replace a single source as a unit and protected scopes keep the saved version", () => {
  const { entries: [e], report } = setup("resonation");
  assert.deepEqual(e.verified, {});
  const save = tracks => saveTracklist(e, { tracks, url: sources.resonation.feed }, report);
  save(rows());
  assert.ok(e.tracklist.every(t => t.ytStartSeconds == null));
  const revised = rows(12, true);
  delete revised[3].ytStartSeconds;
  revised[6].title = "New name";
  save(revised);
  assert.deepEqual(e.tracklist, revised.map(credit));
  assert.equal(e.tracklistSource[0], sources.resonation.feed);
  assert.equal(e.tracklist[0].ytStartSeconds, 0);
  assert.equal(e.tracklist[3].ytStartSeconds, null);
  save(rows(10));
  assert.deepEqual(e.tracklist, revised.map(credit));
  assert.equal([...report.issues.values()][0].reason, "fragment");
  {
    e.verified = { tracklist: null };
    save(rows(14, true));
    assert.deepEqual(e.tracklist, revised.map(credit));
    assert.equal([...report.issues.values()][0].reason, "conflict");
    save(structuredClone(revised));
    assert.equal(report.issues.size, 0);
    e.verified = {};
  }
  e.tracklist[0].verified = { artist:null };
  e.tracklist[0].artist = "Corrected";
  save(rows(14, true));
  assert.equal(e.tracklist.length, 14);
  assert.equal(e.tracklist[0].artist, "Corrected");
  assert.equal(e.tracklist[6].title, "Song 6");
  validateReport(report.finish("saved"));
});

test("verified episode metadata stays protected and still reports changes", () => {
  const { entries, accept, report } = setup("abgt");
  const first = entries[0];
  const item = event("Group Therapy 709", first.expectedStart);
  accept(item);
  first.verified = { episode: null };
  const prior = structuredClone(first);
  accept({ ...item, scheduled: entries[1].expectedStart });
  assert.deepEqual(first, prior);
  assert.equal([...report.issues.values()][0].code, "protected");
  accept(item);
  assert.equal(report.issues.size, 0);
});

test("a missing confirmation appears after one day and resolves when airtime is observed", async () => {
  const { snapshot, run } = fixture();
  await run(start);
  const show = snapshot.shows.shows.find(s => s.id === "vonyc");
  const entry = snapshot.episodes.find(e => e.show === show.id && TranceSchedule.reference(e) > +start), end = TranceSchedule.reference(entry);
  const check = async days => (await run(new Date(end + day * days))).previous.issues
    .filter(i => i.episode === entry.id && i.code === "unconfirmed");
  assert.deepEqual(await check(0.9), []);
  const first = await check(1);
  assert.equal(first.length, 1);
  assert.equal((await check(2))[0].first, first[0].first);
  entry.actualStart = entry.expectedStart;
  assert.deepEqual(await check(3), []);
});

test("all ten shows import only the configured official list, then repeat without duplicating plays", async () => {
  const { validateSnapshot } = await import("./snapshot.mjs");
  const { snapshot, run } = fixture();
  await run(start);
  const responses = new Map(), videos = [], byChannel = new Map(), audio = new Set();
  const asot = "https://www.astateoftrance.com/listen-now-asot-1309/";
  const fsoe = "https://futuresoundofegypt.com/blogs/blog/future-sound-of-egypt-1309-special";
  const credits = (source, separator) => rows().map((t, i) => (i + 1) + ". " + source + " - " + t.title).join(separator);
  responses.set(sources.asot.index, '<a href="' + asot + '">');
  responses.set(asot, '<title>ASOT 1309</title><ol><li>' + credits("article", "</li><li>") + '</li></ol>');
  responses.set(sources.fsoe.index, '<a href="' + new URL(fsoe).pathname + '">');
  responses.set(fsoe, '<link rel="canonical" href="' + fsoe + '"><div class="article__content rte">' + credits("article", "<br>"));
  responses.set("https://www.markusschulz.com/gdjb.html", '<div id="gdjb-live-schedule">Global DJ Broadcast</div>');
  for (const { id, category } of snapshot.shows.shows) {
    if (category === "archive") continue;
    const e = snapshot.episodes.find(row => row.show === id && TranceSchedule.reference(row) > +start);
    const source = sources[id], podcast = category === "podcast";
    const title = titles[id] + (id === "gdjb" ? " Weekly" : " 1309");
    const published = e.date + "T16:00:00Z";
    if (source.channel) {
      const raw = video(id, id.padEnd(11, "0"), title, published, podcast ? {} :
        { scheduledStartTime: e.expectedStart, actualStartTime: e.expectedStart, actualEndTime: iso(TranceSchedule.reference(e)) });
      raw.contentDetails.duration = "PT2H";
      raw.snippet.description = rows().map((t, i) => i + ":00 youtube - " + t.title).join("\n");
      byChannel.set(source.channel, { id: { videoId: raw.id }, snippet: raw.snippet });
      videos.push(raw);
    }
    if (source.feed) {
      const media = "https://" + source.media + "/" + id + ".mp3";
      audio.add(media);
      const notes = (id === "perfecto" ? "Playlist: Episode 1309<br>" : title + "<br>") + credits("rss", "<br>");
      responses.set(source.feed, '<rss xmlns:itunes="urn:itunes"><channel><title>' +
        (id === "perfecto" ? "Perfecto Podcast" : titles[id]) + "</title><itunes:author>" + TranceShows.shows[id].host +
        "</itunes:author><item><title>" + title + "</title><guid>" + id + "-1309</guid><pubDate>" + published +
        '</pubDate><link>https://gdjb.podbean.com/e/weekly/</link><itunes:duration>60:00</itunes:duration>' +
        '<enclosure type="audio/mpeg" url="' + media + '"/><description><![CDATA[' + notes + "]]></description></item></channel></rss>");
    }
  }
  const unknown = [];
  const request = async url => {
    if (responses.has(url)) return new Response(responses.get(url));
    if (audio.has(url)) return new Response("ID3 audio", { status: 206, headers: {
      "content-type": "audio/mpeg", "content-range": "bytes 0-8/45555555" } });
    const { hostname, pathname, searchParams } = new URL(url);
    if (hostname === "youtube.googleapis.com") {
      if (pathname.endsWith("videos")) return Response.json({ items: videos.filter(v => searchParams.get("id").split(",").includes(v.id)) });
      return Response.json({ items: searchParams.has("eventType") ? [] : [byChannel.get(searchParams.get("channelId"))] });
    }
    unknown.push(url);
    return new Response(null, { status: 404 });
  };
  const result = await run(later(6), request);
  assert.deepEqual(unknown, []);
  const issues = result.previous.issues.filter(i => !["gap", "unconfirmed", "missing-evidence"].includes(i.code));
  assert.ok(issues.every(i => i.code === "range" && i.level === "warning"));
  assert.deepEqual(issues.filter(i => i.reason === "few").map(i => i.show).sort(),
    ["abgt", "asot", "fsoe", "gdjb", "ptr", "vonyc"]);
  assert.deepEqual(issues.filter(i => i.operation === "rss").map(i => i.show).sort(), ["gdjb", "ptr"]);
  assert.deepEqual(issues.filter(i => i.operation === "youtube").map(i => i.show).sort(),
    ["perfecto", "prismatic", "resonation"]);
  assert.equal(snapshot.episodes.filter(e => e.tracklist?.length).length, 10);
  assert.equal(snapshot.episodes.find(e => e.show === "asot" && e.tracklist?.length).title, "ASOT 1309");
  for (const e of snapshot.episodes.filter(e => e.tracklist?.length)) {
    const { primary } = sources[e.show];
    assert.equal(e.tracklist.length, 12, e.show);
    assert.equal(e.tracklist[0].artist, primary, e.show);
    assert.equal(e.tracklist[0].ytStartSeconds, primary === "youtube" ? 0 : null, e.show);
    assert.equal(!!replay(e), !!sources[e.show].channel);
    assert.equal(!!replay(e, "podcast"), !!sources[e.show].feed);
  }
  validateSnapshot(snapshot);
  assert.equal((await run(later(6), request)).result.changed, false);
  assert.equal(snapshot.episodes.filter(e => e.tracklist?.length).length, 10);
  const wrong = structuredClone(snapshot);
  const listed = wrong.episodes.find(e => e.tracklist?.length);
  listed.verified = { typo: null };
  assert.throws(() => validateSnapshot(wrong), /Invalid verified/);
  listed.verified = { tracklist: null };
  assert.throws(() => validateSnapshot(wrong, { previous: snapshot.episodes }), /Changed verified/);
});

test("one missing YouTube credential yields a single alert and recovers on the next successful read", async () => {
  const first = new Monitor({}, start);
  for (const id of ["ptr", "abgt", "perfecto"]) {
    await first.check(id, "youtube-recent", null, () => { throw new SourceError("api-key"); });
  }
  const saved = first.finish("no-change");
  validateReport(saved);
  assert.equal(saved.issues.length, 1);
  assert.equal(saved.issues[0].count, 1);
  const second = new Monitor(saved, later(0.5));
  await second.check("abgt", "youtube-recent", null, () => true);
  assert.equal(second.issues.size, 0);
});

test("a published video description cannot supply timed links for another recording", () => {
  const e = { replays: [{provider:"youtube", target:"12345678901", durationSeconds:3600}],
    tracklistSource: ["https://www.youtube.com/watch?v=abcdefghijk"] };
  const t = { ytStartSeconds: 0 };
  assert.equal(TranceStats.hasChapter(e, t), false);
  e.replays[0].target = "abcdefghijk";
  assert.ok(TranceStats.hasChapter(e, t));
  assert.equal(TranceStats.hasChapter(e, { ytStartSeconds: 3600 }), false);
});

test("same-day extras get stable IDs and a returned slot drops its original date", () => {
  const { entries, accept } = setup("asot");
  const first = entries[0], original = first.date;
  assert.equal(first.originalDate, null);
  const show = event("ASOT 1309", first.expectedStart);
  accept(show);
  accept({ ...show, scheduled: "2026-12-25T19:00:00Z" });
  assert.equal(first.originalDate, original);
  assert.equal(first.id, "asot-" + original);
  accept(show);
  assert.equal(first.date, original);
  assert.equal(first.originalDate, null);
  const extra = event("ASOT Extra Special", first.expectedStart, "extra000001");
  accept(extra);
  accept(extra);
  assert.equal(entries.length, 3);
  assert.equal(entries[2].id, first.id + "-2");
  assert.equal(entries[2].special, true);
  assert.equal(TranceShows.episodeId("asot", original, entries), first.id + "-3");
});

test("guest sections end before the host returns, including single-track sets", () => {
  const tracks = parseNotes("abgt", [
    "00:00 Artist - Opener", "Guest Mix by Fresh", "60:00 DJ - First",
    "75:00 DJ - Last", "Above & Beyond:", "90:00 Host - Return",
    "Guest Mix: Guest Two", "100:00 DJ - Solo", "Final 30", "110:00 Host - Close",
  ].join("\n"));
  assert.deepEqual(tracks.map(t => t.sectionStart), [undefined, "Guest Mix · Fresh", undefined,
    undefined, "Guest Mix · Guest Two", undefined]);
  assert.deepEqual(tracks.map(t => !!t.sectionEnd), [false, false, true, false, true, false]);
});

test("the matched publisher page supplies the full title and special status even with a replay", async () => {
  const { entries: [entry], report, accept } = setup("asot");
  const title = "ASOT 1309 Christmas Special with Guest";
  accept(event("ASOT 1309", entry.expectedStart));
  const article = "<title>" + title + "</title><ol><li>Artist - Song</li></ol>";
  const client = fakeClient(async () => new Response(article));
  const list = await primary(client, entry, [], new Map(), report);
  assert.equal(list.tracks.length, 1);
  assert.equal(report.videoTitles.get(entry), title);
  assert.equal(entry.special, true);
});
