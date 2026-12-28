import { stream, replay as savedReplay } from "../shows.js";
import { setReplay } from "./model.mjs";
import { sources, iso, gdjbPlayer, windows } from "./config.mjs";
import { parseFeed, parseNotes, rssTracks, articleLinks, articleTracks,
  digest } from "./parsers.mjs";
import { SourceError } from "./request.mjs";
import { asotUrl, cleanHtml } from "./credits.mjs";
import { detailLocked, locked, availabilityOnly } from "./review.mjs";
import { checkRange } from "./ranges.mjs";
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
  // Older ASOT uploads used a bracketed channel name, sometimes with an
  // edition inside the parentheses. Screen the remaining title as usual.
  const name = id === "asot" ? snippet.title
    .replace(/\s+(?:\[\s*@(?:astateoftrance|A State of Trance)\s*\]|\(\s*@A State of Trance\s*\))\s*$/i, "")
    .replace(/\(\s*@astateoftrance\s+(?=[^()]+\)\s*$)/i, "(") : snippet.title;
  const title = publicTitle(name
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
  const measured = Number.isSafeInteger(durationSeconds) && durationSeconds > 0;
  if (!upcoming && !measured && !/cancelled|canceled/i.test(title)) return;
  return { provider: "youtube", external: raw.id, title, scheduled, scheduledEnd: validEnd(live.scheduledEndTime),
    actualStart, actualEnd, published: TranceShows.shows[id].podcast ? actualStart ?? published : published,
    upcoming, durationSeconds, notes: snippet.description, reference: "https://www.youtube.com/watch?v=" + raw.id,
    playable: !upcoming && measured && status.uploadStatus === "processed" && Date.parse(published) <= +now &&
      (!scheduled || !!actualEnd) && !contentDetails?.regionRestriction?.allowed?.length &&
      !contentDetails?.regionRestriction?.blocked?.includes("US") };
}

// A missing ID in a complete response is different from a failed request.
// The maintenance pass reads explicit chapter lines without running a search.
export const videoLimit = 50;

// Both the recent and historical jobs can validate availability without a snippet.
export function videoAvailability(raw) {
  if (!raw || raw.status?.privacyStatus === "private" ||
      ["deleted", "rejected"].includes(raw.status?.uploadStatus)) return "unavailable";
  const restriction = raw.contentDetails?.regionRestriction;
  if (raw.status?.uploadStatus !== "processed" || !["public","unlisted"].includes(raw.status?.privacyStatus) ||
      restriction?.allowed?.length || restriction?.blocked?.includes("US")) return "access";
  return "available";
}

export async function readVideos(client, batch, info, observed, maintenance = false, minimal = false) {
  if (!batch.length || batch.length > videoLimit) throw new SourceError("layout");
  const videos = await api(client, "videos", {
    part: minimal ? "status,contentDetails" : "snippet,contentDetails,status,liveStreamingDetails", id: batch.join(","),
    ...(maintenance && { fields: minimal ? "items(id,contentDetails(regionRestriction),status(privacyStatus,uploadStatus))" : "items(id,snippet(channelId,title,description,publishedAt,liveBroadcastContent)," +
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
  const add = (id, video) => {
    if (!/^[\w-]{11}$/.test(video)) return;
    if (!owners.has(video)) owners.set(video, new Set());
    owners.get(video).add(id);
  };
  for (const { show, entries, archive = entries } of shows) {
    const { id } = show, source = sources[id];
    if (!source.channel) continue;
    listings.set(id, []);
    const excluded = new Set();
    for (const entry of archive) {
      if (entry.show !== id) continue;
      // YouTube can still be the publisher of a separately open tracklist.
      const needsList = source.primary === "youtube" && !locked(entry, "tracklist");
      if (!windows(entry, now, config).active || entry.status === "RELEASED" && availabilityOnly(entry) && !needsList) {
        // Discovery must not put a reviewed video back into the metadata batch.
        excluded.add(stream(entry));
        excluded.add(savedReplay(entry)?.target);
        continue;
      }
      add(id, stream(entry));
      add(id, savedReplay(entry)?.target);
    }
    for (const upcoming of source.details === "youtube" ? [true, false] : [false]) {
      await report.check(id, upcoming ? "youtube-upcoming" : "youtube-recent", null, async info => {
        const items = await api(client, "search", { channelId: source.channel, part: "snippet", type: "video",
          order: "date", maxResults: 25, ...(upcoming && { eventType: "upcoming" }) }, info);
        let accepted = 0;
        for (const item of items) {
          if (!item.id?.videoId || item.snippet?.channelId !== source.channel) throw new SourceError("identity");
          if (excluded.has(item.id.videoId) || !classify(id, { title: item.snippet.title, provider: "youtube" })) continue;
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

// An empty schedule still identifies the player. A failed check returns undefined.
export function gdjb(client, report) {
  return report.check("gdjb", "gdjb-player", null, async info => {
    const html = await body(client, gdjbPlayer, info);
    const branded = /global\s+dj\s+broadcast/i.test(html.replace(/<[^>]*>|&nbsp;|&#160;/gi, " ")) ||
      /gdjb-audio/i.test(html) && /markus\s+schulz/i.test(html);
    if (!/gdjb-live-schedule/i.test(html) || !branded) throw new SourceError("layout");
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
  });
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
    if (!info.accepted) throw new SourceError("empty");
    return [...unique.values()].filter(Boolean);
  }) ?? [];
}

export async function replay(client, entry, item, report) {
  const { show } = entry;
  if (!sources[show].replays.includes(item.provider)) return;
  if (item.provider === "rss" && item.durationSeconds > 0)
    checkRange(report, entry, "rss", item.durationSeconds, item.external);
  if (detailLocked(entry, item.provider === "youtube" ? "youtube" : "podcast")) return;
  await report.check(show, item.provider + "-replay", entry, async info => {
    if (item.provider === "youtube") {
      if (!item.playable) return;
      if (savedReplay(entry)?.target === item.external) return true;
      if (savedReplay(entry)) throw new SourceError("conflict");
      for (const track of entry.tracklist ?? []) track.ytStartSeconds = null;
      setReplay(entry, "youtube", item.external);
    } else {
      if (!item.audio) throw new SourceError("media");
      if (entry.guid && entry.guid !== item.external) throw new SourceError("identity");
      if (savedReplay(entry, "podcast")?.target === item.audio) {
        if (item.durationSeconds) savedReplay(entry, "podcast").durationSeconds = item.durationSeconds;
        return true;
      }
      if (savedReplay(entry, "podcast")) throw new SourceError("conflict");
      const { status, retries } = await client.audio(show, item.audio);
      Object.assign(info, { status, retries });
      setReplay(entry, "podcast", item.audio, item.durationSeconds);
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
  if (provider === "article" ? !number : !item || item.upcoming || Date.parse(item.published) > +now) {
    report.event(id, operation, entry, "pending");
    return;
  }
  return report.check(id, operation, entry, async info => {
    let url = item?.reference, tracks;
    if (provider === "article") {
      const prefix = "https://futuresoundofegypt.com/blogs/blog/future-sound-of-egypt-" + number + "-";
      // Only an official episode URL may be fetched. Backfill citations have no priority.
      const saved = entry.tracklistSource?.find(u => id === "asot"
        ? /^https:\/\/www\.astateoftrance\.com\/[\w-]+\/$/.test(u) && new RegExp("(^|[^0-9])" + number + "([^0-9]|$)").test(u)
        : u.startsWith(prefix) && /^https:\/\/[\w./-]+$/.test(u));
      url = links.get(number) ?? saved ?? (id === "asot" ? asotUrl(number) : prefix + "with-aly-fila");
      const html = await body(client, url, info);
      // Keep the publisher's independent article name if a video goes away.
      // Never archive a title from the temporary YouTube display.
      const title = publicTitle(cleanHtml(html.match(/property="og:title" content="([^"]+)/i)?.[1] ??
        html.match(/<title>(.*?)<\/title>/is)?.[1] ?? ""));
      const details = classify(id, { title, provider: "article" });
      if (details?.number === number) {
        if (!detailLocked(entry, "title")) {
          if (report.videoTitles.has(entry)) report.videoTitles.set(entry, title);
          else entry.title = title;
        }
        if (details.special && !detailLocked(entry, "special")) entry.special = true;
      }
      tracks = articleTracks(entry, html, url);
    } else tracks = provider === "rss" ? rssTracks(id, item, info) : parseNotes(id, item.notes);
    if (!tracks) {
      if (entry.tracklist?.length && !locked(entry, "tracklist")) throw new SourceError("empty");
      return;
    }
    const video = matches.find(m => m.provider === "youtube" && m.playable);
    for (const track of tracks) {
      if (!video || video.external !== savedReplay(entry)?.target ||
          track.ytStartSeconds >= video?.durationSeconds) track.ytStartSeconds = null;
    }
    info.accepted = tracks.length;
    info.timed = tracks.filter(t => t.ytStartSeconds != null).length;
    return { url, tracks };
  }, !entry.tracklistSource?.length);
}
