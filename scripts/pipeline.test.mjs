import test from "node:test";
import assert from "node:assert/strict";
import { aggregateStats, collectEpisodes, fetchNextABGTEpisode, parseABGTTracklist,
  refreshRecent, sourceRequest, updateAnnouncements, updateDurations } from "./update-data.mjs";
import "../track-info.js";
import { article } from "./fixtures.mjs";

const now = new Date("2026-12-18T23:00Z");
const song = { artist: "Artist", title: "Song" };
const videoId = "abcdefghijk";
const player = (fields = {}) => new Response("var ytInitialPlayerResponse = " + JSON.stringify({
  videoDetails: { videoId, title: "Group Therapy 708 with Above & Beyond",
    channelId: "UCVE-ybBDg3UHSUylEVdPAsw", lengthSeconds: "7200",
    shortDescription: "01:00 Artist - Song", ...fields },
  microformat: { playerMicroformatRenderer: { liveBroadcastDetails: { startTimestamp: "2026-12-18T19:00Z" } } },
}) + ";</script>");

test("ABGT uses its verified recording when the feed misses it and preserves an unlabeled remix", async () => {
  const requests = [];
  const episode = await fetchNextABGTEpisode(708, url => {
    requests.push(url);
    return url.includes("/feeds/") ? new Response("<feed/>") : player();
  }, { videoId });
  assert.equal(requests.length, 2);
  assert.ok(requests[1].endsWith("watch?v=" + videoId));
  assert.equal(episode.date, "2026-12-18");
  assert.equal(episode.tracklist[0].title, "Song");
  assert.deepEqual(parseABGTTracklist("Track list:\n1:02:03 Artist – Song (Club Remix)"),
    [{ artist: "Artist", title: "Song (Club Remix)", label: "" }]);
});

test("recent updates append only confirmed tails and keep prior annotations", async t => {
  t.mock.method(console, "warn", () => {});
  const episode = { show: "abgt", number: 708, date: "2026-12-18", broadcast: { videoId, chaptersChecked: true },
    tracklist: [{ ...song, startSeconds: 60, feature: "First Play" }] };
  const summary = [];
  const run = shortDescription => refreshRecent([episode], now, () => player({ shortDescription }), summary);
  assert.equal(await run("01:00 Artist - Different\n02:00 Artist - Extra"), false);
  assert.match(summary.pop(), /conflict.*track 1/);
  assert.equal(await run("01:00 Artist - Song\n02:00 Artist - Extra"), true);
  assert.equal(episode.tracklist[0].startSeconds, 60);
  assert.equal(episode.tracklist[0].feature, "First Play");
  assert.equal(episode.broadcast.chaptersChecked, undefined);
  assert.equal(await run("01:00 Artist - Song"), false);
  assert.match(summary.pop(), /shorter list.*1 of 2/);
  assert.equal(await run("01:00 Artist - Song\n01:30 Artist - Insert\n02:00 Artist - Extra"), false);
  assert.match(summary.pop(), /conflict.*track 2/);
  assert.equal(await run("01:00 Artist - Song (Anjunabeats)\n02:00 Artist - Extra"), true);
  assert.equal(episode.tracklist[0].label, "Anjunabeats");
  assert.equal(await run("01:00 Artist - Song (Other)\n02:00 Artist - Extra"), false);
  assert.match(summary.pop(), /conflicting labels.*1/);
  assert.equal(episode.tracklist[0].label, "Anjunabeats");
  assert.equal(episode.tracklist.length, 2);
  assert.equal(aggregateStats([episode], now.toISOString()).years[2026].totalTrackplays, 2);
});

test("late chapters are retried only while missing and recent", async t => {
  t.mock.method(console, "warn", () => {});
  const ep = { show: "abgt", date: "2026-12-18", number: 708, tracklist: [{ ...song }],
    broadcast: { videoId, durationSeconds: 7200, chaptersChecked: true } };
  const request = t.mock.fn(() => player());
  const run = () => updateDurations({ shows: [] }, [ep], request, now);
  assert.equal(await run(), true);
  assert.equal(ep.tracklist[0].startSeconds, 60);
  assert.equal(await run(), false);
  assert.equal(request.mock.callCount(), 1);

  // A missing chapter keeps this recording eligible for a real recheck.
  ep.tracklist.push({ artist: "Artist", title: "Late" });
  const shorter = t.mock.fn(() => player({ lengthSeconds: "30" }));
  assert.equal(await updateDurations({ shows: [] }, [ep], shorter, now), false);
  assert.equal(shorter.mock.callCount(), 1);
  assert.equal(ep.broadcast.durationSeconds, 7200);
  assert.equal(ep.tracklist[0].startSeconds, 60);
  const rows = Array.from({ length: 15 }, (_, i) => ({ show: "abgt", date: "2020-01-01",
    broadcast: { videoId: String(i).padStart(11, "0") } }));
  const urls = new Set();
  for (const day of [0, 1]) await updateDurations({ shows: [] }, rows, url => {
    urls.add(url);
    return new Response(null, { status: 503 });
  }, new Date(+now + day * 86400000));
  assert.equal(urls.size, 0);
});

test("a future weekly date-based source can use local half hours, pending rows and streaks", async t => {
  const id = "sample";
  TranceShows.shows[id] = { slot: { zone: "Asia/Kolkata", hour: 0, minute: 15, durationMinutes: 90 },
    dateBased: true, firstWeeklyDate: "2030-01-01" };
  t.after(() => { delete TranceShows.shows[id]; });
  const show = { id, nextEpisode: { date: "2030-01-22", number: null } };
  const shows = { shows: [show] };
  const start = TranceSchedule.regularStart(id, show.nextEpisode.date);
  assert.equal(new Date(start).toISOString(), "2030-01-21T18:45:00.000Z");
  assert.equal(TranceSchedule.slot(show, show.nextEpisode.date, start).end, start + 5400000);
  assert.equal(TranceSchedule.calendar(show, start + 5400000, "UTC").pending[0].date, "2030-01-22");
  const episodes = ["01","08","15"].map(day => ({ show: id, number: null, date: "2030-01-" + day, tracklist: [song] }));
  const { years } = aggregateStats(episodes, "2030-01-16T00:00:00Z");
  assert.equal(years[2031].totalEpisodes, 0);
  assert.equal(years[2027], undefined);
  const info = TranceInfo.create(episodes, years[2030].tracks, "2030", { sample: true });
  assert.match(info(song, false).facts[0][1], /2030-01-01–2030-01-15/);
  const request = t.mock.fn();
  await updateAnnouncements(shows, now, request);
  await assert.rejects(collectEpisodes(shows, episodes, "2030-01-22", request), /No episode source/);
  assert.equal(request.mock.callCount(), 0);
});

test("an early ASOT slot can import before Thursday without shifting the next week", async () => {
  const show = { id: "asot", name: "A State of Trance",
    latestEpisode: { number: 1308, date: "2026-12-17" },
    nextEpisode: { number: 1309, date: "2026-12-24" },
    announcement: { number: 1309, startsAt: "2026-12-23T19:00:00Z", title: "ASOT 1309", videoId } };
  const episodes = [];
  await collectEpisodes({ shows: [show] }, episodes, "2026-12-23", () =>
    new Response(article(1309)));
  assert.equal(episodes[0].date, "2026-12-23");
  assert.equal(episodes[0].broadcast.videoId, videoId);
  assert.equal(show.nextEpisode.date, "2026-12-31");
});

test("a recent feed entry can extend the same ABGT recording without a watch page", async () => {
  const episode = { show: "abgt", number: 707, date: "2026-12-11", broadcast: { videoId }, tracklist: [song] };
  const request = url => {
    assert.match(url, /youtube\.com\/feeds\//);
    return new Response(`<entry><yt:channelId>UCVE-ybBDg3UHSUylEVdPAsw</yt:channelId>
      <yt:videoId>${videoId}</yt:videoId><title>Group Therapy 707 with Above &amp; Beyond</title>
      <published>2026-12-11T21:00:00Z</published><media:description>00:01 Artist - Song
      01:20 Artist - Bonus</media:description></entry>`);
  };
  assert.equal(await refreshRecent([episode], now, request, []), true);
  assert.equal(episode.tracklist[1].title, "Bonus");
});

test("rate limits defer watch-page reviews without blocking feeds or future runs", async () => {
  const calls = [];
  const fetchImpl = url => {
    calls.push(url);
    return url.includes("/watch?") ? new Response(null, { status: 429 }) : new Response("feed");
  };
  const request = sourceRequest(fetchImpl);
  const url = "https://www.youtube.com/watch?v=" + videoId;
  assert.equal((await request(url)).status, 429);
  await assert.rejects(request(url), /paused/);
  assert.equal(await (await request("https://www.youtube.com/feeds/videos.xml")).text(), "feed");
  assert.equal(calls.length, 2);
  await sourceRequest(fetchImpl)(url);
  assert.equal(calls.length, 3);
});

test("recent ID corrections require aligned neighbours and stop after two weeks", async () => {
  const ep = { show: "abgt", number: 708, date: "2026-12-18", broadcast: { videoId },
    tracklist: [song, { artist: "ID", title: "ID", startSeconds: 90 }, { ...song, title: "Last" }] };
  const run = (date, last) => refreshRecent([ep], date, () => player({
    shortDescription: "01:00 Artist - Song\n01:30 Artist - New\n02:00 Artist - " + last
  }), []);
  assert.equal(await run(new Date("2027-01-01T23:00Z"), "Last"), false);
  assert.equal(await run(now, "Different"), false);
  assert.equal(await run(new Date("2026-12-31T23:00Z"), "Last"), true);
  assert.equal(ep.tracklist[1].title, "New");
  assert.equal(ep.tracklist[1].startSeconds, 90);
});
