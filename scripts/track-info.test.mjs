import test from "node:test";
import assert from "node:assert/strict";
import "../stats.js";
import "../track-info.js";
import { aggregateStats } from "./update-data.mjs";
import { anjunaReleases, armadaRelease, discover, matchReleases, reviewCatalog, singleRelease, refreshLabels } from "./update-track-info.mjs";

const song = { artist: "Artist", title: "Song", label: "Anjunabeats" };
const remix = { ...song, title: "Song (DJ Remix)" };
const key = TranceStats.trackKey;
const episode = (show, number, tracklist, date = "2026-01-02") => ({ show, number, tracklist, date });
function make(episodes, shows = { one: true }) {
  const tracks = aggregateStats(episodes, "").years["2026"].tracks;
  return TranceInfo.create(episodes, tracks, "2026", shows);
}

test("ASOT themes keep their chapter positions without counting as plays or streaks", () => {
  const track = title => ({ artist: "Armin van Buuren", title });
  const intro = { ...track("A State of Trance (Intro)"), startSeconds: 0 };
  const outro = track("A State of Trance (Outro)");
  const mix = track("The Road Ahead (A State of Trance Year Mix 2024 Intro)");
  const episodes = [1, 2, 3].map(n => episode("asot", n, [
    intro, { artist: "ID", title: "ID" }, mix, track("Intro"), track("Outro"), outro,
  ], "2026-01-0" + n));
  const { tracks, totalTrackplays } = aggregateStats(episodes, "").years[2026];
  assert.equal(totalTrackplays, 12);
  assert.deepEqual(tracks.filter(t => !t.occurrence).map(t => t.title).sort(),
    ["Intro", "Outro", mix.title]);
  assert.equal(tracks.find(t => t.occurrence).occurrence.position, 2);
  const history = TranceStats.playHistory(episodes, "2026", tracks.find(t => t.title === mix.title));
  assert.deepEqual(history.map(play => play.position), [3, 3, 3]);
  const describe = make(episodes, { asot: true });
  for (const theme of [intro, outro]) {
    assert.deepEqual(describe.highlights(theme, false, {}, episodes[2]).markers, []);
    assert.equal(TranceStats.firstPlays(episodes).has(theme), false);
  }
  assert.equal(episodes[0].tracklist[0].startSeconds, 0);
});

test("episode popovers keep each published label, even for adjacent unidentified plays", () => {
  const ids = ["Anjunadeep", "Anjunabeats"].map(label => ({ artist: "ID", title: "ID", label }));
  const first = episode("one", 1, [song, ...ids]);
  const later = episode("one", 2, [{ ...song, label: "Another label" }], "2026-01-09");
  const describe = make([first, later]);
  assert.equal(describe(song, false, {}, first).label, song.label);
  assert.equal(describe(later.tracklist[0], false, {}, later).label, "Another label");
  for (const id of ids) {
    assert.deepEqual(describe(id, false, {}, first), { label: id.label, rankings: [], facts: [] });
    assert.equal(describe(id, false), null);
  }
});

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

test("an archived year keeps its closing streak and cannot inherit a later label", () => {
  const track = { artist: "Artist", title: "Song" };
  const episodes = [
    episode("one", 10, [track], "2025-12-12"),
    episode("one", 11, [track], "2025-12-19"),
    episode("one", 12, [track], "2025-12-26"),
    episode("one", 13, [song], "2026-01-02"),
  ];
  const tracks = aggregateStats(episodes, "").years["2025"].tracks;
  const describe = TranceInfo.create(episodes, tracks, "2025", { one: true });
  assert.equal(describe(track, false).label, undefined);
  assert.match(describe.highlights(track, false).markers[0][1], /3 straight ONE episodes \(10–12\)/);
  assert.match(make(episodes)(song, false).facts[0][1], /4 straight/);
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

test("episode flames start at three, override a trophy and expire in annual statistics", () => {
  const episodes = [1, 2, 3, 4].map(n => episode("one", n, [song], "2026-01-0" + n));
  const read = make(episodes);
  assert.equal(read.highlights(song, false, {}, episodes[1]).markers[0][0], "ranks");
  assert.match(read.highlights(song, false, {}, episodes[2]).markers[0][1], /3 straight ONE/);
  assert.match(read(song, false, {}, episodes[2]).facts[0][1], /3 straight ONE/);
  assert.match(read.highlights(song, false).markers[0][1], /4 straight ONE/);
  episodes.push(episode("one", 5, [remix], "2026-01-05"));
  const ended = make(episodes);
  assert.deepEqual(ended.highlights(song, false).markers, [["ranks", "2026 · This version #1"]]);
  assert.equal(ended.highlights(song, false, {}, episodes[3]).markers[0][0], "hot");
  assert.deepEqual(ended.highlights(song, true).markers, [["ranks", "2026 · Remixes combined #1"]]);
});

test("episode trophies consider both standings while annual trophies follow the displayed mode", () => {
  const songs = [1, 2, 3].flatMap(n => {
    const a = { ...song, title: "Other " + n };
    return [a, a, a, { ...a, title: a.title + " (DJ Remix)" }, { ...a, title: a.title + " (VIP)" }];
  });
  const episodes = [episode("one", 1, [...songs, song, song, song, song]),
    episode("two", 2, [song, song, remix])];
  const single = make(episodes);
  assert.deepEqual(single.highlights(song, false, {}, episodes[0]).markers, [["ranks", "2026 · This version #1"]]);
  assert.deepEqual(single.highlights(song, false).markers, [["ranks", "2026 · This version #1"]]);
  assert.deepEqual(single.highlights(song, false, {}, undefined, true).markers, []);
  const other = make(episodes, { one: false, two: true });
  assert.deepEqual(other.highlights(remix, false, {}, episodes[1]).markers, [["ranks", "2026 · Remixes combined #1"]]);
  assert.deepEqual(other.highlights(remix, false).markers, []);
  assert.deepEqual(other.highlights(song, true).markers, [["ranks", "2026 · Remixes combined #1"]]);
  assert.deepEqual(other(song, true).rankings, ["Remixes combined #1"]);
  const few = episode("one", 2, [song, remix]);
  assert.deepEqual(make([few]).highlights(song, false, {}, few).markers, []);
});

test("fresh annual standings remove a trophy from a previously ranked episode", () => {
  const first = episode("one", 1, [song, song, song]);
  const next = episode("one", 2, [1, 2, 3].flatMap(i => Array(4).fill({ ...song, title: "Other " + i })));
  const badges = episodes => make(episodes).highlights(song, false, {}, first).markers;
  assert.equal(badges([first])[0][0], "ranks");
  assert.deepEqual(badges([first, next]), []);
});

test("classic markers use the exact version and its age at the episode or last annual play", () => {
  const episodes = [episode("one", 1, [song], "2026-01-01"),
    episode("one", 2, [song], "2026-01-02")];
  const releases = { [key(song)]: { date: "2021-01-02" } };
  const read = make(episodes);
  assert.deepEqual(read.highlights(song, false, releases, episodes[0]).markers, []);
  assert.equal(read.highlights(song, false, releases, episodes[1]).classic, true);
  assert.equal(read.highlights(song, false, releases).markers[0][0], "classic");
  assert.deepEqual(read.highlights(remix, false, releases).markers, []);
  assert.deepEqual(read.highlights(song, true, releases).markers, []);
  assert.deepEqual(read.highlights(song, false).markers, []);
});

test("statistics combine an active run, release timing and comeback with matching popover details", () => {
  const episodes = Array.from({ length: 16 }, (_, i) => episode("one", i + 1,
    i === 0 || i >= 13 ? [song] : [remix], "2026-01-" + String(i + 1).padStart(2, "0")));
  const read = make(episodes);
  for (const [date, kind] of [["2010-01-01", "classic"], ["2026-01-04", "early"]]) {
    const releases = { [key(song)]: { date } };
    const { markers } = read.highlights(song, false, releases);
    assert.deepEqual(markers.map(([id]) => id), ["hot", "ranks", kind]);
    assert.deepEqual(read(song, false, releases).facts.map(([id]) => id), ["hot", kind, "return"]);
    assert.deepEqual(read.highlights(song, true, releases).markers, [["ranks", "2026 · Remixes combined #1"]]);
    assert.equal(read.highlights(song, false, releases, episodes.at(-1)).markers.length, 1);
  }
});

test("a duplicate artist listing is one source, conflicting dates are still ambiguous", () => {
  const row = { ...song, date: "2020-12-01", url: "https://anjunabeats.com/products/42-song" };
  const find = second => matchReleases([song], [row, second], "2026-01-01");
  assert.equal(find({ ...row })[key(song)].date, row.date);
  assert.deepEqual(find({ ...row, date: "2021-12-01" }), {});
});

test("artist catalogs supply past singles with exact version and label checks", async t => {
  t.mock.method(console, "warn", () => {});
  const page = state => '<script id="__NEXT_DATA__" type="application/json">' +
    JSON.stringify({ props: { pageProps: { __APOLLO_STATE__: state } } }) + '</script>';
  const artist = { name: song.artist, __typename: "artists", slug: "23-artist" };
  const single = { __typename: "product_groups", reference_type: "release", type: "single", slug: "42-song",
    title: song.title, release_date: "2019-03-01", artist: { __ref: "a" }, label: { __ref: "l" } };
  const base = "https://anjunabeats.com";
  const result = await discover([song, remix], new Date("2026-02-01"), async url => {
    if (url === base + "/music") return page({ single: { ...single, title: "Other" }, a: artist, l: { name: song.label } });
    if (url === base + "/artists/23-artist") return page({ single, a: artist, l: { name: song.label } });
    throw new Error("offline");
  });
  assert.deepEqual(result, { [key(song)]: { date: "2019-03-01", url: base + "/products/42-song" } });
});

test("annual trophies respect ties, skipped positions, minimum plays and unknown tracks", () => {
  const songs = ["A", "B", "C", "D", "ID"].map(title => ({ ...song, title }));
  const rows = songs.flatMap((t, i) => Array([5, 4, 4, 3, 8][i]).fill(t));
  const read = make([episode("one", 1, rows)]);
  const badges = songs.map(t => read.highlights(t, false).markers);
  assert.equal(badges[0][0][1], "2026 · This version #1");
  assert.equal(badges[1][0][1], "2026 · This version tied #2");
  assert.deepEqual(badges[1], badges[2]);
  assert.deepEqual(badges.slice(3), [[], []]);
  assert.deepEqual(make([episode("one", 1, [song, song])]).highlights(song, false).markers, []);
});

test("a former prerelease becomes a classic at its fifth anniversary", () => {
  const plays = [episode("one", 1, [song], "2020-12-01"), episode("one", 2, [song], "2026-01-02")];
  const read = make(plays);
  const releases = { [key(song)]: { date: "2021-01-02" } };
  assert.equal(read.highlights(song, false, releases).markers[0][0], "classic");
  assert.equal(read(song, false, releases, plays[1]).facts[0][0], "classic");
});

const single = {
  artistName: "Artist", trackName: "Song", collectionName: "Song - Single", kind: "song",
  trackId: 42, collectionId: 40, trackViewUrl: "https://music.apple.com/us/album/song/40?i=42&uo=4",
  releaseDate: "2026-01-01T12:00:00Z"
};

test("catalog requires exact singles, valid IDs and unambiguous published dates", () => {
  const check = (...hits) => singleRelease(song, hits, "2026-02-01");
  assert.deepEqual(check(single), { date: "2026-01-01", url: single.trackViewUrl.split("&")[0] });
  assert.equal(check(single, { ...single, releaseDate: "2026-01-02" }), undefined);
  for (const patch of [{ artistName: "Someone Else" }, { trackName: remix.title }, { trackId: 43 },
    { collectionName: "Acoustic" }, { releaseDate: "2026-02-31" }, { releaseDate: "2027-01-01" },
    { trackViewUrl: "https://fake.example/us/album/song/40?i=42" }]) {
    assert.equal(check({ ...single, ...patch }), undefined);
  }
});

test("new unlabeled tracks and older misses get reviewed, corrected and shown on all plays", async () => {
  const track = { artist: "Artist", title: "Song" };
  const now = new Date("2026-01-12");
  const episodes = [episode("one", 1, [track, { ...track, title: "ID" }]), episode("one", 2, [track])];
  const review = (saved, results) => reviewCatalog(episodes, saved, now, {}, () => JSON.stringify({ results }), 0);
  const cursor = {};
  const saved = await reviewCatalog(episodes, {}, now, cursor, () => JSON.stringify({ results: [] }), 0);
  assert.deepEqual(saved, {});
  assert.equal(cursor.recent, key(track));
  const found = await review(saved, [single]);
  const corrected = await review(found, [{ ...single, releaseDate: "2026-01-05" }]);
  const describe = make(episodes);
  for (const ep of [...episodes, undefined]) {
    const panel = describe(track, false, corrected, ep);
    assert.equal(panel.release.date, "2026-01-05");
    assert.ok(panel.facts.some(f => f[0] === "early"));
  }
  const official = { [key(track)]: { url: "https://anjunabeats.com/products/123-song", date: "2026-01-03" } };
  assert.deepEqual(await review(official, [single]), {});
});

test("archive review advances independently of recent plays and stops on throttling", async t => {
  const list = Array.from({ length: 40 }, (_, i) => ({ ...song, title: "Track " + i }));
  const episodes = [episode("one", 1, list, "2020-01-01"), episode("one", 2, [song])];
  const cursor = {};
  const run = request => reviewCatalog(episodes, {}, new Date("2026-01-05"), cursor, request, 0);
  const calls = new Set();
  const request = url => { calls.add(url); return '{"results":[]}'; };
  await run(request);
  assert.equal(calls.size, 37);
  await run(request);
  assert.equal(calls.size, 41);
  t.mock.method(console, "warn", () => {});
  let count = 0;
  await run(() => { count++; throw new Error("HTTP 429"); });
  assert.equal(count, 1);
});

test("recheck saved label dates only with matching source credits", async () => {
  const url = "https://www.armadamusic.com/music/song";
  const track = { ...song, label: "Armada" };
  const saved = { [key(track)]: { url, date: "2025-01-02" } };
  const item = { "@type": "MusicAlbum", url, name: "Song", datePublished: "2025-01-01",
    track: { "@type": "MusicRecording", name: "Song" } };
  const request = () => '<title>Artist - Song | Armada Music</title><script type="application/ld+json">' +
    JSON.stringify({ "@graph": [item] }) + '</script>';
  assert.deepEqual(await refreshLabels([track], saved, new Date("2026-01-01"), request),
    { [key(track)]: { url, date: "2025-01-01" } });
  assert.deepEqual(await refreshLabels([remix], saved, new Date("2026-01-01"), request), {});
});
