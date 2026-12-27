import test from "node:test";
import assert from "node:assert/strict";
import { readEpisodes } from "./episode-files.mjs";
import "../shows.js";
import "../stats.js";

const stats = globalThis.TranceStats;
const archive = readEpisodes("data").filter(e => e.tracklist && e.status !== "CANCELLED");

test("annual rankings normalize credits, count repeats and keep versions and years separate", () => {
  const song = { artist: "Café", title: "Open Sky" };
  const episodes = [
    { show: "asot", number: 1, date: "2026-12-31", tracklist: [song] },
    { show: "abgt", number: 1, date: "2027-01-01", tracklist: [
      song, { artist: "CAFE", title: "Open-Sky" }, { ...song, title: "Open Sky (Club Mix)" },
    ] },
    { show: "asot", number: 2, date: "2027-01-07", tracklist: [{ artist: "café", title: "open  sky" }] },
  ];
  assert.equal(stats.annual(episodes, "2026")[0].plays, 1);
  assert.deepEqual(stats.annual(episodes, "2028"), []);
  assert.deepEqual(stats.annual(episodes, "2027"), [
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
  const tracks = stats.annual(episodes, "2026");
  for (const mergeRemixes of [false, true]) {
    assert.deepEqual(stats.applyFilters(tracks, { mergeRemixes, hideIds: true }), []);
    const rows = stats.applyFilters(tracks, { mergeRemixes, hideIds: false });
    assert.equal(rows.length, 4);
    const histories = rows.map(row => {
      assert.equal(row.plays, 1);
      const plays = stats.playHistory(episodes, "2026", row);
      assert.equal(plays.length, 1);
      const { episode, position } = plays[0];
      return [episode.date, position];
    });
    assert.deepEqual(histories.sort(), [
      ["2026-01-02", 1], ["2026-12-18", 1], ["2026-12-25", 1], ["2026-12-25", 2],
    ]);
  }
});

test("single-show rankings use the selected counts even with merging off", () => {
  const rows = stats.applyFilters([
    { artist: "A", title: "First", plays: 9, perShow: { asot: 1, abgt: 8 } },
    { artist: "B", title: "Second", plays: 3, perShow: { asot: 3 } },
  ], { selectedShows: { asot: true }, mergeRemixes: false });
  assert.equal(rows[0].title, "Second");
  assert.equal(rows[1].plays, 1);
});

test("normalization retains non-Latin titles and folds accents for search", () => {
  assert.notEqual(stats.normalize("星"), stats.normalize("空"));
  assert.equal(stats.normalize("Café"), "cafe");
});

test("Spotify searches preserve full credits and normalize Unicode and whitespace on both destinations", () => {
  for (const [artist, title, query] of [
    ["Above & Beyond", "Sun & Moon [A/B Remix]", "Above%20%26%20Beyond%20Sun%20%26%20Moon%20%5BA%2FB%20Remix%5D"],
    ["  Cafe\u0301\u200B & 星 ", "  100% + #1?  [A/B\nRemix] ", encodeURIComponent("Café & 星 100% + #1? [A/B Remix]")],
  ]) {
    assert.equal(stats.spotifySearch(artist, title, "app"), "spotify:search:" + query);
    assert.equal(stats.spotifySearch(artist, title, "web"), "https://open.spotify.com/search/" + query);
  }
});

test("isIdTrack recognizes full and partial IDs without matching artist names like IDM", () => {
  assert.equal(stats.isIdTrack({ artist: "ID", title: "ID" }), true);
  assert.equal(stats.isIdTrack({ artist: "ID", title: "Song" }), true);
  assert.equal(stats.isIdTrack({ artist: "Above & Beyond", title: "ID" }), true);
  assert.equal(
    stats.isIdTrack({ artist: "Artist", title: "Track ID #2" }),
    true,
  );
  assert.equal(stats.isIdTrack({ artist: "IDM Artist", title: "Track" }), false);
});

test("matching artist and base title combine only when remix merging is enabled", () => {
  const tracks = [
    {
      artist: "Artist",
      title: "Track (DJ Remix)",
      plays: 2,
      shows: ["asot"],
      perShow: { asot: 2 },
    },
    {
      artist: "Artist",
      title: "Track (Other Mix)",
      plays: 3,
      shows: ["abgt"],
      perShow: { abgt: 3 },
    },
    {
      artist: "Artist",
      title: "Track",
      plays: 1,
      shows: ["asot"],
      perShow: { asot: 1 },
    },
  ];

  const exact = stats.applyFilters(tracks, { mergeRemixes: false });
  assert.deepEqual(exact.map(row => [row.title, row.plays]), [
    ["Track (Other Mix)", 3], ["Track (DJ Remix)", 2], ["Track", 1],
  ]);
  const filtered = stats.applyFilters(tracks, { mergeRemixes: true });

  assert.deepEqual(filtered, [
    {
      artist: "Artist",
      title: "Track",
      plays: 6,
      shows: ["asot", "abgt"],
      perShow: { asot: 3, abgt: 3 },
      variants: [
        {
          title: "Track (DJ Remix)",
          plays: 2,
        },
        {
          title: "Track (Other Mix)",
          plays: 3,
        },
        { title: "Track", plays: 1 },
      ],
    },
  ]);
});

test("a single visible remix retains the full version credit after show filtering", () => {
  const tracks = [
    { artist: "A", title: "Song [Club Mix] (Extended Edit)", plays: 3, shows: ["asot"], perShow: { asot: 3 } },
    { artist: "A", title: "Song", plays: 2, shows: ["abgt"], perShow: { abgt: 2 } },
  ];
  const title = selectedShows => stats.displayTitle(stats.applyFilters(tracks,
    { selectedShows, mergeRemixes: true })[0]);
  assert.equal(title({ asot: true, abgt: true }), "Song");
  assert.equal(title({ asot: true }), tracks[0].title);
  assert.equal(title({ abgt: true }), "Song");
  assert.equal(stats.displayTitle(tracks[0]), tracks[0].title);
});

test("In And Out Of Love shows the sole remix in the 2020 combined standings", () => {
  const rows = stats.applyFilters(stats.annual(archive, "2020"), { mergeRemixes: true });
  const song = rows.find(row => row.title === "In And Out Of Love" && row.artist.includes("Sharon"));
  assert.equal(stats.displayTitle(song), "In And Out Of Love (ilan Bluestone & Maor Levi Remix)");
  assert.equal(song.plays, 8);
});

test("minimum plays follows the maximum up to five unless manually selected", () => {
  const rows = [7, 5, 3, 2, 1].map(plays => ({ plays }));
  assert.deepEqual(stats.playRange([]), { minimum: 1, maximum: 1, tracks: [] });
  for (const [i, minimum] of [5, 5, 3, 2, 1].entries()) {
    const range = stats.playRange(rows.slice(i));
    assert.equal(range.maximum, rows[i].plays);
    assert.equal(range.minimum, minimum);
    assert.deepEqual(range.tracks, rows.slice(i).filter(row => row.plays >= minimum));
  }
  assert.deepEqual(stats.playRange(rows, 1).tracks, rows);
  assert.deepEqual(stats.playRange(rows, 4).tracks, rows.slice(0, 2));
  assert.equal(stats.playRange(rows.slice(3), 5).minimum, 2);
});

test("the 10+ threshold includes every higher count and clamps old settings", () => {
  const rows = [17, 11, 10, 9, 5].map(plays => ({ plays }));
  assert.equal(stats.playRange(rows).minimum, 5);
  assert.deepEqual(stats.playRange(rows, 10), { maximum: 10, minimum: 10, tracks: rows.slice(0, 3) });
  assert.equal(TranceShows.preferences({ minPlays: 17 }).minPlays, 10);
  assert.equal(stats.playRange(rows.slice(3), 10).minimum, 9);
});

test("minimum plays follows show selection and remix grouping", () => {
  const songs = ["A", "B"].map(mix => ({ artist: "Artist", title: `Song (${mix} Remix)`,
    plays: 3, perShow: { asot: 2, abgt: 1 }, shows: ["asot", "abgt"] }));
  const range = options => stats.playRange(stats.applyFilters(songs, options));
  assert.equal(range({ mergeRemixes: true }).maximum, 6);
  assert.equal(range({ selectedShows: { abgt: true }, mergeRemixes: true }).minimum, 2);
  assert.equal(range({ selectedShows: { abgt: true } }).minimum, 1);
});

test("show selection is projected before remix merging", () => {
  const tracks = [
    {
      artist: "Artist",
      title: "Track (DJ Remix)",
      plays: 3,
      shows: ["asot", "abgt"],
      perShow: { asot: 2, abgt: 1 },
    },
    {
      artist: "Artist",
      title: "Track (Other Mix)",
      plays: 2,
      shows: ["asot", "abgt"],
      perShow: { asot: 1, abgt: 1 },
    },
  ];

  const filtered = stats.applyFilters(tracks, {
    selectedShows: { asot: true, abgt: false },
    mergeRemixes: true,
  });

  assert.equal(filtered[0].plays, 3);
  assert.deepEqual(filtered[0].perShow, { asot: 3 });
  assert.deepEqual(filtered[0].shows, ["asot"]);
});

test("episode histories reconcile to annual Fiji counts in both remix modes", () => {
  const episodes = archive.filter(e => e.tracklist.some(t => /fiji/i.test(t.title)));
  const years = new Set(episodes.map(e => e.date.slice(0, 4)));
  for (const mergeRemixes of [true, false]) {
    let checked = 0;
    for (const year of years) {
      const rows = stats.applyFilters(stats.annual(episodes, year), { mergeRemixes });
      for (const row of rows.filter(row => row.title.toLowerCase().includes("fiji"))) {
        const plays = stats.playHistory(episodes, year, row);
        assert.equal(plays.length, row.plays);
        checked++;
        for (const show of Object.keys(TranceShows.shows)) {
          assert.equal(stats.playHistory(episodes, year, row, show).length, row.perShow[show] ?? 0,
            `${year} ${show} ${row.title}`);
        }
      }
    }
    assert.ok(checked > 0, "Expected Fiji histories in both ranking modes");
  }
});

test("first plays use chronological archive order, versions and prior plays on either show", () => {
  const tracks = ["Song", "Song (A Remix)", "Song [A Remix]", "Song", "Song", "ID"].map(
    title => ({ artist: "Artist", title }));
  const labels = stats.firstPlays([
    { date: "2027-01-01", show: "abgt", tracklist: tracks.slice(2) },
    { date: "2026-12-31", show: "asot", tracklist: tracks.slice(0, 2) },
  ]);
  assert.deepEqual(tracks.map(t => labels.get(t)), [
    "New track", "New remix", "New to ABGT", "New to ABGT", undefined, undefined,
  ]);
});

test("the original version arriving after a remix receives the New version badge", () => {
  const remix = { artist: "Artist", title: "Song (Club Mix)" };
  const original = { artist: "Artist", title: "Song" };
  const labels = stats.firstPlays([{ date: "2026-01-01", show: "asot", tracklist: [remix, original] }]);
  assert.equal(labels.get(remix), "New track");
  assert.equal(labels.get(original), "New version");
});

test("expanded play histories keep timestamps with the matching recording in both remix modes", () => {
  const song = { artist: "A", title: "Song (Mix)", ytStartSeconds: 0 };
  const first = { date: "2025-01-01", show: "asot", number: 1, tracklist: [song],
    replays: { youtube: { durationSeconds: 60, videoId: "abcdefghijk" } } };
  const remix = { ...song, title: "Song (Club Remix)", ytStartSeconds: 30 };
  const second = { date: "2025-02-01", show: "abgt", number: 2, tracklist: [remix],
    replays: { youtube: { durationSeconds: 90, videoId: "lmnopqrstuv" } } };
  const episodes = [first, second, { ...first, date: "2026-01-01" }];
  const rows = stats.annual(episodes, "2025");
  for (const mergeRemixes of [false, true]) {
    const filtered = stats.applyFilters(rows, { mergeRemixes });
    assert.equal(filtered.length, mergeRemixes ? 1 : 2);
    for (const [show, expected] of [["asot", first], ["abgt", second]]) {
      const row = filtered.find(row => row.perShow[show]);
      const plays = stats.playHistory(episodes, "2025", row, show);
      assert.deepEqual(plays, [{ episode: expected, track: expected.tracklist[0], position: 1 }]);
      assert.ok(stats.hasChapter(plays[0].episode, plays[0].track));
    }
  }
  assert.equal(stats.hasChapter(first, { ytStartSeconds: 60 }), false);
  assert.equal(stats.hasChapter(first, { ytStartSeconds: -1 }), false);
  assert.equal(stats.hasChapter({ replays: { youtube: { ...first.replays.youtube, videoId: "bad" } } }, song), false);
});

test("a disabled series cannot supply a first play, remix debut, or annual count", () => {
  const song = { artist: "Artist", title: "Example" };
  const remix = { ...song, title: "Example (Club Remix)" };
  const episodes = [
    { date: "2024-01-01", show: "two", tracklist: [{ ...song }, { ...remix }] },
    { date: "2025-01-02", show: "one", tracklist: [song, remix] },
    { date: "2025-01-03", show: "two", tracklist: [song] },
  ];
  const enabled = { one: true, two: false };
  const both = TranceStats.firstPlays(episodes);
  const single = TranceStats.firstPlays(episodes, enabled);
  assert.equal(both.get(song), "New to ONE");
  assert.equal(single.get(song), "New track");
  assert.equal(single.get(remix), "New remix");
  assert.deepEqual(stats.annual(episodes, "2025", enabled).map(row => row.plays), [1, 1]);
  assert.deepEqual(stats.annual(episodes, "2025").map(row => row.plays), [2, 1]);
});
