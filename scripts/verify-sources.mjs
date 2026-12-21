// Opt-in, read-only samples. No database or monitoring writes.
import { sources, settings } from "./config.mjs";
import { youtube, gdjb } from "./providers.mjs";
import { Monitor } from "./monitor.mjs";
import { requests, SourceError } from "./request.mjs";
import { parseFeed, parseNotes, rssTracks, cueListings, cueTracks, articleLinks, articleTracks } from "./parsers.mjs";

const client = requests();
const get = async url => (await client.get(url)).text;
const counts = tracks => [tracks?.length ?? 0, tracks?.filter(t => t.startSeconds != null).length ?? 0];
const reason = error => error instanceof SourceError ? [error.code, error.status] : ["parser"];

async function sample(id, config) {
  const data = { id };
  if (config.feed) {
    try {
      const rss = parseFeed(id, await get(config.feed));
      const seen = new Set();
      data.rss = [];
      for (const item of rss.items.slice(0, 3)) {
        const entry = { number: item.number, published: item.published, duration: item.durationSeconds,
          unique: !seen.has(item.external), notes: [item.description.length, item.content.length] };
        seen.add(item.external);
        if (config.primary === "rss") {
          try { entry.tracks = counts(rssTracks(id, item)); }
          catch (error) { entry.tracks = reason(error); }
        }
        try { entry.play = await client.audio(id, item.audio); }
        catch (error) { entry.play = reason(error); }
        data.rss.push(entry);
      }
    } catch (error) { data.rss = reason(error); }
  }
  if (config.index) {
    try {
      const [number, url] = [...articleLinks(id, await get(config.index))].sort(([a], [b]) => b - a)[0];
      data.article = [number, ...counts(articleTracks({ show: id, number }, await get(url), url))];
    } catch (error) { data.article = reason(error); }
  }
  if (id === "gdjb") {
    const show = { id }, report = new Monitor({}, new Date());
    await gdjb(client, show, report);
    const check = report.run.checks.at(-1);
    data.player = show.player && !report.failed.size || [check.reason, check.status];
  }
  try {
    const entries = cueListings(id, await get("https://cuenation.com/?page=cues&folder=" + config.cue));
    const listing = entries.filter(x => x.date && (x.number || id === "gdjb"))
      .sort((a, b) => b.date.localeCompare(a.date))[0];
    data.cue = [listing.number, listing.date, ...counts(cueTracks(id, await get(listing.url), listing))];
  } catch (error) { data.cue = reason(error); }
  console.log(JSON.stringify(data));
}
const selection = Object.keys(sources).filter(id => process.argv.length === 2 || process.argv.includes(id));
if (process.argv.includes("--youtube")) {
  const now = new Date(), report = new Monitor({}, now);
  const contexts = (selection.length ? selection : Object.keys(sources)).map(id => ({ show: { id }, entries: [] }));
  const result = await youtube(client, contexts, report, now, settings);
  for (const [id, items] of result) {
    const samples = items.slice(0, 3).map(item => {
      const sample = { video: item.external, title: item.title, scheduled: item.scheduled,
        ended: item.actualEnd, upcoming: item.upcoming, playable: item.playable };
      if (sources[id].primary === "youtube") {
        try { sample.tracks = counts(parseNotes(id, item.notes)); }
        catch (error) { sample.tracks = reason(error); }
      }
      return sample;
    });
    console.log(JSON.stringify({ id, samples, listings: items.length, replays: items.filter(x => x.playable).length,
      scheduled: items.filter(x => x.scheduled).length, checks: report.run.checks.filter(c => c.show === id) }));
  }
  if (report.failed.size) process.exitCode = 1;
} else {
  for (const id of selection) await sample(id, sources[id]);
}
