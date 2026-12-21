import fs, { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import test from "node:test";
import assert from "node:assert/strict";
import { validateSnapshot } from "./snapshot.mjs";
import { article, chapters } from "./fixtures.mjs";
import {
  advanceSchedule,
  attachChapters,
  aggregateStats,
  collectEpisodes,
  episodeSources,
  refreshRecent,
  fetchNextABGTEpisode,
  parseABGTFeed,
  fetchASOTEpisode,
  parseABGTTracklist,
  parseTracklist,
  updateAnnouncements,
  updateData,
  updateDurations,
} from "./update-data.mjs";

test("upcoming titles require an official video and a future broadcast time", async () => {
  const channel = "UCVE-ybBDg3UHSUylEVdPAsw";
  const title = "Group Therapy 708 with Above & Beyond and Guest";
  const card = {
    contentId: "test-video1",
    metadata: { lockupMetadataViewModel: { title: { content: title } } },
  };
  const contents = [{ richItemRenderer: { content: { lockupViewModel: card } } }];
  const tabRenderer = { selected: true, content: { richGridRenderer: { contents } } };
  const listing = {
    metadata: { channelMetadataRenderer: { externalId: channel } },
    contents: { twoColumnBrowseResultsRenderer: { tabs: [{ tabRenderer }] } },
  };
  const videoDetails = { title, videoId: card.contentId, channelId: "other" };
  const liveBroadcastDetails = { startTimestamp: "2026-12-18T19:00:00Z" };
  const player = {
    videoDetails,
    microformat: { playerMicroformatRenderer: { liveBroadcastDetails } },
  };
  const fetchImpl = (url) => new Response(url.endsWith("/streams")
    ? "var ytInitialData = " + JSON.stringify(listing) + ";</script>"
    : "var ytInitialPlayerResponse = " + JSON.stringify(player) + ";</script>");

  const pending = { number: 708, date: "2026-12-18" };
  const shows = { shows: [{ id: "abgt", nextEpisode: pending }] };
  const now = new Date("2026-12-16T12:00:00Z");
  assert.equal(await updateAnnouncements(shows, now, fetchImpl), false);
  videoDetails.channelId = channel;
  assert.equal(await updateAnnouncements(shows, now, fetchImpl), true);
  assert.equal(shows.shows[0].announcement.title, title);
  liveBroadcastDetails.endTimestamp = "2026-12-18T22:00:00Z";
  assert.equal(await updateAnnouncements(shows, now, fetchImpl), true);
  delete liveBroadcastDetails.endTimestamp;
  assert.equal(await updateAnnouncements(shows, now, fetchImpl), false);
  assert.equal(shows.shows[0].announcement.endsAt, "2026-12-18T22:00:00.000Z");
  assert.equal(await updateAnnouncements(shows, now, fetchImpl), false);
  await updateAnnouncements(shows, new Date("2026-12-19"), fetchImpl);
  assert.equal(shows.shows[0].announcement, undefined);
  assert.deepEqual(pending.broadcast, { title, videoId: card.contentId });
});

function asotSchedule() {
  return {
    id: "asot",
    name: "A State of Trance",
    latestEpisode: { number: 1306, date: "2026-12-03" },
    nextEpisode: { number: 1307, date: "2026-12-10" },
  };
}

test("early episode chapter times can follow the track credit", () => {
  for (const show of ["abgt", "asot"]) {
    const tracklist = ["First", "Second"].map(title => ({ artist: "DJ", title }));
    const episode = { show, tracklist, broadcast: { durationSeconds: 300 } };
    attachChapters(episode, " - DJ - First (00:00:31)\n - DJ - Second [00:03:15]");
    assert.deepEqual(tracklist.map(t => t.startSeconds), [31, 195]);
  }
});

test("the first ASOT article uses a padded slug, a Friday date and feature-first credits", async () => {
  const article = `<title>Episode 001 — A State of Trance</title>
    <script>{"datePublished":"2001-05-31T23:00:00+00:00"}</script>
    <p>1. Warrior- Voodoo (Oliver Lieb mix)<br />
    CLASSIC: 8. Ultimate Seduction- Ultimate Seduction</p>`;
  const first = await fetchASOTEpisode(1, url => {
    assert.equal(url, "https://www.astateoftrance.com/episode-001/");
    return new Response(article);
  });
  assert.equal(first.date, "2001-06-01");
  assert.equal(first.tracklist[0].artist, "Warrior");
  assert.equal(first.tracklist[0].title, "Voodoo (Oliver Lieb mix)");
  assert.equal(first.tracklist[1].feature, "ASOT Radio Classic");
  await assert.rejects(fetchASOTEpisode(1, () => new Response("<title>Episode 010</title>")), /Unexpected page/);
});

test("early ASOT pages separate bold artists from credits and verify reused slugs", async () => {
  const fetchImpl = url => {
    assert.equal(url, "https://www.astateoftrance.com/a-state-of-trance-episode-872-2/");
    return new Response("<title>A State Of Trance Episode 873</title>" +
      "<li><strong>Fatum</strong>Petra [Armind]</li>" +
      "<li><strong>Vincent de Moor</strong> &#8211; Fly Away (KhoMha Remix) [Armada]</li>");
  };
  const episode = await fetchASOTEpisode(873, fetchImpl, { airDate: "2018-07-19" });
  assert.deepEqual(episode.tracklist.map(t => [t.artist, t.title]), [
    ["Fatum", "Petra"], ["Vincent de Moor", "Fly Away (KhoMha Remix)"],
  ]);
  await assert.rejects(fetchASOTEpisode(873, () => new Response("<title>Episode 872</title>")), /Unexpected page/);
});

test("legacy ASOT articles include three-digit numbers and irregular addresses", async () => {
  for (const [number, slug] of [[113, "episode-113-xxl"], [182, "episode-182-yearmix-2004"],
    [409, "episode-408-2"], [947, "asot947"], [967, "asot966-2"], [994, "asot99"],
    [1091, "asot-1091"], [1123, "listen-now-asot1122-2"], [1153, "listen-now-asot1153-year-mix-2023"]]) {
    const result = await fetchASOTEpisode(number, url => {
      assert.equal(url, "https://www.astateoftrance.com/" + slug + "/");
      return new Response(`<title>ASOT ${number}</title><li>Artist – Track</li>`);
    }, { airDate: "2020-01-02" });
    assert.equal(result.number, number);
  }
});

test("a historical backfill cannot roll back the current schedule", () => {
  const show = asotSchedule();
  advanceSchedule(show, { number: 1307, date: "2026-12-10" });
  advanceSchedule(show, { number: 1306, date: "2026-12-03" });
  assert.equal(show.latestEpisode.number, 1307);
  assert.equal(show.nextEpisode.number, 1308);
});

test("ASOT waits for an official tracklist even when Spotify is embedded", async () => {
  const fetchImpl = () => new Response(
    '<title>Listen Now: ASOT 1307</title><iframe src="https://open.spotify.com/embed/album/abc"></iframe>',
  );
  assert.equal(await fetchASOTEpisode(1307, fetchImpl), null);
  await assert.rejects(fetchASOTEpisode(1308, fetchImpl), /Unexpected page/);
});

test("historical ASOT reviews use the published slug and verify the actual episode number", async () => {
  for (const [number, suffix] of [[1154, "1154"], [1159, "-1159"], [1170, "-1170-asot-top-1000-2024"],
    [1192, "-1191-2"], [1271, "-1269-2"]]) {
    const fetchArticle = url => {
      assert.equal(url, "https://www.astateoftrance.com/listen-now-asot" + suffix + "/");
      return new Response(`<title>Listen Now: ASOT${number}</title><li>Artist – Track</li>`);
    };
    const result = await fetchASOTEpisode(number, fetchArticle, { airDate: "2024-01-04" });
    assert.equal(result.number, number);
  }
  await assert.rejects(fetchASOTEpisode(1192, () => new Response("<title>ASOT1191</title>")), /Unexpected page/);
});

test("ASOT parses both hours of a numbered paragraph tracklist", () => {
  assert.deepEqual(parseTracklist(
    "<p>1. Artist &#8211; Title [Label]</p><p>Hour 2</p><p>1. ID-ID</p>",
  ), [
    { artist: "Artist", title: "Title", label: "Label" },
    { artist: "ID", title: "ID", label: "" },
  ]);
});

test("a missing ASOT source leaves the schedule intact and allows ABGT to advance", async (t) => {
  t.mock.method(console, "warn", () => {});
  const asot = asotSchedule();
  const abgt = {
    id: "abgt",
    name: "Group Therapy",
    latestEpisode: { number: 706, date: "2026-12-04" },
    nextEpisode: { number: 707, date: "2026-12-11" },
  };
  const episodes = [];
  const feed = (url, id = "") => {
    if (url.includes("youtube.com/feeds/")) {
      return new Response(`<entry>${id}<yt:channelId>UCVE-ybBDg3UHSUylEVdPAsw</yt:channelId><title>Group Therapy 707 with Above &amp; Beyond</title>
        <published>2026-12-11T21:00:00Z</published>
        <media:description>${chapters}</media:description></entry>`);
    }
    return new Response("", { status: 404 });
  };
  const result = await collectEpisodes({ shows: [asot, abgt] }, episodes, "2026-12-12", feed);
  assert.deepEqual(asot, asotSchedule());
  assert.match(result.summary[0], /1307 pending/);
  assert.equal(abgt.latestEpisode.number, 707);
  assert.equal(abgt.nextEpisode.date, "2026-12-18");
  assert.equal(episodes.length, 1);
  assert.match(episodes[0].sources[0], /youtube.com\/feeds\//);
  const now = new Date("2026-12-12");
  assert.equal(await refreshRecent(episodes, now, feed, []), false);
  const linked = url => feed(url, "<yt:videoId>abcdefghijk</yt:videoId>");
  assert.equal(await refreshRecent(episodes, now, linked, []), true);
  assert.equal(episodes[0].broadcast.videoId, "abcdefghijk");
  assert.equal(await refreshRecent(episodes, now, linked, []), false);
});

test("catch-up checks each due episode in order and stops before future episodes", async () => {
  const show = asotSchedule();
  const broadcast = { title: "A State of Trance Episode 1307 - Guest Mix by The Rocketman", videoId: "laCLHCvdTSA" };
  show.nextEpisode.broadcast = broadcast;
  const episodes = [];
  const requests = [];
  const fetchImpl = (url) => {
    requests.push(url);
    const number = url.match(/asot-(\d+)/)[1];
    return new Response(article(number));
  };
  await collectEpisodes({ shows: [show] }, episodes, "2026-12-22", fetchImpl);
  assert.deepEqual(episodes.map((row) => row.number), [1307, 1308]);
  assert.deepEqual(episodes[0].broadcast, broadcast);
  assert.equal(episodes[1].broadcast, undefined);
  assert.equal(show.nextEpisode.date, "2026-12-24");
  assert.equal(requests.length, 2);
});

test("parseTracklist extracts numbered tracks and labels", () => {
  const html = `
    <ol>
      <li>1. TUNE OF THE WEEK: Artist – Track Name [Label]</li>
      <li>2. Other Artist – Other Track</li>
    </ol>
  `;

  assert.deepEqual(parseTracklist(html), [
    { artist: "Artist", title: "Track Name", label: "Label", feature: "Tune of the Week" },
    { artist: "Other Artist", title: "Other Track", label: "" },
  ]);
});

test("parseABGTTracklist handles timestamps and show markers", () => {
  const description = `
Tracklist:
00:00:00 Intro
00:00:31 Artist - Track (Label)
00:12:27 RECORD OF THE WEEK: Another Artist - Another Track (Another Label)
01:29:22 GUEST MIX: JAYTECH: Jaytech - Makes You Wonder (Anjunabeats)
`;

  assert.deepEqual(parseABGTTracklist(description), [
    { artist: "Artist", title: "Track", label: "Label" },
    {
      artist: "Another Artist",
      title: "Another Track",
      label: "Another Label",
      feature: "Record of the Week",
    },
    {
      artist: "Jaytech",
      title: "Makes You Wonder",
      guest: "JAYTECH",
      label: "Anjunabeats",
    },
  ]);
});

test("ABGT rejects a matching title uploaded by a different channel", () => {
  const feed = `<entry><yt:channelId>other</yt:channelId>
    <title>Group Therapy 707 with Above &amp; Beyond</title>
    <published>2026-12-11T21:00:00Z</published>
    <media:description>00:00:30 Artist - Track</media:description>
  </entry>`;
  assert.equal(parseABGTFeed(feed, 707), null);
});

test("ABGT feed selects the requested full episode and decodes XML", () => {
  const feed = `<feed>
    <entry><yt:channelId>UCVE-ybBDg3UHSUylEVdPAsw</yt:channelId>
      <title>Group Therapy 7070 with Above &amp; Beyond</title>
      <published>2026-12-18T21:00:00Z</published>
      <media:description>00:00:05 Other - Track</media:description>
    </entry>
    <entry><yt:channelId>UCVE-ybBDg3UHSUylEVdPAsw</yt:channelId>
      <title>Group Therapy 707 with Above &amp; Beyond and Guest</title>
      <published>2026-12-11T21:05:19+00:00</published>
      <media:description>Tracklist:
00:00:00 Intro
00:00:30 Artist &amp; Guest - Track (Label)</media:description>
    </entry>
  </feed>`;
  assert.deepEqual(parseABGTFeed(feed, 707), {
    show: "abgt",
    number: 707,
    date: "2026-12-11",
    tracklist: [{ artist: "Artist & Guest", title: "Track", label: "Label" }],
  });
  assert.equal(parseABGTFeed(feed, 708), null);
});

function mockYouTube(watchHtml) {
  return async (url) => {
    if (url.includes("/feeds/")) return new Response("<feed/>");
    if (url.includes("/results?")) {
      return new Response(
        'var ytInitialData = {"videoId":"abcdefghijk","ownerText":{"runs":[{"navigationEndpoint":{"browseEndpoint":{"browseId":"UCVE-ybBDg3UHSUylEVdPAsw"}}}]},"title":{"runs":[{"text":"Group Therapy 707 with Above & Beyond"}]}};</script>',
      );
    }
    if (url.endsWith("/watch?v=abcdefghijk")) return new Response('{"channelId":"UCVE-ybBDg3UHSUylEVdPAsw"}' + watchHtml);
    return new Response(null, { status: 404 });
  };
}

test("ABGT falls back to the video page's alternate metadata", async () => {
  const fetchImpl = mockYouTube(`<meta itemprop="datePublished" content="2026-12-11T21:05:19Z">
    {"attributedDescription":{"content":"Tracklist:\\n00:01:00 Artist - Track"}}`);
  const episode = await fetchNextABGTEpisode(707, fetchImpl);
  assert.equal(episode.date, "2026-12-11");
  assert.equal(episode.broadcast.videoId, "abcdefghijk");
  assert.equal(episode.tracklist[0].title, "Track");
  assert.ok(!("spotifyUrl" in episode.tracklist[0]));
});

test("missing YouTube metadata returns no ABGT episode and reports the cause", async (t) => {
  const warnings = t.mock.method(console, "warn", () => {});
  const episode = await fetchNextABGTEpisode(707, mockYouTube("<html></html>"));
  assert.equal(episode, null);
  assert.match(warnings.mock.calls[0].arguments[0], /YouTube metadata missing for ABGT 707/);
});

test("parseABGTTracklist handles live set timestamps", () => {
  const description = `
(00:00) Artist - Track (Label)
(05:23) Another Artist - Another Track
(01:03:30) Hour Artist - Hour Track
Encore
`;

  assert.deepEqual(parseABGTTracklist(description), [
    { artist: "Artist", title: "Track", label: "Label" },
    { artist: "Another Artist", title: "Another Track", label: "" },
    { artist: "Hour Artist", title: "Hour Track", label: "" },
  ]);
});

test("parseTracklist handles WordPress list items without visible numbering", () => {
  const html = `
    <ol class="wp-block-list">
      <li>Artist &#8211; Track [Label]</li>
    </ol>
  `;

  assert.deepEqual(parseTracklist(html), [
    { artist: "Artist", title: "Track", label: "Label" },
  ]);
});

test("aggregateStats normalizes credits, counts repeats and keeps versions and years separate", () => {
  const song = { artist: "Café", title: "Open Sky" };
  const episodes = [
    { show: "asot", number: 1, date: "2026-12-31", tracklist: [song] },
    { show: "abgt", number: 1, date: "2027-01-01", tracklist: [
      song, { artist: "CAFE", title: "Open-Sky" }, { ...song, title: "Open Sky (Club Mix)" },
    ] },
    { show: "asot", number: 2, date: "2027-01-07", tracklist: [{ artist: "café", title: "open  sky" }] },
  ];
  const { years } = aggregateStats(episodes, "2027-01-08T00:00:00Z");
  assert.equal(years[2026].totalTrackplays, 1);
  assert.equal(years[2027].totalEpisodes, 2);
  assert.equal(years[2027].totalTrackplays, 4);
  assert.deepEqual(years[2027].tracks, [
    { ...song, plays: 3, shows: ["abgt", "asot"], perShow: { abgt: 2, asot: 1 } },
    { ...song, title: "Open Sky (Club Mix)", plays: 1, shows: ["abgt"], perShow: { abgt: 1 } },
  ]);
});

test("identical IDs retain individual play histories across positions and dated specials", () => {
  const id = { artist: "ID", title: "ID" };
  const episodes = [
    { show: "abgt", number: null, date: "2026-12-25", tracklist: [id, { ...id }] },
    { show: "abgt", number: 708, date: "2026-12-18", tracklist: [{ ...id }] },
    { show: "abgt", number: null, date: "2026-01-02", tracklist: [{ ...id }] },
  ];
  const { tracks } = aggregateStats(episodes, "2026-12-26").years[2026];
  for (const mergeRemixes of [false, true]) {
    assert.deepEqual(TranceStats.applyFilters(tracks, { mergeRemixes, hideIds: true }), []);
    const rows = TranceStats.applyFilters(tracks, { mergeRemixes, hideIds: false });
    assert.equal(rows.length, 4);
    const histories = rows.map(row => {
      assert.equal(row.plays, 1);
      const plays = TranceStats.playHistory(episodes, "2026", row);
      assert.equal(plays.length, 1);
      const { episode, position } = plays[0];
      return [episode.date, position];
    });
    assert.deepEqual(histories.sort(), [
      ["2026-01-02", 1], ["2026-12-18", 1], ["2026-12-25", 1], ["2026-12-25", 2],
    ]);
  }
});

async function snapshotFixture(t) {
  const directory = await mkdtemp(join(tmpdir(), "tracker-candidate-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const save = (file, value) => writeFile(join(directory, file + ".json"), JSON.stringify(value));
  const updatedAt = "2025-01-09T20:00:00Z";
  const shows = [
    ["asot", 1206, "2025-01-02", "2025-01-09"],
    ["abgt", 609, "2024-12-20", "2025-01-17"],
    ["fsoe", 892, "2025-01-01", "2025-01-15"],
    ["gdjb", null, "2025-01-09", "2025-01-16"],
  ].map(([id, number, date, next]) => ({
    id, name: id, latestEpisode: { number, date, title: id },
    nextEpisode: { number: number && number + 1, date: next },
  }));
  shows[0].announcement = { videoId: "evidence001", title: "ASOT 1207", number: 1207,
    startsAt: "2025-01-09T19:00:00.000Z" };
  const episodes = shows.map(s => ({ show: s.id, ...s.latestEpisode,
    tracklist: [{ artist: "DJ", title: "First" }] }));
  episodes.push({ ...episodes[3], date: "2025-01-02" });
  const snapshot = { shows: { shows, updatedAt, checkedAt: updatedAt }, episodes, stats: aggregateStats(episodes, updatedAt) };
  for (const [name, data] of Object.entries(snapshot)) await save(name, data);
  const read = async name => JSON.parse(await readFile(join(directory, name + ".json"), "utf8"));
  const run = (time, fetchImpl) => updateData({ directory, fetchImpl, env: {}, apiKey: "fixture", pause: async () => {}, now: new Date("2025-01-" + time + "Z") });
  return { directory, save, read, run, snapshot };
}

const unpublished = url => url.includes("youtube.googleapis.com") ? Response.json({ items: [] }) :
  new Response(null, { status: 404 });
const published = url => url.endsWith("asot-1207/") ? new Response(article(1207)) : unpublished(url);

test("the command-line entry point completes a disposable Actions run", async t => {
  const { directory } = await snapshotFixture(t);
  await fs.mkdir(join(directory, "data"));
  for (const file of ["episodes.json", "stats.json", "shows.json"]) {
    await fs.rename(join(directory, file), join(directory, "data", file));
  }
  const preload = join(directory, "offline.mjs");
  await writeFile(preload, `
    globalThis.fetch = ${unpublished};
    globalThis.Date = class extends Date {
      constructor(...args) { super(...(args.length ? args : ["2025-01-09T23:00:00Z"])); }
    };
  `);
  const entry = fileURLToPath(new URL("./update-data.mjs", import.meta.url));
  const result = spawnSync(process.execPath, ["--import", preload, entry], {
    cwd: directory, encoding: "utf8", timeout: 20000,
    env: { PATH: process.env.PATH, YOUTUBE_API_KEY: "fixture", GITHUB_OUTPUT: join(directory, "output") },
  });
  assert.equal(result.status, 0, result.stderr);
  assert.match(await readFile(join(directory, "output"), "utf8"), /degraded=false/);
  const report = JSON.parse(await readFile(join(directory, "data", "monitoring.json"), "utf8"));
  assert.equal(report.runs.at(-1).shows, 10);
  assert.equal(report.runs.at(-1).save, "saved");
});

test("activation, a late article, then a monitoring-only run preserve versions", async t => {
  const { read, run, snapshot } = await snapshotFixture(t);
  const late = await run("09T23:00", unpublished);
  assert.equal(late.changed, true);
  assert.equal(late.degraded, false);
  assert.equal((await read("shows")).shows.length, 10);
  assert.equal((await read("episodes")).length, snapshot.episodes.length);
  assert.equal((await run("10T23:00", published)).changed, true);
  const stats = await read("stats");
  assert.equal(stats.updatedAt, "2025-01-10T23:00:00.000Z");
  assert.equal((await read("episodes")).length, snapshot.episodes.length + 1);
  const quiet = await run("10T23:30", published);
  assert.equal(quiet.changed, false);
  assert.deepEqual(await read("stats"), stats);
  assert.equal((await read("shows")).updatedAt, stats.updatedAt);
  assert.equal((await read("monitoring")).lastSave, "2025-01-10T23:30:00.000Z");
});

test("an outage is reported while delayed lists stay pending and healthy changes still publish", async t => {
  const { read, run, snapshot } = await snapshotFixture(t);
  const offline = () => new Response(null, { status: 503 });
  await run("09T20:59", unpublished);
  const outage = await run("09T21:00", offline);
  assert.equal(outage.degraded, true);
  assert.ok(outage.run.checks.some(c => c.operation === "article-primary" && c.status === 503));
  assert.equal((await read("episodes")).length, snapshot.episodes.length);
  const late = await run("10T00:00", unpublished);
  assert.ok(late.run.checks.some(c => c.operation === "article-primary" && c.outcome === "pending"));
  const partial = await run("10T01:00", published);
  assert.equal(partial.changed, true);
  assert.equal((await read("episodes")).length, snapshot.episodes.length + 1);
  assert.equal((await read("episodes")).at(-1).number, 1207);
});

test("a stale schedule stops before requests, and failed promotion restores all three files for retry", async t => {
  t.mock.method(console, "warn", () => {});
  const { save, read, run, snapshot } = await snapshotFixture(t);
  const { episodes, shows } = snapshot;
  const enriched = { ...episodes[0], number: 1207, date: "2025-01-09",
    broadcast: { videoId: "abcdefghijk", durationSeconds: 7000 },
    tracklist: [{ artist: "Artist", title: "Verified", startSeconds: 60 }] };
  await save("episodes", [...episodes, enriched]);
  const request = t.mock.fn(published);
  await assert.rejects(run("10T23:00", request), /Schedule disagrees.*asot/);
  await assert.rejects(collectEpisodes(shows, [...episodes, enriched], "2025-01-10", request), /Already saved ASOT 1207/);
  assert.equal(request.mock.callCount(), 0);
  assert.deepEqual((await read("episodes")).at(-1), enriched);
  await save("episodes", episodes);

  const { rename } = fs;
  const failure = t.mock.method(fs, "rename", (from, to) => {
    if (to.endsWith("/stats.json")) throw Error("Simulated write failure");
    return rename(from, to);
  });
  await assert.rejects(run("10T23:00", published), /Simulated write failure/);
  failure.mock.restore();
  for (const [name, original] of Object.entries(snapshot)) assert.deepEqual(await read(name), original);
  const optional = await run("10T23:00", url => url.includes("cuenation") ? new Response(null, { status: 503 }) : published(url));
  assert.equal(optional.changed, true);
  assert.equal(optional.degraded, false);
  assert.ok(optional.run.checks.some(c => c.operation === "cue-index" && c.status === 503));
});

test("durations require a matching, finished official recording and are cached", async () => {
  const videoId = "abcdefghijk";
  const broadcast = { videoId };
  const shows = { shows: [{ id: "abgt", nextEpisode: { broadcast } }] };
  const videoDetails = { videoId, lengthSeconds: "10840", channelId: "other" };
  let calls = 0;
  const run = () => updateDurations(shows, [], async () => {
    calls++;
    return new Response("var ytInitialPlayerResponse = " + JSON.stringify({ videoDetails }) + ";</script>");
  });
  assert.equal(await run(), false);
  videoDetails.channelId = "UCVE-ybBDg3UHSUylEVdPAsw";
  videoDetails.isLive = true;
  assert.equal(await run(), false);
  videoDetails.isLive = false;
  videoDetails.videoId = "wrong";
  assert.equal(await run(), false);
  videoDetails.videoId = videoId;
  assert.equal(await run(), true);
  assert.equal(broadcast.durationSeconds, 10840);
  assert.equal(await run(), false);
  assert.equal(calls, 4);
});

test("the snapshot gate accepts breaks, parts and moved broadcasts but rejects gaps and malformed metadata", async t => {
  const { snapshot } = await snapshotFixture(t);
  const [asot] = snapshot.shows.shows;
  asot.announcement = { videoId: "abcdefghijk", title: "ASOT 1207", number: 1207,
    startsAt: "2025-01-08T19:00:00Z", endsAt: "2025-01-08T21:00:00Z" };
  const { episodes } = snapshot;
  episodes.push({ ...episodes[0], number: null, date: "2024-12-26", title: "ASOT 1205 · Part 2" },
    { ...episodes[0], number: 1205, date: "2024-12-19" }, { ...episodes[0], number: 1204, date: "2024-12-12" });
  function check(data) {
    data.stats = aggregateStats(data.episodes, data.shows.updatedAt);
    validateSnapshot(data, { aggregateStats, episodeSources });
  }
  check(snapshot);
  for (const [mutate, error] of [
    [(_, rows) => rows.splice(-2, 1), /Missing asot 1205/],
    [(_, rows) => rows.at(-2).date = rows[0].date, /Duplicate air date.*asot 1205/],
    [s => s.nextEpisode.date = "2025-01-10", /anchor.*asot/],
    [s => delete s.announcement.title, /title.*asot/],
    [s => delete s.announcement.startsAt, /start.*asot/],
    [s => s.announcement.endsAt = s.announcement.startsAt, /end.*asot/],
    [s => s.announcement.videoId = "x", /video ID.*asot/],
    [s => s.pendingBroadcasts = {}, /pendingBroadcasts.*asot/],
    [s => s.laterAnnouncements = [{ ...s.announcement, number: "1208" }], /number.*asot/],
    [(_, rows) => rows[2].sources = {}, /sources.*fsoe 892/],
    [(_, rows) => rows[2].broadcast = { videoId: "abcdefghijk", durationSeconds: -1 }, /duration.*fsoe 892/],
    [(_, rows) => rows[1].mixcloud = ["invalid"], /mixcloud.*abgt 609/],
  ]) {
    const copy = structuredClone(snapshot);
    mutate(copy.shows.shows[0], copy.episodes);
    assert.throws(() => check(copy), error);
  }
});

test("the pre-push check permits a late credit but rejects losing or rewriting a published position", async t => {
  const { directory, save, snapshot: { episodes, shows: { updatedAt } } } = await snapshotFixture(t);
  await save("previous", episodes);
  async function check() {
    await save("episodes", episodes);
    await save("stats", aggregateStats(episodes, updatedAt));
    return spawnSync(process.execPath, ["scripts/check-data.mjs", directory, join(directory, "previous.json")],
      { encoding: "utf8" });
  }
  const tracks = episodes[2].tracklist;
  tracks.push({ artist: "DJ", title: "Late" });
  const valid = await check();
  assert.equal(valid.status, 0, valid.stderr);
  await save("previous", episodes);
  tracks[0].title = "Replacement";
  assert.match((await check()).stderr, /Changed fsoe 892 track 1 title/);
  tracks[0].title = "First";
  tracks.pop();
  assert.match((await check()).stderr, /Shortened fsoe 892/);
});

test("chapters match full credits despite gaps, rejecting different remixes and invalid times", () => {
  const episode = {
    show: "asot", broadcast: { durationSeconds: 7200 },
    tracklist: ["Song", "Track (X Remix)", "Other", "Last"].map(title => ({ artist: "DJ", title })),
  };
  attachChapters(episode, [
    "00:00:00 Intro", "00:01:12 TUNE OF THE WEEK: DJ - Song", "00:03:00 DJ - Track (Y Remix)",
    "01:01:05 DJ - Other", "02:00:01 DJ - Last",
  ].join("\n"));
  assert.deepEqual(episode.tracklist.map(t => t.startSeconds), [72, undefined, 3665, undefined]);
});

test("ABGT supports zero, guest markers and repeats only with enough timestamps", () => {
  const episode = {
    show: "abgt", broadcast: { durationSeconds: 7200 },
    tracklist: ["Start", "Tune", "Tune"].map(title => ({ artist: "DJ", title })),
  };
  const text = "(00:00) DJ - Start\n00:01:00 GUEST MIX: Guest: DJ - Tune (Label)";
  attachChapters(episode, text);
  assert.deepEqual(episode.tracklist.map(t => t.startSeconds), [0, undefined, undefined]);
  attachChapters(episode, text + "\n(01:03:04) DJ - Tune");
  assert.deepEqual(episode.tracklist.map(t => t.startSeconds), [0, 60, 3784]);
});

test("ASOT article extraction keeps the full search credit without storing a Spotify URL", async () => {
  const requests = [];
  const episode = await fetchASOTEpisode(1307, async url => {
    requests.push(url);
    return new Response('<title>ASOT 1307</title><p>1. Artist - Song (Club Mix)</p>' +
      '<iframe src="https://open.spotify.com/embed/album/abc"></iframe>');
  }, { airDate: "2026-12-10" });
  assert.equal(requests.length, 1);
  assert.deepEqual(episode.sources, requests);
  assert.equal(episode.tracklist[0].title, "Song (Club Mix)");
  assert.ok(!("spotifyUrl" in episode.tracklist[0]));
  const custom = "https://www.astateoftrance.com/listen-now-1307-special/";
  episode.sources = ["https://www.astateoftrance.com.example.org/other/", custom];
  const recheck = async url => {
    requests.push(url);
    return new Response("<title>ASOT 1307</title><p>1. Artist - Song (Club Mix)</p><p>2. DJ - Extra</p>");
  };
  const run = () => refreshRecent([episode], new Date("2026-12-11"), recheck, []);
  assert.equal(await run(), true);
  assert.equal(await run(), false);
  assert.deepEqual(requests.slice(1), [custom, custom]);
  assert.equal(episode.tracklist.length, 2);
  await assert.rejects(fetchASOTEpisode(1307, () => new Response("<title>ASOT 1308</title>"),
    { sources: [custom] }), /Unexpected page/);
});

test("feature labels belong to the published play and never to an unmarked ID", () => {
  const tracks = parseABGTTracklist([
    "00:51:58 FIRST PLAY: ID - ID (Anjunadeep)",
    "00:57:07 FIRST PLAY: ID - ID (Anjunabeats)",
    "01:00:29 PUSH THE BUTTON: Artist - Track (Label)",
    "01:25:30 FLASHBACK: Artist - Old track (Label)",
    "01:29:46 ID - ID (White)",
    "01:35:01 U:ICHI - Working Man (Houstrike)",
  ].join("\n"));
  assert.deepEqual(tracks.map(t => t.feature), ["First Play", "First Play", "Push the Button", "Flashback", undefined, undefined]);
  assert.equal(tracks[5].artist, "U:ICHI");
  const names = ["Service for Dreamers", "Progressive Pick", "Future Favorite", "Trending Track", "Exclusive Premiere"];
  const html = names.map(name => "<li>" + name.toUpperCase() + ": Artist – Song [Label]</li>").join("");
  assert.deepEqual(parseTracklist(html).map(t => t.feature), names);
});

test("overlapping collection and a concurrent human edit cannot overwrite the working snapshot", async t => {
  const { run, read, save, snapshot } = await snapshotFixture(t);
  const entered = Promise.withResolvers(), resume = Promise.withResolvers();
  const writer = run("10T23:00", async url => {
    entered.resolve();
    await resume.promise;
    return published(url);
  });
  await entered.promise;
  try {
    await assert.rejects(run("10T23:00", unpublished), /another updater/);
    const original = await read("shows");
    original.shows[0].name = "Edited during collection";
    await save("shows", original);
  } finally {
    resume.resolve();
  }
  await assert.rejects(writer, /Changed during collection/);
  assert.equal((await read("shows")).shows[0].name, "Edited during collection");
  assert.deepEqual(await read("episodes"), snapshot.episodes);
  assert.deepEqual(await read("stats"), snapshot.stats);
  await assert.rejects(read("monitoring"), { code: "ENOENT" });
  assert.equal((await run("10T23:00", published)).changed, true);
  assert.equal((await read("shows")).shows[0].name, "Edited during collection");
});

test("a failed final report replacement rolls the candidate back to the last complete save", async t => {
  const { run, read } = await snapshotFixture(t);
  await run("09T23:00", unpublished);
  const files = ["episodes", "stats", "shows", "monitoring", "video-display"];
  const original = await Promise.all(files.map(read));
  const { rename } = fs;
  const failure = t.mock.method(fs, "rename", (from, to) => {
    if (to.endsWith("/monitoring.json")) throw Error("Simulated report failure");
    return rename(from, to);
  });
  await assert.rejects(run("10T23:00", published), /Simulated report failure/);
  failure.mock.restore();
  assert.deepEqual(await Promise.all(files.map(read)), original);
  await run("10T23:00", published);
  assert.equal((await read("episodes")).length, original[0].length + 1);
});
