import test from "node:test";
import assert from "node:assert/strict";
import { sources, day } from "./config.mjs";
import { classify, prepare } from "./occurrences.mjs";
import { Monitor, validateReport } from "./monitor.mjs";
import { checkRange } from "./ranges.mjs";
import { choices, evidence, recordStamp, reviews } from "./decisions.mjs";
import { applyBatch } from "./apply-review.mjs";
import { saveTracklist } from "./main-update.mjs";
import { aggregateStats } from "./credits.mjs";
import { digest } from "./parsers.mjs";

const now = new Date("2026-12-22T12:00Z");
const videoId = "video123456";
const ref = digest(videoId);
const reviewed = (snapshot, ...rows) => applyBatch(snapshot, JSON.stringify(rows));

test("one episode record drives upcoming, live, pending and listed views without a second write", () => {
  const shows = [{ id: "asot" }, { id: "prismatic" }];
  const episodes = [];
  for (const show of shows) prepare(show, episodes, now);
  const [radio, podcast] = TranceSchedule.calendarShows(shows, episodes);
  assert.equal(episodes.length, 4);
  assert.ok(shows.every(s => !s.occurrences && !s.nextEpisode && !s.latestEpisode));
  assert.equal(radio.occurrences[0], episodes[0]);
  const entry = episodes[0], start = Date.parse(entry.expectedStart), end = TranceSchedule.reference(entry);
  const at = ms => TranceSchedule.calendar(radio, ms, "Asia/Tokyo");
  assert.equal(at(start - 1).upcoming.live, false);
  assert.equal(at(start).upcoming.live, true);
  assert.equal(at(end - 1).pending.length, 0);
  assert.equal(at(end).pending[0].id, entry.id);
  const release = podcast.occurrences[0].date;
  const west = TranceSchedule.calendar(podcast, Date.parse(release), "America/Los_Angeles");
  assert.equal(west.upcoming.date, release);
  assert.equal(west.upcoming.live, false);
  for (const year of Object.values(aggregateStats(episodes, now.toISOString()).years)) {
    assert.equal(year.totalEpisodes, 0);
    assert.equal(year.totalTrackplays, 0);
  }
  entry.tracklist = [{ artist: "Artist", title: "Title" }];
  prepare(shows[0], episodes, new Date(end));
  assert.equal(episodes.filter(e => e.id === entry.id).length, 1);
  assert.equal(TranceSchedule.calendarShows(shows, episodes)[0].occurrences.includes(entry), false);
  assert.equal(aggregateStats(episodes, now.toISOString()).years["2026"].totalEpisodes, 1);
});

test("a checked finding reopens on changed evidence, escalation or recurrence after recovery", () => {
  const report = new Monitor({}, now);
  const failure = (m, status) => m.issue("source", "gdjb", "gdjb-player", null, { reason: "layout", status });
  failure(report, 200);
  const snapshot = { episodes: [], monitoring: report.finish("saved") };
  const issue = snapshot.monitoring.issues[0];
  const mark = ["verify", issue.key, "finding", evidence(issue)];
  reviewed(snapshot, mark);
  assert.equal(issue.level, "verified");
  const changed = new Monitor(structuredClone(snapshot.monitoring), new Date(+now + day / 2));
  failure(changed, 503);
  assert.equal(changed.issues.get(issue.key).level, "warning");
  assert.throws(() => reviewed({episodes: [], monitoring: changed.finish("saved")}, mark));
  const repeat = new Monitor(snapshot.monitoring, new Date(+now + day / 2));
  failure(repeat, 200);
  const next = repeat.finish("saved");
  assert.equal(next.issues[0].level, "verified");
  assert.equal(next.issues[0].count, 2);
  const third = new Monitor(structuredClone(next), new Date(+now + day));
  failure(third, 200);
  const hard = third.finish("saved");
  assert.equal(hard.issues[0].level, "maintenance");
  assert.throws(() => reviewed({ episodes: [], monitoring: hard }, mark));
  repeat.resolve(issue.key);
  failure(repeat, 200);
  assert.equal(repeat.issues.get(issue.key).level, "warning");
});

test("only an unavailable recording can offer blank independent details, validated as one batch", () => {
  const entry = { show: "abgt", number: 8, broadcast: { videoId }, guest: "Saved", date: "2012-12-29" };
  const report = new Monitor({}, now);
  report.issue("video-refresh", "abgt", "youtube-refresh", entry, { reason: "missing", ref }, true);
  const snapshot = { episodes: [entry], monitoring: report.finish("saved") };
  const issue = snapshot.monitoring.issues[0];
  const presentation = { ...issue };
  choices(entry, presentation);
  assert.deepEqual(presentation.missing, ["title", "edition"]);
  for (const other of [{ reason: "timestamp" }, { ref: digest("replacement") }, { code: "source" }]) {
    const stale = { ...issue, ...other };
    choices(entry, stale);
    assert.deepEqual(stale.missing, []);
  }
  const save = (field, value) => ["save", "abgt-8", field, presentation.stamp, value];
  const title = save("title", "Documented show name");
  for (const bad of [save("guest", "Different"), save("number", "12"), save("edition", " "),
    save("edition", "<script>"), save("edition", "https://example.org"), save("edition", "a\nb")]) {
    assert.throws(() => reviewed(snapshot, title, bad));
    assert.ok(!entry.title && !entry.manual);
  }
  reviewed(snapshot, title, save("edition", "Special"), ["verify", "abgt-8", "guest", presentation.record]);
  assert.deepEqual(entry.manual, ["title", "edition"]);
  assert.deepEqual(entry.verified, ["guest"]);
  assert.equal(entry.guest, "Saved");
  assert.equal(issue.level, "maintenance");
  assert.throws(() => reviewed(snapshot, title));
  reviewed(snapshot, ["undo", "abgt-8", "guest", recordStamp(entry)]);
  assert.equal(entry.verified, undefined);
  assert.equal(entry.title, "Documented show name");
  assert.equal(reviews([entry]).edits.length, 1);
});

test("a documented ID stays separate from alerts and unrelated official corrections still apply", () => {
  const url = sources.ptr.feed, report = new Monitor({}, now);
  const tracks = Array.from({ length: 20 }, (_, i) => ({ artist: "DJ " + i, title: "Track " + i }));
  tracks[4] = { artist: "ID", title: "ID" };
  const entry = { show: "ptr", number: 3, date: "2026-12-17", tracklist: structuredClone(tracks), tracklistSource: url };
  const resolved = { artist: "Artist", title: "Identified", resolution: {
    original: tracks[4], checkedAt: now.toISOString(), sources: ["https://example.org/evidence"] } };
  entry.tracklist[4] = resolved;
  const snapshot = { episodes: [entry], monitoring: { issues: [] } };
  const { edits, verified } = reviews([entry]);
  assert.equal(verified.length, 0);
  assert.equal(edits[0].position, 5);
  const mark = ["verify", "ptr-3", "track.5.artist", edits[0].record];
  assert.throws(() => reviewed(snapshot, [...mark.slice(0, 3), "stale"]));
  reviewed(snapshot, mark);
  tracks[8].title = "Updated";
  saveTracklist(entry, { url, tracks }, report);
  assert.equal(entry.tracklist[4].title, "Identified");
  assert.equal(entry.tracklist[8].title, "Updated");
  assert.equal(report.issues.size, 0);
  assert.deepEqual(report.run.checks.at(-1).positions, [5]);
  const current = reviews([entry]);
  assert.deepEqual(current.verified[0].options, ["artist"]);
  validateReport({ ...report.finish("saved"), edits: current.edits, reviewed: current.verified });
  reviewed(snapshot, ["undo", "ptr-3", "track.5.artist", current.verified[0].record]);
  assert.deepEqual(entry.tracklist[4].resolution, resolved.resolution);
  saveTracklist(entry, { url, tracks: [...tracks].reverse() }, report);
  assert.equal(report.issues.size, 1);
});

test("a publisher marathon or Top 1000 explains excess length, never a short recording", () => {
  for (const suffix of ["Marathon", "TOP1000"]) {
    const report = new Monitor({}, now), entry = { show: "asot", number: 10 };
    const { edition } = classify("asot", { title: "A State of Trance 10 " + suffix, provider: "youtube" });
    checkRange(report, entry, "youtube", 4 * 3600, ref);
    assert.equal(report.issues.size, 1);
    checkRange(report, entry, "youtube", 4 * 3600, ref, edition);
    assert.equal(report.issues.size, 0);
    checkRange(report, entry, "youtube", 3600, ref, edition);
    assert.equal(report.issues.size, 1);
  }
});

test("a warning can protect one track field, without accepting the warning or locking the list", () => {
  const entry = { show: "asot", number: 2, tracklist: [{ artist: "Artist", title: "Title", startSeconds: 0 }] };
  const report = new Monitor({}, now);
  checkRange(report, entry, "tracks", 1, ref);
  const snapshot = { episodes: [entry], monitoring: report.finish("saved") };
  const issue = { ...snapshot.monitoring.issues[0] };
  choices(entry, issue);
  const row = ["verify", issue.episode, "track.1.startSeconds", issue.record];
  assert.throws(() => reviewed(snapshot, [...row.slice(0, 2), "track.1.guest", issue.record]));
  reviewed(snapshot, row);
  assert.deepEqual(entry.tracklist[0].verified, ["startSeconds"]);
  assert.equal(entry.verified, undefined);
  assert.equal(snapshot.monitoring.issues[0].level, "warning");
  assert.throws(() => reviewed(snapshot, [...row.slice(0, 2), "track.1.title", issue.record]));
  reviewed(snapshot, ["undo", issue.episode, row[2], reviews([entry]).verified[0].record]);
  assert.equal(entry.tracklist[0].verified, undefined);
});
