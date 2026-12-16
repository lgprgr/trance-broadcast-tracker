import test from "node:test";
import assert from "node:assert/strict";
import "../stats.js";
import "../track-info.js";
import { aggregateStats } from "./update-data.mjs";
import { anjunaReleases, armadaRelease, discover, matchReleases } from "./update-track-info.mjs";

const song = { artist: "Artist", title: "Song", label: "Anjunabeats" };
const remix = { ...song, title: "Song (DJ Remix)" };
const key = TranceStats.trackKey;
const episode = (show, number, tracklist, date = "2026-01-02") => ({ show, number, tracklist, date });
function make(episodes, shows = { one: true }) {
  const tracks = aggregateStats(episodes, "").years["2026"].tracks;
  return TranceInfo.create(episodes, tracks, "2026", shows);
}

test("one date comparison uses the first saved play of this version, including earlier years", () => {
  const describe = make([
    episode("one", 3, [remix], "2026-01-03"),
    episode("one", 1, [song], "2025-11-10"),
    episode("one", 2, [remix], "2025-12-30"),
  ]);
  const read = date => describe(remix, false, { [key(remix)]: { date } }).facts;
  assert.match(read("2026-01-03")[0][1], /4 days before/);
  assert.equal(read("2025-12-30")[0][0], "play");
  assert.equal(read("2021-01-04")[0][0], "play");
  assert.match(read("2021-01-03")[0][1], /5 years/);
  assert.equal(describe(remix, false, { [key(song)]: { date: "2026-01-01" } }).release, undefined);
});

test("annual standings share tied positions and keep remix group facts separate", () => {
  const other = { ...song, title: "Other" };
  const plays = (track, n) => Array(n).fill(track);
  const describe = make([
    episode("one", 1, [...plays(song, 4), ...plays(other, 4), ...plays(remix, 3)]),
    episode("two", 1, plays(other, 10)),
  ]);
  assert.deepEqual(describe(remix, false).rankings, ["This version #3", "Remixes combined #1"]);
  assert.deepEqual(describe(song, false).rankings, ["This version tied #1", "Remixes combined #1"]);
  const merged = describe(song, true, { [key(song)]: { date: "2010-01-01" } });
  assert.deepEqual(merged.rankings, ["Remixes combined #1"]);
  assert.match(merged.summary, /7 plays/);
  assert.equal(merged.release, undefined);
  assert.equal(merged.facts[0][0], "versions");
});

test("runs use distinct episode numbers within each show, ignoring specials and switching to history", () => {
  const episodes = [
    episode("one", 1, [song, song]), episode("one", 2, [song]),
    episode("one", null, [song]), episode("two", 3, [song]),
  ];
  const read = () => make(episodes, { one: true, two: true })(song, false).facts;
  assert.equal(read()[0][0], "shows");
  episodes.push(episode("one", 3, [song]));
  assert.equal(read()[0][0], "hot");
  assert.match(read()[0][1], /3 straight ONE/);
  episodes.push(episode("one", 4, [remix]));
  assert.equal(read()[0][0], "run");
  episodes.push(episode("one", 6, [song]), episode("one", 7, [song]));
  assert.equal(read()[0][0], "run");
});

test("comebacks need 12 complete intervening episodes and support additional shows", () => {
  const episodes = Array.from({ length: 14 }, (_, i) => episode("third", i + 1, i && i < 13 ? [remix] : [song]));
  const read = () => make(episodes, { one: false, third: true })(song, false);
  assert.match(read().facts[0][1], /THIRD 14 after 12/);
  episodes.splice(4, 1);
  assert.equal(read().facts.length, 0);
});

test("cross-show comparisons follow date order and selected shows", () => {
  const episodes = [episode("three", 1, [song], "2026-02-02"), episode("two", 1, [song], "2026-01-28"),
    episode("one", 1, [song], "2026-01-01")];
  const info = make(episodes, { two: true, three: true })(song, false);
  assert.match(info.facts[0][1], /TWO and THREE.*5 days/);
  assert.doesNotMatch(info.summary, /ONE/);
  assert.equal(make(episodes)(song, false).facts[0][0], "play");
});

test("a streak spanning New Year keeps its length and annual counts stay separate", () => {
  const describe = make([
    episode("one", 10, [song], "2025-12-19"),
    episode("one", 11, [song], "2025-12-26"),
    episode("one", 12, [song], "2026-01-02"),
  ]);
  const info = describe(song, false);
  assert.match(info.facts[0][1], /3 straight/);
  assert.equal(info.summary, "");
  assert.deepEqual(info.rankings, []);
});

test("reject ambiguous dates, future releases, other versions and mismatched labels", () => {
  const date = "2026-12-08";
  const url = "https://anjunabeats.com/products/123-song";
  const release = { ...song, date, url };
  const matches = releases => matchReleases([song], releases, "2026-12-16");
  assert.deepEqual(matches([release]), { [key(song)]: { date, url } });
  assert.deepEqual(matches([release, { ...release, date: "2026-12-01" }]), {});
  for (const change of [remix, { date: "2026-02-30" }, { date: "2026-12-17" },
    { artist: "Someone else" }, { label: "Anjunadeep" }]) {
    assert.deepEqual(matches([{ ...release, ...change }]), {});
  }
  assert.deepEqual(TranceInfo.validReleases({ good: { date, url }, bad: { date, url: "javascript:void(0)" },
    invalid: { date: "2026-02-29", url } }), { good: { date, url } });
});

test("official listing matches the full remix credit and survives independent catalog failures", async t => {
  t.mock.method(console, "warn", () => {});
  const state = {
    single: { __typename: "product_groups", reference_type: "release", type: "single", slug: "123-song",
      title: "Song [DJ Remix]", release_date: "2026-01-01T00:00:00",
      artist: { __ref: "a" }, label: { __ref: "l" } },
    a: { name: song.artist }, l: { name: song.label },
  };
  const json = JSON.stringify({ props: { pageProps: { __APOLLO_STATE__: state } } });
  const page = '<script id="__NEXT_DATA__" type="application/json">' + json + '</script>';
  const result = await discover([remix, song], new Date("2026-03-01"), async url => {
    if (url === "https://anjunabeats.com/music") return page;
    throw new Error("offline");
  });
  assert.deepEqual(result, { [key(remix)]: { date: "2026-01-01", url: "https://anjunabeats.com/products/123-song" } });
  assert.throws(() => anjunaReleases("unavailable", "https://anjunabeats.com"));
});

test("Armada checks the release slug and all credits when structured data omits the version", () => {
  const read = slug => {
    const url = "https://www.armadamusic.com/music/" + slug;
    const album = { "@type": "MusicAlbum", name: "Song", datePublished: "2026-01-01", url,
      track: { "@type": "MusicRecording", name: "Song" } };
    const html = '<title>Artist &amp; B - Song | Armada Music</title><script type="application/ld+json">' +
      JSON.stringify({ "@graph": [album] }) + '</script>';
    return armadaRelease(html, url);
  };
  assert.equal(read("song").artist, "Artist & B");
  assert.equal(read("song-dj-remix"), undefined);
});

test("EP credits come from individual tracks, never the EP name", () => {
  const group = { __typename: "product_groups", reference_type: "release", type: "ep",
    title: "Song EP", slug: "42-song-ep", release_date: "2026-01-01T00:00:00",
    artist: { __ref: "artist" }, label: { __ref: "label" } };
  const state = { group, artist: { name: "Artist" }, label: { name: "Anjunabeats" },
    other: { name: "Other Artist" }, recording: { title: "B-side", artist: { __ref: "other" } } };
  const read = () => anjunaReleases('<script id="__NEXT_DATA__" type="application/json">' +
    JSON.stringify({ props: { pageProps: { __APOLLO_STATE__: state } } }) + '</script>', "https://anjunabeats.com");
  assert.deepEqual(read(), []);
  group['tracks({"sort":"position"})'] = [{ __ref: "recording" }];
  assert.deepEqual(read().map(t => [t.artist, t.title]), [["Other Artist", "B-side"]]);
});
