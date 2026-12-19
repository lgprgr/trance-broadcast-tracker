import test from "node:test";
import assert from "node:assert/strict";
import { aggregateStats, collectEpisodes, parseABGTTracklist, parseTracklist, refreshRecent } from "./update-data.mjs";
import { article, chapters } from "./fixtures.mjs";

const asot = () => ({ id: "asot", name: "A State of Trance",
  latestEpisode: { number: 1308, date: "2026-12-17" }, nextEpisode: { number: 1309, date: "2026-12-24" } });
const abgt = () => ({ id: "abgt", name: "Group Therapy",
  latestEpisode: { number: 708, date: "2026-12-18" }, nextEpisode: { number: 709, date: "2027-01-01" } });
const channel = "UCVE-ybBDg3UHSUylEVdPAsw";
const videoId = "abcdefghijk";
const title = "Group Therapy 709 with Above & Beyond";
function feed(date, description = chapters, id = videoId) {
  return new Response(`<entry><yt:channelId>${channel}</yt:channelId><yt:videoId>${id}</yt:videoId>
    <title>Group Therapy 709 with Above &amp; Beyond</title><published>${date}T19:00:00Z</published>
    <media:description>${description}</media:description></entry>`);
}
function watch(liveBroadcastDetails, fields = {}) {
  return new Response("var ytInitialPlayerResponse = " + JSON.stringify({
    videoDetails: { channelId: channel, videoId, title, shortDescription: chapters, ...fields },
    microformat: { playerMicroformatRenderer: { publishDate: "2026-12-31", liveBroadcastDetails } },
  }) + ";</script>");
}

test("bad HTTP 200 ASOT responses leave the number due and a later full list imports exactly once", async t => {
  t.mock.method(console, "warn", () => {});
  const show = asot(), episodes = [];
  const run = body => collectEpisodes({ shows: [show] }, episodes, "2026-12-25", () => new Response(body));
  const title = "<title>ASOT 1309</title>";
  const numbered = Array.from({ length: 12 }, (_, i) => `<p>${i + 1}. Artist - Song ${i + 1}</p>`);
  const list = article(1309).match(/<ol.*<\/ol>/)[0];
  for (const bad of [title, title + "<p>1. Please try again later</p>", article(1309, 1),
    title + "<nav>" + numbered.join("") + "</nav><main>Unavailable</main>",
    title + list + list, title + list.replace("</ol>", ""), title + list + "<h3>Hour 2</h3>",
    title + numbered.join("") + "<p>Hour 2</p>",
    article(1309).replaceAll(/Artist – Song \d+/g, "ID - ID"),
    title + numbered.filter((_, i) => i !== 5).join(""),
    article(1309).replace("Artist – Song 7", "Please try again later"),
    title + numbered.join("") + numbered.join("")]) {
    const { summary } = await run(bad);
    assert.match(summary.join(" "), /1309 pending/);
    assert.deepEqual(show, asot());
    assert.equal(episodes.length, 0);
  }
  const twoHours = title + numbered.join("") + "<p>Hour 2</p>" +
    numbered.map(line => line.replace("Song", "Bonus")).join("");
  await run(twoHours);
  assert.equal(show.nextEpisode.number, 1310);
  assert.equal((await run(twoHours)).changed, false);
  assert.equal(episodes.length, 1);
  assert.equal(aggregateStats(episodes, "2026-12-25").years[2026].totalTrackplays, 24);
});

test("only the ASOT article list supplies credits, including genuine repeated plays and IDs", () => {
  const html = article(1309).replace("<ol", "<ul><li>Site – Help</li></ul><ol")
    .replace("Song 2", "Song 1").replace("Artist – Song 3", "ID");
  const tracks = parseTracklist(html, 1309);
  assert.equal(tracks.length, 12);
  assert.deepEqual(tracks[0], tracks[1]);
  assert.deepEqual(tracks[2], { artist: "ID", title: "ID", label: "" });
});

test("ABGT holds fragments, repeated chapters and untimed guest lists without inventing plays", async t => {
  t.mock.method(console, "warn", () => {});
  const show = abgt(), episodes = [];
  const run = description => collectEpisodes({ shows: [show] }, episodes, "2027-01-01",
    url => url.includes("/feeds/") ? feed("2027-01-01", description) : new Response(null, { status: 404 }));
  const repeated = chapters + "\n" + chapters;
  assert.deepEqual(parseABGTTracklist("00:30 Interview with the host"), []);
  assert.deepEqual(parseABGTTracklist("00:30 A - B\n01:30 A - C\n00:30 A - B\n01:30 A - C"), []);
  for (const bad of ["00:01 Artist - Song", repeated, chapters + "\nGUEST MIX: Guest\nGuest - Missing",
    chapters.replace("Artist - Song 4", "Please try again later")]) {
    await run(bad);
    assert.equal(episodes.length, 0);
    assert.deepEqual(show, abgt());
  }
  const full = chapters.replace("Song 2\n", "Song 1\n");
  await run(full);
  assert.equal(episodes.length, 1);
  assert.equal(episodes[0].tracklist.length, 20);
  assert.equal(aggregateStats(episodes, "2027-01-01").years[2027].tracks[0].plays, 2);
  const before = structuredClone(episodes);
  assert.equal(await refreshRecent(episodes, new Date("2027-01-02"),
    () => feed("2027-01-01", full + "\n" + full), []), false);
  assert.deepEqual(episodes, before);
});

test("the ABGT air year wins over early feed publication with or without a saved replay", async () => {
  for (const prior of ["none", "announcement", "recording"]) {
    const show = abgt(), episodes = [];
    if (prior === "announcement") show.announcement = { number: 709, videoId, title, startsAt: "2027-01-01T19:00:00Z" };
    if (prior === "recording") show.nextEpisode.broadcast = { videoId, title, durationSeconds: 7200 };
    const run = () => collectEpisodes({ shows: [show] }, episodes, "2027-01-01", url => {
      assert.match(url, /\/feeds\//);
      return feed("2026-12-31");
    });
    await run();
    assert.equal(episodes[0].date, "2027-01-01");
    assert.equal(episodes[0].broadcast.videoId, videoId);
    if (prior === "recording") assert.equal(episodes[0].broadcast.durationSeconds, 7200);
    assert.equal(show.nextEpisode.date, "2027-01-08");
    assert.equal((await run()).changed, false);
    const { years } = aggregateStats(episodes, "2027-01-01");
    assert.equal(years[2026], undefined);
    assert.equal(years[2027].totalTrackplays, 20);
  }
});

test("a stale ABGT entry requires the finished player and its verified local start", async t => {
  t.mock.method(console, "warn", () => {});
  const show = abgt(), episodes = [];
  const run = live => collectEpisodes({ shows: [show] }, episodes, "2027-01-01", url => {
    if (url.includes("/feeds/")) return feed("2026-12-02");
    if (url.endsWith("watch?v=" + videoId)) return watch(live);
    return new Response(null, { status: 404 });
  }, new Date("2027-01-01T21:30Z"));
  await run({ startTimestamp: "2027-01-01T19:00Z", endTimestamp: "2027-01-01T22:00Z" });
  assert.equal(episodes.length, 0);
  await run({ startTimestamp: "2026-12-31T19:00Z", endTimestamp: "2026-12-31T21:00Z" });
  assert.equal(episodes[0].date, "2026-12-31");
  assert.equal(episodes[0].broadcast.videoId, videoId);
  assert.equal(show.nextEpisode.date, "2027-01-08");
});

test("a conflicting ABGT upload cannot displace the announced video or supply its date", async t => {
  t.mock.method(console, "warn", () => {});
  const show = abgt(), episodes = [];
  show.announcement = { number: 709, videoId, title, startsAt: "2027-01-01T19:00Z" };
  const run = isLive => collectEpisodes({ shows: [show] }, episodes, "2027-01-01", url => {
    if (url.includes("/feeds/")) return feed("2026-12-31", chapters, "other123456");
    if (url.endsWith("watch?v=" + videoId)) return watch(undefined, { isLive });
    return new Response(null, { status: 404 });
  });
  await run(true);
  assert.equal(episodes.length, 0);
  await run(false);
  assert.equal(episodes[0].date, "2027-01-01");
  assert.equal(episodes[0].broadcast.videoId, videoId);
});
