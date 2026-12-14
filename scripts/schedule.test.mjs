import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { broadcastEvent, checkBroadcasts, collectEpisodes, updateAnnouncements } from "./update-data.mjs";
import "../schedule.js";

const { calendar, countdown, regularStart } = TranceSchedule;
const zone = "America/Detroit";
const start = Date.parse("2026-12-18T19:00:00Z");
const minute = 60000;
const instant = offset => new Date(start + offset * minute).toISOString();
const show = () => ({ id: "abgt", latestEpisode: { number: 707, date: "2026-12-11" },
  nextEpisode: { number: 708, date: "2026-12-18" } });
const stream = { title: "Group Therapy 708 with Above & Beyond and Guest",
  videoId: "abcdefghijk", number: 708, startsAt: instant(0) };
const channelId = "UCVE-ybBDg3UHSUylEVdPAsw";
const player = (live, details) => ({
  videoDetails: { title: stream.title, videoId: stream.videoId, channelId, ...details },
  microformat: { playerMicroformatRenderer: { liveBroadcastDetails: { startTimestamp: instant(0), ...live } } },
});

test("local today and a rolling 24-hour countdown are independent", () => {
  const card = (ms, tz = zone) => calendar(show(), start - ms, tz).upcoming;
  assert.equal(card(86400001).countdown, false);
  assert.equal(card(86400000).countdown, true);
  assert.equal(card(86400000).today, false);
  assert.equal(card(10 * 3600000).today, true);
  assert.equal(card(10 * 3600000, "Asia/Tokyo").today, false);
  assert.equal(countdown(86400000), "24:00:00");
  assert.equal(countdown(3599001), "01:00:00");
  assert.equal(countdown(1), "00:00:01");
  assert.equal(countdown(-100), "00:00:00");
});

test("scheduled slot never claims LIVE and rolls to pending at the fallback end", () => {
  for (const ms of [0, 120 * minute - 1]) {
    const { upcoming, pending } = calendar(show(), start + ms, zone);
    assert.equal(upcoming.live, false);
    assert.equal(upcoming.countdown, false);
    assert.equal(upcoming.started, true);
    assert.equal(pending.length, 0);
  }
  const { upcoming, pending } = calendar(show(), start + 120 * minute, zone);
  assert.equal(pending[0].number, 708);
  assert.equal(upcoming.date, "2026-12-25");
  assert.equal(regularStart("abgt", "2026-03-13"), Date.parse("2026-03-13T19:00Z"));
  assert.equal(regularStart("asot", "2026-04-02"), Date.parse("2026-04-02T18:00Z"));
});

test("announcement overrides the habitual day, early end restores regular weekday", () => {
  const s = show();
  s.announcement = { ...stream, startsAt: instant(24 * 60) };
  assert.equal(calendar(s, start, zone).upcoming.date, "2026-12-19");
  assert.equal(calendar(s, start + 180 * minute, zone).pending.length, 0);
  s.lastBroadcast = { ...s.announcement, endedAt: instant(1500) };
  delete s.announcement;
  const result = calendar(s, start + 1500 * minute, zone);
  assert.equal(result.pending[0].date, "2026-12-19");
  assert.equal(result.pending[0].broadcast.videoId, stream.videoId);
  assert.equal(result.upcoming.date, "2026-12-25");
});

test("long show stays current, stale confirmation expires, older missing tracklists stay separate", () => {
  const s = show();
  s.nextEpisode = { number: 707, date: "2026-12-11" };
  s.announcement = { ...stream, status: "live", observedAt: instant(180) };
  const active = calendar(s, start + 185 * minute, zone);
  assert.equal(active.upcoming.live, true);
  assert.deepEqual(active.pending.map(t => t.number), [707]);
  const expired = calendar(s, start + 210 * minute, zone);
  assert.equal(expired.upcoming.live, false);
  assert.deepEqual(expired.pending.map(t => t.number), [707, 708]);
  assert.equal(calendar(s, start + 400 * 86400000, zone).upcoming.date.slice(0, 4), "2028");
});

test("only a verified live watch page can light the badge and end wins over stale flags", () => {
  const read = data => broadcastEvent("abgt", channelId, stream.videoId, data, new Date(instant(30)));
  assert.equal(read(player({})), null);
  assert.equal(read(player({}, { isUpcoming: true })).status, "waiting");
  for (const bad of [{ channelId: "other" }, { videoId: "other" }, { title: "Live radio" }]) {
    assert.equal(read(player({ isLiveNow: true }, bad)), null);
  }
  assert.equal(read(player({ isLiveNow: true })).status, "live");
  assert.equal(read(player({}, { isLive: true })).status, "live");
  assert.equal(read(player({ isLiveNow: true, endTimestamp: instant(28) })).endedAt, instant(28));
});

test("direct watch checks survive a missing listing and block imports during overtime", async t => {
  t.mock.method(console, "warn", () => {});
  const s = show();
  s.announcement = stream;
  const shows = { shows: [s] };
  let live = { isLiveNow: true };
  const request = async url => url.includes("watch?")
    ? new Response("var ytInitialPlayerResponse = " + JSON.stringify(player(live)) + ";</script>")
    : new Response(null, { status: 503 });
  const now = new Date(instant(150));
  await updateAnnouncements(shows, now, request);
  assert.equal(s.announcement.status, "live");
  let calls = 0;
  await collectEpisodes(shows, [], "2026-12-18", () => { calls++; }, now);
  assert.equal(calls, 0);
  live = { endTimestamp: instant(155) };
  await updateAnnouncements(shows, new Date(instant(156)), request);
  assert.equal(s.announcement, undefined);
  assert.equal(s.lastBroadcast.endedAt, instant(155));
  assert.equal(calendar(s, start + 156 * minute, zone).pending[0].broadcast.videoId, stream.videoId);
});

test("a status-only run updates the watch state without advancing the daily check", async t => {
  t.mock.method(console, "warn", () => {});
  const directory = await mkdtemp(join(tmpdir(), "calendar-status-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const path = join(directory, "shows.json");
  const saved = { checkedAt: instant(-300), updatedAt: instant(-600),
    shows: [{ ...show(), announcement: stream }] };
  await writeFile(path, JSON.stringify(saved));
  const fetchImpl = async url => url.includes("watch?")
    ? new Response("var ytInitialPlayerResponse = " + JSON.stringify(player({ isLiveNow: true })) + ";</script>")
    : new Response(null, { status: 503 });
  await checkBroadcasts({ now: new Date(instant(4)), directory, fetchImpl });
  const result = JSON.parse(await readFile(path, "utf8"));
  assert.equal(result.checkedAt, saved.checkedAt);
  assert.equal(result.updatedAt, saved.updatedAt);
  assert.equal(result.shows[0].announcement.status, "live");
  assert.equal(result.shows[0].announcement.observedAt, instant(4));
});
