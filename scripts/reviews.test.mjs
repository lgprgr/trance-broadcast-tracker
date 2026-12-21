import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { day, sources } from "./config.mjs";
import { Monitor, validateReport } from "./monitor.mjs";
import { compareListings, secondary } from "./providers.mjs";
import { reconcile, signature } from "./reconcile.mjs";
import { applyReviews, reviewModel } from "./reviews.mjs";

const now = new Date("2026-12-21T02:00Z");
const later = new Date(+now + day / 2);
const source = tracks => ({ url: "https://cuenation.com/", tracks });
let serial = 0;
const batch = (...changes) => ({ ref: (++serial).toString(16).padStart(32, "0"), changes });
const view = s => reviewModel(s.monitoring, s.episodes, now).issues[0];
const first = s => view(s).comparison.groups[0].pri[0].saved.choice;
function sample({ show = "asot", managed = false, repeat = false, multi = false } = {}) {
  const entry = { show, date: "2026-12-17", number: show === "gdjb" ? null : 1308 };
  const rows = Array.from({ length: 12 }, (_, i) => ({ artist: "Artist", title: "Track " + i }));
  if (repeat) rows[7] = { ...rows[1] };
  rows[1].feature = "First play";
  if (managed) entry.id = show + "-" + entry.date;
  else entry.tracklist = structuredClone(rows);
  const other = rows.map((row, i) => ({ ...row, startSeconds: i * 60 }));
  other[1].title = "Other’s Remix!";
  if (multi) other.splice(2, 0, { artist: "Artist", title: "Unexpected intro" });
  const result = reconcile(entry, { PRI: source(rows), SEC: source(other) }, now);
  const report = new Monitor({}, now);
  report.issue("discrepancy", show, "reconcile", entry, result);
  return { episodes: [entry], monitoring: structuredClone(report.finish("saved")), shows: { shows: [] } };
}

test("accepting an exact source is independent of timestamps, neighboring plays and pre-existing annotations", () => {
  for (const show of Object.keys(sources)) {
    const s = sample({ show, multi: true });
    const [e] = s.episodes, old = structuredClone(e);
    const issue = view(s);
    assert.equal(issue.comparison.groups[0].sec.length, 2);
    applyReviews(s, batch({ choice: first(s), action: "SEC", position: 2 }), now);
    assert.equal(e.tracklist[1].title, "Other’s Remix!");
    assert.equal(e.tracklist[1].manualCredit.cuePosition, 2);
    assert.equal(e.tracklist[1].feature, "First play");
    assert.equal(e.tracklist[1].startSeconds, undefined);
    assert.equal(e.tracklist[0].startSeconds, 0);
    assert.deepEqual(e.trackSources.PRI, old.trackSources.PRI);
    assert.deepEqual(e.trackSources.SEC, old.trackSources.SEC);
    assert.deepEqual(e.tracklist.slice(2), old.tracklist.slice(2));
    assert.equal(view(s).reviewed, false, "extra play still needs review");
    const saved = structuredClone(e);
    reconcile(e, { SEC: old.trackSources.SEC }, later);
    assert.deepEqual(e, saved);
    applyReviews(s, batch({ choice: first(s), action: "undo" }), later);
    assert.deepEqual(e, old);
  }
});

test("manual text locks only edited fields, survives a source change and stays reversible after recovery", () => {
  const s = sample({ managed: true }), [e] = s.episodes;
  const edit = { choice: first(s), action: "edit", artist: "Artist", song: "My correction [Mix]" };
  applyReviews(s, batch(edit), now);
  assert.deepEqual(e.tracklist[1].manualCredit.value, { title: edit.song });
  assert.equal(view(s).reviewed, true);
  const sec = structuredClone(e.trackSources.SEC);
  sec.tracks[1].title = "New remix";
  sec.tracks[4].startSeconds = 241;
  reconcile(e, { SEC: sec }, later);
  assert.equal(e.tracklist[1].title, edit.song);
  assert.equal(e.tracklist[4].startSeconds, 241);
  assert.equal(view(s).reviewed, false);
  assert.equal(view(s).comparison.groups[0].pri[0].saved.changed, true);
  applyReviews(s, batch({ choice: first(s), action: "keep" }), later);
  assert.equal(view(s).reviewed, true);
  sec.tracks[1].title = "Track 1";
  reconcile(e, { SEC: sec }, later);
  s.monitoring.issues = [];
  assert.equal(view(s).code, "manual");
  assert.equal(view(s).reviewed, false);
  applyReviews(s, batch({ choice: view(s).controls[0].saved.choice, action: "undo" }), later);
  assert.equal(e.tracklist[1].title, "Track 1");
  assert.equal(e.tracklist[1].startSeconds, 60);
  assert.equal(view(s), undefined);
});

test("a primary acceptance also locks the credit and follows unique ordered matches across insertions", () => {
  const s = sample({ managed: true }), [e] = s.episodes;
  applyReviews(s, batch({ choice: first(s), action: "PRI" }), now);
  const pri = structuredClone(e.trackSources.PRI);
  pri.tracks.unshift({ artist: "Extra", title: "New play", startSeconds: 0 });
  reconcile(e, { PRI: pri }, later);
  assert.equal(e.tracklist[2].manualCredit.via, "PRI");
  assert.equal(e.tracklist[2].primaryPosition, 3);
  assert.equal(e.tracklist[2].title, "Track 1");
  assert.equal(e.timing, "PRI");
  assert.deepEqual(e.tracklist.filter(t => t.startSeconds != null).map(t => t.startSeconds), [0]);
  assert.equal(e.trackSources.applied, signature(e.tracklist));
});

test("two plays in one disagreement can be reviewed independently but cannot claim the same CueNation play", () => {
  const s = sample({ managed: true }), [e] = s.episodes;
  const sec = structuredClone(e.trackSources.SEC);
  sec.tracks[2].title = "Another remix";
  reconcile(e, { SEC: sec }, now);
  const [a, b] = view(s).comparison.groups[0].pri.map(t => t.saved.choice);
  const pick = choice => ({ choice, action: "SEC", position: 2 });
  assert.throws(() => applyReviews(structuredClone(s), batch(pick(a), pick(b)), now));
  applyReviews(s, batch(pick(a)), now);
  assert.equal(view(s).pending, 1);
  assert.equal(view(s).handled, 1);
  sec.tracks[2].title = "Third remix";
  reconcile(e, { SEC: sec }, later);
  assert.equal(view(s).comparison.groups[0].pri[0].saved.changed, false);
  sec.tracks[1].title = "Updated remix";
  reconcile(e, { SEC: sec }, later);
  assert.equal(view(s).comparison.groups[0].pri[0].saved.changed, true);
  assert.equal(e.tracklist[1].title, "Other’s Remix!");
});

test("a repeated play never inherits its neighbor’s correction after an ambiguous move", async () => {
  const s = sample({ managed: true, repeat: true }), [e] = s.episodes;
  applyReviews(s, batch({ choice: first(s), action: "SEC", position: 2 }), now);
  const original = structuredClone(e);
  const pri = structuredClone(e.trackSources.PRI);
  pri.tracks.unshift({ artist: "New", title: "Play" });
  const m = new Monitor(s.monitoring, later);
  await m.check(e.show, "reconcile", e, () => reconcile(e, { PRI: pri }, later));
  assert.equal(m.finish("no-change").issues[0].blocked.rule, "manual-credit");
  assert.deepEqual(e, original);
  assert.equal(e.tracklist[7].manualCredit, undefined);
  validateReport({ runs: [], issues: reviewModel(m.finish("no-change"), [e], later).issues });
});

test("checking a warning changes no credits or check times, survives repeats, reopens on new evidence and can be undone", () => {
  const gap = (prior, n) => {
    const m = new Monitor(prior, prior.lastSave ? later : now);
    compareListings("perfecto", [], [{ number: n }], [{ number: 834 }], m);
    return structuredClone(m.finish("no-change"));
  };
  const s = { shows: { shows: [] }, episodes: [], monitoring: gap({}, 842) };
  const original = structuredClone(s.monitoring);
  assert.equal(applyReviews(s, batch({ choice: view(s).choice, action: "review" }), now), false);
  assert.deepEqual(s.monitoring.runs, original.runs);
  assert.equal(s.monitoring.lastSave, original.lastSave);
  s.monitoring = gap(s.monitoring, 842);
  assert.equal(view(s).reviewed, true);
  const saved = structuredClone(s.monitoring);
  applyReviews(s, batch({ choice: view(s).choice, action: "reopen" }), later);
  assert.equal(view(s).reviewed, false);
  s.monitoring = gap(saved, 843);
  assert.equal(view(s).reviewed, false);
  s.monitoring = gap(s.monitoring, 842);
  assert.equal(view(s).reviewed, false, "old evidence returning cannot revive a stale acknowledgement");
  s.monitoring = gap(s.monitoring, 835);
  assert.equal(view(s), undefined);
});

test("maintenance, deployment and credential failures stay visible while a regular failure can be checked", () => {
  const m = new Monitor({}, now);
  m.issue("source", "asot", "youtube-primary", null, { reason: "api-key" });
  m.issue("deployment", "workflow", "pages", null);
  m.issue("source", "fsoe", "cue-index", null, { reason: "layout" }, true);
  m.issue("source", "gdjb", "rss-feed", null, { reason: "timeout" });
  assert.deepEqual(reviewModel(m.finish("no-change"), []).issues.map(i => !!i.choice), [false, false, false, true]);
});

test("stale, duplicated, out-of-range, unsafe and unrelated edits are rejected", () => {
  const s = sample(), [e] = s.episodes;
  const choice = first(s);
  const valid = { choice, action: "PRI" };
  for (const bad of [{ choice, action: "SEC", position: 1 }, { ...valid, startSeconds: 123 },
    { choice, action: "reopen" }, { choice, action: "undo" }, { choice, action: "edit", song: "Title" },
    ...["", "https://unsafe.test", "secret", "<tag>", "a".repeat(201), "a\nb"].map(song =>
      ({ choice, action: "edit", artist: "Artist", song }))]) {
    assert.throws(() => applyReviews(structuredClone(s), batch(bad), now));
  }
  assert.throws(() => applyReviews(structuredClone(s), batch(valid, valid), now));
  e.trackSources.SEC.tracks[1].title = "New alternative";
  assert.throws(() => applyReviews(s, batch(valid), later));
  e.tracklist[0].manual = true;
  assert.equal(view(s).comparison.groups[0].pri[0].saved, undefined);
});

test("a chosen edition uses its source reference and never falls through to a different recording", async () => {
  const e = { show: "asot", date: "2026-12-17", number: 1308 };
  const list = [1, 2].map(n => ({ title: "ASOT 1308 Edition " + n, number: 1308, url: "https://cuenation.com/" + n }));
  let m = new Monitor({}, now);
  await secondary(null, e, list, m);
  const s = { episodes: [e], shows: { shows: [] }, monitoring: m.finish("no-change") };
  const choice = view(s).manualEdition.choice;
  assert.throws(() => applyReviews(structuredClone(s), batch({ choice, action: "edition", position: 1 }),
    new Date(+now + 66 * day)));
  applyReviews(s, batch({ choice, action: "edition", position: 2 }), now);
  assert.equal(view(s).reviewed, true);
  validateReport({ runs: [], issues: [view(s)] });
  const calls = [];
  const client = { get: url => { calls.push(url); return { status: 200, text: "" }; } };
  m = new Monitor(s.monitoring, later);
  await secondary(client, e, [...list].reverse(), m);
  assert.deepEqual(calls, [list[1].url]);
  await secondary(client, e, list.slice(0, 1), m);
  assert.equal(calls.length, 1);
  assert.equal(m.issues.get("ambiguous/asot/cue-secondary/asot-1308").reason, "unavailable");
});

test("the manual writer is owner-only, shares the scheduled lock, and does not call the updater", () => {
  const file = name => readFileSync(new URL("../.github/workflows/" + name + ".yml", import.meta.url), "utf8");
  const workflow = file("review");
  assert.match(workflow, /github.actor_id == github.repository_owner_id/);
  assert.match(workflow, /github.triggering_actor == github.repository_owner/);
  assert.match(workflow, /workflow_dispatch:/);
  assert.equal(workflow.match(/group: .+/)[0], file("update-data").match(/group: .+/)[0]);
  assert.doesNotMatch(workflow, /schedule:|secrets\.|inputs\.changes|npm run update-data/);
  assert.match(workflow, /uses: .\/.github\/workflows\/pages.yml/);
  assert.match(file("pages"), /cp monitoring.html monitoring.js review.js/);
  assert.doesNotMatch(readFileSync("review.js", "utf8"), /innerHTML|github_token|api_key/i);
});
