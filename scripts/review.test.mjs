import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { settings, sources, day } from "./config.mjs";
import { checkRange, checkCount, verification, minutesFor } from "./ranges.mjs";
import { checkProtection, validateFlags } from "./review.mjs";
import { matchItems, prepare } from "./occurrences.mjs";
import { saveTracklist } from "./main-update.mjs";
import { Monitor, validateReport } from "./monitor.mjs";
import { checkedList, digest } from "./parsers.mjs";
import { applyBatch } from "./apply-review.mjs";

const now = new Date("2026-12-22T12:00Z");
const rows = n => Array.from({ length: n }, (_, i) =>
  ({ artist: "Artist " + i, title: "Title " + i, ytStartSeconds: i * 60 }));
const videoId = "XnM_GFbNhD4";
const ref = digest(videoId);

test("all ten shows have inclusive 15-minute margins and soft track-count limits", () => {
  for (const show of Object.keys(sources)) {
    const entry = { show, id: show + "-2026-12-25", number: 1 };
    const report = new Monitor({}, now);
    const hour = ["prismatic", "resonation", "perfecto", "sunsets"].includes(show);
    const minutes = hour ? 60 : 120;
    assert.equal(minutesFor(show), minutes);
    const [low, high] = hour ? [8, 30] : [15, 60];
    const check = (value, reason) => {
      checkRange(report, entry, "youtube", value, ref);
      assert.deepEqual([...report.issues.values()].map(i => i.reason), reason ? [reason] : []);
    };
    check((minutes - 15) * 60 - 1, "short");
    check((minutes - 15) * 60);
    check((minutes + 15) * 60);
    check((minutes + 15) * 60 + 1, "long");
    check(minutes * 60);
    for (const n of [low - 1, low, high, high + 1, 501]) {
      const tracks = checkedList(rows(n));
      saveTracklist(entry, { url: "fixture", tracks }, report);
      assert.equal(entry.tracklist.length, n);
      assert.equal(report.issues.size, n === low || n === high ? 0 : 1);
    }
    assert.equal(report.finish("saved").runs.at(-1).errors, 0);
  }
  assert.throws(() => checkedList([]));
  assert.throws(() => checkedList([{ artist: "ID", title: "ID" }]));
  assert.throws(() => checkedList([...rows(2), ...rows(2)]));
});

test("an official extended slot and a named special relax only the upper limits", () => {
  for (const fields of [{ special: true }, { announcedStart: "2026-12-24T18:00Z", endsAt: "2026-12-24T21:00Z" }]) {
    const entry = { id: "asot-2001-06-01", show: "asot", number: 1, ...fields };
    const report = new Monitor({}, now);
    checkRange(report, entry, "youtube", 180 * 60, ref);
    checkCount(entry, rows(75), "official", report);
    assert.equal(report.issues.size, 0);
    checkRange(report, entry, "youtube", 5000, ref);
    checkCount(entry, rows(6), "official", report);
    assert.deepEqual([...report.issues.values()].map(i => i.reason), ["short", "few"]);
  }
});

test("individual credits stay put while unprotected fields and tracks update", () => {
  const report = new Monitor({}, now);
  const url = sources.resonation.feed;
  const entry = { id: "resonation-2026-12-23", show: "resonation", number: 1, tracklist: rows(12), tracklistSource: url };
  Object.assign(entry.tracklist[1], { artist: "Correct artist", manual: ["artist"] });
  Object.assign(entry.tracklist[3], { feature: "Classic", verified: ["feature"] });
  const initial = structuredClone(entry);
  const next = rows(12);
  next[1].feature = "Publisher";
  next[2].title = "Updated";
  next[3].feature = "Pick";
  saveTracklist(entry, { url, tracks: next }, report);
  assert.deepEqual([...report.issues.values()][0].positions, [4]);
  assert.deepEqual(report.run.checks.at(-1).positions, [2]);
  validateReport(report.finish("saved"));
  assert.equal(entry.tracklist[1].feature, "Publisher");
  assert.equal(entry.tracklist[1].artist, "Correct artist");
  assert.equal(entry.tracklist[2].title, "Updated");
  assert.equal(entry.tracklist[3].ytStartSeconds, 180);
  assert.equal(entry.tracklist[3].feature, "Classic");
  checkProtection(initial, entry, "fixture");
  const wrong = structuredClone(entry);
  wrong.tracklist[1].artist = "Wrong";
  assert.throws(() => checkProtection(initial, wrong, "fixture"), /protected track/);
  const saved = structuredClone(entry);
  saveTracklist(entry, { url, tracks: rows(12).reverse() }, report);
  assert.deepEqual(entry, saved);
  const ambiguous = rows(12);
  ambiguous[0].title = ambiguous[1].title;
  saveTracklist(entry, { url, tracks: ambiguous }, report);
  assert.deepEqual(entry, saved);
  const invalid = rows(12);
  invalid[4].ytStartSeconds = 180;
  saveTracklist(entry, { url, tracks: invalid }, report);
  assert.deepEqual(entry, saved);
  const same = entry.tracklist.map(({ manual, verified, ...t }) => t);
  saveTracklist(entry, { url, tracks: same }, report);
  assert.equal(report.issues.size, 0);
});

test("verified credits still allow changed YouTube times", () => {
  const report = new Monitor({}, now), url = "https://www.youtube.com/watch?v=" + videoId;
  const entry = { id: "abgt-2012-11-10", show: "abgt", number: 1, tracklist: rows(15), tracklistSource: url, verified: ["tracklist"] };
  const next = rows(15);
  next[0].feature = "Flashback";
  next[2].ytStartSeconds++;
  saveTracklist(entry, { url, tracks: next }, report);
  assert.equal(entry.tracklist[0].feature, undefined);
  assert.equal(entry.tracklist[2].ytStartSeconds, 121);
});

test("one corrected detail does not freeze the slot, verified fields are explicit", () => {
  const show = { id: "ptr" }, report = new Monitor({}, now);
  const entries = [];
  prepare(show, entries, now);
  const entry = entries[0];
  Object.assign(entry, { title: "Corrected", manual: ["title"] });
  const published = entry.date + "T15:00:00.000Z";
  const item = { provider: "rss", title: "Pure Trance Radio 500 Guest Mix by Typo", published, external: ref };
  matchItems(show, entries, [item], now, report);
  assert.equal(entry.title, "Corrected");
  assert.equal(entry.releasedAt, published);
  assert.equal(entry.number, 500);
  assert.ok(!entry.verified);
  assert.equal(report.issues.size, 0);
  assert.deepEqual(report.run.checks.at(-1).fields, ["title"]);
  for (const bad of [{ verified: ["review"] }, { manual: true }, { review: { episode: "new" } },
    { verified: ["title", "title"] }, { manual: ["youtube-short:" + ref] }])
    assert.throws(() => validateFlags(bad, "sample"));
});

test("one request can verify and undo distinct warnings, with no partial saves on stale input", () => {
  const first = { id: "fsoe-2025-07-16", show: "fsoe", number: 920, replays: { youtube: { videoId } }, verified: ["date"] };
  const second = { show: "perfecto", id: "perfecto-2026-12-24", guid: ref, verified: ["rss-long:" + ref] };
  const report = new Monitor({}, now);
  checkRange(report, first, "youtube", 69 * 60, ref);
  checkRange(report, second, "rss", 80 * 60, ref);
  const monitoring = report.finish("no-change");
  validateReport(monitoring);
  assert.equal(report.run.warnings, 1);
  const snapshot = { episodes: [first, second], shows: { shows: [] }, monitoring };
  const [verify, undo] = monitoring.issues.map(i => [i.level === "verified" ? "undo" : "verify", i.episode, verification(i), i.first]);
  for (const bad of [[verify, verify], [verify, [...undo.slice(0, 3), "stale"]], [verify, ["edit", "title"]],
    [verify, ["verify", "fsoe-2025-07-16", "episode", verify[3]]], []]) {
    assert.throws(() => applyBatch(snapshot, JSON.stringify(bad)));
    assert.deepEqual(first.verified, ["date"]);
  }
  first.replays.youtube.videoId = "another0000";
  assert.throws(() => applyBatch(snapshot, JSON.stringify([verify])));
  first.replays.youtube.videoId = videoId;
  const batch = JSON.stringify([verify, undo]);
  assert.equal(applyBatch(snapshot, batch), 2);
  assert.throws(() => applyBatch(snapshot, batch));
  assert.deepEqual(first.verified, ["date", "youtube-short:" + ref]);
  assert.ok(!("verified" in second));
  const later = new Monitor(monitoring, new Date(+now + day / 2));
  checkRange(later, first, "youtube", 69 * 60, ref);
  checkRange(later, second, "rss", 80 * 60, ref);
  const result = later.finish("saved");
  assert.deepEqual(result.issues.map(i => i.level), ["verified", "warning"]);
  assert.equal(result.issues[0].count, 2);
  assert.equal(result.issues[0].first, verify[3]);
  assert.equal(later.run.errors, 0);
  assert.equal(later.run.warnings, 1);
  checkRange(later, first, "youtube", 180 * 60, ref);
  assert.equal([...later.issues.values()].find(i => i.show === "fsoe").level, "warning");
});

test("the public monitor prepares a batch, only an explicit main dispatch can apply it", () => {
  const yaml = readFileSync(".github/workflows/update-data.yml", "utf8");
  assert.match(yaml, /github.event_name == 'workflow_dispatch' && inputs.review_batch != ''/);
  assert.equal(yaml.match(/\$\{\{ inputs.review_batch \}\}/g)?.length, 1);
  assert.match(yaml, /REVIEW_BATCH: \$\{\{ inputs.review_batch \}\}/);
  assert.ok(yaml.indexOf("node scripts/apply-review.mjs") < yaml.indexOf("npm run update-data"));
  assert.equal(settings.toleranceMinutes, 15);
});
