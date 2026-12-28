import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { changedFiles, episodeFiles, readEpisodeFiles, readEpisodes, splitEpisodes } from "./episode-files.mjs";

const sample = [{ show: "asot", id: "asot-2001-06-01", number: 1 }, { show: "tatw", id: "tatw-2012-11-10", number: 450 },
  { show: "asot", id: "asot-2027-01-07" }, { show: "mi", id: "mi-2020-12-25", number: 658 }];

test("one file per registered series preserves order and rejects missing, misplaced and unknown records", t => {
  const directory = mkdtempSync(join(tmpdir(), "tracker-series-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const put = (file, rows) => writeFileSync(join(directory, file), JSON.stringify(rows));
  const files = splitEpisodes(sample);
  for (const [file, rows] of Object.entries(files)) put(file, rows);
  assert.deepEqual(readEpisodes(directory), [sample[0], sample[2], sample[1], sample[3]]);
  const original = readEpisodeFiles(directory);
  const shows = { updatedAt: "before" };
  original["shows.json"] = JSON.stringify(shows);
  const episodes = readEpisodes(directory);
  episodes[0].verified = { number: null };
  assert.deepEqual([...changedFiles({ episodes, shows }, original)].map(([file]) => file), ["episodes_asot.json"]);
  assert.throws(() => splitEpisodes([{ show: "unknown" }]), /Unknown episode/);
  put("episodes_mi.json", files["episodes_tatw.json"]);
  assert.throws(() => readEpisodes(directory), /Invalid records in episodes_mi/);
  unlinkSync(join(directory, "episodes_mi.json"));
  assert.throws(() => readEpisodes(directory), /ENOENT/);
  put("episodes_mi.json", files["episodes_mi.json"]);
  for (const name of ["episodes.json", "episodes_other.json"]) {
    put(name, []);
    assert.throws(() => readEpisodes(directory), /Unexpected episode file/);
    unlinkSync(join(directory, name));
  }
});

function manifest(files) {
  return { episodeDigests: Object.fromEntries(Object.keys(TranceShows.shows).map(id =>
    [id, createHash("sha256").update(JSON.stringify(files[TranceShows.episodeFile(id)])).digest("hex")])) };
}

test("a browser refresh reuses verified shows and never accepts a partially updated archive", async () => {
  const files = splitEpisodes(sample);
  const requests = [];
  const load = TranceShows.archiveLoader(file => {
    requests.push(file);
    return structuredClone(files[file]);
  });
  const first = manifest(files);
  const saved = await load(first);
  assert.deepEqual(requests.splice(0), episodeFiles);
  files["episodes_asot.json"].push({ id: "asot-2001-06-08", number: 2 });
  const next = manifest(files);
  const partial = structuredClone(next);
  partial.episodeDigests.tatw = "0".repeat(64);
  await assert.rejects(load(partial), /updating/);
  assert.deepEqual(requests.splice(0), ["episodes_asot.json", "episodes_tatw.json"]);
  assert.deepEqual(await load(first), saved);
  assert.deepEqual(requests, []);
  assert.equal((await load(next)).length, saved.length + 1);
  assert.deepEqual(requests, ["episodes_asot.json"]);
  delete next.episodeDigests.mi;
  await assert.rejects(load(next), /file list/);
  files["episodes_mi.json"] = [{ show: "asot" }];
  await assert.rejects(load({ updatedAt: "local" }), /Invalid records/);
});

test("the writer preserves and commits all series and Pages verifies every show", () => {
  const workflow = name => readFileSync(".github/workflows/" + name + ".yml", "utf8");
  const writer = workflow("update-data"), pages = workflow("pages");
  assert.match(writer, /cp data\/episodes_\*\.json/);
  assert.match(writer, /git add .*data\/episodes_\*\.json/);
  assert.match(pages, /sha256sum .*data\/episodes_\*\.json/);
  assert.doesNotMatch(writer + pages, /episodes\.json/);
  assert.doesNotMatch(readFileSync("app.js", "utf8"), /episodes\.json/);
});

test("disabled shows are fetched only when enabled and only if their file changed", async () => {
  const files = splitEpisodes(sample);
  const requests = [];
  const load = TranceShows.archiveLoader(file => {
    requests.push(file);
    return structuredClone(files[file]);
  });
  const single = { asot: true, tatw: false };
  const pair = { asot: true, tatw: true };
  assert.deepEqual(await load(manifest(files), single), [sample[0], sample[2]]);
  assert.deepEqual(requests.splice(0), ["episodes_asot.json"]);
  assert.equal((await load(manifest(files), pair)).length, 3);
  assert.deepEqual(requests.splice(0), ["episodes_tatw.json"]);
  await load(manifest(files), single);
  await load(manifest(files), pair);
  files["episodes_tatw.json"].push({ id: "tatw-2012-11-02", number: 449 });
  await load(manifest(files), single);
  assert.deepEqual(requests, []);
  assert.equal((await load(manifest(files), pair)).length, 4);
  assert.deepEqual(requests, ["episodes_tatw.json"]);
});

test("preferences default to every series, recover from invalid settings and reopen the right year", () => {
  const { preferences, openingYear } = TranceShows;
  const all = preferences();
  assert.ok(Object.values(all.shows).every(Boolean));
  assert.equal(openingYear("2026", all.shows), "2026");
  const off = Object.fromEntries(Object.keys(all.shows).map(id => [id, false]));
  assert.deepEqual(preferences({ shows: off, minPlays: -2 }), all);
  const partial = preferences({ shows: { asot: false, obsolete: true }, minPlays: 2, hideIds: false, mergeRemixes: false });
  assert.deepEqual(partial, { shows: { ...all.shows, asot: false }, minPlays: 2, hideIds: false, mergeRemixes: false });
  assert.equal(openingYear("2026", { ...off, tatw: true }), "2012");
  assert.equal(openingYear("2026", { ...off, mi: true, tatw: true }), "2020");
  assert.equal(openingYear("2026", { ...off, mi: true, asot: true }), "2026");
});
