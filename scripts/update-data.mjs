import { pathToFileURL } from "node:url";
import { refreshRecordings } from "./recordings.mjs";
import { collectGdjb } from "./gdjb.mjs";
import { mergeCredits } from "./credits.mjs";
import { updateSnapshot } from "./snapshot-files.mjs";
import { validVideoId } from "./snapshot.mjs";
import "../schedule.js";
import "../stats.js";
import { isDeepStrictEqual } from "node:util";
import { appendFile } from "node:fs/promises";
const ABGT_CHANNEL = "UCVE-ybBDg3UHSUylEVdPAsw";
const ABGT_FEED = "https://www.youtube.com/feeds/videos.xml?channel_id=" + ABGT_CHANNEL;
const DISCOVERY_WINDOW = 15 * 86400000;
const recent = (entry, now) => {
  const age = +now - Date.parse(entry.date);
  return age >= 0 && age <= 14 * 86400000;
};
const ASOT_FEATURES = [
  "Progressive Pick", "Tune of the Week", "Trending Track",
  "Future Favorite", "Service for Dreamers", "Exclusive Premiere",
];
const ABGT_FEATURES = ["First Play", "Record of the Week", "Push the Button", "Flashback"];

// Show features belong to a particular play, never to the song identity.
function readFeature(line, features) {
  const guest = features === ABGT_FEATURES && line.match(/^GUEST MIX:\s*([^:]+):\s*/i);
  if (guest) return { text: line.slice(guest[0].length), guest: guest[1].trim() };
  const feature = features.find(name => line.toLowerCase().startsWith(name.toLowerCase() + ":"));
  return feature ? { text: line.slice(feature.length + 1).trim(), feature } : { text: line };
}

function decodeHtml(value) {
  const entities = {
    amp: "&",
    quot: '"',
    apos: "'",
    nbsp: " ",
    ndash: "–",
    mdash: "—",
    rsquo: "’",
    lsquo: "‘",
    rdquo: "”",
    ldquo: "“",
  };
  return value.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (_, entity) => {
    if (entity[0] === "#") {
      const hex = entity[1]?.toLowerCase() === "x";
      const number = Number.parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10);
      return Number.isNaN(number) ? _ : String.fromCodePoint(number);
    }
    return entities[entity.toLowerCase()] ?? _;
  });
}

function cleanHtml(value) {
  return decodeHtml(
    value
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<br\s*\/?>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim(),
  );
}

export function parseTracklist(html, number) {
  // The old site used bold artist credits with no separator before the song.
  const legacy = number >= 1 && number <= 946;
  if (legacy) {
    html = html.replace(/<br\s*\/?\s*>/gi, "</p><p>")
      .replace(/<\/(?:strong|b)>\s*(?:&nbsp;\s*)*(?=[^<\s])/gi, "</strong> – ")
      .replace(/ – (?:&#8211;|&#8212;|–|—|-)\s*/g, " – ");
  }
  // Early playlists sometimes put the feature before the number and
  // leave no space before the artist/title separator.
  function articleLine(value) {
    const text = cleanHtml(value).trim();
    if (!Number.isInteger(number) || number < 1 || number >= 438) return text;
    return text.replace(/^(Tune of the Week|Future Favorite|Classic):?\s+(\d+\.)\s*/i, "$2 $1: ")
      .replace(/^(\d+\.\s+.*?)\s*[-–—]\s+/, "$1 – ");
  }
  // Prefer the article's WordPress lists over menus and surrounding page text.
  const main = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1] ?? html;
  const content = main.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i)?.[1] ?? main;
  const body = content.replace(/<(nav|footer|aside|script|style|header)\b[^>]*>[\s\S]*?<\/\1>/gi, "");
  const lists = [...body.matchAll(/<(ol|ul)\b([^>]*)>([\s\S]*?)<\/\1>/gi)];
  const ordered = lists.filter(m => /^ol$/i.test(m[1]));
  if (!legacy && (body.match(/<ol\b/gi) ?? []).length !== ordered.length) return [];
  const blocks = lists.filter(m => /\bwp-block-list\b/i.test(m[2]));
  const selected = blocks.length ? blocks : ordered;
  const last = selected.at(-1);
  if (!legacy && last) {
    // A trailing section in a different format needs review before import.
    const rest = body.slice(last.index + last[0].length);
    if (/<(?:p|h[1-6])\b[^>]*>\s*(?:hour\s*\d+|guest mix|\d+\.\s)/i.test(rest)) return [];
  }
  const sections = selected.length ? selected.map(m => m[3]) : [body.replace(/<ul\b[^>]*>[\s\S]*?<\/ul>/gi, "")];
  const tracks = [], seen = new Set();
  for (const section of sections) {
    const start = tracks.length;
    let expected = 1, heading = false;
    for (const [, tag, raw] of section.matchAll(/<(li|p)\b[^>]*>([\s\S]*?)<\/\1>/gi)) {
      const item = articleLine(raw);
      if (!item) continue;
      if (/^(?:hour\s*\d+|guest mix)\b/i.test(item)) {
        heading = true;
        continue;
      }
      const position = item.match(/^(\d+)\.\s+/);
      if (!position && !/^li$/i.test(tag)) continue;
      if (position && !legacy) {
        const index = Number(position[1]);
        if (index !== expected && !(heading && index === 1)) return [];
        expected = index + 1;
      }
      heading = false;
      let { text, ...feature } = readFeature(item.replace(/^\d+\.\s*/, ""), ASOT_FEATURES);
      if (number < 438 && /^(?:ASOT Radio )?Classic: /i.test(text)) {
        feature = { feature: "ASOT Radio Classic" };
        text = text.replace(/^(?:ASOT Radio )?Classic: /i, "");
      }
      const label = text.match(/\[([^\]]+)\]\s*$/)?.[1]?.trim() ?? "";
      const pair = splitCredit(text.replace(/\s*\[[^\]]+\]\s*$/, "").trim());
      if (!pair) return [];
      tracks.push({ ...pair, label, ...feature });
    }
    if (heading) return [];
    const part = tracks.slice(start);
    if (part.length > 1) {
      const key = JSON.stringify(part);
      if (seen.has(key)) return [];
      seen.add(key);
    }
  }
  return tracks;
}

function splitCredit(text) {
  if (/^ID(?:\s*[-–—]\s*ID)?$/i.test(text)) return { artist: "ID", title: "ID" };
  const pair = text.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  return pair && { artist: pair[1].trim(), title: pair[2].trim() };
}

export function parseABGTTracklist(description) {
  const heading = /\btrack\s*list\s*:/i.exec(description);
  const source = heading ? description.slice(heading.index + heading[0].length) : description;
  const tracks = [];
  let previous = -1;
  for (const raw of source.split(/\r?\n/)) {
    const line = raw.trim();
    const match = line.match(/^\(?(?:(\d{1,2}):)?(\d{1,2}):([0-5]\d)\)?\s+(.+)$/);
    if (!match) {
      // A second, untimed list would otherwise silently drop the guest set.
      if (/^(?:guest mix\b|\d+[.)]\s+|\(?\d{1,2}:)/i.test(line)) return [];
      continue;
    }
    const seconds = Number(match[1] ?? 0) * 3600 + Number(match[2]) * 60 + Number(match[3]);
    // A pasted second chapter list resets the clock. Genuine repeats have new times.
    if ((match[1] && Number(match[2]) >= 60) || seconds <= previous) return [];
    previous = seconds;
    if (/^(?:Intro|Outro)(?:\s|$)/i.test(match[4])) continue;
    const { text, ...feature } = readFeature(match[4], ABGT_FEATURES);
    // An unlabeled remix can end in parentheses too.
    const suffix = TranceStats.baseTitle(text) === text && text.match(/\(([^()]*)\)\s*$/);
    const label = suffix ? suffix[1].trim() : "";
    const pair = splitCredit(label ? text.slice(0, suffix.index).trim() : text);
    if (!pair) return [];
    tracks.push({ ...pair, label, ...feature });
  }
  return tracks;
}

function normalizeMatchText(value) {
  return String(value)
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export function aggregateStats(episodes, updatedAt) {
  const byYear = {};
  const tracksByKey = new Map();

  for (const episode of episodes) {
    const year = episode.date.slice(0, 4);
    byYear[year] ??= { totalEpisodes: 0, totalTrackplays: 0, tracks: [] };
    const yearData = byYear[year];
    yearData.totalEpisodes += 1;

    for (const [index, track] of episode.tracklist.entries()) {
      // Keep the original index for ID histories and timestamped chapters.
      if (TranceStats.isAsotTheme(track)) continue;
      yearData.totalTrackplays += 1;
      const occurrence = TranceStats.isIdTrack(track)
        ? { show: episode.show, date: episode.date, number: episode.number, position: index + 1 }
        : null;
      const key = occurrence ? null : year + "|" + TranceStats.trackKey(track);
      let entry = tracksByKey.get(key);
      if (!entry) {
        entry = {
          artist: track.artist,
          title: track.title,
          plays: 0,
          shows: [],
          perShow: {},
        };
        if (occurrence) entry.occurrence = occurrence;
        else tracksByKey.set(key, entry);
        yearData.tracks.push(entry);
      }
      entry.plays += 1;
      if (!entry.shows.includes(episode.show)) entry.shows.push(episode.show);
      entry.perShow[episode.show] = (entry.perShow[episode.show] ?? 0) + 1;
    }
  }

  for (const yearData of Object.values(byYear)) {
    yearData.tracks.sort((a, b) => b.plays - a.plays || a.title.localeCompare(b.title));
  }

  const current = new Date(updatedAt).getUTCFullYear();
  if (Number.isInteger(current)) {
    for (const year of [current, current + 1]) {
      byYear[year] ??= { totalEpisodes: 0, totalTrackplays: 0, tracks: [] };
    }
  }

  return { updatedAt, years: byYear };
}

function previousThursday(date) {
  const result = new Date(`${date.slice(0, 10)}T12:00:00Z`);
  result.setUTCDate(result.getUTCDate() - ((result.getUTCDay() + 3) % 7));
  return result.toISOString().slice(0, 10);
}

function addDays(date, days) {
  const result = new Date(`${date}T12:00:00Z`);
  result.setUTCDate(result.getUTCDate() + days);
  return result.toISOString().slice(0, 10);
}

function extractYouTubeInitialData(html) {
  const match = html.match(/(?:var )?ytInitialData\s*=\s*(\{.+?\});<\/script>/);
  if (!match) throw new Error("YouTube initial data was not found.");
  return JSON.parse(match[1]);
}

const streamChannels = {
  fsoe: ["UCNVeD_tHABqF-fvbe20ZsPA"],
  asot: ["UCu5jfQcpRLm9xhmlSd5S8xw", "UCalCDSmZAYD73tqVZ4l8yJg"],
  abgt: [ABGT_CHANNEL],
};

const showTitles = {
  fsoe: /^Future Sound of Egypt \d{3,4}\b/i,
  asot: /\b(?:A State of Trance (?:Episode|Year ?Mix|UNFILTERED|\d{4})|ASOT\s*#?\d{4})\b/i,
  abgt: /\b(?:Group Therapy (?:\d+|Best Of|Year ?Mix|Special)|ABGT\s*#?\d{3})\b/i,
};

async function youtubeHtml(path, fetchImpl) {
  const response = await fetchImpl("https://www.youtube.com/" + path, {
    headers: { "User-Agent": "Mozilla/5.0", "Accept-Language": "en" },
  });
  if (!response.ok) throw new Error("YouTube returned " + response.status);
  return response.text();
}

function episodeNumber(showId, title) {
  if (showId === "fsoe") return Number(title?.match(/^Future Sound of Egypt (\d{3,4})\b/i)?.[1]);
  const pattern = showId === "asot"
    ? /^(?:A State of Trance (?:Episode )?|ASOT\s*#?)(\d{3,4})\b/i
    : /^(?:Above & Beyond: )?Group Therapy (\d{3,4})\b/i;
  return Number(title?.match(pattern)?.[1]);
}

function parsePlayer(watch) {
  const match = watch.match(/ytInitialPlayerResponse\s*=\s*(\{.+?\});<\/script>/);
  if (!match) throw new Error("Video metadata unavailable");
  return JSON.parse(match[1]);
}

// Read only times published ahead of the broadcast. An in-progress stream's
// length can be elapsed time, so never use it to predict the end.
export function scheduledBroadcast(player, now, scheduled) {
  const details = player.videoDetails;
  const live = player.microformat?.playerMicroformatRenderer?.liveBroadcastDetails;
  const slate = player.playabilityStatus?.liveStreamability?.liveStreamabilityRenderer
    ?.offlineSlate?.liveStreamOfflineSlateRenderer;
  const start = live?.startTimestamp ? Date.parse(live.startTimestamp)
    : Number(slate?.scheduledStartTime ?? scheduled) * 1000;
  if (!(start > +now && start <= +now + DISCOVERY_WINDOW)) return null;
  const event = { title: details.title, videoId: details.videoId, startsAt: new Date(start).toISOString() };
  const end = Date.parse(live?.scheduledEndTime ?? live?.endTimestamp);
  const seconds = Number(details.lengthSeconds);
  if (end > start && end <= start + 86400000) {
    event.endsAt = new Date(end).toISOString();
  } else if (details.isUpcoming && Number.isInteger(seconds) && seconds > 0 && seconds <= 86400) {
    event.endsAt = new Date(start + seconds * 1000).toISOString();
  }
  return event;
}

// Recognize the unnumbered formats used by Above & Beyond. A title that
// merely mentions ABGT (for example, a guest mix or a clip) is insufficient.
function specialTitle(title) {
  const name = title?.replace(/ with Above & Beyond$/i, "");
  const best = name?.match(/^Group Therapy Best Of (\d{4})(?: (?:pt\.?|part)\s*(\d+))?$/i);
  if (best) return "Best of " + best[1] + (best[2] ? " · Part " + best[2] : "");
  const other = name?.match(/^Group Therapy ((?:.+ )?Special|Year ?Mix(?: \d{4})?)$/i);
  if (other) return other[1];
  if (/^Journey to (?:ABGT\s*\d{3}|Group Therapy Weekender)\b/i.test(name)) {
    return name.replace(/ pt\.?\s*(\d+)$/i, " · Part $1");
  }
}

function matchesShow(id, title) {
  return showTitles[id].test(title) || (id === "abgt" && specialTitle(title));
}

async function findAnnouncement(show, channel, now, fetchImpl, missing, events, summary) {
  const showId = show.id;
  const html = await youtubeHtml(`channel/${channel}/streams`, fetchImpl);
  const data = extractYouTubeInitialData(html);
  if (data.metadata?.channelMetadataRenderer?.externalId !== channel) {
    throw new Error("Unverified channel listing");
  }
  const tabs = data.contents?.twoColumnBrowseResultsRenderer?.tabs ?? [];
  const tab = tabs.find((item) => item.tabRenderer?.selected)?.tabRenderer;
  const items = tab?.content?.richGridRenderer?.contents;
  if (!items) throw new Error("Stream listings unavailable");

  let checkedLatest = false;
  for (const item of items) {
    const content = item.richItemRenderer?.content;
    const card = content?.lockupViewModel;
    const video = content?.videoRenderer;
    const videoId = card?.contentId ?? video?.videoId;
    const title = card?.metadata?.lockupMetadataViewModel?.title?.content ??
      video?.title?.runs?.[0]?.text;
    if (!validVideoId(videoId) || !matchesShow(showId, title)) continue;
    // The newest listing may lack a schedule badge. Verify its actual broadcast time.
    const scheduled = video?.upcomingEventData ||
      /UPCOMING|Scheduled for|Premieres|Notify me/i.test(JSON.stringify(content));
    const listedNumber = episodeNumber(showId, title);
    const episode = missing.get(listedNumber);
    const special = showId === "abgt" && specialTitle(title);
    if (!episode && checkedLatest && !scheduled && !special &&
        !(listedNumber >= show.nextEpisode?.number)) continue;
    checkedLatest = true;

    if (fetchImpl.watchLimited) break;
    let player;
    try {
      player = parsePlayer(await youtubeHtml("watch?v=" + videoId, fetchImpl));
    } catch (error) {
      summary.push(showId.toUpperCase() + " YouTube broadcast check unavailable for " + videoId + ".");
      console.warn(`::warning::Could not check ${videoId}. ${error.message}`);
      continue;
    }
    const details = player.videoDetails;
    if (details?.channelId !== channel || details.videoId !== videoId ||
        !matchesShow(showId, details.title)) continue;
    const metadata = player.microformat?.playerMicroformatRenderer;
    const number = episodeNumber(showId, details.title);
    const label = showId === "abgt" && !number && specialTitle(details.title);
    let event = scheduledBroadcast(player, now, video?.upcomingEventData?.startTime);
    // Recover a missed special or a moved numbered show from its actual start.
    const live = metadata?.liveBroadcastDetails;
    const start = Date.parse(live?.startTimestamp);
    const next = number && number === show.nextEpisode?.number;
    if (number && (details.isLive || live?.isLiveNow)) fetchImpl.liveEpisodes?.add(showId + " " + number);
    if (!event && (label || next) && start <= +now && start >= +now - DISCOVERY_WINDOW && !details.isUpcoming) {
      event = { title: details.title, videoId, startsAt: new Date(start).toISOString() };
      const end = Date.parse(live.endTimestamp);
      if (end > start && end <= start + 86400000) event.endsAt = new Date(end).toISOString();
    }
    if (event) {
      if (number) event.number = number;
      if (label) event.specialTitle = label;
      events.push(event);
      if (Date.parse(event.startsAt) > +now || !next) continue;
    }
    const date = Number.isFinite(start) ? TranceSchedule.broadcastDate(showId, start)
      : metadata?.publishDate?.slice(0, 10);
    if (episode && episode.number === number && episode.date === date &&
        !details.isUpcoming && !episode.broadcast) {
      episode.broadcast = { title: details.title, videoId };
    }
  }
}

// Match full credits, including the mix. Chapter order alone is unreliable
// because the official lists can omit intros, interviews or guest sets.
export function attachChapters(episode, description) {
  const times = new Map();
  const creditKey = text => normalizeMatchText(text.replace(/\s*\(Taken from [^()]+\)\s*$/i, ""));
  const credits = track => creditKey(track.artist + " " + track.title);
  const keys = episode.tracklist.map(credits);
  let previous = -1;
  for (const raw of description.split(/\r?\n/)) {
    const line = chapterLine(raw);
    const match = line.match(/^\(?(?:(\d{1,2}):)?(\d{1,2}):([0-5]\d)\)?\s+(.+)$/);
    if (!match || (match[1] && Number(match[2]) >= 60)) continue;
    const seconds = Number(match[1] ?? 0) * 3600 + Number(match[2]) * 60 + Number(match[3]);
    if (seconds >= episode.broadcast.durationSeconds || seconds <= previous) continue;
    let key;
    if (episode.show === "fsoe") {
      key = creditKey(match[4].replace(/\s*\[[^\]]+\]$/, ""));
    } else if (episode.show === "abgt") {
      const [track] = parseABGTTracklist(line);
      if (!track) continue;
      key = credits(track);
    } else {
      const { text } = readFeature(match[4], ASOT_FEATURES);
      const intro = text.match(/^Episode (\d+) \(?(Intro|Outro)\)? - A State of Trance$/i);
      key = intro && Number(intro[1]) === episode.number
        ? creditKey("Armin van Buuren A State of Trance " + intro[2])
        : creditKey(text);
    }
    if (!keys.includes(key)) continue;
    previous = seconds;
    if (!times.has(key)) times.set(key, []);
    times.get(key).push(seconds);
  }
  // If a track repeats, only assign times when every occurrence is accounted for.
  for (const [key, starts] of times) {
    const matches = episode.tracklist.filter((_, i) => keys[i] === key);
    if (matches.length === starts.length) {
      matches.forEach((track, i) => { track.startSeconds ??= starts[i]; });
    }
  }
}

// Read only the linked official recording, never an estimated or live runtime.
export async function updateDurations(shows, episodes, fetchImpl, now = new Date(), summary = []) {
  const pending = shows.shows.map(show => ({ ...show.nextEpisode, show: show.id }));
  const missing = [...pending, ...episodes.filter(e => recent(e, now))].filter(entry =>
    streamChannels[entry.show] && entry.broadcast &&
    (!entry.broadcast.durationSeconds || entry.tracklist?.some(t => t.startSeconds == null)) &&
    validVideoId(entry.broadcast.videoId));
  let changed = false;
  for (const episode of missing) {
    if (fetchImpl.watchLimited) break;
    const { show, broadcast } = episode;
    try {
      const html = await youtubeHtml("watch?v=" + broadcast.videoId, fetchImpl);
      const { videoDetails: video } = parsePlayer(html);
      const seconds = Number(video?.lengthSeconds);
      if (video?.videoId !== broadcast.videoId || !streamChannels[show].includes(video.channelId) ||
          video.isLive || video.isUpcoming || !Number.isSafeInteger(seconds) || seconds <= 0) continue;
      if (episode.tracklist?.some(t => t.startSeconds >= seconds)) {
        summary.push(show.toUpperCase() + " rejected a shorter recording for " + broadcast.videoId + ".");
        console.warn("::warning::Shorter recording conflicts with saved chapters for " + broadcast.videoId);
        continue;
      }
      if (broadcast.durationSeconds !== seconds) {
        broadcast.durationSeconds = seconds;
        changed = true;
      }
      if (episode.tracklist && video.shortDescription?.trim()) {
        const previous = episode.tracklist.map(t => t.startSeconds);
        attachChapters(episode, video.shortDescription);
        if (!broadcast.chaptersChecked || episode.tracklist.some((t, i) => t.startSeconds !== previous[i])) {
          broadcast.chaptersChecked = true;
          changed = true;
        }
      }
    } catch (error) {
      summary.push(show.toUpperCase() + " recording details unavailable for " + broadcast.videoId + ".");
      console.warn(`Recording details unavailable for ${broadcast.videoId}. ${error.message}`);
    }
  }
  return changed;
}

// Keep each verified broadcast through its airtime and, if necessary,
// through later checks for missing credits.
function saveBroadcasts(show, events, now, episodes) {
  const saved = TranceSchedule.broadcasts(show);
  const upcoming = [], pending = [];
  const imported = new Set(episodes.filter(e => e.show === show.id && e.number === null)
    .map(e => e.date));
  const claimed = new Set(), videos = new Set();
  // Prefer fresh listings if a stream was replaced with a new video.
  for (const event of [...events, ...saved]) {
    const start = Date.parse(event.startsAt);
    const date = TranceSchedule.broadcastDate(show.id, start);
    const key = event.number ?? (event.specialTitle ? date : event.videoId);
    if (videos.has(event.videoId) || claimed.has(key) ||
        (event.number != null && event.number < show.nextEpisode?.number) ||
        (event.specialTitle && imported.has(date))) continue;
    const old = saved.find(item => item.videoId === event.videoId);
    if (old?.endsAt && old.startsAt === event.startsAt && !event.endsAt) event.endsAt = old.endsAt;
    videos.add(event.videoId);
    claimed.add(key);
    if (+now < TranceSchedule.broadcastEnd(start, event, show.id)) upcoming.push(event);
    else if (event.number || event.specialTitle) pending.push(event);
  }
  const byStart = (a, b) => a.startsAt.localeCompare(b.startsAt);
  const [first, ...later] = upcoming.sort(byStart);
  pending.sort(byStart);
  if (isDeepStrictEqual(first, show.announcement) &&
      isDeepStrictEqual(later, show.laterAnnouncements ?? []) &&
      isDeepStrictEqual(pending, show.pendingBroadcasts ?? [])) return false;
  if (first) show.announcement = first;
  else delete show.announcement;
  if (later.length) show.laterAnnouncements = later;
  else delete show.laterAnnouncements;
  if (pending.length) show.pendingBroadcasts = pending;
  else delete show.pendingBroadcasts;
  return true;
}

export async function updateAnnouncements(shows, now, fetchImpl, episodes = [], summary = []) {
  let changed = false;
  for (const show of shows.shows) {
    if (!Object.hasOwn(streamChannels, show.id)) continue;
    const missing = new Map(episodes
      .filter((entry) => entry.show === show.id && recent(entry, now) && entry.number && !entry.broadcast)
      .map((entry) => [entry.number, entry]));
    const pending = show.nextEpisode;
    if (pending && !pending.broadcast && pending.date <= now.toISOString().slice(0, 10)) {
      missing.set(pending.number, pending);
    }
    const events = [];
    const results = await Promise.allSettled(streamChannels[show.id].map(
      (channel) => findAnnouncement(show, channel, now, fetchImpl, missing, events, summary),
    ));
    if ([...missing.values()].some((entry) => entry.broadcast)) changed = true;
    for (const result of results) {
      if (result.status === "rejected") {
        summary.push(show.id.toUpperCase() + " YouTube schedule unavailable.");
        console.warn(`::warning::${show.id} schedule unavailable. ${result.reason.message}`);
      }
    }
    if (saveBroadcasts(show, events, now, episodes)) changed = true;
  }
  return changed;
}

function findYouTubeVideo(data, episodeNumber) {
  const stack = [data];

  while (stack.length) {
    const value = stack.pop();
    if (!value || typeof value !== "object") continue;

    const owner = value.ownerText?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.browseId;
    if (validVideoId(value.videoId) && owner === ABGT_CHANNEL) {
      const title = value.title?.runs?.map((run) => run.text).join("") ?? "";
      if (
        title.startsWith(`Group Therapy ${episodeNumber} with Above & Beyond`) ||
        title.startsWith(`Above & Beyond: Group Therapy ${episodeNumber} live at`)
      ) {
        return { videoId: value.videoId, title };
      }
    }

    for (const nested of Object.values(value)) {
      if (nested && typeof nested === "object") stack.push(nested);
    }
  }

  throw new Error(`Could not find Group Therapy ${episodeNumber} on YouTube.`);
}

function asotUrl(number) {
  // Manual imports can revisit old articles, including duplicate WordPress slugs.
  const site = "https://www.astateoftrance.com/";
  const legacy = {
    182: "episode-182-yearmix-2004", 228: "episode-228-asot-top-20-2005",
    229: "episode-229-yearmix-2005", 250: "episode-250-xxl-part-ii",
    280: "episode-280-top-20-of-2006", 281: "episode-281-yearmix-2006",
    383: "episode-383-top-20-2008", 384: "episode-384-yearmix-2008",
    405: "episode-405-2", 409: "episode-408-2",
    778: "a-state-of-trance-episode-778-2", 780: "a-state-of-trance-episode-780-2",
    797: "a-state-of-trance-episode-797-whos-afraid-of-138-special",
    799: "a-state-of-trance-episode-799-2", 800: "a-state-of-trance-episode-800-part-1",
    850: "a-state-of-trance-episode-850-part-1", 873: "a-state-of-trance-episode-872-2",
    886: "a-state-of-trance-episode-886-ade-special",
    895: "a-state-of-trance-episode-895-tune-of-the-year-countdown",
    900: "a-state-of-trance-episode-900-part-1-service-for-dreamers-special",
    945: "asot945-top-50-countdown", 946: "asot-946-year-mix-2019",
    950: "a-state-of-trance-950-pt-1", 967: "asot966-2", 968: "asot967",
    970: "asot969-2", 994: "asot99", 1006: "asot1005-2", 1074: "asot-1074",
    1095: "asot1095", 1097: "asot1097", 1123: "listen-now-asot1122-2",
    1153: "listen-now-asot1153-year-mix-2023",
  };
  if (legacy[number]) return site + legacy[number] + "/";
  if ([113, 117, 122, 126, 130, 134, 138, 142, 147, 151, 155, 159, 171, 173, 200].includes(number)) {
    return site + "episode-" + number + "-xxl/";
  }
  if (number >= 1 && number <= 776) return site + "episode-" + String(number).padStart(3, "0") + "/";
  if (number >= 777 && number <= 928) return site + "a-state-of-trance-episode-" + number + "/";
  if (number >= 929 && number <= 936) return site + "a-state-of-trance-" + number + "/";
  if (number >= 937 && number <= 942) return site + "asot-" + number + "/";
  if (number <= 1088) return site + "asot" + number + "/";
  if (number <= 1110) return site + "asot-" + number + "/";
  const base = site + "listen-now-asot";
  if (number <= 1158) return base + number + "/";
  const slug = { 1170: "1170-asot-top-1000-2024", 1192: "1191-2", 1271: "1269-2" }[number];
  return base + "-" + (slug ?? number) + "/";
}

const asotArticle = url => /^https:\/\/www\.astateoftrance\.com\/[\w/-]+$/.test(url);

async function asotPage(number, fetchImpl, url = asotUrl(number)) {
  const response = await fetchImpl(url);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error("ASOT " + number + " returned " + response.status);

  const html = await response.text();
  const pageTitle = cleanHtml(html.match(/<title>([\s\S]*?)<\/title>/i)?.[1] ?? "");
  const digits = String(number).padStart(3, "0");
  const prefix = number < 947 ? "(?:ASOT\\s*|Episode |A State Of Trance )" : "ASOT\\s*";
  if (!new RegExp("\\b" + prefix + digits + "\\b", "i").test(pageTitle)) {
    throw new Error("Unexpected page for ASOT " + number);
  }
  const source = response.url || url;
  if (!asotArticle(source)) throw new Error("Unexpected article origin for ASOT " + number);
  return { html, source };
}

// Many archive publication timestamps predate airtime or belong to a later
// upload. Each row starts a weekly run after a break, day change or special.
const earlyAsotRuns = [
  [301, "2007-05-24"], [183, "2005-02-10"], [130, "2004-01-08"],
  [80, "2003-01-16"], [57, "2002-08-01"], [53, "2002-06-27"],
  [17, "2001-10-11"], [12, "2001-09-07"], [6, "2001-07-20"], [1, "2001-06-01"],
];

export function earlyAsotDate(number) {
  if (!Number.isInteger(number) || number < 1 || number > 437) return null;
  const [first, date] = earlyAsotRuns.find(([start]) => number >= start);
  return addDays(date, (number - first) * 7);
}

export async function fetchASOTEpisode(number, fetchImpl = fetch, { airDate, sources } = {}) {
  const page = await asotPage(number, fetchImpl, sources?.find(asotArticle));
  if (!page) return null;
  const { html, source } = page;
  const tracklist = parseTracklist(html, number);
  if (!tracklist.length) return null;
  airDate ??= earlyAsotDate(number);
  // ASOT 1304 aired a week before its official article was posted.
  if (number === 1304) airDate = "2026-11-19";
  const publishedMatch = html.match(/"datePublished":"([^"]+)"/);
  if (!airDate && !publishedMatch) {
    throw new Error(`No publication date found for ASOT ${number}.`);
  }

  return {
    show: "asot",
    number,
    date: airDate ?? previousThursday(publishedMatch[1]),
    sources: [source],
    tracklist,
  };
}

function* matchingUploads(xml, episodeTitle) {
  for (const [entry] of xml.matchAll(/<entry\b[^>]*>[\s\S]*?<\/entry>/g)) {
    const title = entry.match(/<title>([\s\S]*?)<\/title>/)?.[1];
    if (!title || !episodeTitle.test(decodeHtml(title).trim())) continue;

    const date = entry.match(/<published>(\d{4}-\d{2}-\d{2})T/)?.[1];
    if (date && entry.includes("<yt:channelId>" + ABGT_CHANNEL + "</yt:channelId>")) {
      yield { entry, date, title: decodeHtml(title).trim() };
    }
  }
}

export function parseABGTFeed(xml, number) {
  const episodeTitle = new RegExp(
    "^Group Therapy " + number + " with Above & Beyond\\b",
    "i",
  );
  for (const { entry, date, title } of matchingUploads(xml, episodeTitle)) {
    const description = entry.match(
      /<media:description>([\s\S]*?)<\/media:description>/,
    )?.[1];
    if (!description) continue;

    const tracklist = parseABGTTracklist(decodeHtml(description));
    if (!tracklist.length) continue;
    const episode = { show: "abgt", number, date, tracklist };
    const videoId = entry.match(/<yt:videoId>([^<]*)<\/yt:videoId>/)?.[1];
    if (videoId && !validVideoId(videoId)) continue;
    if (videoId) episode.broadcast = { title, videoId };
    return episode;
  }
  return null;
}

async function fetchABGTVideo(number, fetchImpl, airing) {
  const query = encodeURIComponent(`Above & Beyond Group Therapy ${number}`);
  const searchResponse = await fetchImpl(
    `https://www.youtube.com/results?search_query=${query}`,
    { headers: { "User-Agent": "Mozilla/5.0" } },
  );
  if (!searchResponse.ok) {
    throw new Error(`YouTube search for ABGT ${number} returned ${searchResponse.status}`);
  }

  const searchHtml = await searchResponse.text();
  const broadcast = findYouTubeVideo(extractYouTubeInitialData(searchHtml), number);
  const episode = await readABGTVideo(broadcast.videoId, number, fetchImpl, airing);
  return { ...episode, broadcast };
}

async function readABGTVideo(videoId, number, fetchImpl, airing) {
  const watchResponse = await fetchImpl(`https://www.youtube.com/watch?v=${videoId}`, {
    headers: { "User-Agent": "Mozilla/5.0" },
  });
  if (!watchResponse.ok) {
    throw new Error(`YouTube ABGT ${number} returned ${watchResponse.status}`);
  }

  const watchHtml = await watchResponse.text();
  if (watchHtml.includes("ytInitialPlayerResponse")) {
    const verified = numberedRecording(number, videoId, watchHtml, airing);
    if (!verified) throw new Error(`YouTube metadata missing for ABGT ${number}.`);
    return verified;
  }
  if (!watchHtml.includes('"channelId":"' + ABGT_CHANNEL + '"')) {
    throw new Error("Could not confirm the official Above & Beyond channel.");
  }
  const descriptionMatch =
    watchHtml.match(/"shortDescription":"((?:[^"\\]|\\.)+)"/) ??
    watchHtml.match(/"attributedDescription":\{"content":"((?:[^"\\]|\\.)+)"/);
  const dateMatch =
    watchHtml.match(/"publishDate":"(\d{4}-\d{2}-\d{2})/) ??
    watchHtml.match(/itemprop="datePublished" content="(\d{4}-\d{2}-\d{2})/);
  if (!descriptionMatch || !dateMatch) {
    throw new Error(`YouTube metadata missing for ABGT ${number}.`);
  }

  const description = JSON.parse(`"${descriptionMatch[1]}"`);
  const tracklist = parseABGTTracklist(description);
  if (!tracklist.length) throw new Error(`No tracklist found for ABGT ${number}.`);

  return { show: "abgt", number, date: airing?.date ?? dateMatch[1], tracklist };
}

function numberedRecording(number, videoId, html, airing) {
  const player = parsePlayer(html);
  const video = player.videoDetails;
  const meta = player.microformat?.playerMicroformatRenderer;
  const live = meta?.liveBroadcastDetails;
  if (video?.channelId !== ABGT_CHANNEL || video.videoId !== videoId ||
      episodeNumber("abgt", video.title) !== number || video.isLive || video.isUpcoming || live?.isLiveNow) {
    throw new Error("Unconfirmed or unfinished ABGT recording");
  }
  const start = Date.parse(live?.startTimestamp);
  if (airing && (start > +airing.now || Date.parse(live?.endTimestamp) > +airing.now)) return null;
  const published = Date.parse(meta?.publishDate);
  let date = airing?.date;
  if (Number.isFinite(start)) date = TranceSchedule.broadcastDate("abgt", start);
  else if (!date && Number.isFinite(published)) date = TranceSchedule.broadcastDate("abgt", published);
  const tracklist = parseABGTTracklist(video.shortDescription ?? "");
  if (!date || !tracklist.length) return null;
  return { show: "abgt", number, date, broadcast: { title: video.title, videoId }, tracklist };
}

async function recentABGT(number, fetchImpl) {
  try {
    const response = await fetchImpl(ABGT_FEED, {
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error(`YouTube feed returned ${response.status}.`);
    const entry = parseABGTFeed(await response.text(), number);
    if (entry && !entry.broadcast) entry.sources = [ABGT_FEED];
    return entry;
  } catch (error) {
    console.warn(`ABGT ${number} feed unavailable. ${error.message}`);
  }
}

export async function fetchNextABGTEpisode(number, fetchImpl = fetch, known, airing) {
  const entry = await recentABGT(number, fetchImpl);
  // Atom supplies a publication date. Use the broadcast slot for ordinary
  // uploads and require player evidence for stale or conflicting entries.
  const stale = entry && airing && (Math.abs(Date.parse(entry.date) - Date.parse(airing.date)) > 3 * 86400000 ||
    entry.date > TranceSchedule.broadcastDate("abgt", +airing.now));
  const conflict = known?.videoId && known.videoId !== entry?.broadcast?.videoId;
  if (entry && !stale && !conflict) {
    return { ...entry, date: airing?.date ?? entry.date };
  }
  const videoId = known?.videoId ?? entry?.broadcast?.videoId;
  if (validVideoId(videoId)) {
    try {
      const html = await youtubeHtml("watch?v=" + videoId, fetchImpl);
      return numberedRecording(number, videoId, html, airing);
    } catch (error) {
      console.warn(`::warning::ABGT ${number} recording unavailable. ${error.message}`);
      if (entry) return null;
    }
  }
  try {
    return await fetchABGTVideo(number, fetchImpl, airing);
  } catch (error) {
    console.warn(`::warning::Skipping ABGT ${number} this run. ${error.message}`);
    return null;
  }
}

export function advanceSchedule(show, episode) {
  const { number, date } = episode;
  if (!Number.isInteger(number) || show.latestEpisode.number >= number) return;
  // Use the nearest regular slot even if a longer break ends on a moved day.
  const scheduled = show.nextEpisode.date;
  const skipped = Math.max(0, Math.round((Date.parse(date) - Date.parse(scheduled)) / (7 * 86400000)));
  show.latestEpisode = { number, title: `${show.name} ${number}`, date };
  show.nextEpisode = {
    number: number + 1,
    title: `${show.name} ${number + 1}`,
    date: addDays(scheduled, (skipped + 1) * 7),
  };
}

async function fetchABGTSpecial(event, now, fetchImpl) {
  const player = parsePlayer(await youtubeHtml("watch?v=" + event.videoId, fetchImpl));
  const video = player.videoDetails;
  const live = player.microformat?.playerMicroformatRenderer?.liveBroadcastDetails;
  if (video?.channelId !== ABGT_CHANNEL || video.videoId !== event.videoId ||
      specialTitle(video.title) !== event.specialTitle || video.isUpcoming ||
      video.isLive || live?.isLiveNow || Date.parse(live?.endTimestamp) > +now) return null;
  // The publication date can precede the broadcast by several weeks.
  const date = TranceSchedule.broadcastDate("abgt", Date.parse(event.startsAt));
  const actual = Date.parse(live?.startTimestamp);
  if (Number.isFinite(actual) && (actual > +now || TranceSchedule.broadcastDate("abgt", actual) !== date)) {
    return null;
  }
  const tracklist = parseABGTTracklist(video.shortDescription ?? "");
  if (!tracklist.length) return null;
  const broadcast = { title: video.title, videoId: event.videoId };
  const episode = { show: "abgt", number: null, title: event.specialTitle, date, broadcast, tracklist };
  const seconds = Number(video.lengthSeconds);
  if (Number.isSafeInteger(seconds) && seconds > 0) {
    broadcast.durationSeconds = seconds;
    attachChapters(episode, video.shortDescription);
    broadcast.chaptersChecked = true;
  }
  return episode;
}

// ASOT articles and ABGT descriptions can appear one section at a time.
// Hold unusually short or entirely unidentified lists for retry. Historical
// extraction, single-chapter matching and aligned rechecks stay independent.
function readyToImport(episode, summary) {
  if (!episode) return false;
  if (episode.show !== "asot" && episode.show !== "abgt") return true;
  const credits = episode.tracklist.filter(t => !TranceStats.isAsotTheme(t));
  if (credits.length >= 10 && credits.some(t => !TranceStats.isIdTrack(t))) return true;
  const reason = credits.length < 10 ? "only " + credits.length + " credits" : "no identified songs";
  summary.push(episode.show.toUpperCase() + " " + (episode.number ?? episode.date) +
    " held for review because the list contains " + reason + ".");
  return false;
}

async function collectSpecials(show, episodes, now, fetchImpl, summary) {
  let changed = false;
  for (const event of TranceSchedule.broadcasts(show)) {
    const start = Date.parse(event.startsAt);
    if (!event.specialTitle || +now < TranceSchedule.broadcastEnd(start, event, show.id)) continue;
    const date = TranceSchedule.broadcastDate(show.id, start);
    if (episodes.some(e => e.broadcast?.videoId === event.videoId ||
        (e.show === show.id && e.number === null && e.date === date))) continue;
    let episode;
    try {
      episode = await fetchABGTSpecial(event, now, fetchImpl);
    } catch (error) {
      summary.push("ABGT special " + date + " unavailable.");
      console.warn(`::warning::${event.specialTitle} unavailable. ${error.message}`);
    }
    if (!readyToImport(episode, summary)) {
      summary.push(`ABGT ${event.specialTitle} pending. Will retry on the next check.`);
      continue;
    }
    episodes.push(episode);
    changed = true;
    summary.push(`ABGT ${episode.title} added with ${episode.tracklist.length} tracks.`);
  }
  return changed;
}

const fsoeBlog = "https://futuresoundofegypt.com/blogs/blog";
const fsoeIndex = fsoeBlog + "/tagged/fsoe";

export function fsoeEpisode({ number, date }, html, url) {
  const cue = url.startsWith("https://cuenation.com/");
  const body = html.split('article__content rte">')[1]?.split('class="article__aside"')[0];
  const rows = cue ? Array.from(html.matchAll(/class="performertitle">([\s\S]*?)<\/td>/gi), m => m[1])
    : body?.split(/<\/(?:li|div|p)>|<br[^>]*>|\n/gi);
  const matches = cue
    ? new RegExp(`^Future Sound Of Egypt ${number}\\b`, "i").test(cleanHtml(html.match(/<title>([^<]+)/i)?.[1] ?? ""))
    : html.includes(`rel="canonical" href="${fsoeBlog}/future-sound-of-egypt-${number}-`);
  if (!rows || !matches) return null;
  const tracklist = [];
  for (const raw of rows) {
    let text = decodeHtml(cleanHtml(raw)).replace(/\s+/g, " ").trim()
      .replace(/^\d{1,3}\s*[.)]\s*/, "").replace(/[–—]/g, "-");
    if (!text || /^(?:(?:FSOE(?: -)? )?(?:Intro|Outro)$|Listen Live|Spotify|https?:|<div)/i.test(text)) continue;
    const feature = /[\[(]?(?:wonder of the week|WOTW)[\])]?$/i;
    const wonder = feature.test(text);
    text = text.replace(feature, "").trim()
      .replace(/UV\[\]$/, "[UV]").replace(/\[([^\[\]]+)\)$/, "[$1]")
      .replace(/\[(FSOE|Fables)$/i, "[$1]").replace(/\]\s*[-/]?\s*(Black Hole|FSOE)$/i, "]");
    const label = text.match(/\s*\[([^\]]+)\](?: : \(Kontor\))?$/) ??
      ([949, 951, 952, 955].includes(number) && text.match(/\s*\(([^()]+)\)$/));
    if (label) text = text.slice(0, label.index).trim();
    const parts = text.match(/^(.+?)\s+-\s+(.+)$/) ?? text.match(/^(.+?)-\s+(.+)$/);
    if (!parts && text !== "ID") throw new Error("Unrecognized FSOE credit: " + text.slice(0, 90));
    const track = { artist: parts?.[1] ?? "ID", title: parts?.[2] ?? "ID" };
    if (label) track.label = label[1].trim();
    if (wonder) track.feature = "Wonder of the Week";
    tracklist.push(track);
  }
  if (tracklist.length < 10 || !tracklist.some(t => !TranceStats.isIdTrack(t))) return null;
  const title = cleanHtml(html.match(/property="og:title" content="([^"]+)/i)?.[1] ?? "")
    .split(/with Aly & Fila\s*[:–-]\s*/i)[1]?.split(" | ")[0]?.trim();
  return { show: "fsoe", number, date, ...(title && { title }), sources: [url], tracklist };
}

async function fetchFsoe(entry, request = fetch) {
  const { number } = entry;
  const prefix = fsoeBlog + "/future-sound-of-egypt-" + number + "-";
  let url = entry.sources?.find(u => u.startsWith(prefix));
  if (!url) {
    const index = await request(fsoeIndex);
    const path = index.ok && (await index.text()).match(new RegExp(`href="(/blogs/blog/future-sound-of-egypt-${number}-[a-z0-9-]+)"`));
    url = path ? new URL(path[1], fsoeBlog).href : prefix + "with-aly-fila";
  }
  const page = await request(url);
  if (page.ok) {
    const result = fsoeEpisode(entry, await page.text(), url);
    if (result) return result;
  }
  // Cue sheets can fill a missing article, but never replace existing official credits.
  if (entry.tracklist) return null;
  const cue = `https://cuenation.com/?page=tracklist&folder=fsoe&filename=Aly+%26+Fila+-+Future+Sound+of+Egypt+${number}.cue`;
  const response = await request(cue);
  if (!response.ok) return null;
  return fsoeEpisode(entry, await response.text(), cue);
}

// Keep discovery and reconciliation separate from writing the published files.
// A source either owns its entire feed or supplies one numbered episode.
export const episodeSources = {
  fsoe: { fetchNumber: (next, slot, request) => fetchFsoe(next, request), recheck: fetchFsoe },
  gdjb: { collect: collectGdjb },
  asot: {
    recheck: (episode, request) => fetchASOTEpisode(episode.number, request, { airDate: episode.date, sources: episode.sources }),
    fetchNumber: (next, slot, request) => fetchASOTEpisode(next.number, request, { airDate: next.date, sources: next.sources }),
  },
  abgt: {
    specials: collectSpecials,
    async recheck(episode, request, now, summary = []) {
      const videoId = episode.broadcast?.videoId;
      if (episode.number === null) {
        if (!videoId) return null;
        return fetchABGTSpecial({ videoId, specialTitle: episode.title,
          startsAt: episode.date + "T12:00:00Z" }, now, request);
      }
      const fromFeed = await recentABGT(episode.number, request);
      if (!videoId) {
        if (!fromFeed || Math.abs(Date.parse(fromFeed.date) - Date.parse(episode.date)) > 3 * 86400000 ||
            fromFeed.date > TranceSchedule.broadcastDate("abgt", +now)) return null;
        return fromFeed;
      }
      if (fromFeed?.broadcast?.videoId === videoId) return fromFeed;
      if (fromFeed?.broadcast) {
        summary.push(`ABGT ${episode.number} feed video conflicts with the saved recording. Checking the saved video.`);
      }
      return numberedRecording(episode.number, videoId, await youtubeHtml("watch?v=" + videoId, request));
    },
    fetchNumber: (next, slot, request, now = new Date()) => fetchNextABGTEpisode(next.number, request,
      slot.announcement?.number === next.number ? slot.announcement : next.broadcast, { date: next.date, now }),
  },
};

// Only accept new names when the same official list still aligns.
export async function refreshRecent(episodes, now, request, summary) {
  let changed = false;
  for (const episode of episodes) {
    const recheck = episodeSources[episode.show]?.recheck;
    if (!recheck || !recent(episode, now) || (episode.number === null && episode.show !== "abgt")) continue;
    const name = episode.show.toUpperCase() + " " + (episode.number ?? episode.date);
    try {
      const fresh = await recheck(episode, request, now, summary);
      if (!fresh) {
        summary.push(name + " credit recheck found no usable list.");
        continue;
      }
      const source = fresh.sources?.[0] ?? "https://www.youtube.com/watch?v=" + fresh.broadcast.videoId;
      if (mergeCredits(episode, fresh.tracklist, source, now, summary, fresh.broadcast)) changed = true;
    } catch (error) {
      summary.push(name + " credit recheck unavailable.");
      console.warn("::warning::" + name + " credit recheck unavailable. " + error.message);
    }
  }
  return changed;
}

export async function collectEpisodes(shows, episodes, today, fetchImpl, now = new Date(today + "T23:59:59Z")) {
  const summary = [];
  let changed = false;

  for (const show of shows.shows) {
    const source = episodeSources[show.id];
    if (source?.collect) {
      if (await source.collect(show, episodes, now, fetchImpl, summary)) changed = true;
      continue;
    }
    if (!source?.fetchNumber) throw new Error("No episode source for " + show.id);
    const name = show.id.toUpperCase();
    // A missing tracklist must not block the next special or a numbered show.
    if (source.specials && await source.specials(show, episodes, now, fetchImpl, summary)) {
      changed = true;
    }
    if (show.nextEpisode.date > today && !TranceSchedule.slot(show, show.nextEpisode.date, +now).finished) {
      summary.push(
        `${name} is current through ${show.latestEpisode.number}. Next due ${show.nextEpisode.date}.`,
      );
    }

    while (show.nextEpisode.date <= today ||
        TranceSchedule.slot(show, show.nextEpisode.date, +now).finished) {
      const next = show.nextEpisode;
      if (next.number !== show.latestEpisode.number + 1) {
        throw new Error(`Inconsistent ${name} schedule at episode ${next.number}.`);
      }
      if (episodes.some(e => e.show === show.id && e.number === next.number)) {
        throw new Error(`Already saved ${name} ${next.number}. Check the schedule before retrying.`);
      }
      const slot = TranceSchedule.slot(show, next.date, +now);
      if (!slot.finished || fetchImpl.liveEpisodes?.has(show.id + " " + next.number)) {
        summary.push(name + " " + (slot.announcement?.specialTitle ?? next.number) + " has not finished yet.");
        break;
      }
      // An already imported special can also occupy this slot when an
      // earlier numbered tracklist arrives late. Skip the week, not a number.
      if (source.specials && (slot.announcement?.specialTitle ||
          episodes.some(e => e.show === show.id && e.number === null && e.date === next.date))) {
        next.date = addDays(next.date, 7);
        changed = true;
        continue;
      }
      let episode;
      try {
        // Keep the weekly cursor intact. Give every numbered source the same
        // local air date the calendar shows for this particular broadcast.
        const date = (slot.announcement?.number ?? next.number) === next.number
          ? TranceSchedule.broadcastDate(show.id, slot.start) : next.date;
        episode = await source.fetchNumber({ ...next, date }, slot, fetchImpl, now);
      } catch (error) {
        summary.push(name + " " + next.number + " source unavailable or rejected.");
        console.warn(`::warning::${name} ${next.number} unavailable. ${error.message}`);
      }
      if (!readyToImport(episode, summary) || episode.number !== next.number || episode.show !== show.id ||
          episode.date > TranceSchedule.broadcastDate(show.id, +now) ||
          episode.date <= show.latestEpisode.date || Date.parse(episode.date) < Date.parse(next.date) - 3 * 86400000) {
        summary.push(`${name} ${next.number} pending for ${next.date}. Latest saved episode is ${show.latestEpisode.number}.`);
        break;
      }

      if (!episode.broadcast && slot.announcement?.number === next.number &&
          TranceSchedule.broadcastDate(show.id, slot.start) === episode.date) {
        const { videoId, title } = slot.announcement;
        episode.broadcast = { videoId, title };
      }
      if (next.broadcast && next.date === episode.date &&
          (!episode.broadcast || episode.broadcast.videoId === next.broadcast.videoId)) {
        episode.broadcast = next.broadcast;
      }
      episodes.push(episode);
      changed = true;
      advanceSchedule(show, episode);
      summary.push(name + " " + episode.number + " added with " + episode.tracklist.length + " tracks.");
    }
    if (saveBroadcasts(show, [], now, episodes)) changed = true;
  }
  return { changed, summary };
}

// Early broadcasts put the time after the credit, in parentheses or brackets.
function chapterLine(raw) {
  const line = raw.trim();
  const suffix = line.match(/^(?:- )?(.+?)\s+[([](\d{2}:\d{2}:\d{2})[)\]]$/);
  return suffix ? suffix[2] + " " + suffix[1] : line;
}

function provider(url) {
  const { hostname, pathname } = new URL(url);
  if (hostname === "www.astateoftrance.com") return "ASOT article";
  if (hostname === "futuresoundofegypt.com") return url === fsoeIndex ? "FSOE index" : "FSOE article";
  if (hostname === "cuenation.com") return "FSOE CueNation";
  if (hostname === "feed.podbean.com") return "GDJB Podbean";
  if (hostname === "api.mixcloud.com") return "Mixcloud " + pathname.split("/")[1];
  if (url === ABGT_FEED) return "ABGT YouTube feed";
  if (pathname === "/watch") return "YouTube recording";
  if (pathname === "/results") return "ABGT YouTube search";
  const show = Object.keys(streamChannels).find(id => streamChannels[id].includes(pathname.split("/")[2]));
  return show ? show.toUpperCase() + " YouTube schedule" : hostname;
}

export function sourceRequest(fetchImpl) {
  // Discovery, credit reviews and chapter checks often need the same video.
  // Share verified player responses and the channel feed for this run only.
  const pages = new Map();
  const request = async (url, options) => {
    const watch = String(url).startsWith("https://www.youtube.com/watch?v=");
    if (pages.has(url)) return new Response(pages.get(url));
    if (watch && request.watchLimited) throw new Error("YouTube watch pages paused for this run");
    const attempt = { url, status: 0 };
    request.attempts.push(attempt);
    const response = await fetchImpl(url, { signal: AbortSignal.timeout(20000), ...options });
    attempt.status = response.status;
    if (watch && response.status === 429) request.watchLimited = true;
    if ((!watch && url !== ABGT_FEED) || !response.ok) return response;
    const html = await response.text();
    const cacheable = watch ? html.includes('"videoDetails"') && html.includes("ytInitialPlayerResponse")
      : html.includes("<yt:channelId>" + ABGT_CHANNEL + "</yt:channelId>");
    if (cacheable && pages.size < 12) pages.set(url, html);
    return new Response(html);
  };
  // An official player still live past the scheduled end blocks this run only.
  request.liveEpisodes = new Set();
  request.attempts = [];
  return request;
}

function reportHealth(shows, now, request, collection, summary) {
  // Transport results are separate from content decisions. A 200 can still
  // contain an incomplete list or a conflict reported by the collector.
  for (const [name, attempts] of Map.groupBy(request.attempts, item => provider(item.url))) {
    const counts = new Map();
    for (const { status } of attempts) {
      const outcome = status >= 200 && status < 300 ? "OK" : status === 429 ? "rate limited (429)"
        : status === 404 ? "missing (404)" : status ? "unavailable (" + status + ")" : "unavailable";
      counts.set(outcome, (counts.get(outcome) ?? 0) + 1);
    }
    summary.push(name + " requests — " + [...counts].map(([label, n]) => n + " " + label).join(", ") + ".");
  }

  // After collection the first missing regular episode and any unfinished
  // special imports still have schedule entries. Use actual broadcast ends.
  const pending = [];
  for (const show of shows.shows) {
    const { id, nextEpisode } = show;
    const slot = TranceSchedule.slot(show, nextEpisode.date, +now);
    if (slot.finished && !slot.announcement?.specialTitle && !request.liveEpisodes.has(id + " " + nextEpisode.number)) {
      pending.push({ id, start: slot.start, end: slot.end });
    }
    for (const event of TranceSchedule.broadcasts(show)) {
      if (!event.specialTitle) continue;
      const start = Date.parse(event.startsAt);
      const end = TranceSchedule.broadcastEnd(start, event, id);
      if (end <= +now) pending.push({ id, start, end });
    }
  }
  if (!pending.length) return false;
  pending.sort((a, b) => a.end - b.end);
  const { id, start } = pending[0];
  summary.push("Oldest pending broadcast is " + id.toUpperCase() + " " + TranceSchedule.broadcastDate(id, start) + ".");
  // GDJB also checks old posts on quiet days. Only count a required
  // request here, excluding optional rechecks, announcements and replays.
  const gdjbDue = pending.some(item => item.id === "gdjb");
  const required = collection.filter(({ url }) => url !== fsoeIndex &&
    (gdjbDue || new URL(url).hostname !== "feed.podbean.com"));
  const outage = required.length > 0 && required.every(({ status }) =>
    status !== 404 && (status < 200 || status >= 300));
  if (outage) summary.push("Collection outage. All required tracklist requests failed.");
  return outage;
}

export async function updateData({ fetchImpl = fetch, now = new Date(), directory = "./data" } = {}) {
  return updateSnapshot(directory, { aggregateStats, episodeSources }, snapshot => collectData(snapshot, fetchImpl, now));
}

async function collectData(snapshot, fetchImpl, now) {
  const updatedAt = now.toISOString();
  const { shows, episodes } = snapshot;
  const request = sourceRequest(fetchImpl);
  const summary = [];
  const announced = await updateAnnouncements(shows, now, request, episodes, summary);
  const extended = await refreshRecent(episodes.filter(e => shows.shows.some(show => show.id === e.show)), now, request, summary);
  const firstAttempt = request.attempts.length;
  const previousCount = episodes.length;
  const result = await collectEpisodes(shows, episodes, updatedAt.slice(0, 10), request, now);
  const collection = episodes.length === previousCount ? request.attempts.slice(firstAttempt) : [];
  result.summary.push(...summary);
  result.changed ||= extended;
  if (announced) {
    result.changed = true;
    result.summary.push("Updated official broadcast details.");
  }
  if (await updateDurations(shows, episodes, request, now, result.summary)) {
    result.changed = true;
    result.summary.push("Updated recording durations and track timestamps.");
  }
  if (await refreshRecordings(episodes.filter(e => recent(e, now)), request, result.summary)) result.changed = true;
  if (request.watchLimited) {
    result.summary.push("YouTube rate limit reached. Further watch-page checks deferred until a later run.");
  }
  result.degraded = reportHealth(shows, now, request, collection, result.summary);
  result.summary = [...new Set(result.summary)];
  // A completed check can legitimately leave all episode data unchanged.
  shows.checkedAt = updatedAt;
  if (result.changed) {
    shows.updatedAt = updatedAt;
    snapshot.stats = aggregateStats(episodes, updatedAt);
  } else {
    result.summary.push("No data changes. Recorded the check time only.");
  }
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { summary, degraded } = await updateData();
  const report = summary.map((line) => `- ${line}\n`).join("");
  console.log(report);
  if (process.env.GITHUB_STEP_SUMMARY) {
    await appendFile(process.env.GITHUB_STEP_SUMMARY, report);
  }
  if (process.env.GITHUB_OUTPUT) {
    await appendFile(process.env.GITHUB_OUTPUT, "degraded=" + degraded + "\n");
  }
  if (degraded) {
    console.warn("::warning::All required tracklist requests failed. See the collection summary.");
    if (!process.env.GITHUB_OUTPUT) process.exitCode = 1;
  }
}
