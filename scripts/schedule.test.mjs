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

test("cards sort by displayed date, then airtime, with same-day podcasts last", () => {
  const entries = [
    { show: "perfecto", date: "2026-12-24" },
    { show: "abgt", date: "2026-12-25", expectedStart: "2026-12-25T19:00Z" },
    { show: "asot", date: "2026-12-24", expectedStart: "2026-12-25T04:59Z" },
    { show: "ptr", date: "2026-12-24" },
    { show: "gdjb", date: "2026-12-24", expectedStart: "2026-12-24T17:00Z" },
  ];
  const ids = entries.map(e => e.show);
  function check(tz, order) {
    const cards = Object.fromEntries(entries.map(entry => {
      const show = { id: entry.show, occurrences: [entry] };
      return [show.id, calendar(show, Date.parse("2026-12-24T12:00Z"), tz).upcoming];
    }));
    for (let i = 0; i < ids.length - 1; i++) {
      const pair = TranceShows.windowFor(ids, cards, {}, i);
      assert.deepEqual(pair.ids, order.slice(i, i + 2));
      assert.equal(pair.previous, order[i - 1]);
      assert.equal(pair.next, order[i + 2]);
    }
  }
  // The same ASOT slot is at 23:59 on Thursday in Detroit and on Friday in Tokyo.
  check("America/Detroit", ["gdjb", "asot", "perfecto", "ptr", "abgt"]);
  check("Asia/Tokyo", ["perfecto", "ptr", "gdjb", "asot", "abgt"]);
});

test("an announced late broadcast stays ahead of a date-only podcast while live", () => {
  const now = Date.parse("2026-12-24T22:59:30Z");
  const card = entry => calendar({ id: entry.show, occurrences: [entry] }, now, "Europe/Berlin").upcoming;
  const asot = card({ show: "asot", date: "2026-12-24", status: "CONFIRMED",
    expectedStart: "2026-12-24T19:00Z", startsAt: "2026-12-24T22:59Z" });
  const ptr = card({ show: "ptr", date: "2026-12-24" });
  assert.equal(asot.live, true);
  assert.equal(ptr.live, false);
  assert.equal(ptr.withinDay, false);
  assert.equal(ptr.countdown, false);
  assert.deepEqual(TranceShows.windowFor(["ptr", "asot"], { ptr, asot }, {}).ids, ["asot", "ptr"]);
  assert.equal(ptr.end, Date.parse("2026-12-25T00:00Z"));
});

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
