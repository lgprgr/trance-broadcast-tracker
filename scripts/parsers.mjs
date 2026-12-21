import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { sources, iso, mediaAllowed } from "./config.mjs";
import { gdjbEpisode } from "./gdjb.mjs";
import { cleanHtml, decodeHtml, splitCredit, parseABGTTracklist, parseTracklist, fsoeEpisode } from "./update-data.mjs";
import { SourceError } from "./request.mjs";

export const digest = value => createHash("sha256").update(value).digest("hex").slice(0, 24);
export function seconds(value) {
  const parts = String(value).split(":");
  if (!/^\d+(?::[0-5]\d){0,2}$/.test(value)) return;
  return parts.reduce((time, n) => time * 60 + Number(n), 0);
}
const plain = text => decodeHtml(text.replace(/<br\b[^>]*>|<\/(?:li|div|p)>/gi, "\n")
  .replace(/<[^>]*>/g, "")).replace(/\u00a0/g, " ").trim();
const clock = /^\[?\(?(?:(?:\d{1,3}:)?\d{1,3}:[0-5]\d)\)?\]?(?:\s+|$)/;
function untimed(line) {
  const match = line.match(clock);
  if (!match) return { text: line };
  return { text: line.slice(match[0].length), startSeconds: seconds(match[0].replace(/[^\d:]/g, "")) };
}
function identified(value) {
  const label = value.match(/\s+\[([^\]]+)\]\s*$/);
  const pair = splitCredit((label ? value.slice(0, label.index) : value).trim());
  if (!pair) throw new SourceError("credit");
  return { ...pair, ...(label && { label: label[1] }) };
}

export function checkedList(tracks) {
  if (!tracks?.length) throw new SourceError("layout");
  const songs = tracks.filter(t => !TranceStats.isAsotTheme(t));
  if (songs.length < 10 || !songs.some(t => !TranceStats.isIdTrack(t))) throw new SourceError("fragment");
  if (tracks.length > 500 || tracks.some(t => !t.artist || !t.title || /https?:\/\/|<[^>]+>/.test(t.artist + t.title))) {
    throw new SourceError("credit");
  }
  const half = tracks.length / 2;
  if (Number.isInteger(half) && tracks.slice(0, half).every((t, i) =>
    TranceStats.trackKey(t) === TranceStats.trackKey(tracks[half + i]))) throw new SourceError("duplicate");
  return tracks;
}

export function parseNotes(id, raw) {
  if (!raw?.trim()) return;
  if (id === "abgt") {
    const tracks = parseABGTTracklist(raw, true);
    if (tracks.length) return checkedList(tracks);
  }
  const body = plain(raw).replace(/^(\d+\.\s*)Soundtrack Selection:[^\n]*\n+/gim, "$1").split(/(?:track\s*list|playlist)\s*:\s*/i).at(-1);
  const tracks = [];
  let sequence, guest, lastTime = -1;
  for (const rawLine of body.split(/\r?\n/)) {
    let line = rawLine.trim();
    if (!line) continue;
    const heading = line.match(/^guest mix(?: by)?[: ]+(.+?)\s*:?\s*$/i);
    if (heading && !/ [-–—] /.test(line)) {
      guest = heading[1];
      sequence = undefined;
      continue;
    }
    const before = untimed(line);
    const index = before.text.match(/^(\d{1,3})(?:[.)]\s*|\s+)(?=\S)/);
    const parsed = untimed(index ? before.text.slice(index[0].length).trim() : before.text);
    const startSeconds = before.startSeconds ?? parsed.startSeconds;
    line = parsed.text.replace(/^\s*[-–—]\s+/, "");
    if (index) {
      if (sequence != null && +index[1] !== sequence + 1) throw new SourceError("numbering");
      sequence = +index[1];
    } else if (startSeconds == null && !/^[^:]+ [-–—] .+/.test(line)) continue;
    if (startSeconds != null && startSeconds <= lastTime) throw new SourceError("duplicate");
    if (startSeconds != null) lastTime = startSeconds;
    if (/^(?:intro|outro)$/i.test(line)) continue;
    if (!index && startSeconds == null && /https?:|^follow |subscribe/i.test(line)) continue;
    tracks.push({ ...identified(line), ...(guest && { guest }), ...(startSeconds != null && { startSeconds }) });
  }
  if (!tracks.length && !/track\s*list|playlist|^\d+[.:]/im.test(raw)) return;
  return checkedList(tracks);
}

export function numberOf(id, title) {
  if (!title || id === "gdjb" || /journey to |best of \d{4}/i.test(title) && id === "abgt") return null;
  const alias = sources[id].alias.exec(title);
  const rest = alias ? title.slice(alias.index + alias[0].length) : title;
  const raw = rest.match(/^[\s:#|–-]*(?:(?:episode|ep\.?|vol\.?|podcast|radio|no\.)\s*#?\s*)?(\d{1,4})(?!\d|[.]\d)\b/i)?.[1]
    ?? title.match(/\b(?:episode|podcast|vol\.?)\s*#?(\d{1,4})\b/i)?.[1];
  return +raw && (+raw < 2000 || +raw > 2099) ? +raw : null;
}

export function parseFeed(id, xml, runReader = execFileSync) {
  let feed;
  const input = Buffer.from(xml);
  // Retry a stalled local reader once with the same bytes. Bad XML is final.
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      feed = JSON.parse(runReader("python3", [fileURLToPath(new URL("rss.py", import.meta.url))],
        { input, maxBuffer: 4000000, timeout: 6000, stdio: ["pipe", "pipe", "ignore"] }));
      break;
    } catch (error) {
      if (error.code !== "ETIMEDOUT") throw new SourceError("xml");
      if (attempt) throw new SourceError("xml-timeout");
    }
  }
  const config = sources[id];
  if (!(id === "perfecto" ? /perfecto podcast/i : config.alias).test(feed.title) ||
      !feed.author.toLowerCase().includes(TranceShows.shows[id].host.toLowerCase()) || !feed.items.length) {
    throw new SourceError("publisher");
  }
  const items = [];
  for (const item of feed.items) {
    const { title, guid, media, published, link, content, description, summary } = item;
    if (!title || !guid || !Number.isFinite(Date.parse(published)) ||
        !/(?:GMT|UTC|Z|[+-]\d\d:?\d\d)$/i.test(published)) continue;
    const durationSeconds = seconds(item.duration);
    const notes = content || description || summary;
    const number = numberOf(id, title);
    const audio = mediaAllowed(id, media.url) && /^audio\//.test(media.type) && durationSeconds >= 2400 &&
      (!media.length || Number(media.length) >= 5000000);
    const reference = id === "gdjb" && /^https:\/\/gdjb\.podbean\.com\/e\/[\w-]+\/$/.test(link) ? link : config.feed;
    items.push({ provider: "rss", external: digest(guid), title, number, published: iso(Date.parse(published)),
      durationSeconds, reference, notes, description, content, ...(audio && { audio: media.url }) });
  }
  if (!items.length) throw new SourceError("layout");
  return { title: feed.title, author: feed.author, items, rejected: feed.items.length - items.length };
}

export function rssTracks(id, item) {
  if (sources[id].primary !== "rss" || !item.notes) return;
  const text = plain(item.notes);
  const confirmation = id === "ptr" ? text.match(/pure trance radio (?:episode |podcast )?#?(\d+)/i) :
    id === "perfecto" ? text.match(/playlist\s*:\s*(?:episode )?#?(\d+)/i) : null;
  if (confirmation && +confirmation[1] !== item.number) throw new SourceError("conflict");
  if ((id === "ptr" || id === "perfecto") && !confirmation && item.number) throw new SourceError("unconfirmed");
  if (/(?:read more|show more|continue reading|\.\.\.|…)\s*$/i.test(text)) throw new SourceError("fragment");
  if (id === "gdjb") {
    if (!/tracklist|^\d+\.\s/im.test(text)) return;
    return checkedList(gdjbEpisode(item.date, item.reference, item.title, item.notes).tracklist);
  }
  return parseNotes(id, item.notes);
}

export function articleLinks(id, html) {
  const links = new Map();
  const pattern = id === "asot" ? /href="(https:\/\/www\.astateoftrance\.com\/[\w-]*asot-?(\d{4})[\w-]*\/)"/gi :
    /href="(\/blogs\/blog\/future-sound-of-egypt-(\d+)-[\w-]+)"/gi;
  for (const [, path, number] of html.matchAll(pattern)) {
    links.set(+number, new URL(path, sources[id].index).href);
  }
  if (!links.size) throw new SourceError("layout");
  return links;
}
export function articleTracks(entry, html, url) {
  const { show, number } = entry;
  if (show === "asot") {
    if (numberOf(show, cleanHtml(html.match(/<title>(.*?)<\/title>/is)?.[1] ?? "")) !== number) {
      throw new SourceError("conflict");
    }
    return checkedList(parseTracklist(html, number));
  }
  return checkedList(fsoeEpisode(entry, html, url)?.tracklist);
}

export function cueListings(id, html) {
  const config = sources[id], entries = [];
  for (const [, path, label] of html.matchAll(/href="(\/\?page=tracklist[^"]+)"\s+title="([^"]+)"/gi)) {
    const title = decodeHtml(label), url = decodeHtml(path);
    if (!url.startsWith("/?page=tracklist&folder=" + config.cue + "&filename=") ||
        !config.alias.test(title) || /[&#]/.test(url.split("filename=")[1])) continue;
    const date = title.match(/\((20\d\d-\d\d-\d\d)\)/)?.[1];
    entries.push({ title, date, number: numberOf(id, title), url: "https://cuenation.com" + url });
  }
  if (!entries.length) throw new SourceError("layout");
  return entries;
}

export function cueTracks(id, html, listing) {
  const title = cleanHtml(html.match(/<title>(.*?)<\/title>/is)?.[1] ?? "");
  if (!sources[id].alias.test(title) || numberOf(id, title) !== listing.number ||
      listing.date && !title.includes(listing.date)) throw new SourceError("conflict");
  const tracks = [];
  for (const [, row] of html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const credit = row.match(/class="performertitle">([\s\S]*?)<\/td>/i);
    if (!credit) continue;
    const value = cleanHtml(credit[1]);
    const offset = row.match(/class="timeindex[^"]*">\[([\d:]+)\]/i)?.[1];
    const startSeconds = offset && seconds(offset);
    if (id !== "asot" && /^(?:(?:FSOE|Group Therapy|Vonyc Sessions|Sun:Sets|PRISMATIC|Planet Perfecto|Resonation|Pure Trance(?: Radio)?|GDJB|Global DJ Broadcast) - )?(?:Intro|Outro)$/i.test(value)) continue;
    const theme = id === "asot" && value.match(/^ASOT - (Intro|Outro)$/i);
    const track = theme ? { artist: "Armin van Buuren", title: "A State of Trance (" + theme[1] + ")" } : identified(value);
    tracks.push({ ...track, ...(startSeconds != null && { startSeconds }) });
  }
  return checkedList(tracks);
}
