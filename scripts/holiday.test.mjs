import test from "node:test";
import assert from "node:assert/strict";
import { chapters } from "./fixtures.mjs";
import { aggregateStats, collectEpisodes, scheduledBroadcast, sourceRequest, updateAnnouncements } from "./update-data.mjs";

const channelId = "UCVE-ybBDg3UHSUylEVdPAsw";
const zone = "America/Detroit";
const regular = "qS0ARlCX60g";
const part1 = "ZDuXF20o3Xw";
const part2 = "Jef9bU3SgzY";
const credits = "Tracklist:\n00:00:00 Intro\n" + chapters.replace("00:00:30", "00:01:04");
const watch = player => new Response("var ytInitialPlayerResponse = " + JSON.stringify(player) + ";</script>");

function holiday() {
  const show = { id: "abgt", name: "Group Therapy",
    latestEpisode: { number: 707, date: "2026-12-11" },
    nextEpisode: { number: 708, date: "2026-12-18" } };
  const episodes = [];
  const players = new Map();
  function add(videoId, date, name) {
    const title = "Group Therapy " + name + " with Above & Beyond";
    players.set(videoId, {
      videoDetails: { videoId, channelId, title, isUpcoming: true },
      microformat: { playerMicroformatRenderer: {
        publishDate: "2026-12-17", liveBroadcastDetails: { startTimestamp: date + "T19:00:00Z" },
      } },
    });
  }
  add(part2, "2027-01-01", "Best Of 2026 pt.2");
  add(part1, "2026-12-25", "Best Of 2026 pt.1");
  add(regular, "2026-12-18", "708");
  function finish(id, shortDescription = credits) {
    Object.assign(players.get(id).videoDetails, { isUpcoming: false, lengthSeconds: "7200", shortDescription });
  }
  const failed = new Set();
  const requests = [];
  function request(url) {
    requests.push(url);
    if (url.endsWith("/streams")) {
      const contents = [...players.values()].map(({ videoDetails: { videoId, title } }) => ({
        richItemRenderer: { content: { videoRenderer: { videoId, title: { runs: [{ text: title }] } } } },
      }));
      const tabRenderer = { selected: true, content: { richGridRenderer: { contents } } };
      const data = { metadata: { channelMetadataRenderer: { externalId: channelId } },
        contents: { twoColumnBrowseResultsRenderer: { tabs: [{ tabRenderer }] } } };
      return new Response("var ytInitialData = " + JSON.stringify(data) + ";</script>");
    }
    if (url.includes("/feeds/")) {
      return new Response([...players.values()].map(({ videoDetails: video }) =>
        video.isUpcoming ? "" : `<entry><yt:channelId>${channelId}</yt:channelId>
        <yt:videoId>${video.videoId}</yt:videoId><title>${video.title.replace("&", "&amp;")}</title>
        <published>2026-12-17T12:00:00Z</published>
        <media:description>${video.shortDescription}</media:description></entry>`).join(""));
    }
    const id = new URL(url).searchParams.get("v");
    if (!players.has(id) || failed.has(id)) return new Response(null, { status: 503 });
    return watch(players.get(id));
  }
  async function check(time, listing = true) {
    const now = new Date(time);
    const shows = { shows: [show] };
    const fetchImpl = sourceRequest(request);
    const refreshed = listing && await updateAnnouncements(shows, now, fetchImpl, episodes);
    const result = await collectEpisodes(shows, episodes, time.slice(0, 10), fetchImpl, now);
    return refreshed || result.changed;
  }
  const at = time => TranceSchedule.calendar(show, Date.parse(time), zone);
  return { show, episodes, players, add, finish, failed, requests, check, at };
}

test("a live overrun holds the feed until the next check, even when credits are present", async () => {
  const { finish, players, check, episodes } = holiday();
  finish(regular);
  const details = players.get(regular).videoDetails;
  details.isLive = true;
  await check("2026-12-18T21:15Z");
  assert.equal(episodes.length, 0);
  details.isLive = false;
  await check("2026-12-18T21:30Z");
  assert.equal(episodes.length, 1);
  assert.equal(episodes[0].date, "2026-12-18");
});

test("save all announcements within 15 days and roll one card forward without a refresh", async () => {
  const { show, players, check, at } = holiday();
  const today = "2026-12-17T19:00Z";
  assert.ok(await check(today));
  assert.equal(await check(today), false);
  assert.equal(show.announcement.videoId, regular);
  assert.deepEqual(show.laterAnnouncements.map(e => e.videoId), [part1, part2]);
  assert.equal(at("2026-12-18T21:00Z").upcoming.announcement.videoId, part1);
  const jan = at("2027-01-01T05:00Z");
  assert.equal(jan.upcoming.announcement.videoId, part2);
  assert.equal(jan.upcoming.date, "2027-01-01");
  assert.deepEqual(jan.pending.map(e => e.number), [null, 708]);
  const player = players.get(part2);
  assert.ok(scheduledBroadcast(player, new Date("2026-12-17T19:00:00Z")));
  assert.equal(scheduledBroadcast(player, new Date("2026-12-17T18:59:59Z")), null);
});

test("late Christmas credits do not block January, consume 709 or duplicate annual plays", async () => {
  const { show, episodes, check, finish, requests, at, add } = holiday();
  await check("2026-12-17T19:00Z");
  finish(regular);
  await check("2026-12-18T23:00Z");
  assert.equal(show.latestEpisode.date, "2026-12-18");
  finish(part1, "");
  await check("2026-12-25T23:00Z");
  assert.equal(show.announcement.videoId, part2);
  assert.equal(show.pendingBroadcasts[0].videoId, part1);
  finish(part2);
  await check("2027-01-01T20:00Z");
  assert.equal(episodes.length, 1);
  await check("2027-01-01T23:00Z");
  assert.deepEqual(at("2027-01-02").pending.map(e => [e.number, e.title]), [[null, "Best of 2026 · Part 1"]]);
  assert.equal(show.nextEpisode.number, 709);
  assert.equal(show.nextEpisode.date, "2027-01-08");
  assert.equal(requests.filter(url => url.includes("/feeds/")).length, 1);
  const january = episodes[1];
  assert.equal(january.number, null);
  assert.equal(january.title, "Best of 2026 · Part 2");
  assert.equal(january.date, "2027-01-01");
  assert.equal(january.tracklist[0].startSeconds, 64);
  assert.ok(!("spotifyUrl" in january.tracklist[0]));
  add("numbered709", "2027-01-08", "709");
  await check("2027-01-07T23:00Z");
  finish("numbered709");
  await check("2027-01-08T23:00Z");
  assert.equal(show.latestEpisode.number, 709);
  finish(part1);
  await check("2027-01-09T23:00Z");
  assert.equal(await check("2027-01-10T23:00Z"), false);
  assert.equal(show.pendingBroadcasts, undefined);
  assert.equal(episodes.length, 4);
  assert.equal(episodes[3].date, "2026-12-25");
  const { years } = aggregateStats(episodes, "2027-01-10");
  for (const year of [2026, 2027]) {
    assert.equal(years[year].totalEpisodes, 2);
    assert.equal(years[year].totalTrackplays, 40);
  }
});

test("one unavailable video does not hide other announcements and saved specials survive outages", async t => {
  t.mock.method(console, "warn", () => {});
  const { show, check, failed, finish, episodes, players } = holiday();
  failed.add(part2);
  await check("2026-12-17T19:00Z");
  assert.equal(show.announcement.videoId, regular);
  assert.deepEqual(show.laterAnnouncements.map(e => e.videoId), [part1]);
  failed.clear();
  await check("2026-12-17T18:00Z");
  finish(regular);
  await check("2026-12-18T23:00Z");
  failed.add(part1);
  await check("2026-12-25T23:00Z");
  assert.equal(show.pendingBroadcasts[0].videoId, part1);
  failed.clear();
  finish(part1);
  const video = players.get(part1).videoDetails;
  video.channelId = "unverified";
  await check("2026-12-26T23:00Z");
  video.channelId = channelId;
  video.isLive = true;
  await check("2026-12-27T23:00Z");
  assert.equal(episodes.length, 1);
  video.isLive = false;
  await check("2026-12-28T23:00Z", false);
  assert.equal(episodes[1].broadcast.videoId, part1);
});

test("missed pre-show checks and late numbered credits still recover both specials", async t => {
  t.mock.method(console, "warn", () => {});
  const { show, check, finish, episodes } = holiday();
  finish(part1);
  finish(part2);
  await check("2027-01-02T00:00Z");
  assert.deepEqual(episodes.map(e => e.date), ["2026-12-25", "2027-01-01"]);
  assert.equal(show.nextEpisode.number, 708);
  finish(regular);
  await check("2027-01-03T00:00Z");
  assert.equal(show.nextEpisode.number, 709);
  assert.equal(show.nextEpisode.date, "2027-01-08");
});

test("two uncredited specials have distinct pending rows even alongside archived specials", async () => {
  const { check, episodes, finish, at } = holiday();
  episodes.push({ show: "abgt", number: null, date: "2026-01-02" });
  await check("2026-12-17T19:00Z");
  finish(regular);
  finish(part1, "");
  finish(part2, "");
  await check("2027-01-02T01:00Z");
  assert.deepEqual(at("2027-01-02").pending.map(e => [e.date, e.number, e.broadcast.videoId]), [
    ["2026-12-25", null, part1], ["2027-01-01", null, part2],
  ]);
  finish(part2);
  await check("2027-01-03T01:00Z");
  assert.deepEqual(at("2027-01-03").pending.map(e => e.date), ["2026-12-25"]);
});
