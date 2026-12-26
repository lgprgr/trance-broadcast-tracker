import test from "node:test";
import assert from "node:assert/strict";
import "../stats.js";
import "../track-info.js";
import { aggregateStats } from "./update-data.mjs";

const song = { artist: "Artist", title: "Song", label: "Anjunabeats" };
const remix = { ...song, title: "Song (DJ Remix)" };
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
    assert.deepEqual(describe.highlights(theme, false, episodes[2]).markers, []);
    assert.equal(TranceStats.firstPlays(episodes).has(theme), false);
  }
  assert.equal(episodes[0].tracklist[0].startSeconds, 0);
});

test("episode popovers keep each published label, even for adjacent unidentified plays", () => {
  const ids = ["Anjunadeep", "Anjunabeats"].map(label => ({ artist: "ID", title: "ID", label }));
  const first = episode("one", 1, [song, ...ids]);
  const later = episode("one", 2, [{ ...song, label: "Another label" }], "2026-01-09");
  const describe = make([first, later]);
  assert.equal(describe(song, false, first).label, song.label);
  assert.equal(describe(later.tracklist[0], false, later).label, "Another label");
  for (const id of ids) {
    assert.deepEqual(describe(id, false, first), { label: id.label, rankings: [], facts: [] });
    assert.equal(describe(id, false), null);
  }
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
  const merged = describe(song, true);
  assert.deepEqual(merged.rankings, ["Remixes combined #1"]);
  assert.match(merged.summary, /7 plays/);
  assert.equal(merged.firstPlay, undefined);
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
  const run = Array.from({ length: 13 }, (_, i) => episode("third", i + 1, i ? [remix] : [song]));
  const read = episodes => make(episodes, { one: false, third: true })(song, false).facts;
  assert.deepEqual(read([...run.slice(0, 12), episode("third", 13, [song])]), []);
  const complete = [...run, episode("third", 14, [song])];
  assert.match(read(complete)[0][1], /THIRD 14 after 12/);
  assert.deepEqual(read(complete.filter(e => e.number !== 5)), []);
});

test("cross-show comparisons follow date order and selected shows", () => {
  const episodes = [episode("three", 1, [song], "2026-02-02"), episode("two", 1, [song], "2026-01-28"),
    episode("one", 1, [song], "2026-01-01")];
  const info = make(episodes, { two: true, three: true })(song, false);
  assert.match(info.facts[0][1], /TWO and THREE.*5 days/);
  assert.doesNotMatch(info.summary, /ONE/);
  assert.equal(make(episodes)(song, false).summary, "2026 · 1 play on ONE");
});

test("a streak spanning New Year keeps its length and annual counts stay separate", () => {
  const describe = make([
    episode("one", 10, [song], "2025-12-19"),
    episode("one", 11, [song], "2025-12-26"),
    episode("one", 12, [song], "2026-01-02"),
  ]);
  const info = describe(song, false);
  assert.match(info.facts[0][1], /3 straight/);
  assert.equal(info.summary, "2026 · 1 play on ONE");
  assert.deepEqual(info.firstPlay, { broadcast: "ONE 10", date: "2025-12-19" });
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

test("episode flames start at three, override a trophy and expire in annual statistics", () => {
  const episodes = [1, 2, 3, 4].map(n => episode("one", n, [song], "2026-01-0" + n));
  const read = make(episodes);
  assert.deepEqual(make(episodes.slice(0, 2)).highlights(song, false, episodes[0]).markers, []);
  for (const ep of episodes) {
    const [marker] = read.highlights(song, false, ep).markers;
    assert.equal(marker[0], "hot");
    assert.match(marker[1], /4 straight ONE episodes \(1–4\)/);
    assert.equal(read(song, false, ep).facts[0][1], marker[1]);
  }
  assert.match(read.highlights(song, false).markers[0][1], /4 straight ONE/);
  episodes.push(episode("one", 5, [remix], "2026-01-05"));
  const ended = make(episodes);
  assert.deepEqual(ended.highlights(song, false).markers, [["ranks", "2026 · This version #1"]]);
  assert.equal(ended.highlights(song, false, episodes[3]).markers[0][0], "hot");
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
  assert.deepEqual(single.highlights(song, false, episodes[0]).markers, [["ranks", "2026 · This version #1"]]);
  assert.deepEqual(single.highlights(song, false).markers, [["ranks", "2026 · This version #1"]]);
  assert.deepEqual(single.highlights(song, false, undefined, true).markers, []);
  const other = make(episodes, { one: false, two: true });
  assert.deepEqual(other.highlights(remix, false, episodes[1]).markers, [["ranks", "2026 · Remixes combined #1"]]);
  assert.deepEqual(other.highlights(remix, false).markers, []);
  assert.deepEqual(other.highlights(song, true).markers, [["ranks", "2026 · Remixes combined #1"]]);
  assert.deepEqual(other(song, true).rankings, ["Remixes combined #1"]);
  const few = episode("one", 2, [song, remix]);
  assert.deepEqual(make([few]).highlights(song, false, few).markers, []);
});

test("fresh annual standings remove a trophy from a previously ranked episode", () => {
  const first = episode("one", 1, [song, song, song]);
  const next = episode("one", 2, [1, 2, 3].flatMap(i => Array(4).fill({ ...song, title: "Other " + i })));
  const badges = episodes => make(episodes).highlights(song, false, first).markers;
  assert.equal(badges([first])[0][0], "ranks");
  assert.deepEqual(badges([first, next]), []);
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


test("Classic uses the first exact version across enabled shows and the fifth anniversary", () => {
  const before = episode("one", 1, [song, remix], "2026-01-01");
  const after = episode("one", 2, [song], "2026-01-02");
  const plays = [after, before, episode("two", 1, [song], "2021-01-02")];
  const single = make(plays);
  assert.equal(single.highlights(song, false, after).classic, false);
  assert.deepEqual(single(song, false).firstPlay, { broadcast: "ONE 1", date: "2026-01-01" });
  const read = make(plays, { one: true, two: true });
  assert.equal(read.highlights(song, false, before).classic, false);
  assert.equal(read.highlights(song, false, after).classic, true);
  assert.equal(read.highlights(song, false).markers[0][0], "classic");
  assert.deepEqual(read(song, false).firstPlay, { broadcast: "TWO 1", date: "2021-01-02" });
  assert.deepEqual(read.highlights(remix, false).markers, []);
  assert.deepEqual(read.highlights(song, true).markers.map(m => m[0]), ["ranks"]);
});

test("January completes a December streak without changing December standings", () => {
  const eps = [episode("one", 148, [song], "2025-12-19"), episode("one", 149, [song], "2025-12-26"),
    episode("one", 150, [song], "2026-01-02")];
  const rows = aggregateStats(eps, "").years[2025].tracks;
  const read = TranceInfo.create(eps, rows, "2025", { one: true });
  assert.deepEqual(read.highlights(song, false).markers, []);
  assert.match(read.highlights(song, false, eps[0]).markers[0][1], /148–150/);
  assert.match(read(song, false, eps[1]).facts[0][1], /148–150/);
});

test("disabling a show removes its plays, trophy and earlier label from the episode panel", () => {
  const current = episode("one", 1, [{ ...song, label: undefined }]);
  const episodes = [current, episode("two", 1, [song, song], "2026-01-01")];
  const both = make(episodes, { one: true, two: true });
  const single = make(episodes, { one: true, two: false });
  assert.equal(both.highlights(song, false, current).markers[0][0], "ranks");
  assert.equal(both(current.tracklist[0], false).label, song.label);
  assert.equal(both(song, false).summary, "2026 · 3 plays · ONE 1 · TWO 2");
  assert.deepEqual(single.highlights(song, false, current).markers, []);
  assert.equal(single(current.tracklist[0], false).label, undefined);
  assert.equal(single(song, false).summary, "2026 · 1 play on ONE");
});
