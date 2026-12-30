import { replay, displayNumber } from "../shows.js";
import "../timeline.js";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import "../stats.js";
import { readEpisodes } from "./episode-files.mjs";
import { earlyAsotDate } from "./update-data.mjs";

const load = name => JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url)));
const allEpisodes = readEpisodes("data");
const episodes = allEpisodes.filter(e => e.tracklist?.length && e.status === "RELEASED");
const { updatedAt } = load("shows");
const links = e => [...e.tracklistSource, ...e.tracklist.flatMap(t => t.resolutions.flatMap(r => r.sources))];
const mix = (e, part) => e.replays.find(r => r.provider === "mixcloud" && r.part === part);
const sections = tracks => {
  let name;
  return tracks.map(t => {
    if (t.sectionStart) name = t.sectionStart.split(" · ").at(-1);
    const current = name;
    if (t.sectionEnd) name = undefined;
    return current;
  });
};
const tracksFor = year => TranceStats.annual(episodes, String(year));

test("timeline orders show families by first premiere, even without saved episodes", () => {
  const { ids } = TranceTimeline.archive([], "2026");
  assert.deepEqual(ids, [
    "asot", "gdjb", "tatw", "abgt", "fsoe", "gep", "efl", "vonyc",
    "cl", "prismatic", "cc", "resonation", "mi", "si", "ptr", "perfecto", "sunsets",
  ]);
});

test("timeline marks each show once per broadcast year, including both shows at the handover", () => {
  const lastAired = Math.max(...episodes.map(e => Number(e.date.slice(0, 4))));
  const series = load("shows").shows.map(({ id }) => ({
    id, years: TranceShows.recordedYears(episodes.filter(e => e.show === id)),
  }));
  const { ids, years: axis, byYear } = TranceTimeline.archive(series, String(Math.max(lastAired, new Date(updatedAt).getUTCFullYear())));
  assert.equal(axis[0], "2001");
  assert.deepEqual(ids, TranceTimeline.archive([], "2026").ids);
  for (const year of new Set(episodes.map(e => e.date.slice(0, 4)))) {
    assert.ok(axis.includes(year));
    const shows = episodes.filter(e => e.date.startsWith(year + "-")).map(e => e.show);
    assert.deepEqual(byYear.get(year) ?? new Set(), new Set(shows), year);
  }
  assert.deepEqual(byYear.get("2012"), new Set(["asot", "tatw", "abgt", "gdjb", "fsoe", "mi"]));
});

test("timeline retains disabled shows’ recorded years and rolls forward each January", () => {
  const years = TranceShows.recordedYears([
    { date: "2027-01-01", status: "EXPECTED" },
    { date: "2025-01-03", status: "CANCELLED", tracklist: [{}] },
    { date: "2026-12-31", tracklist: [{}] },
    { date: "2026-12-24", tracklist: [{}] },
  ]);
  assert.deepEqual(years, ["2026"]);
  const rows = [{ id: "abgt", years }, { id: "efl", years: [] }];
  assert.equal(TranceTimeline.selectable("2026", { efl: true }), false);
  const { ids, years: axis, byYear } = TranceTimeline.archive(rows, "2026");
  assert.deepEqual(new Set(ids), new Set(Object.keys(TranceShows.shows)));
  assert.deepEqual(byYear.get("2026"), new Set(["abgt"]));
  assert.equal(axis[0], "2001");
  assert.equal(axis.length, 27);
  assert.equal(axis.at(-1), "2027");
  assert.equal(byYear.has("2027"), false);
  assert.equal(TranceTimeline.archive(rows, "2027").years.at(-1), "2028");
  assert.deepEqual(TranceTimeline.archive([], "2026").years, axis);
});

test("show premieres make empty historical years selectable without creating coverage", () => {
  const starts = { vonyc: "2006-08-31", perfecto: "2010-11-11", sunsets: "2013-11-13" };
  for (const [id, date] of Object.entries(starts)) {
    const year = date.slice(0, 4);
    assert.equal(TranceShows.shows[id].debut, date);
    const enabled = { [id]: true };
    assert.equal(TranceTimeline.selectable(String(+year - 1), enabled), false);
    assert.equal(TranceTimeline.selectable(year, enabled), true);
    assert.equal(TranceTimeline.selectable("2025", enabled), true);
    const chart = TranceTimeline.archive([{ id, years: ["2026"] }], "2026");
    assert.ok(chart.ids.includes(id));
    assert.ok(!chart.byYear.has(year));
    assert.ok(chart.byYear.get("2026").has(id));
    assert.equal(TranceShows.calendar(year, [], [id]).counts[id], 0);
  }
});

test("the full roster has local artwork, distinct colours and adjacent host handovers", () => {
  const roster = load("shows").shows;
  const { ids } = TranceTimeline.archive([], "2026");
  assert.equal(ids.length, 17);
  assert.deepEqual(roster.map(s => s.id), Object.keys(TranceShows.shows));
  assert.equal(new Set(roster.map(s => s.color.toLowerCase())).size, ids.length);
  for (const { id, name, host, color } of roster) {
    const show = TranceShows.shows[id];
    assert.equal(name, show.name);
    assert.equal(host, show.host);
    assert.equal(TranceShows.showLabel(id), name + " · " + host);
    assert.ok(TranceShows.validColor(color));
    for (const logo of [show.logo, show.artistLogo]) {
      assert.ok(readFileSync(new URL("../marks/" + logo, import.meta.url)).length);
    }
  }
  for (const [a, b] of [["tatw", "abgt"], ["cc", "resonation"], ["cl", "prismatic"], ["si", "ptr"], ["gep", "efl"]]) {
    const previous = TranceShows.shows[a], next = TranceShows.shows[b];
    assert.equal(ids.indexOf(a) + 1, ids.indexOf(b));
    assert.equal(previous.column, next.column);
    assert.ok(previous.finale <= next.debut);
    assert.ok(TranceShows.available(previous.finale.slice(0, 4)).includes(a));
    assert.ok(TranceShows.available(next.debut.slice(0, 4)).includes(b));
  }
  assert.equal(TranceShows.openingYear("2026", { gep: true, efl: true }), "2017");
  assert.equal(TranceShows.shows.efl.finale, "2017-03-14");
  assert.equal(TranceTimeline.selectable("2018", { efl: true }), false);
});

function checkArchive(year, asot, abgt, specials, { moved = {}, extra = [], unlinked = [], recordings, skipped = [] } = {}) {
  const archive = episodes.filter(e => e.date.startsWith(year + "-"));
  const tracks = tracksFor(year);
  const videos = new Set();
  for (const show of ["asot", "abgt"]) {
    const rows = archive.filter(e => e.show === show).sort((a, b) => a.date.localeCompare(b.date));
    const weekday = show === "asot" ? 4 : 5;
    const dates = [];
    const day = new Date(Date.UTC(year, 0, 1));
    day.setUTCDate(1 + (weekday - day.getUTCDay() + 7) % 7);
    for (; day.getUTCFullYear() === year; day.setUTCDate(day.getUTCDate() + 7)) {
      // The pilot and episodes 001–016 went out on Fridays.
      const friday = show === "asot" && day < Date.UTC(2001, 9, 11);
      const date = new Date(day.getTime() + (friday ? 86400000 : 0)).toISOString().slice(0, 10);
      if (date < "2001-05-18" || skipped.includes(date)) continue;
      if (show === "abgt" && date < "2012-11-09") continue;
      dates.push(moved[date] ?? date);
    }
    if (show === "abgt") dates.push(...extra);
    assert.deepEqual(rows.map(row => row.date), dates.sort());
    let number = show === "asot" ? asot : abgt;
    for (const row of rows) {
      assert.equal(row.number, specials.includes(row.date) ? null : number++);
      if (!replay(row)) {
        assert.ok(recordings != null || unlinked.includes(row.number ?? row.date), "Missing recording for " + row.date);
        assert.ok(links(row)?.some(url => /^https:\/\/(?:cuenation\.com|miroppb\.com|tranceattack\.net|www\.mixesdb\.com|www\.astateoftrance\.com|music\.apple\.com)\//.test(url)));
      } else {
        assert.match(replay(row)?.target, /^[\w-]{11}$/);
        assert.ok(!videos.has(replay(row)?.target));
        videos.add(replay(row)?.target);
        assert.ok(replay(row).durationSeconds > 0);
      }
      let last = -1;
      for (const track of row.tracklist) {
        assert.ok(!("spotifyUrl" in track));
        if (track.ytStartSeconds == null) continue;
        assert.ok(Number.isInteger(track.ytStartSeconds) && last < track.ytStartSeconds &&
          track.ytStartSeconds < replay(row).durationSeconds, row.date + " " + track.title);
        last = track.ytStartSeconds;
      }
    }
  }
  if (recordings != null) assert.equal(videos.size, recordings);
  const songs = archive.flatMap(e => e.tracklist).filter(t => !TranceStats.isAsotTheme(t));
  assert.equal(tracks.reduce((sum, t) => sum + t.plays, 0), songs.length);
  assert.ok(!tracks.some(TranceStats.isAsotTheme));
}

const asotEpisode = number => episodes.find(e => e.show === "asot" && e.number === number);

test("refresh dates agree with every early numbered broadcast", () => {
  for (let number = 1; number <= 437; number++) {
    assert.equal(earlyAsotDate(number), asotEpisode(number).date, "ASOT " + number);
  }
  assert.equal(earlyAsotDate(null), null);
  assert.equal(earlyAsotDate(438), null);
});

test("2001 includes the pilot, the Friday run and the October move to Thursday", () => {
  checkArchive(2001, 1, null, ["2001-05-18"], {
    recordings: 0, skipped: ["2001-05-25", "2001-07-06", "2001-07-13", "2001-08-31"],
  });
  const pilot = episodes.find(e => e.show === "asot" && e.date === "2001-05-18");
  assert.equal(pilot.tracklist.length, 18);
  assert.match(pilot.tracklist[0].title, /Love In Traffic/);
  assert.equal(asotEpisode(1).date, "2001-06-01");
  assert.equal(asotEpisode(1).tracklist[7].feature, "ASOT Radio Classic");
  assert.equal(asotEpisode(23).tracklist[0].artist, "Trancesetters");
  assert.equal(asotEpisode(24).tracklist[0].artist, "Sasha");
});

test("ASOT pilot and early partial replays retain their actual recording boundaries", () => {
  const pilot = episodes.find(e => e.show === "asot" && e.date === "2001-05-18");
  assert.deepEqual(pilot.replays.filter(r => r.provider === "mixcloud").map(r => r.durationSeconds), [2862, 3473]);
  assert.match(mix(pilot, "Part 2").target, /episode-0-part-2-/);
  assert.equal(mix(asotEpisode(1), "Partial replay").durationSeconds, 3615);
  assert.equal(mix(asotEpisode(115), "Part 1").durationSeconds, 3473);
  assert.equal(asotEpisode(1).tracklist[1].artist, "Mutiny");
  assert.equal(asotEpisode(1).tracklist[1].title, "Secrets (Ian Wilkie's C-Bit Dub)");
});

test("ASOT repeat review preserves the pilot through 1308 and joins confirmed versions", () => {
  const reviewed = episodes.filter(e => e.show === "asot" && e.date <= "2026-12-17");
  assert.equal(reviewed.length, 1324);
  assert.equal(reviewed.reduce((total, e) => total + e.tracklist.length, 0), 38644);
  assert.ok(reviewed.every(e => Object.hasOwn(e.verified, "episode") && Object.hasOwn(e.verified, "tracklist")));
  const origami = asotEpisode(702).tracklist[13];
  assert.equal(origami.artist, "DIM3NSION");
  assert.ok(origami.resolutions.some(r => r.original?.artist === "ID" && r.sources.length));
  assert.deepEqual(sections(asotEpisode(1213).tracklist).slice(15, 36),
    [...["Ben Hemsley", "Rozie", "AVIRA", "Aly & Fila"].flatMap(name => Array(5).fill(name)), undefined]);
  const key = (number, position) => TranceStats.trackKey(asotEpisode(number).tracklist[position - 1]);
  assert.equal(key(1002, 24), key(1006, 26));
  assert.equal(key(1306, 9), key(1307, 7));
  assert.equal(key(1307, 7), key(1308, 16));
});

test("ASOT supplements keep the radio order, guest transitions and chapter evidence", () => {
  const opening = asotEpisode(933).tracklist.slice(0, 4);
  assert.deepEqual(opening.map(t => t.ytStartSeconds), [97, 278, 450, 636]);
  assert.equal(opening[0].title, "Neptune (Club Mix)");
  const contest = asotEpisode(1162).tracklist;
  assert.equal(sections(contest)[17], "ATARA");
  assert.equal(sections(contest)[22], "Maciej Celewski");
  const takeover = asotEpisode(1240).tracklist;
  assert.equal(takeover.length, 36);
  assert.equal(takeover[14].ytStartSeconds, 3243);
  assert.equal(takeover[15].title, "Freezing Point");
  assert.equal(sections(takeover)[15], "Joris Voorn");
  assert.equal(takeover[8].resolutions[0].original.title, "ID");
  assert.equal(takeover[8].title, "Jupiter");
  const yearMix = asotEpisode(1205);
  assert.match(mix(yearMix, "Full episode").target, /1206-year-mix-2024/);
  assert.equal(mix(yearMix, "Full episode").durationSeconds, 7255);
  assert.doesNotMatch(mix(asotEpisode(1206), "Full episode").target, /year-mix/);
  const unfiltered = asotEpisode(1262).tracklist;
  assert.deepEqual(unfiltered.slice(29, 33).map(t => t.title),
    ["Needed U", "Diskotek", "Plural", "Sonic Samba (Rising Star Remix)"]);
  assert.equal(unfiltered.filter(t => t.title === "Plural").length, 1);
  const countdown = allEpisodes.find(e => e.show === "asot" && e.number === 1309);
  assert.equal(countdown.id, "asot-2026-12-24");
  assert.equal(replay(countdown).target, "Phbnp1Z82No");
  assert.equal(countdown.actualStart, "2026-12-24T16:59:54.000Z");
  assert.equal(countdown.actualEnd, "2026-12-24T21:03:08.000Z");
  if (countdown.tracklist.length) {
    assert.ok(links(countdown).some(url => url.startsWith("https://www.astateoftrance.com/")));
  }
});

test("2002–2005 preserve the broadcast breaks and the January 2005 airing of Year Mix 2004", () => {
  checkArchive(2002, 29, null, [], { recordings: 0, skipped: ["2002-06-20", "2002-07-25"] });
  checkArchive(2003, 79, null, [], { recordings: 0, skipped: ["2003-01-09"] });
  checkArchive(2004, 130, null, [], { recordings: 0, skipped: ["2004-01-01"] });
  checkArchive(2005, 182, null, [], {
    recordings: 0, skipped: ["2005-01-13", "2005-01-20", "2005-01-27", "2005-02-03"],
  });
  assert.equal(asotEpisode(137).tracklist.length, 19);
  assert.equal(asotEpisode(169).tracklist.at(-1).artist, "Fractal Structure");
  assert.equal(asotEpisode(182).title, "ASOT 182 · Year Mix 2004");
  assert.equal(asotEpisode(182).date, "2005-01-06");
});

test("2006–2009 include the replay, both ASOT 300 dates and the full anniversary weekend", () => {
  checkArchive(2006, 230, null, [], { recordings: 0 });
  checkArchive(2007, 282, null, ["2007-05-17"], { recordings: 0 });
  checkArchive(2008, 333, null, [], { recordings: 0 });
  checkArchive(2009, 385, null, [], { recordings: 0 });
  // The same programme aired twice. Each airing can have its own review status.
  const programme = n => asotEpisode(n).tracklist.map(({ verified, ...credit }) => credit);
  assert.deepEqual(programme(282), programme(274));
  assert.equal(asotEpisode(300).tracklist.length, 39);
  const secondWeek = episodes.find(e => e.show === "asot" && e.date === "2007-05-17");
  assert.equal(secondWeek.tracklist.length, 75);
  assert.equal(asotEpisode(400).tracklist.length, 871);
  assert.equal(links(asotEpisode(409))[0], "https://www.astateoftrance.com/episode-408-2/");
  assert.equal(asotEpisode(437).date, "2009-12-31");
});

test("2010 and 2011 retain the ASOT countdowns and Year Mixes", () => {
  checkArchive(2010, 438, null, [], { recordings: 0 });
  checkArchive(2011, 490, null, [], { recordings: 0 });
  const countdown = episodes.find(e => e.show === "asot" && e.number === 488);
  assert.equal(countdown.tracklist.length, 20);
  assert.equal(countdown.tracklist.at(-1).title, "Right Back");
  assert.equal(episodes.find(e => e.show === "asot" && e.number === 489).tracklist.length, 88);
});

test("2012 starts Group Therapy on November 10 and has no literal unknown-credit placeholders", () => {
  checkArchive(2012, 542, 1, [], { moved: { "2012-11-09": "2012-11-10" }, recordings: 2 });
  assert.equal(episodes.filter(e => e.show === "abgt" && e.date < "2013").length, 8);
  assert.ok(!tracksFor(2012).some(t => t.artist === "Unknown Artist" || t.title === "Unknown Title"));
});

test("2013 includes the guest special and ABGT 050 at Alexandra Palace", () => {
  checkArchive(2013, 594, 9, ["2013-10-18"], { moved: { "2013-10-25": "2013-10-26" }, recordings: 24 });
});

test("2014 includes all three ASOT 650 broadcasts, the guest special and ABGT 100", () => {
  checkArchive(2014, 646, 60, ["2014-02-06", "2014-02-13", "2014-10-10"],
    { moved: { "2014-10-17": "2014-10-18" }, recordings: 21 });
});

test("2015 includes three ASOT 700 parts, consecutive ABGT 149 and 150, and Best of 2015", () => {
  checkArchive(2015, 696, 111, ["2015-02-05", "2015-02-12", "2015-12-25"],
    { extra: ["2015-09-26"], recordings: 26 });
  const sydney = episodes.find(e => e.show === "abgt" && e.number === 150);
  assert.equal(sydney.tracklist.filter(t => t.ytStartSeconds != null).length, 27);
});

test("2016 includes Wembley, three ASOT 750 shows and the Saturday ABGT 200", () => {
  checkArchive(2016, 747, 163, [
    "2016-01-01", "2016-02-04", "2016-02-11", "2016-12-23", "2016-12-30",
  ], {
    moved: { "2016-09-23": "2016-09-24" },
    unlinked: ["2016-01-01", "2016-02-04", "2016-02-11", 164, 168,
      747, 748, 749, 750, 751, 752, 753, 754, 755, 756],
  });
  const show = episodes.find(e => e.show === "abgt" && e.number === 163);
  assert.equal(show.date, "2016-01-08");
  assert.equal(sections(show.tracklist).at(-1), "Thomas Schwartz & Fausto Fanizza");
});

test("2017 keeps both ABGT 249 and 250 in one week and both year-end specials", () => {
  checkArchive(2017, 797, 213, ["2017-02-02", "2017-02-09", "2017-12-22", "2017-12-29"],
    { extra: ["2017-09-16"], unlinked: [249] });
});

test("2018 includes both Journey shows and counts the timed list for ABGT 269 once", () => {
  checkArchive(2018, 847, 264, [
    "2018-02-01", "2018-02-08", "2018-09-14", "2018-09-21", "2018-12-21", "2018-12-28",
  ], { moved: { "2018-09-28": "2018-09-29" }, unlinked: [301, 302, 303] });
  const show = episodes.find(e => e.show === "abgt" && e.number === 269);
  assert.equal(show.tracklist.length, 30);
  assert.equal(sections(show.tracklist).at(-1), "Shane 54");
  assert.equal(episodes.find(e => e.number === 873 && e.show === "asot").tracklist.length, 44);
});

test("2019 includes the Summer Special and the 50 broadcast tracks of ASOT 945", () => {
  checkArchive(2019, 897, 312, ["2019-01-31", "2019-02-07", "2019-08-09", "2019-10-04"]);
  const countdown = episodes.find(e => e.number === 945 && e.show === "asot").tracklist;
  assert.equal(countdown.length, 50);
  assert.equal(countdown.at(-1).title, "Lighter Than Air");
});

test("2020 covers 53 Thursdays, all three ASOT 950 parts and the Thames broadcast", () => {
  checkArchive(2020, 947, 362, ["2020-01-30", "2020-02-06"], {
    moved: { "2020-09-25": "2020-09-26" },
  });
  const parts = episodes.filter(e => e.show === "asot" && /\b950 /.test(e.title))
    .sort((a, b) => a.date.localeCompare(b.date));
  assert.deepEqual(parts.map(e => replay(e)?.target), ["zPFsHaIHQLM", "_Ce4jBiEVDU", "lMl8Nz2Ssjo"]);
  const thames = episodes.find(e => e.show === "abgt" && e.number === 400);
  assert.equal(thames.tracklist.filter(t => t.ytStartSeconds != null).length, 70);
});

test("2021 keeps the ABGT 450 concert and counts only the final 50 for ASOT 1000", () => {
  checkArchive(2021, 998, 414, ["2021-12-24", "2021-12-31"], { extra: ["2021-09-04"] });
  const countdown = episodes.find(e => e.show === "asot" && e.number === 1000).tracklist;
  assert.equal(countdown.length, 50);
  assert.equal(countdown[0].title, "Suburban Train");
  assert.equal(countdown.at(-1).title, "Shivers");
});

test("2022 includes the Weekenders, Journey specials, ABGT 500 and Grafix guest set", () => {
  checkArchive(2022, 1050, 466, [
    "2022-04-15", "2022-05-20", "2022-07-22", "2022-09-09",
    "2022-09-30", "2022-10-07", "2022-12-23", "2022-12-30",
  ], { moved: { "2022-10-14": "2022-10-15" } });
  const guest = sections(episodes.find(e => e.show === "abgt" && e.number === 506)
    .tracklist).filter(name => name === "Grafix");
  assert.equal(guest.length, 28);
});

test("2023 includes the regular ABGT 550 broadcast and both Best of 2023 specials", () => {
  checkArchive(2023, 1102, 510, ["2023-12-22", "2023-12-29"]);
});

test("2024 includes both Journey specials, the Saturday 600 concert and the December special", () => {
  checkArchive(2024, 1154, 560, ["2024-10-11", "2024-10-18", "2024-12-27"],
    { extra: ["2024-10-19"], unlinked: [599] });
  const missing = episodes.find(e => e.show === "abgt" && e.number === 599);
  assert.ok(links(missing).some(url => url.includes("/group-therapy-599-dj-mix/")));
  const episode = episodes.find(e => e.show === "abgt" && e.number === 580);
  assert.equal(episode.tracklist.length, 27, "the repeated chapter list must count only once");
});

test("2025 has both weekly broadcasts and the three dated Group Therapy specials", () => {
  checkArchive(2025, 1206, 610, ["2025-01-03", "2025-11-28", "2025-12-26"]);
});

test("ABGT keeps the broadcast order when the publisher supplies a shorter recording", () => {
  const abgt = n => episodes.find(e => e.show === "abgt" && e.number === n);
  assert.equal(mix(abgt(150), "ilan Bluestone set").durationSeconds, 3564);
  const aruna = abgt(169).tracklist;
  assert.equal(aruna.length, 28);
  assert.equal(aruna[19].ytStartSeconds, null);
  assert.deepEqual(sections(aruna).slice(18, 21), [undefined, "ARUNA", "ARUNA"]);
  const alex = abgt(275).tracklist;
  assert.equal(alex[17].feature, "Flashback");
  assert.equal(sections(alex).filter(g => g === "Alex Metric & Ten Ven").length, 7);
  assert.equal(alex.at(-1).sectionEnd, true);
  const luttrell = abgt(599).tracklist;
  assert.equal(luttrell.length, 28);
  assert.equal(luttrell[5].title, "Take Me");
  assert.equal(luttrell[11].title, "Wish You Knew");
});

test("ABGT 700 keeps its original ID and the local Gorge concert date", () => {
  const rows = episodes.filter(e => e.show === "abgt" && e.number === 700);
  assert.equal(rows.length, 1);
  const [concert] = rows;
  assert.equal(concert.id, "abgt-2026-09-23");
  assert.equal(concert.date, "2026-09-12");
  assert.equal(concert.originalDate, "2026-09-23");
  assert.equal(replay(concert).target, "bF_lqJuFFzw");
});

test("different symbol-only titles have separate rankings and histories", () => {
  const rows = tracksFor(2025).filter(t => t.artist === "Kasablanca" && ["||", "<<"].includes(t.title));
  assert.equal(rows.length, 2);
  assert.equal(TranceStats.mergeRemixes(rows).length, 2);
  for (const row of rows) {
    const history = TranceStats.playHistory(episodes, "2025", row);
    assert.deepEqual(history.map(p => p.track.title), [row.title]);
  }
});

const tatw = episodes.filter(e => e.show === "tatw").sort((a, b) =>
  a.date.localeCompare(b.date) || a.number - b.number);

test("TATW has all 450 broadcasts in air order and two independently dated specials", () => {
  const numbered = tatw.filter(e => e.number != null);
  assert.deepEqual(numbered.map(e => e.number), Array.from({ length: 450 }, (_, i) => i + 1));
  assert.deepEqual(tatw.filter(e => e.number == null).map(e => [displayNumber(e), e.date]), [
    ["169.5", "2007-06-26"], ["349.5", "2010-12-10"],
  ]);
  assert.equal(numbered[0].date, "2004-01-13");
  assert.equal(numbered[0].tracklist[4].feature, "Record of the Week");
  assert.ok(sections(numbered[5].tracklist).includes("Pulser"));
  assert.ok(sections(numbered[74].tracklist).includes("Oliver Prime"));
  const goldenscan = numbered[82].tracklist;
  assert.equal(goldenscan[10].title, "Tundra (Mark Otten Remix)");
  assert.equal(goldenscan[10].sectionStart, "Guest Mix · Goldenscan");
  assert.equal(goldenscan[11].sectionStart, null);
  const matti = numbered[107].tracklist;
  assert.equal(matti[15].sectionStart, "Guest Mix · Matti Laamanen");
  assert.equal(matti[15].title, "Keep On (Komytea Remix)");
  assert.equal(numbered[408].tracklist[19].title, "Seen It All (Estiva Dub Mix)");
  assert.equal(numbered[300].tracklist.length, 100);
  assert.equal(numbered[399].tracklist.length, 96);
  assert.equal(tatw.filter(e => replay(e, "mixcloud")).length, 56);
  for (const e of tatw) {
    assert.ok(links(e).length);
    for (const url of (e.replays.filter(r => r.provider === "mixcloud")).map(r => r.target)) {
      assert.match(url, /^https:\/\/www\.mixcloud\.com\/aboveandbeyond\/[\w-]+\/$/);
    }
    for (const t of e.tracklist) {
      assert.ok(t.artist.trim() && t.title.trim());
      assert.doesNotMatch(t.artist + " " + t.title, /N\/A|\[\d+\]|Trance Around (?:the )?World - (?:Intro|Outro)/i);
      assert.ok(!("spotifyUrl" in t));
    }
  }
});

test("TATW totals survive both exact and merged annual statistics", () => {
  for (const [year, count, plays] of [
    [2004, 42, 793], [2005, 51, 1001], [2006, 51, 1033], [2007, 53, 1131],
    [2008, 52, 1183], [2009, 52, 1095], [2010, 54, 1301], [2011, 52, 1203], [2012, 45, 1106],
  ]) {
    const annual = tatw.filter(e => e.date.startsWith(year));
    assert.equal(annual.length, count);
    assert.equal(annual.flatMap(e => e.tracklist).length, plays);
    for (const mergeRemixes of [false, true]) {
      const tracks = TranceStats.applyFilters(tracksFor(year), { selectedShows: { tatw: true }, mergeRemixes });
      assert.equal(tracks.reduce((n, t) => n + t.plays, 0), plays);
      assert.equal(TranceStats.playHistory(annual, String(year), tracks[0]).length, tracks[0].plays);
    }
  }
});

test("the Bangalore handover keeps TATW guests and ABGT 001 in separate columns without repeating sets", () => {
  assert.deepEqual(TranceShows.available("2003"), ["asot", "gdjb"]);
  assert.deepEqual(TranceShows.available("2004"), ["asot", "tatw", "gdjb"]);
  assert.deepEqual(TranceShows.available("2012"), ["asot", "tatw", "abgt", "fsoe", "gdjb", "mi", "vonyc", "cc", "cl", "si", "gep", "perfecto"]);
  assert.deepEqual(TranceShows.available("2013"), ["asot", "abgt", "fsoe", "gdjb", "mi", "vonyc", "cc", "cl", "si", "gep", "perfecto", "sunsets"]);
  const { top, counts, lines } = TranceShows.calendar("2012", episodes, ["asot", "tatw", "abgt"]);
  assert.deepEqual(top, ["asot", "tatw", "abgt"]);
  assert.deepEqual(counts, { asot: 52, tatw: 45, abgt: 8 });
  const handover = lines.find(row => row.entries[1]?.number === 450);
  const last = handover.entries[1];
  const debut = handover.entries[2];
  assert.equal(last.number, 450);
  assert.equal(debut.number, 1);
  assert.equal(debut.date, last.date);
  assert.equal(last.date, "2012-11-10");
  assert.deepEqual([...new Set(sections(last.tracklist))],
    ["Praveen Achary", "Pearl", "Jody Wisternoff", "Andrew Bayer", "Norin & Rad", "Mat Zo"]);
  assert.equal(last.tracklist.length, 71);
  assert.equal(debut.tracklist[0].title, "Wayfarer");
  assert.equal(lines.flatMap(row => row.entries.filter(Boolean)).length, 105);
  const selectedShows = { asot: true, tatw: true, abgt: true };
  const rows = TranceStats.applyFilters(tracksFor(2012), { selectedShows, mergeRemixes: true });
  const song = rows.find(t => t.title === "Alchemy");
  assert.deepEqual(song.perShow, { asot: 3, tatw: 5, abgt: 7 });
  assert.equal(TranceStats.playHistory(episodes, "2012", song).length, 15);
  assert.equal(TranceStats.playHistory(episodes, "2012", song, "tatw").length, 5);
});

test("the calendar pairs Monday–Sunday broadcasts and keeps extra shows in the same week", () => {
  const thursday = { show: "asot", date: "2026-12-17" };
  const friday = { show: "abgt", date: "2026-12-18" };
  const sunday = { show: "abgt", date: "2026-12-20" };
  const monday = { show: "asot", date: "2026-12-21" };
  const { counts, lines } = TranceShows.calendar("2026",
    [friday, monday, thursday, sunday], ["asot", "abgt"]);
  assert.deepEqual(counts, { asot: 2, abgt: 2 });
  assert.deepEqual(lines.map(row => row.entries), [
    [monday, undefined],
    [thursday, sunday],
    [undefined, friday],
  ]);
});

test("archive cards, arrows and tracklists follow the timeline even with gaps or disabled predecessors", () => {
  const { available, windowFor, calendar } = TranceShows;
  const order = TranceTimeline.archive([], "2026").ids;
  for (const year of ["2001", "2012", "2014", "2020", "2025", "2026"]) {
    const ids = available(year).reverse();
    const expected = order.filter(id => ids.includes(id));
    for (let i = 0; i < Math.max(1, ids.length - 1); i++) {
      const pair = windowFor(ids, {}, i);
      assert.deepEqual(pair.ids, expected.slice(i, i + 2));
      assert.equal(pair.previous, expected[i - 1]);
      assert.equal(pair.next, expected[i + 2]);
      assert.deepEqual(calendar(year, [], pair.ids).top, pair.ids);
    }
  }
  assert.deepEqual(windowFor(["fsoe", "abgt", "gdjb"], {}).ids, ["gdjb", "abgt"]);
  assert.deepEqual(windowFor(["resonation", "prismatic", "mi"], {}).ids, ["prismatic", "resonation"]);
});

test("the calendar stops at both ends and opens at the next two shows", t => {
  const { shows, windowFor, calendar } = TranceShows;
  shows.early = { column: "early", debut: "2002-01-01" };
  shows.late = { column: "late", debut: "2003-01-01" };
  t.after(() => { delete shows.early; delete shows.late; });
  const ids = ["asot", "abgt", "gdjb", "early", "late"];
  // Two archived shows followed by a Wednesday and two Thursday broadcasts.
  const broadcast = time => ({ date: time.slice(0, 10), start: Date.parse(time) });
  const next = { asot: broadcast("2026-12-24T21:00Z"), abgt: broadcast("2026-12-23T19:00Z"),
    gdjb: broadcast("2026-12-24T19:00Z") };
  const ordered = ["early", "late", "abgt", "gdjb", "asot"];
  assert.deepEqual(windowFor(ids, next), {
    ids: ["abgt", "gdjb"], start: 2, total: 5, previous: "late", next: "asot",
  });
  assert.deepEqual(windowFor(ids, {}).ids, ["asot", "early"]);
  assert.deepEqual(windowFor(ids, { asot: next.asot }).ids, ["abgt", "asot"]);
  const rows = ids.map(show => ({ show, date: "2026-01-01" }));
  for (let offset = -1; offset <= ordered.length; offset++) {
    const pair = windowFor(ids, next, offset);
    const start = Math.max(0, Math.min(offset, 3));
    const expected = ordered.slice(start, start + 2);
    assert.equal(pair.start, start);
    assert.equal(pair.previous, ordered[start - 1]);
    assert.equal(pair.next, ordered[start + 2]);
    assert.deepEqual(pair.ids, expected);
    const { top, lines } = calendar("2026", rows, pair.ids);
    assert.deepEqual(top, expected);
    assert.deepEqual(lines[0].entries.map(e => e.show), expected);
  }
  const three = ids.slice(0, 3);
  assert.deepEqual(windowFor(three, next), {
    ids: ["abgt", "gdjb"], start: 0, total: 3, previous: undefined, next: "asot",
  });
  assert.deepEqual(windowFor(three, next, 1), {
    ids: ["gdjb", "asot"], start: 1, total: 3, previous: "abgt", next: undefined,
  });
  assert.deepEqual(windowFor(["gdjb"], next, 3), { ids: ["gdjb"], start: 0, total: 1 });
  assert.equal(windowFor(["asot", "tatw", "abgt"], {}).total, 3);
});

test("GDJB covers every Thursday through the 2026 Year in Review", () => {
  const sample = episodes.filter(e => e.show === "gdjb" && e.date >= "2025-01-02");
  assert.equal(sample.filter(e => e.date <= "2026-12-17").length, 103);
  assert.ok(TranceShows.available("2024").includes("gdjb"));
  for (const [date, finale] of [["2025-12-18", "Wizards of the Sonic (Mark Sherry Remix)"],
    ["2026-12-17", "Into the Light"]]) {
    const year = date.slice(0, 4);
    const entry = sample.find(e => e.date === date);
    assert.ok(TranceShows.available(year).includes("gdjb"));
    // Late credits may extend the two weeks still open at the December import.
    assert.equal(entry.tracklist[39].title, finale);
    const tracks = TranceStats.applyFilters(tracksFor(year), { selectedShows: { gdjb: true } });
    const rows = sample.filter(e => e.date.startsWith(year));
    const total = entries => entries.reduce((n, e) => n + e.tracklist.length, 0);
    if (year === "2025") {
      assert.equal(entry.tracklist.length, 40);
      assert.equal(total(rows), 1659);
    } else {
      assert.equal(total(rows.filter(e => e.date < "2026-12-10")), 1538);
      assert.equal(rows.find(e => e.date === "2026-12-10").tracklist[39].title, "Ananke");
    }
    assert.equal(tracks.reduce((n, t) => n + t.plays, 0), total(rows));
    assert.ok(entry.tracklist.every(t => !t.artist.includes("&amp;") && !("spotifyUrl" in t)));
  }
});

test("multipart ASOT displays one number while keeping each dated tracklist distinct", () => {
  const labels = TranceShows.multipartLabels(episodes);
  for (const number of [300, 650, 700, 750, 800, 850, 900, 950]) {
    const series = [...labels].filter(([, label]) => label.number === number)
      .sort(([a], [b]) => a.date.localeCompare(b.date));
    assert.deepEqual(series.map(([, label]) => label.part), number === 300 ? [1, 2] : [1, 2, 3]);
    assert.equal(series[0][0].number, number);
    assert.ok(series.slice(1).every(([entry]) => entry.number == null));
    assert.equal(new Set(series.map(([entry]) => entry.number ?? entry.date)).size, series.length);
  }
});

test("year navigation follows enabled shows and respects archive limits and gaps", () => {
  const enabled = { asot: false, tatw: true, abgt: false, gdjb: true, fsoe: false, mi: false };
  const can = year => TranceTimeline.selectable(String(year), enabled);
  assert.deepEqual([2003, 2004, 2012, 2013, 2024, 2025, 2027].map(can),
    [true, true, true, true, true, true, true]);
  enabled.gdjb = false;
  assert.equal(can(2003), false);
  assert.equal(can(2004), true);
  assert.equal(can(2012), true);
  assert.equal(can(2013), false);
  assert.equal(can(2027), false);
  enabled.asot = true;
  assert.equal(can(2001), true);
});

test("historical GDJB retains unique sources and annual play counts in both remix modes", () => {
  const history = episodes.filter(e => e.show === "gdjb" && e.date < "2025");
  const sources = history.flatMap(e => e.tracklistSource);
  assert.equal(new Set(sources).size, sources.length);
  assert.equal(new Set(history.map(e => e.date)).size, history.length);
  assert.equal(history.map(e => e.date).sort()[0], "2002-03-26");
  for (const [year, count, plays] of [
    ["2002", 36, 1256],
    ["2003", 67, 2081],
    ["2004", 61, 2041],
    ["2005", 49, 1094],
    ["2006", 52, 1045],
    ["2007", 56, 1091],
    ["2008", 51, 1079],
    ["2009", 53, 1148],
    ["2010", 52, 1189],
    ["2011", 52, 1254],
    ["2012", 52, 1338],
    ["2013", 52, 1454],
    ["2014", 52, 1527],
    ["2015", 53, 1691],
    ["2016", 52, 1614],
    ["2017", 51, 1531],
    ["2018", 52, 1582],
    ["2019", 52, 1600],
    ["2020", 53, 1767],
    ["2021", 52, 1670],
    ["2022", 52, 1686],
    ["2023", 52, 1662],
    ["2024", 52, 1723],
  ]) {
    const entries = history.filter(e => e.date.startsWith(year));
    assert.equal(entries.length, count, year);
    assert.equal(entries.reduce((sum, e) => sum + e.tracklist.length, 0), plays, year);
    for (const mergeRemixes of [false, true]) {
      const tracks = TranceStats.applyFilters(tracksFor(year), { selectedShows: { gdjb: true }, mergeRemixes });
      assert.equal(tracks.reduce((sum, t) => sum + t.plays, 0), plays, year);
    }
  }
});

test("GDJB review keeps partial editions, guest handovers and correction evidence", () => {
  const dated = new Map(episodes.filter(e => e.show === "gdjb" && e.date <= "2026-11-26").map(e => [e.date, e]));
  assert.equal(dated.size, 1306);
  assert.equal(dated.get("2003-03-17").tracklist.length, 12);
  const early = sections(dated.get("2003-02-17").tracklist);
  assert.deepEqual(early.slice(7, 30), [undefined, ...Array(21).fill("Tiësto"), undefined]);
  const march = dated.get("2003-03-24").tracklist;
  assert.equal(march.filter(t => t.artist === "Luis Diaz" && t.title === "Deep Sound").length, 1);
  assert.deepEqual(sections(march).slice(20, 22), ["Marco V", "D:Fuse"]);
  assert.equal(march[10].artist, "Kansai");
  const restored = dated.get("2024-03-14");
  assert.deepEqual(sections(restored.tracklist).slice(15, 23),
    [undefined, ...Array(6).fill("Stoneface & Terminal"), undefined]);
  assert.equal(restored.tracklist[16].title, "Tantra");
  assert.equal(restored.resolutions.find(r => r.fields.includes("tracklist")).original.tracklist.length, 24);
  assert.equal(dated.get("2015-06-18").tracklist.filter(t => t.title === "Gargantua").length, 1);
  for (const [date, e] of dated) {
    if (!["2003-03-24", "2003-06-09"].includes(date))
      assert.ok(Object.hasOwn(e.verified, "episode"), date);
    if (!["2002-12-30", "2003-03-24"].includes(date))
      assert.ok(Object.hasOwn(e.verified, "tracklist"), date);
    for (const r of e.replays.filter(r => r.provider === "podcastPage"))
      assert.ok(r.durationSeconds > 0 && e.tracklistSource.includes(r.target), date);
  }
});

test("resolved GDJB artists join their exact annual versions and retain the original ID", () => {
  const gdjb = episodes.filter(e => e.show === "gdjb");
  for (const [date, position, artist, title, plays] of [
    ["2016-03-17", 30, "Solis & Sean Truby", "Blush", 2],
    ["2016-03-24", 31, "Solis & Sean Truby", "Blush", 2],
    ["2017-06-08", 10, "Dennis Sheperd", "Reconnected", 7],
  ]) {
    const e = gdjb.find(e => e.date === date);
    const t = e.tracklist[position - 1];
    assert.deepEqual([t.artist, t.title], [artist, title]);
    const evidence = t.resolutions.find(r => r.original?.artist === "ID");
    assert.ok(evidence.sources.some(u => u.includes("mixesdb.com") && e.tracklistSource.includes(u)));
    const ranking = TranceStats.annual(gdjb, date.slice(0, 4));
    assert.equal(ranking.find(r => r.artist === artist && r.title === title).plays, plays);
  }
  const sample = gdjb.find(e => e.date === "2002-12-30").tracklist[44];
  assert.ok(TranceStats.isIdTrack(sample));
  assert.match(sample.title, /samples Odyssey/);
});

test("FSOE continues in 2026 with a complete Wednesday run and consistent annual totals", () => {
  assert.ok(TranceShows.available("2025").includes("fsoe"));
  assert.ok(TranceShows.available("2026").includes("fsoe"));
  const entries = episodes.filter(e => e.show === "fsoe" && e.date.startsWith("2026"));
  const initial = entries.filter(e => e.number != null && e.number <= 993).sort((a, b) => a.number - b.number);
  assert.equal(initial.length, 50);
  for (const [i, e] of initial.entries()) {
    assert.equal(e.number, 944 + i);
    assert.equal(e.date, new Date(Date.UTC(2026, 0, 7 + i * 7)).toISOString().slice(0, 10));
    assert.ok(links(e).length && e.tracklist.every(t => !/^(intro|outro)$/i.test(t.title)));
  }
  assert.equal(initial.slice(0, 48).flatMap(e => e.tracklist).length, 1227);
  // Keep the original last positions of 992 and 993 while allowing additions.
  assert.equal(initial[48].tracklist[26].title, "Mega Space");
  assert.equal(initial[49].tracklist[25].title, "Lumora");
  assert.ok(initial.filter(e => replay(e)?.target).length >= 49);
  for (const mergeRemixes of [true, false]) {
    const tracks = TranceStats.applyFilters(tracksFor("2026"), { selectedShows: { fsoe: true }, mergeRemixes });
    assert.equal(tracks.reduce((sum, t) => sum + t.plays, 0), entries.flatMap(e => e.tracklist).length);
  }
});

test("FSOE has one numbered broadcast per episode through 943 and reconciles every historical year", () => {
  const history = episodes.filter(e => e.show === "fsoe" && e.date < "2026");
  const regular = history.filter(e => e.number).sort((a, b) => a.number - b.number);
  assert.equal(regular.length, 943);
  assert.equal(regular[0].date, "2006-02-28");
  for (const [index, entry] of regular.entries()) {
    assert.equal(entry.number, index + 1);
    if (index) assert.ok(entry.date > regular[index - 1].date);
    assert.ok(links(entry).length && entry.tracklist.every(t => !/^(intro|outro)$/i.test(t.title)));
    if (replay(entry, "soundcloud")?.target) assert.ok(replay(entry, "soundcloud")?.target.startsWith("https://soundcloud.com/alyandfila/"));
  }
  for (const [year, count, plays] of [
    ["2006", 11, 208],
    ["2007", 11, 205],
    ["2008", 40, 410],
    ["2009", 52, 515],
    ["2010", 52, 514],
    ["2011", 50, 505],
    ["2012", 52, 525],
    ["2013", 54, 627],
    ["2014", 53, 734],
    ["2015", 55, 806],
    ["2016", 52, 716],
    ["2017", 52, 1044],
    ["2018", 51, 1321],
    ["2019", 51, 1263],
    ["2020", 52, 1359],
    ["2021", 52, 1295],
    ["2022", 52, 1314],
    ["2023", 52, 1336],
    ["2024", 52, 1364],
    ["2025", 53, 1376],
  ]) {
    const entries = history.filter(e => e.date.startsWith(year));
    assert.equal(entries.length, count, year);
    assert.equal(entries.flatMap(e => e.tracklist).length, plays, year);
    for (const mergeRemixes of [false, true]) {
      const tracks = TranceStats.applyFilters(tracksFor(year), { selectedShows: { fsoe: true }, mergeRemixes });
      assert.equal(tracks.reduce((sum, t) => sum + t.plays, 0), plays, year);
    }
  }
});

test("Magic Island is closed with complete numbering and separate plays for both parts of 200", () => {
  const rows = episodes.filter(e => e.show === "mi").sort((a, b) => a.date.localeCompare(b.date));
  assert.equal(rows.length, 659);
  assert.deepEqual(rows.filter(e => e.number).map(e => e.number), Array.from({ length: 658 }, (_, i) => i + 1));
  assert.equal(rows[0].date, "2008-05-02");
  assert.equal(rows.at(-1).date, "2020-12-25");
  assert.deepEqual(rows.slice(199, 201).map(e => [e.date, e.number]), [["2012-03-09", 200], ["2012-03-16", null]]);
  assert.equal(new Set(rows.map(e => e.date)).size, rows.length);
  assert.equal(load("shows").shows.find(s => s.id === "mi").category, "archive");
  assert.ok(!TranceShows.available("2021").includes("mi"));
  for (const row of rows) {
    assert.ok(links(row).length && row.tracklist.every(t => !/^Magic Island$/i.test(t.artist)));
    assert.equal(Boolean(row.replays.some(r => r.provider === "mixcloud" && r.part === "Hour 1")), Boolean(row.replays.some(r => r.provider === "mixcloud" && r.part === "Hour 2")), row.date);
  }
  for (const [year, count, plays] of [
    ["2008", 35, 622],
    ["2009", 51, 905],
    ["2010", 52, 937],
    ["2011", 52, 998],
    ["2012", 52, 1022],
    ["2013", 52, 1049],
    ["2014", 52, 1114],
    ["2015", 52, 1063],
    ["2016", 53, 1068],
    ["2017", 52, 1057],
    ["2018", 52, 1034],
    ["2019", 52, 1088],
    ["2020", 52, 1137],
  ]) {
    const group = rows.filter(e => e.date.startsWith(year));
    assert.equal(group.length, count, year);
    assert.equal(group.flatMap(e => e.tracklist).length, plays, year);
    for (const mergeRemixes of [false, true]) {
      const tracks = TranceStats.applyFilters(tracksFor(year), { selectedShows: { mi: true }, mergeRemixes });
      assert.equal(tracks.reduce((sum, t) => sum + t.plays, 0), plays, year);
    }
  }
});

test("2012 Alchemy totals and episode histories follow every enabled show, including the handover", () => {
  const selectedShows = {};
  for (const [id, total] of [["asot", 3], ["abgt", 10], ["tatw", 15], ["gdjb", 17]]) {
    selectedShows[id] = true;
    const tracks = TranceStats.annual(episodes, "2012", selectedShows);
    const rows = TranceStats.applyFilters(tracks, { selectedShows, mergeRemixes: true });
    const row = rows.find(t => t.title === "Alchemy" && t.artist.includes("Above"));
    assert.equal(row.plays, total, id);
    const history = TranceStats.playHistory(episodes, "2012", row);
    assert.equal(history.length, total);
    assert.ok(history.every(play => selectedShows[play.episode.show]));
    assert.equal(TranceStats.playHistory(episodes, "2012", row, id).length, row.perShow[id]);
  }
});

test("show files use unique stable IDs, explicit section boundaries and one title per saved list", () => {
  const ids = new Set();
  for (const show of Object.keys(TranceShows.shows)) {
    for (const row of load("episodes_" + show)) {
      assert.ok(!("show" in row));
      assert.ok(row.id.startsWith(show + "-" + (row.originalDate ?? row.date)));
      assert.ok(!ids.has(row.id));
      ids.add(row.id);
      if (row.tracklist.length) assert.ok(row.title?.trim(), row.id);
      assert.equal(row.tracklistSource.length, new Set(row.tracklistSource).size);
    }
  }
  assert.ok(ids.has("tatw-2010-12-10-2"));
  assert.ok(asotEpisode(1162).tracklist[21].sectionEnd);
  assert.ok(asotEpisode(1162).tracklist[22].sectionStart);
});
