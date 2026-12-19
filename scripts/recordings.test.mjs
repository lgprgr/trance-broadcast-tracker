import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { matchMixcloud, refreshRecordings } from "./recordings.mjs";

function upload(name, slug, account = "ArminvanBuuren") {
  return { name, url: "https://www.mixcloud.com/" + account + "/" + slug + "/", audio_length: 7200 };
}

test("catalog matches reject each invalid upload even when it is the only candidate", () => {
  const name = "A State of Trance Episode 123";
  for (const [number, item] of [
    [123, upload(name, "wrong-owner", "other")],
    [123, upload(name + "4", "longer-number")],
    [123, upload(name + ".5", "fractional")],
    [123, upload(name, "nested/path")],
    [123, { ...upload(name, "clip"), audio_length: 899 }],
    [1206, upload("A State of Trance Episode 1206 Year Mix 2024", "year-mix")],
  ]) {
    const episode = { show: "asot", number };
    assert.equal(matchMixcloud([episode], "asot", [item]), 0, item.url);
    assert.equal(episode.mixcloud, undefined, item.url);
  }
});

test("conflicting uploads stay unlinked and a saved recording survives later matches", () => {
  const episode = { show: "asot", number: 123 };
  const name = "A State of Trance Episode 123";
  const first = upload(name, "a"), other = upload(name, "b");
  assert.equal(matchMixcloud([episode], "asot", [first, other]), 0);
  assert.equal(episode.mixcloud, undefined);
  assert.equal(matchMixcloud([episode], "asot", [first]), 1);
  assert.equal(matchMixcloud([episode], "asot", [other]), 0);
  assert.equal(episode.mixcloud["Full episode"], first.url);
});

test("split shows keep their parts while separate broadcast dates get their own links", () => {
  const rows = [{ show: "asot", number: 2 }, { show: "asot", number: 950 },
    { show: "asot", number: null, title: "ASOT 950 · Part 2" }];
  const items = [2, 950].flatMap(n => [2, 1].map(p =>
    upload("A State Of Trance Episode " + n + " – Part " + p, n + "-" + p)));
  assert.equal(matchMixcloud(rows, "asot", [items[0]]), 0);
  assert.equal(matchMixcloud(rows, "asot", items), 3);
  assert.deepEqual(Object.keys(rows[0].mixcloud), ["Part 1", "Part 2"]);
  assert.equal(rows[1].mixcloud["Full episode"], items[3].url);
  assert.equal(rows[2].mixcloud["Full episode"], items[2].url);
});

test("one unavailable catalog is retried without refetching the completed show", async t => {
  t.mock.method(console, "warn", () => {});
  const rows = [{ show: "asot", number: 1 }, { show: "abgt", number: 699 }];
  const item = upload("Group Therapy 699 with Above & Beyond", "guest-l%C3%B8rean", "aboveandbeyond");
  const requests = [];
  const request = url => {
    requests.push(new URL(url).pathname);
    return url.includes("aboveandbeyond") ? Response.json({ data: [item] }) : new Response(null, { status: 503 });
  };
  assert.equal(await refreshRecordings(rows, request, []), true);
  assert.equal(rows[1].mixcloud["Full episode"], item.url);
  assert.deepEqual(requests.sort(), ["/ArminvanBuuren/cloudcasts/", "/aboveandbeyond/cloudcasts/"]);
  requests.length = 0;
  assert.equal(await refreshRecordings(rows, request, []), false);
  assert.deepEqual(requests, ["/ArminvanBuuren/cloudcasts/"]);
});

test("recordings stay attached to their actual series, episode and part", () => {
  const rows = JSON.parse(readFileSync("data/episodes.json", "utf8"));
  const seen = new Set();
  for (const e of rows) {
    for (const url of Object.values(e.mixcloud ?? {})) {
      const owners = { asot: ["ArminvanBuuren"], abgt: ["aboveandbeyond"], tatw: ["aboveandbeyond"],
        mi: ["rogershah", "rogershahpresentsmagicisland-m"] };
      assert.ok(owners[e.show]?.some(user => url.startsWith("https://www.mixcloud.com/" + user + "/")), url);
      if (e.show === "mi") {
        assert.ok((url.includes("magic-island") || url.includes("music-for-balearic-people")) && url.includes(String(e.number)), url);
      }
      assert.ok(!seen.has(url), url);
      seen.add(url);
    }
    if (e.show !== "tatw" || !e.number) continue;
    const parts = Object.entries(e.archiveAudio);
    assert.equal(parts.length, ({ 26: 2, 301: 6, 350: 5, 400: 5, 450: 5 })[e.number] ?? 1);
    for (const [i, [name, url]] of parts.entries()) {
      const part = parts.length === 1 ? "" : "." + (i + 1);
      assert.equal(name, part ? "Part " + (i + 1) : "Full episode");
      assert.equal(url, "https://cdn.trancearoundtheworld.co.uk/files/tatw-" + String(e.number).padStart(3, "0") + part + ".mp3");
    }
  }
  assert.ok(seen.size >= 2200);
});
