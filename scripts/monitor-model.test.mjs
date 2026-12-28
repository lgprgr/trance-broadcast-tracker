import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { activity, category, nextSlot, refreshWindow } from "../monitor-model.js";
import { settings, sources } from "./config.mjs";
import { directories, Monitor, nextRun, validateReport } from "./monitor.mjs";
import { primary } from "./providers.mjs";

const now = Date.parse("2026-12-23T02:00:00Z");
const schedule = { utcHours: settings.utcHours, minute: settings.minute };

test("the local clock can cross daylight saving or midnight without changing UTC dispatches", () => {
  for (const moment of ["2026-03-08T06:59:00Z","2026-10-25T00:00:00Z","2026-11-01T12:00:00Z","2026-12-31T23:59:59Z"]) {
    const time = Date.parse(moment);
    assert.equal(nextSlot(schedule,time),nextRun(time));
    assert.ok(nextSlot(schedule,time)>time);
  }
});

test("the public freshness summary includes only aggregate times and retry count", () => {
  const window = refreshWindow([["first",1,3,3],["second",1,4,4],["failed",2,5,0],["waiting",6,0,0]]);
  assert.deepEqual(window,{firstDueBase:2,oldest:3,newest:4,retrying:1});
  assert.equal(refreshWindow([]),undefined);
  validateReport({issues:[],runs:[],window});
});

test("recent updates count an episode only once when several providers match", () => {
  const run = {
    checks: [
      {show:"asot",operation:"article-primary",outcome:"accepted",timed:10},
      {show:"asot",operation:"streams",outcome:"pending"},
      {show:"asot",operation:"youtube",episode:"asot-1",outcome:"matched"},
      {show:"asot",operation:"rss",episode:"asot-1",outcome:"matched"},
      {show:"asot",operation:"youtube-replay",outcome:"accepted"},
      {show:"abgt",operation:"youtube-primary",outcome:"rejected"},
      {show:"abgt",operation:"schedule",outcome:"warning"},
    ],
  };
  assert.deepEqual(activity(run), { matches: 1, replays: 1, tracklists: 2 });
});

test("recent updates distinguish missing history from a run with no checks", () => {
  assert.deepEqual(activity({}), { matches: null, replays: null, tracklists: null });
  assert.deepEqual(activity({ checks: [] }), { matches: 0, replays: 0, tracklists: 0 });
});

test("a retry without any successful refresh has no first or last success", () => {
  const window = refreshWindow([["retry", 1, 3, 0], ["waiting", 2, 0, 0]]);
  assert.deepEqual(window, { firstDueBase: 1, oldest: null, newest: null, retrying: 1 });
  validateReport({ issues: [], runs: [], window });
});

test("monitoring links are human-readable, with feed URLs reserved for collection", () => {
  for (const [id,s] of Object.entries(sources)) {
    const published = directories[id];
    assert.match(published.officialLink,/^https:\/\//);
    assert.match(published.detailsLink,/^https:\/\//);
    if (s.feed) {
      assert.match(published.feedLink,/^https:\/\//);
      assert.equal(Object.values(published).includes(s.feed),false);
      assert.doesNotMatch(JSON.stringify(published),/\.xml|\/feed\//);
    }
    validateReport({issues:[],runs:[],series:[published]});
  }
});

test("monitoring accepts archive coverage with a safe show colour", () => {
  const report = { issues: [], runs: [], series: [{ id: "efl", category: "archive", color: "#dc83ee",
    scheduled: 0, waiting: 0, savedTracklists: 0, savedCredits: 0, savedTimes: 0 }] };
  validateReport(report);
  report.series[0].color = "url(example)";
  assert.throws(() => validateReport(report), /Invalid show color/);
});

test("categories distinguish missing data, identity conflicts and actual system failures", () => {
  assert.equal(category({code:"range"}),"Limits");
  assert.equal(category({code:"source",reason:"layout"}),"Sources");
  assert.equal(category({code:"source",reason:"conflict"}),"Matching");
  assert.equal(category({code:"missing-list"}),"Missing");
  assert.equal(category({code:"deployment"}),"System");
});

test("out-of-range times are omitted without exposing source text",async () => {
  const report = new Monitor({},new Date(now));
  const entry = { id:"vonyc-2026-12-27",show:"vonyc",number:1,replays:[{provider:"youtube",target:"abcdefghijk"}] };
  const result = await primary(null,entry,[{
    external:"abcdefghijk",provider:"youtube",playable:true,durationSeconds:180,published:new Date(now-5000).toISOString(),
    notes:"00:00 Artist - First\n03:00 Artist - Second\n04:00 Someone - Third",
  }],null,report);
  assert.deepEqual(result.tracks.map(t => t.ytStartSeconds), [0, null, null]);
  const summary = report.finish("no-change");
  validateReport(summary);
  assert.equal(summary.issues.length, 0);
  assert.doesNotMatch(JSON.stringify(summary),/Artist|Someone|Third/);
});

test("the monitor module is shipped and verified with the unlinked dashboard", () => {
  const read = path => readFileSync(new URL("../"+path,import.meta.url),"utf8");
  const workflow = read(".github/workflows/pages.yml");
  assert.match(workflow,/cp monitoring.html monitoring.js monitor-model.js/);
  assert.match(workflow,/sha256sum .*monitor-model.js/);
  const html = read("monitoring.html");
  assert.doesNotMatch(html,/id="zone"/);
  assert.match(html,/id="run-workflow" href="https:\/\/github.com\/lgprgr\/trance-broadcast-tracker\/actions\/workflows\/update-data.yml"/);
  for (const id of ["summary","runs","findings","reference"]) assert.match(html,new RegExp('id="'+id+'"'));
});
