import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const source = await readFile(new URL("../stats.js", import.meta.url), "utf8");
const context = {};
vm.createContext(context);
vm.runInContext(source, context);
const stats = context.TranceStats;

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

test("Spotify searches preserve artist, version and special characters for both destinations", () => {
  const query = "Above%20%26%20Beyond%20Sun%20%26%20Moon%20%5BA%2FB%20Remix%5D";
  const args = ["Above & Beyond", "Sun & Moon [A/B Remix]"];
  assert.equal(stats.spotifySearch(...args, "app"), "spotify:search:" + query);
  assert.equal(stats.spotifySearch(...args, "web"), "https://open.spotify.com/search/" + query);
});

test("isIdTrack hides full and partial IDs", () => {
  assert.equal(stats.isIdTrack({ artist: "Above & Beyond", title: "ID" }), true);
  assert.equal(
    stats.isIdTrack({ artist: "Artist", title: "Track ID #2" }),
    true,
  );
  assert.equal(stats.isIdTrack({ artist: "IDM Artist", title: "Track" }), false);
});

test("mergeRemixes combines matching artist and base title", () => {
  const tracks = [
    {
      artist: "Artist",
      title: "Track (DJ Remix)",
      plays: 2,
      shows: ["asot"],
    },
    {
      artist: "Artist",
      title: "Track (Other Mix)",
      plays: 3,
      shows: ["abgt"],
    },
    {
      artist: "Artist",
      title: "Track",
      plays: 1,
      shows: ["asot"],
    },
  ];

  const filtered = JSON.parse(
    JSON.stringify(stats.applyFilters(tracks, { mergeRemixes: true })),
  );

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
    { artist: "A", title: "Song [Club Mix] (Extended Edit)", plays: 3, shows: ["asot"] },
    { artist: "A", title: "Song", plays: 2, shows: ["abgt"] },
  ];
  const title = selectedShows => stats.displayTitle(stats.applyFilters(tracks,
    { selectedShows, mergeRemixes: true })[0]);
  assert.equal(title({ asot: true, abgt: true }), "Song");
  assert.equal(title({ asot: true }), tracks[0].title);
  assert.equal(title({ abgt: true }), "Song");
  assert.equal(stats.displayTitle(tracks[0]), tracks[0].title);
});

test("In And Out Of Love shows the sole remix in the 2020 combined standings", async () => {
  const { years } = JSON.parse(await readFile(new URL("../data/stats.json", import.meta.url)));
  const rows = stats.applyFilters(years[2020].tracks, { mergeRemixes: true });
  const song = rows.find(row => row.title === "In And Out Of Love" && row.artist.includes("Sharon"));
  assert.equal(stats.displayTitle(song), "In And Out Of Love (ilan Bluestone & Maor Levi Remix)");
  assert.equal(song.plays, 8);
});

test("minimum plays starts at All, and rises to five as the archive grows", () => {
  const rows = [5, 3, 2, 1].map(plays => ({ plays }));
  assert.deepEqual({ ...stats.playRange([]) }, { minimum: 1, maximum: 1, tracks: [] });
  for (const [i, minimum] of [5, 3, 2, 1].entries()) {
    const range = stats.playRange(rows.slice(i));
    assert.equal(range.maximum, rows[i].plays);
    assert.equal(range.minimum, minimum);
    assert.deepEqual(range.tracks, rows.slice(i).filter(row => row.plays >= minimum));
  }
  assert.deepEqual(stats.playRange(rows, 1).tracks, rows);
  assert.deepEqual(stats.playRange(rows, 4).tracks, [rows[0]]);
  assert.equal(stats.playRange(rows.slice(2), 5).minimum, 2);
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

  const filtered = JSON.parse(
    JSON.stringify(
      stats.applyFilters(tracks, {
        selectedShows: { asot: true, abgt: false },
        mergeRemixes: true,
      }),
    ),
  );

  assert.equal(filtered[0].plays, 3);
  assert.deepEqual(filtered[0].perShow, { asot: 3 });
  assert.deepEqual(filtered[0].shows, ["asot"]);
});

test("applyFilters keeps exact entries unless remix merging is enabled", () => {
  const tracks = [
    { artist: "Artist", title: "Track (DJ Remix)", plays: 2, shows: ["asot"] },
    { artist: "Artist", title: "Track", plays: 1, shows: ["asot"] },
  ];

  assert.equal(
    stats.applyFilters(tracks, { mergeRemixes: false }).length,
    2,
  );
});

test("episode histories reconcile to annual Fiji counts in both remix modes", async () => {
  const load = async name => JSON.parse(await readFile(new URL(`../data/${name}.json`, import.meta.url)));
  const episodes = await load("episodes");
  const { years } = await load("stats");
  for (const [year, data] of Object.entries(years)) {
    for (const mergeRemixes of [true, false]) {
      const rows = stats.applyFilters(data.tracks, { mergeRemixes });
      for (const row of rows.filter(row => row.title.toLowerCase().includes("fiji"))) {
        const plays = stats.playHistory(episodes, year, row);
        assert.equal(plays.length, row.plays);
        for (const show of ["asot", "abgt"]) {
          assert.equal(stats.playHistory(episodes, year, row, show).length, row.perShow[show] ?? 0);
        }
      }
    }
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

test("Spotify destinations require a unique saved track ID for the exact version", () => {
  const id = "11S5c5jbD40wos2DPOYigf";
  const song = { artist: "Artist", title: "Song", spotifyUrl: "https://open.spotify.com/track/" + id };
  const remix = { ...song, title: "Song (Remix)" };
  const ids = stats.spotifyTracks([{ tracklist: [
    song, remix, { ...song, spotifyUrl: song.spotifyUrl.replace("11", "22") }, song,
    { ...song, title: "ID" }, { ...song, title: "Fake", spotifyUrl: song.spotifyUrl + "/extra" },
  ] }]);
  assert.equal(ids.size, 2);
  assert.equal(ids.get(stats.trackKey(song)), null);
  assert.equal(ids.get(stats.trackKey(remix)), id);
  assert.equal(stats.spotifyDestination("A", "B", "web", id), song.spotifyUrl);
  assert.equal(stats.spotifyDestination("A", "B", "app", id), "spotify:track:" + id);
  assert.equal(stats.spotifyDestination("A", "B", "app", ""), "spotify:search:A%20B");
});

test("ranking jumps honor the exact version, enabled shows, year and individual IDs", () => {
  const song = { artist: "A", title: "Song (Mix)", startSeconds: 0 };
  const unknown = { artist: "ID", title: "ID", startSeconds: 30 };
  const first = { date: "2025-01-01", show: "asot", number: 1, tracklist: [song, unknown],
    broadcast: { durationSeconds: 60, videoId: "abcdefghijk" } };
  const recent = { ...first, number: 2, date: "2025-02-01" };
  const find = stats.rankingChapters([
    recent, first, { ...first, date: "2026-01-01" }, { ...first, date: "2025-03-01", show: "abgt" },
    { ...first, date: "2025-04-01", tracklist: [{ ...song, startSeconds: 60 }] },
  ], "2025", { asot: true, abgt: false });
  assert.equal(find("A", song.title).episode, recent);
  assert.equal(find("A", "Song"), undefined);
  assert.equal(find("ID", "ID"), undefined);
  assert.equal(find("ID", "ID", { ...first, position: 2 }).episode, first);
  assert.equal(stats.hasChapter(first, { startSeconds: -1 }), false);
  assert.equal(stats.hasChapter({ broadcast: { ...first.broadcast, videoId: "bad" } }, song), false);
});
