import { test } from "node:test";
import assert from "node:assert/strict";
import "../shows.js";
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

test("the 24-hour highlight and final-hour pulse are independent of local midnight", () => {
  const card = (ms, tz = zone) => calendar(show(), start - ms, tz).upcoming;
  assert.equal(card(86400001).withinDay, false);
  assert.equal(card(86400000).withinDay, true);
  assert.equal(card(3600001).withinDay, true);
  assert.equal(card(3600001).countdown, false);
  assert.equal(card(3600000).withinDay, true);
  assert.equal(card(0).withinDay, false);
  assert.equal(card(3600000).countdown, true);
  assert.equal(card(86400000).today, false);
  assert.equal(card(10 * 3600000).today, true);
  assert.equal(card(10 * 3600000, "Asia/Tokyo").today, false);
  assert.equal(card(1).countdown, true);
  assert.equal(card(0).countdown, false);
});

test("calendar shows whole hours, then hours and minutes until airtime", () => {
  assert.equal(countdown(86400000), "24h");
  assert.equal(countdown(86399000), "23h");
  assert.equal(countdown(22 * 3600000), "22h");
  assert.equal(countdown(3600001), "1h");
  assert.equal(countdown(3600000), "01:00");
  assert.equal(countdown(59 * minute), "00:59");
  assert.equal(countdown(58 * minute + 1), "00:59");
  assert.equal(countdown(58 * minute), "00:58");
  assert.equal(countdown(1), "00:01");
  assert.equal(countdown(-100), "00:00");
});

test("weekly slot shows LIVE for exactly two hours without any announcement", () => {
  for (const ms of [0, 120 * minute - 1]) {
    const { upcoming, pending } = calendar(show(), start + ms, zone);
    assert.equal(upcoming.live, true);
    assert.equal(upcoming.countdown, false);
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
  s.announcement.endsAt = instant(1500);
  const result = calendar(s, start + 1500 * minute, zone);
  assert.equal(result.pending[0].date, "2026-12-19");
  assert.equal(result.pending[0].broadcast.videoId, stream.videoId);
  assert.equal(result.upcoming.date, "2026-12-25");
});

test("an announced longer show stays live until its own end", () => {
  const s = show();
  s.announcement = { ...stream, startsAt: instant(30), endsAt: instant(210) };
  const at = offset => calendar(s, start + offset * minute, zone);
  assert.equal(at(0).upcoming.live, false);
  assert.equal(at(30).upcoming.live, true);
  assert.equal(at(209).upcoming.live, true);
  assert.equal(at(210).pending[0].number, 708);
  assert.equal(at(210).upcoming.date, "2026-12-25");
});

test("GDJB follows Eastern noon without inferring numbers", () => {
  assert.equal(regularStart("gdjb", "2026-07-02"), Date.parse("2026-07-02T16:00:00Z"));
  const sample = { id: "gdjb", latestEpisode: { date: "2026-12-17", number: null },
    nextEpisode: { date: "2026-12-24", number: null } };
  const now = new Date("2026-12-24T19:01:00Z");
  const { pending, upcoming } = calendar(sample, +now, zone);
  assert.equal(upcoming.start, Date.parse("2026-12-31T17:00:00Z"));
  assert.deepEqual(pending, [{ show: "gdjb", number: null, date: "2026-12-24", pending: true }]);
});
