import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { batch, checkReplays, completedCheck, inventory, linkKey, readChecks, replayReport } from "./check-replays.mjs";
import { day, iso, settings, sources, windows } from "./config.mjs";
import { episode, recording, credit } from "./model.mjs";
import { digest } from "./parsers.mjs";
import { requests } from "./request.mjs";

const now = new Date("2026-12-27T12:00:00Z");
const blank = () => ({ checks:{}, retry:{} });
const pause = async () => {};
const mix = n => recording("mixcloud", "https://www.mixcloud.com/ArminvanBuuren/episode-" + n + "/", "Part " + n, 3600);
const video = n => recording("youtube", "vid" + String(n).padStart(8,"0"));
const old = (...replays) => ({ ...episode("asot","asot-2001-06-01","2001-06-01"), status:"RELEASED", replays });
const run = (episodes, fetchImpl, previous = blank(), options = {}) =>
  checkReplays({ episodes, fetchImpl, client: requests(fetchImpl, "fixture", pause), previous, cutoff:now, now, pause, ...options });

test("one cutoff covers recent releases, old links, and ended shows with no schedule", () => {
  for (const collectionDays of [7,30,60]) {
    const config = { ...settings, collectionDays };
    const r = old(mix(1));
    r.actualEnd = iso(+now - day * collectionDays);
    assert.equal(windows(r, now, config).active, false);
    const newer = { ...old(mix(2)), actualEnd: iso(Date.parse(r.actualEnd) + 1) };
    assert.equal(windows(newer, now, config).open, true);
    const closed = { ...old(mix(3)), show:"mi", date:now.toISOString().slice(0,10) };
    const rejected = { ...old(mix(4)), status:"CANCELLED" };
    const stream = { ...old(), streams:[video(5)], tracklistSource:[mix(6).target] };
    const jobs = inventory([r,newer,closed,rejected,stream,r], now, config);
    assert.deepEqual(jobs.map(j => j.item), [mix(1),mix(3)]);
  }
});

test("parts fail independently, transient errors retain the previous result and recovery reactivates", async () => {
  const rows = [old(mix(1),mix(2))], initial = structuredClone(rows);
  const ok = url => Response.json({ key:new URL(url).pathname, audio_length:3000 });
  const { data } = await run(rows, url => url.endsWith("1/") ? new Response(null,{status:404}) : ok(url));
  const key = linkKey(mix(1));
  assert.deepEqual(data.checks[key], { state:"unavailable", checkedAt:iso(now) });
  assert.equal(data.checks[linkKey(mix(2))].state, "available");
  const retry = await run(rows, () => { throw new DOMException("", "TimeoutError"); }, data, { now:new Date(+now+day) });
  assert.equal(retry.data.retry[key],"timeout");
  const report = replayReport(rows, retry.data, +now+day);
  assert.deepEqual(report.unavailable, [mix(1).target]);
  assert.equal(report.providers.find(p => p.provider === "mixcloud").retrying, 2);
  const recovered = await run(rows, ok, retry.data, { now:new Date(+now+2*day) });
  assert.deepEqual(replayReport(rows, recovered.data, +now+2*day).issues, []);
  assert.deepEqual(recovered.data.retry, {});
  assert.deepEqual(rows,initial);
  assert.deepEqual((await run([], ok, recovered.data)).data.checks,{});
});

test("invalid pages, throttles and access errors do not deactivate a link", async () => {
  const rows = [old(mix(1),mix(2))];
  for (const status of [403,429,500,200]) {
    const { data } = await run(rows, () => new Response("invalid", {status}));
    assert.equal(Object.keys(data.checks).length, [403,429].includes(status) ? 1 : 2);
    assert.ok(Object.values(data.checks).every(r=>r.state === null));
    assert.deepEqual(replayReport(rows, data, +now).unavailable, []);
  }
  const { data } = await run(rows, () => Response.json({key:"/another-upload/",audio_length:7200}));
  assert.equal(data.checks[linkKey(mix(1))].state, "mismatch");
});

test("provider checks use the public player, canonical podcast page and audio headers only", async () => {
  const audio = recording("archiveAudio","https://cdn.trancearoundtheworld.co.uk/files/tatw-100.mp3");
  const sc = recording("soundcloud","https://soundcloud.com/alyandfila/fsoe-123");
  const page = recording("podcastPage","https://gdjb.podbean.com/e/rehab2025/");
  const podcast = recording("podcast","https://" + sources.gdjb.media + "/sample.mp3");
  const seen = [];
  const rows = [{ ...old(audio,sc,page,podcast), show:"gdjb" }];
  const { data } = await run(rows, (url,{method}) => {
    seen.push([url, method]);
    if (url === page.target) return new Response('<link rel="canonical" href="' + url + '"><meta name="twitter:player">');
    if (url.includes("oembed")) return Response.json({provider_name:"SoundCloud",type:"rich",
      html:'<iframe width="100%" src="https://w.soundcloud.com/player/?url=https%3A%2F%2Fapi.soundcloud.com%2Ftracks%2F123&amp;auto_play=false"></iframe>'});
    return new Response(null,{headers:{"Content-Type":"audio/mpeg"}});
  });
  assert.equal(seen.filter(([,method]) => method === "HEAD").length, 2);
  assert.ok(seen.some(([url]) => url.includes(encodeURIComponent(sc.target))));
  for (const r of rows[0].replays) assert.equal(data.checks[linkKey(r)].state,"available");
  const invalid = await run([old(sc)], () => Response.json({provider_name:"SoundCloud",type:"rich",
    html:'<iframe src="https://w.soundcloud.com/player/?url=https://api.soundcloud.com/playlists/123"></iframe>'}));
  assert.equal(invalid.data.retry[linkKey(sc)], "response");
  const mismatch = await run([old(page)], () => new Response('<link rel="canonical" href="https://gdjb.podbean.com/e/wrong/"><meta name="twitter:player">'));
  assert.equal(mismatch.data.checks[linkKey(page)].state,"mismatch");
});

test("only confirmed YouTube metadata allows a status-only request, with no archive edits", async () => {
  const entries = Array.from({length:4}, (_,i) => ({ ...old(video(i+1)), number:i+1, tracklist:[credit({ artist:"A",title:"Song" })] }));
  entries[0].verified = { title:"2026-12-21", youtube:"2026-12-21" };
  entries[1].verified = { title:null };
  entries[2].resolutions = [{fields:["title","youtube"]}];
  const original = structuredClone(entries);
  const calls = [];
  const fetchImpl = url => {
    const u = new URL(url), ids = u.searchParams.get("id").split(",");
    const minimal = !u.searchParams.get("fields").includes("snippet");
    calls.push({ids,minimal});
    return Response.json({items:ids.map(id => ({id,status:{privacyStatus:"public",uploadStatus:"processed"},
      ...(!minimal && {snippet:{channelId:sources.asot.channel,description:"00:01 A - Song\n01:00 B - Second",
        title:"ASOT " + Number(id.slice(3)),publishedAt:"2001-06-01T10:00:00Z"},contentDetails:{duration:"PT2H"}}) }))});
  };
  const {data,display} = await run(entries,fetchImpl,blank(),{
    display:[{id:video(1).target, title:"Old", expires:+now+day}]
  });
  assert.deepEqual(calls.find(c => c.minimal).ids,[video(1).target]);
  assert.equal(calls.find(c => !c.minimal).ids.length,3);
  assert.deepEqual(data.retry,{});
  assert.equal(display.some(d => d.id === video(1).target),false);
  const partial = display.find(d => d.id === video(2).target);
  assert.equal(partial.title,undefined);
  assert.equal(partial.durationSeconds,7200);
  const full = display.find(d => d.id === video(4).target);
  assert.equal(full.expires, +now + settings.refreshExpiryDays * day);
  assert.deepEqual(full.chapters,[[digest(JSON.stringify([0,"A","Song"])),1]]);
  assert.doesNotMatch(JSON.stringify(data), /Song|ASOT|vid0/);
  assert.deepEqual(entries,original);
  const issue = {code:"video-refresh",ref:digest(video(1).target),last:iso(+now-day)};
  assert.ok(completedCheck(issue, entries[0], data));
  assert.ok(!completedCheck(issue, entries[1], data));
  const bad = await run(entries, () => Response.json({}), data, {display,now:new Date(full.expires)});
  assert.equal(bad.display.length,0);
  assert.deepEqual(replayReport(entries,bad.data, full.expires).unavailable,[]);
  assert.ok(!completedCheck({ ...issue, last:iso(now) },entries[0],bad.data));
  const missing = await run(entries, () => Response.json({items:[]}), data);
  assert.equal(replayReport(entries,missing.data,+now).unavailable.length,4);
});

test("oldest checks rotate, even with many persistent failures and a small budget", () => {
  const jobs = inventory([old(...Array.from({length:30},(_,i)=>mix(i)))],now);
  const data = blank();
  for (const [i,{key}] of jobs.entries()) data.checks[key] = { checkedAt:iso(+now-day),state:i<23?"unavailable":"available" };
  for (let i=0;i<10;i++) {
    const selected = batch(jobs,data,5);
    assert.equal(selected.length,5);
    for (const {key} of selected) data.checks[key].checkedAt=iso(+now+i);
  }
  assert.ok(Object.values(data.checks).every(row => Date.parse(row.checkedAt)>=+now));
  assert.equal(batch(jobs,data,1).length,1);
  assert.equal(batch(jobs,data,100).length,30);
});

test("an invalid or unrecognized checkpoint cannot be published", t => {
  const dir=mkdtempSync(join(tmpdir(),"tbt-replay-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  assert.deepEqual(readChecks(dir),blank());
  const save = data => writeFileSync(join(dir,"replay_checks.json"),JSON.stringify(data));
  save({...blank(),payload:"unsafe"});
  assert.throws(()=>readChecks(dir));
  save({checks:{bad:{state:"available",checkedAt:iso(now)}},retry:{}});
  assert.throws(()=>readChecks(dir));
  save({checks:{},retry:{bad:"timeout"}});
  assert.throws(()=>readChecks(dir));
});

test("the historical YouTube budget covers the launch inventory within the refresh target", async () => {
  const entries = Array.from({length:1632}, (_,i) => ({...old(video(i)), verified:{episode:null}}));
  const seen = new Set(), sizes = [];
  const fetchImpl = url => {
    const ids = new URL(url).searchParams.get("id").split(",");
    sizes.push(ids.length);
    for (const id of ids) seen.add(id);
    return Response.json({items:ids.map(id => ({id,status:{privacyStatus:"public",uploadStatus:"processed"}}))});
  };
  let previous=blank();
  for (let n=0; n<settings.refreshDays * settings.utcHours.length && seen.size < entries.length; n++) {
    previous = (await run(entries,fetchImpl,previous,{now:new Date(+now+n*day/settings.utcHours.length)})).data;
  }
  assert.equal(seen.size, entries.length);
  assert.ok(sizes.every(size=>size>0 && size<=50));
  assert.deepEqual(previous.retry,{});
});

test("title approval retires only the corresponding stale title finding", () => {
  const entry = old(video(1));
  const issue = {code:"video-refresh", reason:"title", ref:digest(video(1).target)};
  assert.ok(!completedCheck(issue, entry, blank()));
  entry.verified = { episode:null };
  assert.ok(completedCheck(issue, entry, blank()));
  assert.ok(!completedCheck({...issue, ref:digest(video(2).target)}, entry, blank()));
  for (const reason of ["visibility","identity","missing","unavailable"])
    assert.ok(!completedCheck({...issue, reason}, entry, blank()));
});
