import test from "node:test";
import assert from "node:assert/strict";
import { fsoeEpisode } from "./update-data.mjs";
import { articleLinks } from "./parsers.mjs";

const next = { number: 994, date: "2026-12-23" };
const link = "https://futuresoundofegypt.com/blogs/blog/future-sound-of-egypt-994-with-aly-fila-special";
const article = `<link rel="canonical" href="${link}"><div class="article__content rte">
  <div>1. Intro</div><div>2. A &amp; B – One (Club Mix) [UV] [Wonder of the Week]</div>
  ${Array.from({ length: 10 }, (_, i) => `<div>${i + 3}. X - Track ${i} [FSOE]</div>`).join("")}
  <div>13. Outro</div></div><div class="article__aside">`;

test("FSOE verifies the official slug and keeps featured credits", () => {
  assert.equal(articleLinks("fsoe", '<a href="' + new URL(link).pathname + '">').get(next.number), link);
  const episodes = [fsoeEpisode(next, article, link)];
  assert.equal(episodes[0].tracklist.length, 11);
  assert.deepEqual(episodes[0].tracklist[0], { artist: "A & B", title: "One (Club Mix)", label: "UV", feature: "Wonder of the Week" });
  assert.equal(fsoeEpisode({ ...next, number: 995 }, article, link), null);
  assert.equal(fsoeEpisode(next, article.replace(/<div>.*?<\/div>/g, ""), link), null);
});
