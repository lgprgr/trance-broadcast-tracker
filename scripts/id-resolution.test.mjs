import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { albumUrl, appleCredits, discoverAlbum, isId, resolveIds } from "./id-resolution.mjs";
import { aggregateStats, dueForReview, parseTracklist, reviewEpisode, reviewIds } from "./update-data.mjs";
import "../stats.js";

const now = new Date("2026-12-12T20:00:00Z");
const before = { artist: "A", title: "Left", startSeconds: 5 };
const after = { artist: "B", title: "Right", startSeconds: 300 };
const id = { artist: "ID", title: "ID", label: "", startSeconds: 120 };
const named = { artist: "C", title: "Known", startSeconds: 120 };
const source = (track, kind = "youtube") => ({ kind, url: "official", tracks: [before, track, after] });
const episode = () => ({
  number: 663, show: "abgt", date: "2026-02-06", tracklist: [before, id, after],
  broadcast: { videoId: "abcdefghijk" },
});

test("early ASOT reviews use the saved official article and verify its episode number", async () => {
  const url = "https://www.astateoftrance.com/episode-700-part-one-for-the-fans-by-the-fans/";
  const entry = { show: "asot", number: 700, date: "2015-01-29", tracklist: [id],
    sources: ["https://www.astateoftrance.com.example.org/episode-700/", url] };
  await assert.rejects(reviewEpisode(entry, now, async requested => {
    assert.equal(requested, url);
    return new Response("<title>Episode 701</title>");
  }), /Unexpected page for ASOT 700/);
  const tracks = parseTracklist("<li><strong>Armin van Buuren</strong>Together [ASOT]</li>", 700);
  assert.equal(tracks[0].title, "Together");
});

test("ASOT accepts compact ID separators without parsing arbitrary menu links", () => {
  const tracks = parseTracklist("<li>Shop - Contact</li><li>ID-ID</li><li>ID- ID</li><li>ID – ID</li>");
  assert.equal(tracks.length, 3);
  assert.ok(tracks.every(isId));
});

test("require unique neighbours, order, timing and agreement", () => {
  for (const sources of [
    [source(named), source({ ...named, title: "Different" }, "article")],
    [source({ ...named, label: "X Remix" })],
    [source({ ...id, startSeconds: 121 }), source({ ...named, duration: 180 }, "apple")],
    [source(named, "album")], [source({ ...named, startSeconds: 121 })],
    [source({ ...named, title: "Unknown" })], [source({ ...named, title: "ID Remix" })],
    ...[[before, named], [before, named, named, after], [after, named, before],
        [before, named, after, before], [before, null, after]].map(tracks => [{ ...source(named), tracks }]),
  ]) {
    assert.equal(resolveIds(episode(), sources, now).length, 0);
  }
});

test("a partial remix needs a named remix of the same work by the same artist", () => {
  const e = episode();
  e.tracklist[1] = { artist: "C", title: "Known (ID Remix)" };
  for (const track of [named, { ...named, title: "Other (X Remix)" },
    { artist: "C Band", title: "Known (X Remix)" }]) {
    assert.equal(resolveIds(e, [source(track)], now).length, 0);
  }
  const remix = { ...named, title: "Known (X Remix)" };
  assert.equal(resolveIds(e, [source(remix)], now).length, 1);
  assert.equal(e.tracklist[1].resolution.original.title, "Known (ID Remix)");
  assert.equal(e.tracklist[1].startSeconds, 120);
  assert.equal(resolveIds(e, [source(remix)], now).length, 0);
});

test("ABGT official album matches require the correct edition and matching play length", () => {
  const e = episode();
  const album = {
    url: albumUrl(e), name: "Group Therapy 663 (DJ Mix)", datePublished: "2026-02-07",
    byArtist: [{ url: "https://music.apple.com/us/artist/above-beyond/20318188" }],
    tracks: [{ url: "https://music.apple.com/us/song/known/123", name: "Known (ABGT663) [Mixed]" }],
  };
  const item = { id: "track-lockup - 1875036774 - 123", title: album.tracks[0].name,
    artistName: "C", trackNumber: 1, duration: 183000 };
  const html = () => `<script id=schema:music-album type="application/ld+json">${JSON.stringify(album)}</script>
    <script type="application/json" id="serialized-server-data">${JSON.stringify([item])}</script>`;
  const [credit] = appleCredits(e, html());
  assert.equal(credit.title, "Known");
  assert.equal(resolveIds(e, [source({ ...credit, duration: 200 }, "apple")], now).length, 0);
  assert.equal(resolveIds(e, [source(credit, "apple")], now).length, 1);
  assert.equal(e.tracklist[1].startSeconds, 120);
  album.datePublished = "2025-01-01";
  assert.deepEqual(appleCredits(e, html()), []);
  album.datePublished = "2026-02-07";
  album.byArtist[0].url = "wrong";
  assert.deepEqual(appleCredits(e, html()), []);
});

test("catalog discovery rejects ambiguous results, other artists and third-party URLs", async () => {
  const e = episode();
  const item = { artistId: 20318188, collectionName: "Group Therapy 663 (DJ Mix)",
    releaseDate: e.date, collectionViewUrl: albumUrl(e) };
  const find = results => discoverAlbum(e, async () => Response.json({ results }));
  assert.equal(await find([item]), albumUrl(e));
  assert.equal(await find([item, item]), null);
  assert.equal(await find([{ ...item, artistId: 1 }]), null);
  assert.equal(await find([{ ...item, collectionViewUrl: "https://example.org/album" }]), null);
});

test("the regular review uses verified official broadcasts and isolates network errors", async (t) => {
  t.mock.method(console, "warn", () => {});
  const e = episode();
  const videoDetails = {
    title: "Group Therapy 663 with Above & Beyond", videoId: e.broadcast.videoId,
    channelId: "other", lengthSeconds: "7200",
    shortDescription: "00:00:05 A - Left (Label)\n00:02:00 C - Known (Label)\n00:05:00 B - Right (Label)",
  };
  const request = async url => url.includes("youtube.com")
    ? new Response(`var ytInitialPlayerResponse = ${JSON.stringify({ videoDetails })};</script>`)
    : new Response(null, {status: 404});
  assert.deepEqual(await reviewEpisode(e, now, request), []);
  videoDetails.channelId = "UCVE-ybBDg3UHSUylEVdPAsw";
  videoDetails.title = "Group Therapy 664 with Above & Beyond";
  assert.deepEqual(await reviewEpisode(e, now, request), []);
  videoDetails.title = "Group Therapy 663 with Above & Beyond";
  const result = await reviewIds([episode(), e], now, async url => {
    if (url.includes("youtube.com") && !e.failed) { e.failed = true; throw Error("offline"); }
    return request(url);
  }, true);
  assert.equal(result.changed, true);
  assert.equal(e.tracklist[1].title, "Known");
  assert.equal(e.tracklist[1].resolution.sources.length, 1);
});

test("recent episodes are checked daily and older episodes once per week", () => {
  const week = Array.from({ length: 7 }, (_, i) => new Date(now.getTime() + i * 86400000));
  assert.equal(week.filter(day => dueForReview(episode(), day)).length, 1);
  assert.ok(week.every(day => dueForReview({ ...episode(), date: "2026-12-11" }, day)));
});

test("unresolved positions never merge with each other or identified tracks", () => {
  const e = episode();
  e.tracklist = [id, id, {artist: "C", title: "Known (ID Remix)"}, named];
  const data = aggregateStats([e], now).years["2026"];
  for (const mergeRemixes of [true, false]) {
    const rows = TranceStats.applyFilters(data.tracks, {mergeRemixes});
    assert.equal(rows.length, 4);
    for (const row of rows) {
      const history = TranceStats.playHistory([e], "2026", row);
      assert.equal(history.length, 1);
      if (row.occurrence) assert.equal(history[0].position, row.occurrence.position);
    }
  }
});

test("published statistics and saved ID histories reconcile to the archive", async () => {
  const load = async name => JSON.parse(await readFile(new URL(`../data/${name}.json`, import.meta.url)));
  const episodes = await load("episodes");
  const stats = await load("stats");
  assert.equal((await load("shows")).updatedAt, stats.updatedAt);
  assert.deepEqual(aggregateStats(episodes, stats.updatedAt), stats);
  for (const [year, data] of Object.entries(stats.years)) {
    for (const track of data.tracks.filter(isId)) {
      assert.equal(track.plays, 1);
      assert.equal(TranceStats.playHistory(episodes, year, track).length, 1);
    }
  }
});

test("archived TATW IDs never search Group Therapy albums or enter the scheduled queue", async () => {
  const entry = { show: "tatw", date: "2007-06-19", number: 169, tracklist: [id] };
  const request = () => assert.fail("Unexpected active show request");
  assert.deepEqual(await reviewEpisode(entry, now.toISOString(), request, true), []);
  const review = await reviewIds([entry], now, request, true);
  assert.match(review.summary[0], /0 episodes attempted/);
});
