import "../schedule.js";
import { appendFile, readFile, writeFile } from "node:fs/promises";
import { albumUrl, appleCredits, discoverAlbum, isId, resolveIds } from "./id-resolution.mjs";
import { pathToFileURL } from "node:url";

const ABGT_CHANNEL = "UCVE-ybBDg3UHSUylEVdPAsw";
const ABGT_FEED = "https://www.youtube.com/feeds/videos.xml?channel_id=" + ABGT_CHANNEL;
const TRACK_MARKERS = [
  "PROGRESSIVE PICK:",
  "TUNE OF THE WEEK:",
  "TRENDING TRACK:",
  "FUTURE FAVORITE:",
  "SERVICE FOR DREAMERS:",
  "EXCLUSIVE PREMIERE:",
];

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

export function parseTracklist(html) {
  const items = [...html.matchAll(/<(li|p)\b[^>]*>([\s\S]*?)<\/\1>/gi)]
    .map((match) => ({ tag: match[1].toLowerCase(), text: cleanHtml(match[2]).trim() }))
    .filter(({ tag, text }) => /^\d+\.\s/.test(text) || (tag === "li" && (text.includes(" – ") || /^ID\s*[-–—]\s*ID$/i.test(text))))
    .map(({ text }) => text);

  return items.map((item) => {
    let text = item.replace(/^\d+\.\s*/, "");
    for (const marker of TRACK_MARKERS) {
      text = text.replace(new RegExp(`^${marker}\\s*`, "i"), "");
    }

    const labelMatch = text.match(/\[([^\]]+)\]\s*$/);
    const label = labelMatch?.[1]?.trim() ?? "";
    text = text.replace(/\s*\[[^\]]+\]\s*$/, "").trim();

    text = text.replace(/^ID\s*[-–—]\s*ID$/i, "ID – ID");
    const separator = text.search(/ [–—-] /);
    const artist = (separator === -1 ? text : text.slice(0, separator)).trim();
    const title = (separator === -1 ? "" : text.slice(separator + 3)).trim();

    return { artist, title: title || artist, label };
  });
}

export function parseABGTTracklist(description) {
  const tracklistStart = description.indexOf("Tracklist:");
  const source = tracklistStart === -1
    ? description
    : description.slice(tracklistStart + "Tracklist:".length);

  const lines = source
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) =>
      /^\d{2}:\d{2}:\d{2}\s/.test(line) ||
      /^\(\d{2}:\d{2}(?::\d{2})?\)\s/.test(line),
    );

  return lines
    .map((line) =>
      line.replace(
        /^(?:\d{2}:\d{2}:\d{2}|\(\d{2}:\d{2}(?::\d{2})?\))\s*/,
        "",
      ),
    )
    .filter((line) => !/^Intro(?:\s|$)/i.test(line))
    .map((line) => {
      line = line.replace(
        /^(?:FIRST PLAY:|RECORD OF THE WEEK:|PUSH THE BUTTON:|FLASHBACK:|GUEST MIX:[^:]+:)\s*/i,
        "",
      );

      const labelMatch = line.match(/\(([^()]*)\)\s*$/);
      const label = labelMatch?.[1]?.trim() ?? "";
      line = line.replace(/\s*\([^()]*\)\s*$/, "").trim();

      const separator = line.indexOf(" - ");
      const artist = (separator === -1 ? line : line.slice(0, separator)).trim();
      const title = (separator === -1 ? "" : line.slice(separator + 3)).trim();

      return { artist, title: title || artist, label };
    })
    .filter((track) => track.artist && track.title);
}

function spotifyEntity(html) {
  const match = html.match(
    /<script[^>]*id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/,
  );
  if (!match) return null;
  return JSON.parse(match[1])?.props?.pageProps?.state?.data?.entity;
}

export function parseSpotifyTracklist(html) {
  const tracks = spotifyEntity(html)?.trackList ?? [];
  return tracks.map((track) => ({
    artist: track.subtitle ?? "",
    title: track.title ?? "",
    label: "",
    spotifyUrl: track.uri?.startsWith("spotify:track:")
      ? `https://open.spotify.com/track/${track.uri.slice("spotify:track:".length)}`
      : null,
  }));
}

function normalizeMatchText(value) {
  return String(value)
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function spotifyTitleKey(title) {
  return normalizeMatchText(
    String(title)
      .replace(/\s*\(ASOT\s+\d+\)/gi, "")
      .replace(/\s*\[(Tune Of The Week|Service For Dreamers|Progressive Pick|Future Favorite)\]$/i, ""),
  );
}

function spotifyTrackKey(track) {
  const title = spotifyTitleKey(track.title);
  const artists = track.artist.split(/(?:\s+(?:feat\.?|ft\.?|x|&|vs\.?)\s+|,\s+)/i)
    .map(normalizeMatchText)
    .filter((artist, index) => !index || !title.includes(artist + " remix"));
  return artists.join("|") + "|" + title;
}

export function attachSpotifyUrls(tracklist, spotifyTracks) {
  const spotifyByKey = new Map();
  spotifyTracks.forEach((track) => {
    const key = spotifyTrackKey(track);
    if (track.spotifyUrl?.includes("/track/") && !spotifyByKey.has(key)) {
      spotifyByKey.set(key, track.spotifyUrl);
    }
  });

  return tracklist.map((track) => {
    const key = spotifyTrackKey(track);
    const exact = /\bid\b/i.test(key) ? null : spotifyByKey.get(key);
    return { ...track, spotifyUrl: exact ?? track.spotifyUrl ?? getSpotifySearchUrl(track) };
  });
}

export function getSpotifySearchUrl(track) {
  return `https://open.spotify.com/search/${encodeURIComponent(
    `${track.artist} ${track.title}`,
  )}`;
}

let spotifyAccessToken;
let spotifyTokenExpiresAt = 0;

async function getSpotifyAccessToken(fetchImpl) {
  const clientId = process.env.SPOTIFY_CLIENT_ID;
  const clientSecret = process.env.SPOTIFY_CLIENT_SECRET;
  if (!clientId || !clientSecret) return null;

  if (spotifyAccessToken && Date.now() < spotifyTokenExpiresAt) {
    return spotifyAccessToken;
  }

  const credentials = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
  const response = await fetchImpl("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: {
      Authorization: `Basic ${credentials}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
  });
  if (!response.ok) return null;

  const data = await response.json();
  spotifyAccessToken = data.access_token;
  spotifyTokenExpiresAt = Date.now() + (data.expires_in - 60) * 1000;
  return spotifyAccessToken;
}

export async function fetchSpotifyTrackUrl(track, fetchImpl = fetch) {
  const token = await getSpotifyAccessToken(fetchImpl);
  if (!token) return null;

  const query = encodeURIComponent(`${track.artist} ${track.title}`);
  const response = await fetchImpl(
    `https://api.spotify.com/v1/search?q=${query}&type=track&limit=5`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  if (!response.ok) return null;

  const data = await response.json();
  const expectedKey = spotifyTrackKey(track);
  const match = (data.tracks?.items ?? []).find((item) => {
    const itemKey = spotifyTrackKey({
      artist: item.artists?.map((artist) => artist.name).join(", ") ?? "",
      title: item.name ?? "",
    });
    return itemKey === expectedKey;
  });

  return match?.external_urls?.spotify ?? null;
}

function normalizeTrack(track) {
  return [track.artist, track.title].map(normalizeMatchText).join("|");
}

export function aggregateStats(episodes, updatedAt) {
  const byYear = {};
  const tracksByKey = new Map();

  for (const episode of episodes) {
    const year = episode.date.slice(0, 4);
    byYear[year] ??= { totalEpisodes: 0, totalTrackplays: 0, tracks: [] };
    const yearData = byYear[year];
    yearData.totalEpisodes += 1;
    yearData.totalTrackplays += episode.tracklist.length;

    for (const [index, track] of episode.tracklist.entries()) {
      const occurrence = isId(track)
        ? { show: episode.show, date: episode.date, number: episode.number, position: index + 1 }
        : null;
      const key = occurrence ? null : year + "|" + normalizeTrack(track);
      let entry = tracksByKey.get(key);
      if (!entry) {
        entry = {
          artist: track.artist,
          title: track.title,
          plays: 0,
          shows: [],
          perShow: {},
          spotifyUrl: track.spotifyUrl ?? null,
        };
        if (occurrence) entry.occurrence = occurrence;
        else tracksByKey.set(key, entry);
        yearData.tracks.push(entry);
      }
      entry.plays += 1;
      if (!entry.shows.includes(episode.show)) entry.shows.push(episode.show);
      entry.perShow[episode.show] = (entry.perShow[episode.show] ?? 0) + 1;
      if (
        track.spotifyUrl &&
        (!entry.spotifyUrl ||
          entry.spotifyUrl.includes("/search/") &&
            track.spotifyUrl.includes("/track/"))
      ) {
        entry.spotifyUrl = track.spotifyUrl;
      }
    }
  }

  for (const yearData of Object.values(byYear)) {
    yearData.tracks.sort((a, b) => b.plays - a.plays || a.title.localeCompare(b.title));
  }

  for (const year of ["2027", "2026"]) {
    byYear[year] ??= { totalEpisodes: 0, totalTrackplays: 0, tracks: [] };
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
  asot: ["UCu5jfQcpRLm9xhmlSd5S8xw", "UCalCDSmZAYD73tqVZ4l8yJg"],
  abgt: [ABGT_CHANNEL],
};

const showTitles = {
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
  const pattern = showId === "asot"
    ? /^(?:A State of Trance (?:Episode )?|ASOT\s*#?)(\d{4})\b/i
    : /^(?:Above & Beyond: )?Group Therapy (\d{3,4})\b/i;
  return Number(title?.match(pattern)?.[1]);
}

function parsePlayer(watch) {
  const match = watch.match(/ytInitialPlayerResponse\s*=\s*(\{.+?\});<\/script>/);
  if (!match) throw new Error("Video metadata unavailable");
  return JSON.parse(match[1]);
}

// Only the verified watch page can assert LIVE. A card, a title containing
// "live", and the planned start time alone are insufficient.
export function broadcastEvent(showId, channel, videoId, player, now, scheduled) {
  const details = player.videoDetails;
  if (details?.channelId !== channel || !streamChannels[showId].includes(channel) ||
      details.videoId !== videoId || !showTitles[showId].test(details.title)) return null;
  const live = player.microformat?.playerMicroformatRenderer?.liveBroadcastDetails;
  const slate = player.playabilityStatus?.liveStreamability?.liveStreamabilityRenderer
    ?.offlineSlate?.liveStreamOfflineSlateRenderer;
  const start = live?.startTimestamp ? Date.parse(live.startTimestamp)
    : Number(slate?.scheduledStartTime ?? scheduled) * 1000;
  if (!Number.isFinite(start) || start > +now + 8 * 86400000 || start < +now - 86400000) return null;
  const event = { title: details.title, videoId, startsAt: new Date(start).toISOString() };
  const number = episodeNumber(showId, details.title);
  if (number) event.number = number;
  const end = Date.parse(live?.endTimestamp);
  if (end >= start && end <= +now) return { ...event, endedAt: new Date(end).toISOString() };
  if (start > +now) return event;
  const onAir = live?.isLiveNow === true || details.isLive === true;
  if (!onAir && !details.isUpcoming && !slate) return null;
  return { ...event, status: onAir ? "live" : "waiting", observedAt: now.toISOString() };
}

async function findAnnouncement(showId, channel, now, fetchImpl, missing, events) {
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
    if (!videoId || !showTitles[showId].test(title)) continue;
    // The newest listing may lack a schedule badge. Verify its actual broadcast time.
    const scheduled = video?.upcomingEventData ||
      /UPCOMING|Scheduled for|Premieres|Notify me/i.test(JSON.stringify(content));
    const episode = missing.get(episodeNumber(showId, title));
    if (!episode && checkedLatest && !scheduled &&
        !/BADGE_STYLE_TYPE_LIVE_NOW|LIVE_NOW|LIVE_STREAM_TYPE_LIVE/.test(JSON.stringify(content))) continue;
    checkedLatest = true;

    const watch = await youtubeHtml("watch?v=" + videoId, fetchImpl);
    const player = parsePlayer(watch);
    const details = player.videoDetails;
    if (details?.channelId !== channel || details.videoId !== videoId ||
        !showTitles[showId].test(details.title)) continue;
    const live = player.microformat?.playerMicroformatRenderer?.liveBroadcastDetails;
    const offline = player.playabilityStatus?.liveStreamability?.liveStreamabilityRenderer
      ?.offlineSlate?.liveStreamOfflineSlateRenderer;
    const start = live?.startTimestamp
      ? Date.parse(live.startTimestamp)
      : Number(offline?.scheduledStartTime ?? video?.upcomingEventData?.startTime) * 1000;
    const published = player.microformat?.playerMicroformatRenderer?.publishDate;
    const date = (live?.startTimestamp ?? published)?.slice(0, 10);
    if (episode && episode.number === episodeNumber(showId, details.title) &&
        episode.date === date && !(start > now.getTime()) && !episode.broadcast) {
      episode.broadcast = { title: details.title, videoId };
    }
    const event = broadcastEvent(showId, channel, videoId, player, now, video?.upcomingEventData?.startTime);
    if (event) events.push(event);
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
    const line = raw.trim();
    const match = line.match(/^\(?(?:(\d{1,2}):)?(\d{1,2}):([0-5]\d)\)?\s+(.+)$/);
    if (!match || (match[1] && Number(match[2]) >= 60)) continue;
    const seconds = Number(match[1] ?? 0) * 3600 + Number(match[2]) * 60 + Number(match[3]);
    if (seconds >= episode.broadcast.durationSeconds || seconds <= previous) continue;
    let key;
    if (episode.show === "abgt") {
      const [track] = parseABGTTracklist(line);
      if (!track) continue;
      key = credits(track);
    } else {
      let text = match[4];
      for (const marker of TRACK_MARKERS) {
        if (text.toUpperCase().startsWith(marker)) text = text.slice(marker.length).trim();
      }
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
      matches.forEach((track, i) => { track.startSeconds = starts[i]; });
    }
  }
}

// Read only the linked official recording, never an estimated or live runtime.
export async function updateDurations(shows, episodes, fetchImpl) {
  const pending = shows.shows.map(show => ({ ...show.nextEpisode, show: show.id }));
  const missing = [...pending, ...episodes].filter(entry =>
    entry.broadcast && (!entry.broadcast.durationSeconds || (entry.tracklist && !entry.broadcast.chaptersChecked)) &&
    /^[\w-]{11}$/.test(entry.broadcast.videoId));
  let changed = false;
  for (const episode of missing.slice(0, 10)) {
    const { show, broadcast } = episode;
    try {
      const html = await youtubeHtml("watch?v=" + broadcast.videoId, fetchImpl);
      const { videoDetails: video } = parsePlayer(html);
      const seconds = Number(video?.lengthSeconds);
      if (video?.videoId !== broadcast.videoId || !streamChannels[show].includes(video.channelId) ||
          video.isLive || video.isUpcoming || !Number.isSafeInteger(seconds) || seconds <= 0) continue;
      if (broadcast.durationSeconds !== seconds) {
        broadcast.durationSeconds = seconds;
        changed = true;
      }
      if (episode.tracklist && video.shortDescription?.trim()) {
        attachChapters(episode, video.shortDescription);
        broadcast.chaptersChecked = true;
        changed = true;
      }
    } catch (error) {
      console.warn(`Recording details unavailable for ${broadcast.videoId}. ${error.message}`);
    }
  }
  return changed;
}

export async function updateAnnouncements(shows, now, fetchImpl, episodes = []) {
  let changed = false;
  for (const show of shows.shows) {
    const missing = new Map(episodes
      .filter((entry) => entry.show === show.id && entry.number && !entry.broadcast)
      .map((entry) => [entry.number, entry]));
    const pending = show.nextEpisode;
    if (pending && !pending.broadcast && pending.date <= now.toISOString().slice(0, 10)) {
      missing.set(pending.number, pending);
    }
    const events = [];
    const previous = show.announcement;
    const results = await Promise.allSettled(streamChannels[show.id].map(
      (channel) => findAnnouncement(show.id, channel, now, fetchImpl, missing, events),
    ));
    if ([...missing.values()].some((entry) => entry.broadcast)) changed = true;
    for (const result of results) {
      if (result.status === "rejected") {
        console.warn(`::warning::${show.id} schedule unavailable. ${result.reason.message}`);
      }
    }
    // Scheduled videos sometimes disappear from the Streams tab at kickoff.
    // Recheck the known URL directly, still verifying the channel and title.
    if (previous && !events.some(item => item.videoId === previous.videoId)) {
      try {
        const player = parsePlayer(await youtubeHtml("watch?v=" + previous.videoId, fetchImpl));
        const channel = player.videoDetails?.channelId;
        const item = broadcastEvent(show.id, channel, previous.videoId, player, now);
        if (item) events.push(item);
      } catch (error) {
        console.warn("Stream check unavailable.", error.message);
      }
    }
    const eligible = events.filter(item => !item.number || item.number >= pending?.number);
    const ended = eligible.filter(item => item.endedAt).sort((a, b) => b.endedAt.localeCompare(a.endedAt))[0];
    if (ended && (!show.lastBroadcast?.endedAt || ended.endedAt > show.lastBroadcast.endedAt)) {
      show.lastBroadcast = ended;
      changed = true;
    }
    if (show.lastBroadcast?.number < pending?.number) {
      delete show.lastBroadcast;
      changed = true;
    }
    const next = eligible.filter(item => !item.endedAt)
      .sort((a, b) => Number(b.status === "live") - Number(a.status === "live") ||
        a.startsAt.localeCompare(b.startsAt))[0];
    if (next && JSON.stringify(previous) !== JSON.stringify(next)) {
      show.announcement = next;
      changed = true;
    } else if (!next && previous) {
      const start = Date.parse(previous.startsAt);
      const expired = TranceSchedule.estimatedEnd(start, previous.observedAt) <= +now;
      const withdrawn = start > +now && results.every(result => result.status === "fulfilled");
      if (ended?.videoId === previous.videoId || expired || withdrawn) {
        // Retain a moved slot even when the final metadata fetch failed.
        if (expired && !ended && previous.number >= pending?.number && !show.lastBroadcast?.endedAt) {
          show.lastBroadcast = previous;
        }
        delete show.announcement;
        changed = true;
      }
    }
  }
  return changed;
}

function findYouTubeVideo(data, episodeNumber) {
  const stack = [data];

  while (stack.length) {
    const value = stack.pop();
    if (!value || typeof value !== "object") continue;

    const owner = value.ownerText?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.browseId;
    if (typeof value.videoId === "string" && owner === ABGT_CHANNEL) {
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
  // ASOT published 1271 under a duplicate slug for 1269.
  const slug = number === 1271 ? "1269-2" : number;
  return "https://www.astateoftrance.com/listen-now-asot-" + slug + "/";
}

async function asotPage(number, fetchImpl) {
  const response = await fetchImpl(asotUrl(number));
  if (response.status === 404) return null;
  if (!response.ok) throw new Error("ASOT " + number + " returned " + response.status);

  const html = await response.text();
  const pageTitle = cleanHtml(html.match(/<title>([\s\S]*?)<\/title>/i)?.[1] ?? "");
  if (!new RegExp("\\bASOT\\s+" + number + "\\b", "i").test(pageTitle)) {
    throw new Error("Unexpected page for ASOT " + number);
  }
  return html;
}

export async function fetchASOTEpisode(number, fetchImpl = fetch, { airDate, enrichSpotify = false } = {}) {
  const html = await asotPage(number, fetchImpl);
  if (!html) return null;
  const tracklist = parseTracklist(html);
  if (!tracklist.length) return null;
  let spotifyTracks = [];
  const spotifyMatch = html.match(
    /open\.spotify\.com\/embed\/album\/([A-Za-z0-9]+)/,
  );

  if (enrichSpotify && spotifyMatch) {
    try {
      const spotifyResponse = await fetchImpl(
        `https://open.spotify.com/embed/album/${spotifyMatch[1]}`,
      );
      if (!spotifyResponse.ok) throw new Error(`HTTP ${spotifyResponse.status}`);
      spotifyTracks = parseSpotifyTracklist(await spotifyResponse.text());
    } catch (error) {
      console.warn(`Spotify embed for ASOT ${number} unavailable. ${error.message}`);
    }
  }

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
    tracklist: attachSpotifyUrls(tracklist, spotifyTracks),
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
    const videoId = entry.match(/<yt:videoId>([\w-]+)<\/yt:videoId>/)?.[1];
    if (videoId) episode.broadcast = { title, videoId };
    return episode;
  }
  return null;
}

async function addABGTSpotifyLinks(episode, fetchImpl) {
  const tracklist = await Promise.all(
    episode.tracklist.map(async (track) => {
      const exact = await fetchSpotifyTrackUrl(track, fetchImpl).catch(() => null);
      return { ...track, spotifyUrl: exact ?? getSpotifySearchUrl(track) };
    }),
  );
  return { ...episode, tracklist };
}

async function fetchABGTVideo(number, fetchImpl) {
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
  const episode = await readABGTVideo(broadcast.videoId, number, fetchImpl);
  return { ...episode, broadcast };
}

async function readABGTVideo(videoId, number, fetchImpl) {
  const watchResponse = await fetchImpl(`https://www.youtube.com/watch?v=${videoId}`, {
    headers: { "User-Agent": "Mozilla/5.0" },
  });
  if (!watchResponse.ok) {
    throw new Error(`YouTube ABGT ${number} returned ${watchResponse.status}`);
  }

  const watchHtml = await watchResponse.text();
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

  return { show: "abgt", number, date: dateMatch[1], tracklist };
}

export async function fetchABGTEpisode(number, fetchImpl = fetch) {
  const episode = await fetchABGTVideo(number, fetchImpl);
  return addABGTSpotifyLinks(episode, fetchImpl);
}

export async function fetchNewYearSpecial(fetchImpl = fetch) {
  const episode = await readABGTVideo("tnHqqsZ_OqI", null, fetchImpl);
  if (episode.date !== "2026-01-02") throw new Error("Unexpected ABGT special date.");
  return addABGTSpotifyLinks({ ...episode, title: "Best of 2025 · Part 2" }, fetchImpl);
}

export async function fetchNextABGTEpisode(number, fetchImpl = fetch) {
  // The channel feed includes tracklists for recent uploads only.
  let episode;
  try {
    const response = await fetchImpl(ABGT_FEED, {
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error(`YouTube feed returned ${response.status}.`);
    episode = parseABGTFeed(await response.text(), number);
  } catch (error) {
    console.warn(`ABGT ${number} feed unavailable. ${error.message}`);
  }
  if (!episode) {
    try {
      episode = await fetchABGTVideo(number, fetchImpl);
    } catch (error) {
      console.warn(`::warning::Skipping ABGT ${number} this run. ${error.message}`);
      return null;
    }
  }
  return {
    ...episode,
    tracklist: episode.tracklist.map(track => ({ ...track, spotifyUrl: getSpotifySearchUrl(track) })),
  };
}

export function advanceSchedule(show, episode) {
  const { number, date } = episode;
  if (!Number.isInteger(number) || show.latestEpisode.number >= number) return;
  show.latestEpisode = { number, title: `${show.name} ${number}`, date };
  show.nextEpisode = {
    number: number + 1,
    title: `${show.name} ${number + 1}`,
    date: addDays(date, 7),
  };
}

// Keep discovery and reconciliation separate from writing the published files.
export async function collectEpisodes(shows, episodes, today, fetchImpl, now) {
  const summary = [];
  let changed = false;

  for (const show of shows.shows) {
    const name = show.id.toUpperCase();
    if (show.nextEpisode.date > today) {
      summary.push(
        `${name} is current through ${show.latestEpisode.number}. Next due ${show.nextEpisode.date}.`,
      );
      continue;
    }

    while (show.nextEpisode.date <= today) {
      const next = show.nextEpisode;
      if (next.number !== show.latestEpisode.number + 1) {
        throw new Error(`Inconsistent ${name} schedule at episode ${next.number}.`);
      }
      if (now && !TranceSchedule.slot(show, next.date, +now).finished) {
        summary.push(name + " " + next.number + " has not finished yet.");
        break;
      }
      let episode;
      try {
        episode = show.id === "asot"
          ? await fetchASOTEpisode(next.number, fetchImpl, { airDate: next.date })
          : await fetchNextABGTEpisode(next.number, fetchImpl);
      } catch (error) {
        console.warn(`::warning::${name} ${next.number} unavailable. ${error.message}`);
      }
      if (!episode || episode.date > today || episode.date <= show.latestEpisode.date) {
        const pending = `${name} ${next.number} pending. Latest saved episode is ${show.latestEpisode.number}.`;
        console.warn(`::warning::${pending}`);
        summary.push(pending);
        break;
      }

      if (next.broadcast && next.date === episode.date &&
          (!episode.broadcast || episode.broadcast.videoId === next.broadcast.videoId)) {
        episode.broadcast = next.broadcast;
      }
      const existing = episodes.findIndex(
        (item) => item.show === show.id && item.number === episode.number,
      );
      if (existing === -1) episodes.push(episode);
      else episodes[existing] = episode;
      changed = true;
      advanceSchedule(show, episode);
      summary.push(name + " " + episode.number + " added with " + episode.tracklist.length + " tracks.");
    }
  }
  return { changed, summary };
}

function episodeChapters(episode, video) {
  const { show } = episode;
  if (!video.shortDescription || !(Number(video.lengthSeconds) > 0)) return [];
  const tracks = [];
  let previous = -1;
  for (const line of video.shortDescription.split(/\r?\n/)) {
    const match = line.trim().match(/^\(?(?:(\d{1,2}):)?(\d{1,2}):([0-5]\d)\)?\s+(.+)$/);
    if (!match) continue;
    const seconds = Number(match[1] ?? 0) * 3600 + Number(match[2]) * 60 + Number(match[3]);
    if (seconds <= previous || seconds >= Number(video.lengthSeconds) ||
        (match[1] && Number(match[2]) >= 60)) {
      tracks.push(null);
      continue;
    }
    previous = seconds;
    let track;
    if (show === "abgt") {
      [track] = parseABGTTracklist(line.trim());
    } else {
      let text = match[4];
      for (const marker of TRACK_MARKERS) {
        if (text.toUpperCase().startsWith(marker)) text = text.slice(marker.length).trim();
      }
      const pair = text.match(/^(.+?)\s+[-–—]\s+(.+)$/);
      if (pair) track = { artist: pair[1].trim(), title: pair[2].trim() };
    }
    tracks.push(track ? { ...track, startSeconds: seconds } : null);
  }
  return tracks;
}

function albumCredits(html, albumId, number) {
  const entity = spotifyEntity(html);
  if (entity?.uri !== "spotify:album:" + albumId ||
      !new RegExp("^ASOT " + number + "\\b", "i").test(entity.name)) return [];
  const tracks = [];
  for (const item of entity.trackList ?? []) {
    if (/^A State of Trance .* - Outro/i.test(item.title)) break;
    const title = item.title.replace(new RegExp(" \\(ASOT " + number + "\\)", "i"), "")
      .replace(/\s*[([]Mixed[)\]]/i, "")
      .replace(/\s*\[(Tune Of The Week|Service For Dreamers|Progressive Pick|Future Favorite)\]$/i, "")
      .replace(/ - (.+(?:Mix|Remix|Edit|Rework))$/i, " ($1)");
    // Spotify includes remixers as artists. Remove only an exact trailing
    // remixer credit already present in the version name.
    const artists = (item.subtitle ?? "").split(/,\s*/);
    const remix = title.match(/\((.+) remix\)$/i);
    if (artists.length > 1 && remix && normalizeMatchText(artists.at(-1)) === normalizeMatchText(remix[1])) {
      artists.pop();
    }
    const artist = artists.join(", ");
    tracks.push(artist && title ? { title, artist } : null);
  }
  return tracks;
}

export async function reviewEpisode(episode, checkedAt, fetchImpl, discover = false) {
  if (!Number.isInteger(episode.number)) return [];
  const sources = [];
  const id = episode.broadcast?.videoId;
  if (/^[\w-]{11}$/.test(id ?? "")) {
    const path = "watch?v=" + id;
    const { videoDetails } = parsePlayer(await youtubeHtml(path, fetchImpl));
    if (videoDetails?.videoId !== id || videoDetails.isLive || videoDetails.isUpcoming || !streamChannels[episode.show].includes(videoDetails.channelId) ||
        episodeNumber(episode.show, videoDetails.title) !== episode.number) return [];
    const tracks = episodeChapters(episode, videoDetails);
    if (!tracks.length && episode.show === "abgt") return [];
    if (tracks.length) sources.push({ kind: "youtube", url: "https://www.youtube.com/" + path, tracks });
  }
  if (episode.show === "abgt" && !sources.length) return [];
  if (episode.show === "asot") {
    const html = await asotPage(episode.number, fetchImpl);
    if (!html) return [];
    sources.push({ kind: "article", url: asotUrl(episode.number), tracks: parseTracklist(html) });
    const album = html.match(/https:\/\/open\.spotify\.com\/embed\/album\/([a-zA-Z0-9]{22})\b/)?.[1];
    if (album) {
      const response = await fetchImpl("https://open.spotify.com/embed/album/" + album);
      if (response.ok) {
        const tracks = albumCredits(await response.text(), album, episode.number);
        if (tracks.length) sources.push({ kind: "album", url: "https://open.spotify.com/album/" + album, tracks });
      }
    }
  }
  let url = albumUrl(episode);
  if (!url && discover) {
    try {
      url = await discoverAlbum(episode, fetchImpl);
    } catch (error) {
      console.warn("Optional catalog lookup unavailable.", error.message);
    }
  }
  if (url) {
    const response = await fetchImpl(url);
    if (response.ok) {
      const tracks = appleCredits(episode, await response.text(), url);
      if (tracks.length) sources.push({ kind: "apple", url, tracks });
    }
  }
  const changes = resolveIds(episode, sources, checkedAt);
  for (const { replacement } of changes) replacement.spotifyUrl = getSpotifySearchUrl(replacement);
  return changes;
}

export function dueForReview(episode, now) {
  const day = Math.floor(now.getTime() / 86400000);
  const age = day - Date.parse(episode.date) / 86400000;
  return age <= 28 || (episode.number ?? 0) % 7 === day % 7;
}

export async function reviewIds(episodes, now, request, all = false) {
  const queue = episodes.filter(e => e.tracklist.some(isId) && (all || dueForReview(e, now)));
  // Rotate a bounded number of optional catalog searches. All due episodes
  // still get their primary source checks, including newly imported ones.
  const unpinned = queue.filter(e => !albumUrl(e) && e.number);
  const offset = Math.floor(now.getTime() / (7 * 86400000)) % Math.max(1, unpinned.length);
  const lookups = new Set([...unpinned.slice(offset), ...unpinned.slice(0, offset)].slice(0, 6));
  let resolved = 0, failed = 0, index = 0;
  const summary = [];
  const deadline = Date.now() + (all ? 600000 : 240000);
  async function worker() {
    while (index < queue.length && Date.now() < deadline) {
      const episode = queue[index++];
      const name = episode.show.toUpperCase() + " " + episode.number;
      try {
        const changes = await reviewEpisode(episode, now.toISOString(), request, lookups.has(episode));
        resolved += changes.length;
        if (changes.length) summary.push(name + " resolved positions " + changes.map(c => c.index + 1).join(", "));
      } catch (error) {
        failed++;
        console.warn(`::warning::${name} ID review unavailable. ${error.message}`);
      }
    }
  }
  await Promise.all([worker(), worker(), worker()]);
  summary.unshift(`ID review: ${index} episodes attempted, ${resolved} tracks resolved, ${failed} errors, ${queue.length - index} deferred.`);
  return { changed: resolved > 0, summary };
}

export async function updateData({ fetchImpl = fetch, now = new Date(), directory = "./data", reviewAll = false } = {}) {
  const updatedAt = now.toISOString();
  const [shows, episodes] = await Promise.all([
    readFile(`${directory}/shows.json`, "utf8").then(JSON.parse),
    readFile(`${directory}/episodes.json`, "utf8").then(JSON.parse),
  ]);
  const request = (url, options) =>
    fetchImpl(url, { signal: AbortSignal.timeout(20000), ...options });
  const announced = await updateAnnouncements(shows, now, request, episodes);
  const result = await collectEpisodes(shows, episodes, updatedAt.slice(0, 10), request, now);
  if (announced) {
    result.changed = true;
    result.summary.push("Updated official broadcast details.");
  }
  if (await updateDurations(shows, episodes, request)) {
    result.changed = true;
    result.summary.push("Updated recording durations and track timestamps.");
  }
  const review = await reviewIds(episodes, now, request, reviewAll);
  result.changed ||= review.changed;
  result.summary.push(...review.summary);
  // A completed check can legitimately leave all episode data unchanged.
  shows.checkedAt = updatedAt;
  if (!result.changed) {
    result.summary.push("No data changes. Recorded the check time only.");
    await writeFile(`${directory}/shows.json`, `${JSON.stringify(shows, null, 2)}\n`);
    return result;
  }

  shows.updatedAt = updatedAt;
  const stats = aggregateStats(episodes, updatedAt);
  await Promise.all([
    writeFile(`${directory}/shows.json`, `${JSON.stringify(shows, null, 2)}\n`),
    writeFile(`${directory}/episodes.json`, `${JSON.stringify(episodes, null, 2)}\n`),
    writeFile(`${directory}/stats.json`, `${JSON.stringify(stats, null, 2)}\n`),
  ]);

  return result;
}

// Status checks leave the full import timestamps, episodes and statistics alone.
export async function checkBroadcasts({ now = new Date(), directory = "./data", fetchImpl = fetch } = {}) {
  const path = directory + "/shows.json";
  const shows = JSON.parse(await readFile(path, "utf8"));
  const request = (url, options) => fetchImpl(url, { signal: AbortSignal.timeout(15000), ...options });
  const changed = await updateAnnouncements(shows, now, request);
  if (changed) await writeFile(path, JSON.stringify(shows, null, 2) + "\n");
  return { summary: [changed ? "Updated broadcast status." : "No broadcast changes."] };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { summary } = process.argv.includes("--broadcasts-only")
    ? await checkBroadcasts()
    : await updateData({ reviewAll: process.argv.includes("--review-all-ids") });
  const report = summary.map((line) => `- ${line}\n`).join("");
  console.log(report);
  if (process.env.GITHUB_STEP_SUMMARY) {
    await appendFile(process.env.GITHUB_STEP_SUMMARY, report);
  }
}
