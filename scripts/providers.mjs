import { sources, iso, gdjbPlayer, windows } from "./config.mjs";
import { parseFeed, parseNotes, rssTracks, cueListings, cueTracks, articleLinks, articleTracks,
  digest } from "./parsers.mjs";
import { SourceError } from "./request.mjs";
import { asotUrl } from "./update-data.mjs";
import { classify } from "./occurrences.mjs";
import { publicTitle } from "./monitor.mjs";

async function body(client, url, info) {
  const { text, status, retries } = await client.get(url);
  Object.assign(info, { status, retries });
  return text;
}
function timestamp(value) {
  return /^\d{4}-\d\d-\d\dT.*(?:Z|[+-]\d\d:\d\d)$/.test(value) &&
    Number.isFinite(Date.parse(value)) ? iso(Date.parse(value)) : undefined;
}
async function api(client, path, params, info) {
  const url = "https://youtube.googleapis.com/youtube/v3/" + path + "?" + new URLSearchParams(params);
  const result = JSON.parse(await body(client, url, info));
  if (!Array.isArray(result.items)) throw new SourceError("layout");
  info.examined = result.items.length;
  return result.items;
}

export function videoItem(id, raw, now) {
  const { snippet, status, contentDetails, liveStreamingDetails: live = {} } = raw;
  if (snippet?.channelId !== sources[id].channel || status?.privacyStatus !== "public" ||
      !/^[\w-]{11}$/.test(raw.id) || typeof snippet.title !== "string") return;
  // Official uploads often end in a channel mention. Remove standalone
  // handles and punctuation before screening. Keep email and URL checks.
  const title = publicTitle(snippet.title
    .replace(/(^|\s)\(\s*@[\p{L}\d_.*-]{1,30}\s*\)/gu, "$1")
    .replace(/(^|\s)@[\p{L}\d_.*-]{0,30}(?=\s|$)/gu, "$1")
    .replace(/\?(?=[!\s)\]]|$)/g, ""));
  const length = contentDetails?.duration?.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  const durationSeconds = length && (+length[1] || 0) * 3600 + (+length[2] || 0) * 60 + (+length[3] || 0);
  const scheduled = timestamp(live.scheduledStartTime);
  const actualStart = timestamp(live.actualStartTime);
  const start = Date.parse(actualStart ?? scheduled);
  const validEnd = value => {
    const end = Date.parse(value);
    return end > start && end <= start + 86400000 ? timestamp(value) : undefined;
  };
  const actualEnd = validEnd(live.actualEndTime);
  const upcoming = ["live", "upcoming"].includes(snippet.liveBroadcastContent) ||
    !actualEnd && (!!actualStart || Date.parse(scheduled) > +now);
  const published = timestamp(snippet.publishedAt);
  const full = durationSeconds >= (["asot", "abgt", "fsoe", "vonyc"].includes(id) ? 5400 : 2400);
  if (!upcoming && !full && !/cancelled|canceled/i.test(title)) return;
  return { provider: "youtube", external: raw.id, title, scheduled, scheduledEnd: validEnd(live.scheduledEndTime),
    actualStart, actualEnd, published: TranceShows.shows[id].podcast ? actualStart ?? published : published,
    upcoming, durationSeconds, notes: snippet.description, reference: "https://www.youtube.com/watch?v=" + raw.id,
    playable: !upcoming && full && status.uploadStatus === "processed" && Date.parse(published) <= +now &&
      (!scheduled || !!actualEnd) && !contentDetails?.regionRestriction?.allowed?.length &&
      !contentDetails?.regionRestriction?.blocked?.includes("US") };
}

// A missing ID in a complete response is different from a failed request.
// The maintenance pass needs no descriptions and never runs a search.
export const videoLimit = 50;
export async function readVideos(client, batch, info, observed, maintenance = false) {
  if (!batch.length || batch.length > videoLimit) throw new SourceError("layout");
  const videos = await api(client, "videos", {
    part: "snippet,contentDetails,status,liveStreamingDetails", id: batch.join(","),
    ...(maintenance && { fields: "items(id,snippet(channelId,title,publishedAt,liveBroadcastContent)," +
      "contentDetails(duration,regionRestriction),status(privacyStatus,uploadStatus),liveStreamingDetails)" }),
  }, info);
  const found = new Map();
  for (const raw of videos) {
    if (!batch.includes(raw?.id) || found.has(raw.id)) throw new SourceError("identity");
    found.set(raw.id, raw);
  }
  for (const id of batch) observed.set(id, found.get(id) ?? null);
  return videos;
}

// One recent listing per channel plus a separate upcoming search for live
// shows. Only confirmed owners are accepted from batched videos.list.
export async function youtube(client, shows, report, now, config, observed = new Map()) {
  const owners = new Map();
  const listings = new Map();
  const recent = new Set();
  const add = (id, video) => {
    if (!/^[\w-]{11}$/.test(video)) return;
    if (!owners.has(video)) owners.set(video, new Set());
    owners.get(video).add(id);
  };
  for (const { show, entries } of shows) {
    const { id } = show, source = sources[id];
    if (!source.channel) continue;
    listings.set(id, []);
    const expired = new Set();
    for (const entry of entries) {
      const w = windows(entry, now, config);
      if (entry.status === "CANCELLED" || w.due && !w.replay && !(w.primary && source.primary === "youtube")) {
        expired.add(entry.videoId);
        expired.add(entry.broadcast?.videoId);
        continue;
      }
      add(id, entry.videoId);
      add(id, entry.broadcast?.videoId);
    }
    for (const upcoming of source.details ? [true, false] : [false]) {
      await report.check(id, upcoming ? "youtube-upcoming" : "youtube-recent", null, async info => {
        const items = await api(client, "search", { channelId: source.channel, part: "snippet", type: "video",
          order: "date", maxResults: 25, ...(upcoming && { eventType: "upcoming" }) }, info);
        let accepted = 0;
        for (const item of items) {
          if (!item.id?.videoId || item.snippet?.channelId !== source.channel) throw new SourceError("identity");
          if (expired.has(item.id.videoId) || !classify(id, { title: item.snippet.title, provider: "youtube" })) continue;
          if (!upcoming) recent.add(item.id.videoId);
          add(id, item.id.videoId);
          accepted++;
        }
        Object.assign(info, { accepted, skipped: items.length - accepted });
        return accepted || null;
      });
    }
  }
  const ids = [...owners.keys()].sort();
  for (let i = 0; i < ids.length; i += videoLimit) {
    const batch = ids.slice(i, i + videoLimit), participants = new Set(batch.flatMap(video => [...owners.get(video)]));
    for (const video of batch) observed.set(video, undefined);
    for (const id of participants) {
      await report.check(id, "youtube-metadata", null, async info => {
        const videos = await readVideos(client, batch, info, observed);
        let accepted = 0;
        for (const raw of videos) {
          if (!batch.includes(raw.id) || !owners.get(raw.id).has(id)) continue;
          if (raw.snippet?.channelId !== sources[id].channel) throw new SourceError("identity");
          const item = videoItem(id, raw, now);
          if (!item) continue;
          item.recent = recent.has(raw.id);
          listings.get(id).push(item);
          accepted++;
        }
        info.accepted = accepted;
        info.skipped = videos.length - accepted;
        return accepted || null;
      });
    }
  }
  return listings;
}

// Compare the numbered listings themselves. A published episode still counts
// if its notes are missing or held for review. Never infer a number from a slot.
export function compareListings(id, entries, primary, secondary, report) {
  if (TranceShows.shows[id].dateBased) return;
  const provider = sources[id].primary;
  const excluded = new Set(entries.filter(e => e.extra || e.status === "CANCELLED" ||
    TranceSchedule.reference(e) > +report.now).map(e => e.number));
  function latest(list) {
    let highest = 0;
    for (const item of list ?? []) {
      if (item.upcoming || item.published && Date.parse(item.published) > +report.now ||
          item.date && Date.parse(item.date) > +report.now) continue;
      if (item.provider === "youtube" && (!item.recent || !item.published || item.scheduled && !item.actualEnd)) continue;
      const info = item.title ? classify(id, item) : item;
      if (info?.number > highest && !info.cancelled && !info.extra && !excluded.has(info.number)) highest = info.number;
    }
    return highest;
  }
  // A failed batch or search can leave only older, already known videos.
  const incomplete = provider === "youtube" && report.run.checks.some(c => c.show === id &&
    ["youtube-recent", "youtube-metadata"].includes(c.operation) && ["rejected", "skipped"].includes(c.outcome));
  const primaryNumber = incomplete ? 0 : latest(primary);
  const secondaryNumber = latest(secondary);
  const operation = "episode-numbers";
  if (!primaryNumber || !secondaryNumber) {
    report.event(id, operation, null, "skipped", { reason: "no-comparable-listings" });
    return;
  }
  const difference = Math.abs(primaryNumber - secondaryNumber);
  const limit = report.config.episodeGapWarning;
  const evidence = { provider, primaryNumber, secondaryNumber, difference, limit };
  report.event(id, operation, null, difference >= limit ? "warning" : "accepted", evidence);
  if (difference >= limit) {
    report.issue("source-gap", id, operation, null, { ...evidence, behind: primaryNumber > secondaryNumber ? "SEC" : "PRI" });
  } else report.resolve("source-gap/" + id + "/" + operation);
}

export async function gdjb(client, show, report) {
  return await report.check("gdjb", "gdjb-player", null, async info => {
    const html = await body(client, gdjbPlayer, info);
    const branded = /global\s+dj\s+broadcast/i.test(html.replace(/<[^>]*>|&nbsp;|&#160;/gi, " ")) ||
      /gdjb-audio/i.test(html) && /markus\s+schulz/i.test(html);
    if (!/gdjb-live-schedule/i.test(html) || !branded) throw new SourceError("layout");
    show.player = true;
    const items = [];
    for (const [, json] of html.matchAll(/<script[^>]+type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)) {
      const data = JSON.parse(json);
      for (const event of [].concat(data["@graph"] ?? data)) {
        if (!["Event", "BroadcastEvent"].includes(event["@type"]) || !timestamp(event.startDate) ||
            !sources.gdjb.alias.test(event.name) || /every thursday|weekly schedule/i.test(event.name)) continue;
        items.push({ title: publicTitle(event.name), scheduled: timestamp(event.startDate),
          scheduledEnd: timestamp(event.endDate), external: digest(event.name + event.startDate),
          provider: "gdjb" });
      }
    }
    info.accepted = items.length;
    return items;
  }) ?? [];
}

export async function podcast(client, id, report) {
  return await report.check(id, "rss-feed", null, async info => {
    const { items, rejected } = parseFeed(id, await body(client, sources[id].feed, info));
    Object.assign(info, { examined: items.length + rejected, rejected });
    const unique = new Map();
    for (const item of items) {
      item.title = publicTitle(item.title);
      const previous = unique.get(item.external);
      if (previous && (item.title !== previous.title || item.audio !== previous.audio ||
          item.published !== previous.published || ![item.notes, previous.notes].some(s =>
            s.startsWith(item.notes) && s.startsWith(previous.notes)))) {
        report.ambiguous(id, item, []);
        unique.set(item.external, null);
      } else if (previous !== null && (!previous || item.notes.length > previous.notes.length)) {
        unique.set(item.external, item);
      }
    }
    info.accepted = [...unique.values()].filter(Boolean).length;
    return [...unique.values()].filter(Boolean);
  }) ?? [];
}

export async function replay(client, entry, item, report) {
  const { show } = entry;
  if (entry.manual || !sources[show].replays.includes(item.provider)) return;
  await report.check(show, item.provider + "-replay", entry, async info => {
    if (item.provider === "youtube") {
      if (!item.playable) return;
      if (entry.broadcast?.videoId === item.external) return true;
      entry.broadcast = { videoId: item.external };
    } else {
      if (!item.audio) throw new SourceError("media");
      if (entry.podcast?.url === item.audio) return true;
      if (entry.podcast?.guid && entry.podcast.guid !== item.external) throw new SourceError("identity");
      const { status, retries } = await client.audio(show, item.audio);
      Object.assign(info, { status, retries });
      entry.podcast = { url: item.audio, guid: item.external, durationSeconds: item.durationSeconds };
    }
    return true;
  });
}

export async function articles(client, id, report) {
  return await report.check(id, "article-index", null, async info => {
    const links = articleLinks(id, await body(client, sources[id].index, info));
    info.examined = links.size;
    return links;
  }) ?? new Map();
}

export async function primary(client, entry, matches, links, report, now = report.now) {
  const { show: id, number } = entry;
  const provider = sources[id].primary;
  const item = matches.find(m => m.provider === provider);
  const operation = provider + "-primary";
  if (provider === "article" ? !number : !item || item.provider === "rss" && Date.parse(item.published) > +now) {
    report.event(id, operation, entry, "pending");
    return;
  }
  return report.check(id, operation, entry, async info => {
    let url = item?.reference, tracks;
    if (provider === "article") {
      const prefix = "https://futuresoundofegypt.com/blogs/blog/future-sound-of-egypt-" + number + "-";
      const saved = entry.sources?.find(u => id === "asot" ?
        /^https:\/\/www\.astateoftrance\.com\/[\w/-]+$/.test(u) : u.startsWith(prefix) && /^[\w-]+$/.test(u.slice(prefix.length)));
      url = saved ?? links.get(number) ?? (id === "asot" ? asotUrl(number) : prefix + "with-aly-fila");
      tracks = articleTracks(entry, await body(client, url, info), url);
    } else tracks = provider === "rss" ? rssTracks(id, item) : parseNotes(id, item.notes);
    if (!tracks) return;
    info.accepted = tracks.length;
    info.timed = tracks.filter(t => t.startSeconds != null).length;
    return { url, tracks };
  }, true);
}

export async function cues(client, id, report) {
  const url = "https://cuenation.com/?page=cues&folder=" + sources[id].cue;
  return report.check(id, "cue-index", null, async info => {
    const list = cueListings(id, await body(client, url, info));
    info.examined = list.length;
    return list;
  });
}

export async function secondary(client, entry, list, report) {
  const { show, number, date } = entry;
  if (!list) return;
  if (!number && ["prismatic", "perfecto"].includes(show)) {
    // Some cue dates differ from the publisher date by an entire week.
    report.event(show, "cue-secondary", entry, "pending", { reason: "number-required" });
    return;
  }
  const candidates = list.filter(c => number ? c.number === number :
    c.date === date && (show === "gdjb" || !entry.special && c.number ||
      entry.special && entry.title && TranceStats.normalize(c.title).includes(TranceStats.normalize(entry.title))));
  const saved = entry.trackSources?.SEC?.url;
  const edition = entry.manualEdition;
  const choice = edition ? candidates.find(c => digest(c.url) === edition.ref) :
    candidates.find(c => c.url === saved) ?? (candidates.length === 1 ? candidates[0] : null);
  const listings = candidates.slice(0, 6).map(c => ({ title: publicTitle(c.title), ref: digest(c.url) }));
  const changed = edition && (!choice || edition.evidence !== editionEvidence(candidates.length, listings));
  if (changed || !choice && candidates.length) {
    report.issue("ambiguous", show, "cue-secondary", entry, {
      countCandidates: candidates.length, listings, ...(edition && { reason: choice ? "changed" : "unavailable" }),
    });
  }
  if (!choice) {
    report.event(show, "cue-secondary", entry, candidates.length ? "ambiguous" : "pending", { examined: candidates.length });
    return;
  }
  if (!changed) report.resolve("ambiguous/" + show + "/cue-secondary/" + (entry.id ?? show + "-" + (number ?? date)));
  return report.check(show, "cue-secondary", entry, async info => {
    const tracks = cueTracks(show, await body(client, choice.url, info), choice);
    info.accepted = tracks.length;
    info.timed = tracks.filter(t => t.startSeconds != null).length;
    return { url: choice.url, tracks, number: choice.number };
  }, true);
}

export function editionEvidence(count, listings) {
  return digest(JSON.stringify([count, listings.map(l => [l.ref, l.title]).sort()]));
}
