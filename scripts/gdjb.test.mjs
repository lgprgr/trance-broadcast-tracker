import test from "node:test";
import assert from "node:assert/strict";
import { aggregateStats, collectEpisodes } from "./update-data.mjs";
import { parseFeed } from "./gdjb.mjs";
import "../track-info.js";

const show = () => ({ id: "gdjb", nextEpisode: { date: "2026-12-24", number: null } });
const tracks = Array.from({ length: 10 }, (_, i) => (i + 1) + ". Artist - Title " + i).join("<br>");
function item(day, list = tracks) {
  return `<item><pubDate>${day} Dec 2026 16:00:00 GMT</pubDate>
    <link>https://gdjb.podbean.com/e/week-${day}/</link>
    <title><![CDATA[Global DJ Broadcast: Studio]]></title>
    <description><![CDATA[<p>${list}</p>]]></description></item>`;
}
function run(schedule, episodes, xml, at = "2026-12-31T20:00:00Z") {
  return collectEpisodes({ shows: [schedule] }, episodes, at.slice(0, 10),
    async () => new Response(xml), new Date(at));
}

test("early publications wait until the broadcast ends and duplicate posts do not count", async t => {
  t.mock.method(console, "warn", () => {});
  const schedule = show(), episodes = [];
  const feed = item(23, tracks + "<br>Guest &amp; Friends<br>01. A - B [Highlight]<br>Back with Markus Schulz<br>11. D - E") + item(23);
  await run(schedule, episodes, feed, "2026-12-24T18:59:00Z");
  assert.equal(episodes.length, 0);
  await run(schedule, episodes, feed);
  assert.equal(episodes.length, 1);
  const [episode] = episodes;
  assert.equal(episode.date, "2026-12-24");
  assert.equal(episode.tracklist[10].guest, "Guest & Friends");
  assert.equal(episode.tracklist[10].feature, "Highlight");
  assert.equal(episode.tracklist[11].guest, undefined);
  assert.equal((await run(schedule, episodes, feed)).changed, false);
  assert.throws(() => parseFeed(item(21)), /No dated/);
});

test("GDJB holds competing posts in either order and honours an existing podcast choice", async t => {
  t.mock.method(console, "warn", () => {});
  const bonus = item(23).replace("Studio", "Bonus compilation");
  const other = item(25, tracks.replace("Title 2", "Different"));
  const posts = [other, item(24), bonus, item(24), item(31)];
  for (const feed of [posts.join(""), posts.reverse().join("")]) {
    const schedule = show(), episodes = [];
    const result = await run(schedule, episodes, feed);
    assert.equal(result.summary.filter(line => /2026-12-24 conflict/.test(line)).length, 1);
    assert.equal(schedule.nextEpisode.date, "2026-12-24");
    assert.deepEqual(episodes.map(e => e.date), ["2026-12-31"]);
    await run(schedule, episodes, bonus + item(24) + item(24));
    assert.equal(episodes[1].sources[0], "https://gdjb.podbean.com/e/week-24/");
    const saved = structuredClone(episodes);
    assert.equal((await run(schedule, episodes, feed)).changed, false);
    assert.deepEqual(episodes, saved);
  }
});

test("a missing week stays due while later entries load and ID corrections remain possible", async t => {
  t.mock.method(console, "warn", () => {});
  const schedule = show(), episodes = [];
  await run(schedule, episodes, item(31) + item(24, "1. Artist - Title"));
  assert.equal(schedule.nextEpisode.date, "2026-12-24");
  assert.equal(episodes.length, 1);
  await run(schedule, episodes, item(25, tracks.replace("Artist - Title 0", "ID - ID")));
  assert.equal(schedule.nextEpisode.date, "2027-01-07");
  assert.equal(schedule.latestEpisode.date, "2026-12-31");
  assert.equal(episodes[1].tracklist[0].artist, "ID");
  await run(schedule, episodes, item(25));
  assert.equal(episodes[1].tracklist[0].artist, "Artist");
  assert.equal(episodes.length, 2);
});

test("GDJB runs use consecutive Thursdays and show dates instead of episode numbers", () => {
  const song = { artist: "Artist", title: "Title" };
  const episodes = ["03", "10", "17", "31"].map(d => ({
    date: "2026-12-" + d, show: "gdjb", number: null, tracklist: [song],
  }));
  const info = TranceInfo.create(episodes, [], "2026", { gdjb: true });
  const markers = i => info.highlights(song, false, episodes[i]).markers;
  assert.match(markers(2)[0][1], /2026-12-03–2026-12-17/);
  assert.deepEqual(markers(0), markers(2));
  assert.deepEqual(markers(1), markers(2));
  assert.deepEqual(markers(3), []);
});

test("GDJB holds conflicting partial credits and fills only the missing identity on the original post", async t => {
  t.mock.method(console, "warn", () => {});
  for (const [partial, corrected] of [["Known - ID", "Known - Song"], ["ID - Song", "Known - Song"]]) {
    const schedule = show(), episodes = [];
    const post = credit => item(24, tracks.replace("Artist - Title 2", credit));
    await run(schedule, episodes, post(partial));
    const saved = episodes[0].tracklist[2];
    const annotations = { label: "Label", guest: "Guest", feature: "Highlight", startSeconds: 20 };
    Object.assign(saved, annotations);
    const original = structuredClone(episodes);
    const conflict = await run(schedule, episodes, post("Other - Different"));
    assert.equal(conflict.changed, false);
    assert.match(conflict.summary.join(" "), /conflict.*track 3/i);
    assert.deepEqual(episodes, original);
    await run(schedule, episodes, post(corrected).replace("week-24", "other"));
    assert.deepEqual(episodes, original);
    assert.equal((await run(schedule, episodes, post(corrected))).changed, true);
    const track = episodes[0].tracklist[2];
    assert.deepEqual(track, {
      ...annotations, artist: "Known", title: "Song",
      resolution: { original: original[0].tracklist[2], sources: episodes[0].sources, checkedAt: "2026-12-31T20:00:00.000Z" },
    });
    const after = structuredClone(episodes);
    assert.equal((await run(schedule, episodes, post(corrected))).changed, false);
    assert.deepEqual(episodes, after);
    const year = aggregateStats(episodes, "2026-12-31").years[2026];
    assert.equal(year.totalTrackplays, 10);
    assert.equal(year.tracks.find(t => t.title === "Song").plays, 1);
  }
});

test("GDJB requires aligned known neighbours, including one at either end", async t => {
  t.mock.method(console, "warn", () => {});
  const schedule = show(), episodes = [];
  const unknown = tracks.replace(/Artist - Title [0349]/g, "ID - ID");
  await run(schedule, episodes, item(24, unknown));
  const result = await run(schedule, episodes, item(24, tracks));
  assert.equal(result.changed, true);
  assert.match(result.summary.join(" "), /held ID changes.*4, 5/);
  const titles = episodes[0].tracklist.map(t => t.title);
  assert.deepEqual([titles[0], titles[3], titles[4], titles[9]], ["Title 0", "ID", "ID", "Title 9"]);
  assert.equal((await run(schedule, episodes, item(24, tracks))).changed, false);
});
