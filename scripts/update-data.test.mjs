import { prepare } from "./occurrences.mjs";
import { roster } from "../shows.js";
import { episode as makeEpisode, credit, recording } from "./model.mjs";
import fs, { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import test from "node:test";
import assert from "node:assert/strict";
import { episodeFiles, readEpisodes, splitEpisodes } from "./episode-files.mjs";
import { validateSnapshot } from "./snapshot.mjs";
import { article, chapters } from "./fixtures.mjs";
import { fetchASOTEpisode, parseABGTTracklist, parseTracklist, updateData } from "./update-data.mjs";

test("the first ASOT article uses a padded slug, a Friday date and feature-first credits", async () => {
  const article = `<title>Episode 001 — A State of Trance</title>
    <script>{"datePublished":"2001-05-31T23:00:00+00:00"}</script>
    <p>1. Warrior- Voodoo (Oliver Lieb mix)<br />
    CLASSIC: 8. Ultimate Seduction- Ultimate Seduction</p>`;
  const first = await fetchASOTEpisode(1, url => {
    assert.equal(url, "https://www.astateoftrance.com/episode-001/");
    return new Response(article);
  });
  assert.equal(first.date, "2001-06-01");
  assert.equal(first.tracklist[0].artist, "Warrior");
  assert.equal(first.tracklist[0].title, "Voodoo (Oliver Lieb mix)");
  assert.equal(first.tracklist[1].feature, "ASOT Radio Classic");
  await assert.rejects(fetchASOTEpisode(1, () => new Response("<title>Episode 010</title>")), /Unexpected page/);
});

test("early ASOT pages separate bold artists from credits and verify reused slugs", async () => {
  const fetchImpl = url => {
    assert.equal(url, "https://www.astateoftrance.com/a-state-of-trance-episode-872-2/");
    return new Response("<title>A State Of Trance Episode 873</title>" +
      "<li><strong>Fatum</strong>Petra [Armind]</li>" +
      "<li><strong>Vincent de Moor</strong> &#8211; Fly Away (KhoMha Remix) [Armada]</li>");
  };
  const episode = await fetchASOTEpisode(873, fetchImpl, { airDate: "2018-07-19" });
  assert.deepEqual(episode.tracklist.map(t => [t.artist, t.title]), [
    ["Fatum", "Petra"], ["Vincent de Moor", "Fly Away (KhoMha Remix)"],
  ]);
  await assert.rejects(fetchASOTEpisode(873, () => new Response("<title>Episode 872</title>")), /Unexpected page/);
});

test("legacy ASOT articles include three-digit numbers and irregular addresses", async () => {
  for (const [number, slug] of [[113, "episode-113-xxl"], [182, "episode-182-yearmix-2004"],
    [409, "episode-408-2"], [947, "asot947"], [967, "asot966-2"], [994, "asot99"],
    [1091, "asot-1091"], [1123, "listen-now-asot1122-2"], [1153, "listen-now-asot1153-year-mix-2023"]]) {
    const result = await fetchASOTEpisode(number, url => {
      assert.equal(url, "https://www.astateoftrance.com/" + slug + "/");
      return new Response(`<title>ASOT ${number}</title><li>Artist – Track</li>`);
    }, { airDate: "2020-01-02" });
    assert.equal(result.number, number);
  }
});

test("ASOT waits for an official tracklist even when Spotify is embedded", async () => {
  const fetchImpl = () => new Response(
    '<title>Listen Now: ASOT 1307</title><iframe src="https://open.spotify.com/embed/album/abc"></iframe>',
  );
  assert.equal(await fetchASOTEpisode(1307, fetchImpl), null);
  await assert.rejects(fetchASOTEpisode(1308, fetchImpl), /Unexpected page/);
});

test("historical ASOT reviews use the published slug and verify the actual episode number", async () => {
  for (const [number, suffix] of [[1154, "1154"], [1159, "-1159"], [1170, "-1170-asot-top-1000-2024"],
    [1192, "-1191-2"], [1271, "-1269-2"]]) {
    const fetchArticle = url => {
      assert.equal(url, "https://www.astateoftrance.com/listen-now-asot" + suffix + "/");
      return new Response(`<title>Listen Now: ASOT${number}</title><li>Artist – Track</li>`);
    };
    const result = await fetchASOTEpisode(number, fetchArticle, { airDate: "2024-01-04" });
    assert.equal(result.number, number);
  }
  await assert.rejects(fetchASOTEpisode(1192, () => new Response("<title>ASOT1191</title>")), /Unexpected page/);
});

test("ASOT parses both hours of a numbered paragraph tracklist", () => {
  assert.deepEqual(parseTracklist(
    "<p>1. Artist &#8211; Title [Label]</p><p>Hour 2</p><p>1. ID-ID</p>",
  ), [
    { artist: "Artist", title: "Title" },
    { artist: "ID", title: "ID" },
  ]);
});

test("parseTracklist extracts numbered tracks without publisher suffixes", () => {
  const html = `
    <ol>
      <li>1. TUNE OF THE WEEK: Artist – Track Name [Label]</li>
      <li>2. Other Artist – Other Track</li>
    </ol>
  `;

  assert.deepEqual(parseTracklist(html), [
    { artist: "Artist", title: "Track Name", feature: "Tune of the Week" },
    { artist: "Other Artist", title: "Other Track" },
  ]);
});

test("parseABGTTracklist handles timestamps and show markers", () => {
  const description = `
Tracklist:
00:00:00 Intro
00:00:31 Artist - Track (Label)
00:12:27 RECORD OF THE WEEK: Another Artist - Another Track (Another Label)
01:29:22 GUEST MIX: JAYTECH: Jaytech - Makes You Wonder (Anjunabeats)
`;

  assert.deepEqual(parseABGTTracklist(description), [
    { artist: "Artist", title: "Track" },
    {
      artist: "Another Artist",
      title: "Another Track",
      feature: "Record of the Week",
    },
    {
      artist: "Jaytech",
      title: "Makes You Wonder",
      sectionStart: "Guest Mix · JAYTECH", sectionEnd: true,
    },
  ]);
});

test("parseABGTTracklist handles live set timestamps", () => {
  const description = `
(00:00) Artist - Track (Label)
(05:23) Another Artist - Another Track
(01:03:30) Hour Artist - Hour Track
Encore
`;

  assert.deepEqual(parseABGTTracklist(description), [
    { artist: "Artist", title: "Track" },
    { artist: "Another Artist", title: "Another Track" },
    { artist: "Hour Artist", title: "Hour Track" },
  ]);
});

test("parseTracklist handles WordPress list items without visible numbering", () => {
  const html = `
    <ol class="wp-block-list">
      <li>Artist &#8211; Track [Label]</li>
    </ol>
  `;

  assert.deepEqual(parseTracklist(html), [
    { artist: "Artist", title: "Track" },
  ]);
});

async function snapshotFixture(t) {
  const directory = await mkdtemp(join(tmpdir(), "tracker-candidate-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const save = async (name, value) => {
    if (name !== "episodes") return writeFile(join(directory, name + ".json"), JSON.stringify(value));
    for (const [file, rows] of Object.entries(splitEpisodes(value))) {
      await writeFile(join(directory, file), JSON.stringify(rows));
    }
  };
  const updatedAt = "2025-01-09T20:00:00Z";
  const shows = { ...structuredClone(roster), updatedAt };
  const episodes = [
    ["asot", 1206, "2025-01-02"], ["abgt", 609, "2024-12-20"],
    ["fsoe", 892, "2024-12-04"], ["gdjb", null, "2025-01-09"],
  ].map(([show, number, date]) => ({ ...makeEpisode(show, show + "-" + date, date),
    number, status:"RELEASED", title:show, tracklist:[credit({artist:"DJ",title:"First"})] }));
  for (const show of shows.shows) prepare(show, episodes, new Date(updatedAt));
  const first = episodes.find(e => e.id === "asot-2025-01-09");
  Object.assign(first, { title:"ASOT 1207", number:1207, status:"CONFIRMED", announcedStart:first.expectedStart });
  episodes.sort((a,b) => shows.shows.findIndex(t => t.id===a.show) - shows.shows.findIndex(t => t.id===b.show));
  const snapshot = { shows, episodes };
  for (const [name, data] of Object.entries(snapshot)) await save(name, data);
  const read = async name => name === "episodes" ? readEpisodes(directory) : JSON.parse(await readFile(join(directory, name + ".json"), "utf8"));
  const run = (time, fetchImpl) => updateData({ directory, fetchImpl, env: {}, apiKey: "fixture", pause: async () => {}, now: new Date("2025-01-" + time + "Z") });
  return { directory, save, read, run, snapshot };
}

const unpublished = url => url.includes("youtube.googleapis.com") ? Response.json({ items: [] }) :
  new Response(null, { status: 404 });
const published = url => url.endsWith("asot-1207/") ? new Response(article(1207)) : unpublished(url);

test("the command-line entry point completes a disposable Actions run", async t => {
  const { directory } = await snapshotFixture(t);
  await fs.mkdir(join(directory, "data"));
  for (const file of [...episodeFiles, "shows.json"]) {
    await fs.rename(join(directory, file), join(directory, "data", file));
  }
  const preload = join(directory, "offline.mjs");
  await writeFile(preload, `
    globalThis.fetch = ${unpublished};
    globalThis.Date = class extends Date {
      constructor(...args) { super(...(args.length ? args : ["2025-01-09T23:00:00Z"])); }
    };
  `);
  const entry = fileURLToPath(new URL("./update-data.mjs", import.meta.url));
  const result = spawnSync(process.execPath, ["--import", preload, entry], {
    cwd: directory, encoding: "utf8", timeout: 20000,
    env: { PATH: process.env.PATH, YOUTUBE_API_KEY: "fixture", GITHUB_OUTPUT: join(directory, "output") },
  });
  assert.equal(result.status, 0, result.stderr);
  assert.match(await readFile(join(directory, "output"), "utf8"), /degraded=false/);
  assert.deepEqual((await fs.readdir(join(directory, "data"))).sort(),
    [...episodeFiles, "shows.json", "monitoring.json", "video-display.json"].sort());
  const report = JSON.parse(await readFile(join(directory, "data", "monitoring.json"), "utf8"));
  assert.equal(report.runs.at(-1).shows, 10);
  assert.equal(report.runs.at(-1).save, "saved");
});

test("regular collection, a late article, then a monitoring-only run preserve versions", async t => {
  const { read, run, snapshot } = await snapshotFixture(t);
  const late = await run("09T23:00", unpublished);
  assert.equal(late.changed, true);
  assert.equal(late.degraded, false);
  const roster = (await read("shows")).shows;
  assert.equal(roster.filter(s => s.category !== "archive").length, 10);
  assert.equal(roster.filter(s => s.category === "archive").length, 7);
  assert.equal((await read("episodes")).filter(e => e.tracklist?.length).length, snapshot.episodes.filter(e => e.tracklist.length).length);
  assert.equal((await run("10T23:00", published)).changed, true);
  const version = (await read("shows")).updatedAt;
  assert.equal(version, "2025-01-10T23:00:00.000Z");
  assert.equal((await read("episodes")).filter(e => e.tracklist?.length).length, snapshot.episodes.filter(e => e.tracklist.length).length + 1);
  const quiet = await run("10T23:30", published);
  assert.equal(quiet.changed, false);
  assert.equal((await read("shows")).updatedAt, version);
  assert.equal((await read("monitoring")).lastSave, "2025-01-10T23:30:00.000Z");
});

test("an outage is reported while delayed lists stay pending and healthy changes still publish", async t => {
  const { read, run, snapshot } = await snapshotFixture(t);
  const offline = () => new Response(null, { status: 503 });
  await run("09T20:59", unpublished);
  const outage = await run("09T21:00", offline);
  assert.equal(outage.degraded, true);
  assert.ok(outage.run.checks.some(c => c.operation === "article-primary" && c.status === 503));
  assert.equal((await read("episodes")).filter(e => e.tracklist?.length).length, snapshot.episodes.filter(e => e.tracklist.length).length);
  const late = await run("10T00:00", unpublished);
  assert.ok(late.run.checks.some(c => c.operation === "article-primary" && c.outcome === "pending"));
  const partial = await run("10T01:00", published);
  assert.equal(partial.changed, true);
  assert.equal((await read("episodes")).filter(e => e.tracklist?.length).length, snapshot.episodes.filter(e => e.tracklist.length).length + 1);
  assert.equal((await read("episodes")).filter(e => e.show === "asot" && e.tracklist?.length).at(-1).number, 1207);
});

test("a stale schedule stops before requests, and failed promotion restores all show files for retry", async t => {
  t.mock.method(console, "warn", () => {});
  const { save, read, run, snapshot } = await snapshotFixture(t);
  const { episodes, shows } = snapshot;
  const enriched = structuredClone(episodes);
  enriched[0].announcedEnd = "invalid";
  await save("episodes", enriched);
  const request = t.mock.fn(published);
  await assert.rejects(run("10T23:00", request), /Invalid announcedEnd/);
  assert.equal(request.mock.callCount(), 0);
  assert.deepEqual(await read("episodes"), enriched);
  await save("episodes", episodes);

  const { rename } = fs;
  const failure = t.mock.method(fs, "rename", (from, to) => {
    if (to.endsWith("/shows.json")) throw Error("Simulated write failure");
    return rename(from, to);
  });
  await assert.rejects(run("10T23:00", published), /Simulated write failure/);
  failure.mock.restore();
  for (const [name, original] of Object.entries(snapshot)) assert.deepEqual(await read(name), original);
  assert.equal((await run("10T23:00", published)).changed, true);
});

test("the snapshot gate rejects lost episodes, malformed sources, timing and recording metadata", async t => {
  const { snapshot } = await snapshotFixture(t);
  validateSnapshot(snapshot);
  for (const [mutate, error] of [
    [rows => rows.splice(0, 1), /Removed asot/],
    [rows => rows[0].date = rows[1].date, /Invalid or duplicate episode ID/],
    [rows => rows[0].tracklistSource = {}, /sources/],
    [rows => rows[0].announcedEnd = rows[0].date + "T12:00:00Z", /Invalid end/],
    [rows => rows[0].replays = [recording("youtube","abcdefghijk",null,-1)], /youtube/],
    [rows => rows[0].replays = [recording("mixcloud","invalid")], /mixcloud/],
  ]) {
    const copy = structuredClone(snapshot);
    mutate(copy.episodes);
    assert.throws(() => validateSnapshot(copy, { previous:snapshot.episodes }), error);
  }
});

test("Mixcloud runtimes match the exact replay parts and use positive whole seconds", async t => {
  const { snapshot } = await snapshotFixture(t);
  const row = snapshot.episodes[0];
  const base = "https://www.mixcloud.com/ArminvanBuuren/";
  const one = { provider:"mixcloud", part: "Part 1", target: base + "one/", durationSeconds: 2862 };
  const two = { provider:"mixcloud", part: "Part 2", target: base + "two/", durationSeconds: 3473 };
  row.replays = [one, two];
  row.verified = { mixcloud: null };
  validateSnapshot(snapshot);
  for (const invalid of [null, {}, [one, one], [one, { part: "Part 2" }],
    ...[0, -1, 0.5, "10"].map(durationSeconds => [{ ...one, durationSeconds }])]) {
    row.replays = invalid;
    assert.throws(() => validateSnapshot(snapshot), /Invalid (replays|mixcloud|undefined)/);
  }
});

test("the pre-push check rejects rewriting a historical list", async t => {
  const { directory, save, snapshot: { episodes } } = await snapshotFixture(t);
  const previous = join(directory, "previous");
  await fs.mkdir(previous);
  for (const file of episodeFiles) await fs.copyFile(join(directory, file), join(previous, file));
  async function check() {
    await save("episodes", episodes);
    return spawnSync(process.execPath, ["scripts/check-data.mjs", directory, previous],
      { encoding: "utf8" });
  }
  const tracks = episodes.find(e => e.show === "fsoe" && e.number).tracklist;
  tracks[0].title = "Replacement";
  assert.match((await check()).stderr, /Changed (historical list|episode outside collection window) fsoe-2024-12-04/);
});

test("ASOT article extraction keeps the full search credit without storing a Spotify URL", async () => {
  const requests = [];
  const episode = await fetchASOTEpisode(1307, async url => {
    requests.push(url);
    return new Response('<title>ASOT 1307</title><p>1. Artist - Song (Club Mix)</p>' +
      '<iframe src="https://open.spotify.com/embed/album/abc"></iframe>');
  }, { airDate: "2026-12-10" });
  assert.equal(requests.length, 1);
  assert.deepEqual(episode.tracklistSource, requests);
  assert.equal(episode.tracklist[0].title, "Song (Club Mix)");
  assert.ok(!("spotifyUrl" in episode.tracklist[0]));
  const custom = "https://www.astateoftrance.com/listen-now-1307-special/";
});

test("feature labels belong to the published play and never to an unmarked ID", () => {
  const tracks = parseABGTTracklist([
    "00:51:58 FIRST PLAY: ID - ID (Anjunadeep)",
    "00:57:07 FIRST PLAY: ID - ID (Anjunabeats)",
    "01:00:29 PUSH THE BUTTON: Artist - Track (Label)",
    "01:25:30 FLASHBACK: Artist - Old track (Label)",
    "01:29:46 ID - ID (White)",
    "01:35:01 U:ICHI - Working Man (Houstrike)",
  ].join("\n"));
  assert.deepEqual(tracks.map(t => t.feature), ["First Play", "First Play", "Push the Button", "Flashback", undefined, undefined]);
  assert.equal(tracks[5].artist, "U:ICHI");
  const names = ["Service for Dreamers", "Progressive Pick", "Future Favorite", "Trending Track", "Exclusive Premiere"];
  const html = names.map(name => "<li>" + name.toUpperCase() + ": Artist – Song [Label]</li>").join("");
  assert.deepEqual(parseTracklist(html).map(t => t.feature), names);
});

test("overlapping collection and a concurrent human edit cannot overwrite the working snapshot", async t => {
  const { run, read, save, snapshot } = await snapshotFixture(t);
  const entered = Promise.withResolvers(), resume = Promise.withResolvers();
  const writer = run("10T23:00", async url => {
    entered.resolve();
    await resume.promise;
    return published(url);
  });
  await entered.promise;
  try {
    await assert.rejects(run("10T23:00", unpublished), /another updater/);
    const original = await read("shows");
    original.shows[0].name = "Edited during collection";
    await save("shows", original);
  } finally {
    resume.resolve();
  }
  await assert.rejects(writer, /Changed during collection/);
  assert.equal((await read("shows")).shows[0].name, "Edited during collection");
  assert.deepEqual(await read("episodes"), snapshot.episodes);
  await assert.rejects(read("monitoring"), { code: "ENOENT" });
  await assert.rejects(run("10T23:00", published), /registration/);
  assert.equal((await read("shows")).shows[0].name, "Edited during collection");
});

test("a failed final report replacement rolls the candidate back to the last complete save", async t => {
  const { run, read } = await snapshotFixture(t);
  await run("09T23:00", unpublished);
  const files = ["episodes", "shows", "monitoring", "video-display"];
  const original = await Promise.all(files.map(read));
  const { rename } = fs;
  const failure = t.mock.method(fs, "rename", (from, to) => {
    if (to.endsWith("/monitoring.json")) throw Error("Simulated report failure");
    return rename(from, to);
  });
  await assert.rejects(run("10T23:00", published), /Simulated report failure/);
  failure.mock.restore();
  assert.deepEqual(await Promise.all(files.map(read)), original);
  await run("10T23:00", published);
  const updated = await read("episodes");
  assert.equal(updated.filter(e => e.tracklist?.length).length, original[0].filter(e => e.tracklist?.length).length + 1);
  for (const entry of original[0].filter(e => e.id)) assert.equal(updated.filter(e => e.id === entry.id).length, 1);
});
test("only the ASOT article list supplies credits, including genuine repeated plays and IDs", () => {
  const html = article(1309).replace("<ol", "<ul><li>Site – Help</li></ul><ol")
    .replace("Song 2", "Song 1").replace("Artist – Song 3", "ID");
  const tracks = parseTracklist(html, 1309);
  assert.equal(tracks.length, 12);
  assert.deepEqual(tracks[0], tracks[1]);
  assert.deepEqual(tracks[2], { artist: "ID", title: "ID" });
});
