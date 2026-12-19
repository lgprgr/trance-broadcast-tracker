import test from "node:test";
import assert from "node:assert/strict";
import { aggregateStats, collectEpisodes, episodeSources, fsoeEpisode, refreshRecent } from "./update-data.mjs";

const next = { number: 994, date: "2026-12-23" };
const link = "https://futuresoundofegypt.com/blogs/blog/future-sound-of-egypt-994-with-aly-fila-special";
const article = `<link rel="canonical" href="${link}"><div class="article__content rte">
  <div>1. Intro</div><div>2. A &amp; B – One (Club Mix) [UV] [Wonder of the Week]</div>
  ${Array.from({ length: 10 }, (_, i) => `<div>${i + 3}. X - Track ${i} [FSOE]</div>`).join("")}
  <div>13. Outro</div></div><div class="article__aside">`;

test("FSOE discovers a custom slug only after the Wednesday broadcast ends", async () => {
  const show = { id: "fsoe", name: "Future Sound of Egypt", nextEpisode: next,
    latestEpisode: { number: 993, date: "2026-12-16" } };
  const episodes = [], calls = [];
  const request = async url => {
    calls.push(url);
    return new Response(url === link ? article : `<a href="${new URL(link).pathname}">`);
  };
  const run = time => collectEpisodes({ shows: [show] }, episodes, next.date, request, new Date(time));
  await run("2026-12-23T22:59:00Z");
  assert.equal(calls.length, 0);
  await run("2026-12-23T23:01:00Z");
  assert.equal(episodes.length, 1);
  assert.equal(episodes[0].tracklist.length, 11);
  assert.deepEqual(episodes[0].tracklist[0], { artist: "A & B", title: "One (Club Mix)", label: "UV", feature: "Wonder of the Week" });
  assert.equal(show.nextEpisode.date, "2026-12-30");
  assert.equal(show.nextEpisode.number, 995);
  assert.equal(fsoeEpisode({ ...next, number: 995 }, article, link), null);
  assert.equal(fsoeEpisode(next, article.replace(/<div>.*?<\/div>/g, ""), link), null);
});

test("FSOE verifies the fallback episode and keeps featured credits with inline markup", async () => {
  const cue = `<title>Future Sound Of Egypt 994 (2026-12-23)</title>
    <td class="performertitle">FSOE - Intro</td>
    <td class="performertitle">Artist - Pieces <b>[Wonder of The Week]</b></td>
    ${Array.from({ length: 10 }, (_, i) => `<td class="performertitle">Artist - Song ${i}</td>`).join("")}`;
  const fetchNumber = number => episodeSources.fsoe.fetchNumber({ ...next, number }, {}, async url =>
    url.startsWith("https://cuenation.com/") ? new Response(cue) : new Response("", { status: 404 }));
  const entry = await fetchNumber(994);
  assert.equal(entry.tracklist.length, 11);
  assert.equal(entry.tracklist[0].feature, "Wonder of the Week");
  assert.equal(await fetchNumber(995), null);
  const [sheet] = entry.sources;
  const official = article.replace("A &amp; B – One (Club Mix)", "Artist - Pieces")
    .replaceAll("X - Track", "Artist - Song")
    .replace("13. Outro", "13. Artist - Late");
  const recheck = () => refreshRecent([entry], new Date("2026-12-24"), url =>
    new Response(url === link ? official : `<a href="${new URL(link).pathname}">`), []);
  assert.equal(await recheck(), true);
  assert.deepEqual(entry.sources, [link, sheet]);
  assert.equal(entry.tracklist.at(-1).title, "Late");
  assert.equal(await recheck(), false);
});

test("an early or late FSOE uses the announced local day, keeps its replay and returns to Wednesday", async () => {
  for (const date of ["2026-12-22", "2026-12-24"]) {
    const announcement = { number: 994, videoId: "abc12345678", title: "Future Sound of Egypt 994",
      startsAt: date + "T21:00:00Z", endsAt: date + "T23:30:00Z" };
    const show = { id: "fsoe", name: "Future Sound of Egypt", nextEpisode: { ...next },
      latestEpisode: { number: 993, date: "2026-12-16" }, announcement };
    const episodes = [];
    const run = time => collectEpisodes({ shows: [show] }, episodes, date, async url =>
      new Response(url === link ? article : `<a href="${new URL(link).pathname}">`), new Date(date + time));
    await run("T23:29:59Z");
    assert.equal(episodes.length, 0);
    const [pending] = TranceSchedule.calendar(show, Date.parse(announcement.endsAt), "America/Detroit").pending;
    assert.equal(pending.date, date);
    await run("T23:30:00Z");
    assert.equal(episodes[0].date, pending.date);
    assert.equal(episodes[0].broadcast.videoId, announcement.videoId);
    assert.equal(show.latestEpisode.date, date);
    assert.equal(show.nextEpisode.date, "2026-12-30");
    assert.equal(aggregateStats(episodes, date).years[2026].totalEpisodes, 1);
    assert.equal((await run("T23:31:00Z")).changed, false);
  }
});

test("FSOE uses the verified Aly & Fila stream and follows Central European summer time", async () => {
  const { updateAnnouncements } = await import("./update-data.mjs");
  assert.equal(new Date(TranceSchedule.regularStart("fsoe", "2026-07-08")).toISOString(), "2026-07-08T20:00:00.000Z");
  const channelId = "UCNVeD_tHABqF-fvbe20ZsPA";
  const videoId = "abc12345678";
  const title = "Future Sound of Egypt 994 with Aly & Fila";
  const startsAt = "2026-12-23T21:00:00.000Z";
  const videoRenderer = { videoId, title: { runs: [{ text: title }] } };
  const tabRenderer = { selected: true, content: { richGridRenderer: {
    contents: [{ richItemRenderer: { content: { videoRenderer } } }],
  } } };
  const listing = {
    metadata: { channelMetadataRenderer: { externalId: channelId } },
    contents: { twoColumnBrowseResultsRenderer: { tabs: [{ tabRenderer }] } },
  };
  const player = {
    videoDetails: { videoId, title, channelId, isUpcoming: true },
    microformat: { playerMicroformatRenderer: { liveBroadcastDetails: { startTimestamp: startsAt } } },
  };
  const show = { id: "fsoe", latestEpisode: { number: 993, date: "2026-12-16" }, nextEpisode: next };
  const discover = now => updateAnnouncements({ shows: [show] }, now, async url =>
    new Response(url.endsWith(channelId + "/streams")
      ? `<script>var ytInitialData = ${JSON.stringify(listing)};</script>`
      : `<script>var ytInitialPlayerResponse = ${JSON.stringify(player)};</script>`));
  await discover(new Date("2026-12-19"));
  assert.equal(show.announcement?.number, 994);
  assert.equal(show.announcement?.startsAt, startsAt);

  // The next listing can reveal a changed start after the show has aired.
  player.videoDetails.isUpcoming = false;
  player.microformat.playerMicroformatRenderer.liveBroadcastDetails.startTimestamp = "2026-12-22T21:00:00Z";
  const now = new Date("2026-12-22T23:30:00Z");
  await discover(now);
  const episodes = [];
  await collectEpisodes({ shows: [show] }, episodes, "2026-12-22", async url =>
    new Response(url === link ? article : `<a href="${new URL(link).pathname}">`), now);
  assert.equal(episodes[0].date, "2026-12-22");
  assert.equal(episodes[0].broadcast.videoId, videoId);
  assert.equal(show.nextEpisode.date, "2026-12-30");
});
