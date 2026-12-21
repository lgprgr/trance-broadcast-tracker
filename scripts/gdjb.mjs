import "../shows.js";
import "../schedule.js";
import { mergeCredits, creditTime } from "./credits.mjs";
import { isDeepStrictEqual } from "node:util";

const feed = "https://feed.podbean.com/gdjb/feed.xml";
const day = 86400000;
const iso = ms => new Date(ms).toISOString().slice(0, 10);

function decode(value) {
  const entities = { amp: "&", apos: "'", quot: '"', lt: "<", gt: ">", nbsp: " ", ndash: "–", rsquo: "’" };
  return value.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (raw, key) =>
    key.startsWith("#") ? String.fromCodePoint(Number(key.slice(1).replace(/^x/i, "0x"))) : entities[key] ?? raw);
}

// Publication can precede the Christmas broadcast or follow a Thursday show.
// Reject off-week bonus posts instead of treating them as another episode.
function airDate(published) {
  const date = new Date(published);
  const shift = 4 - date.getUTCDay();
  if (shift < -2 || shift > 1) return null;
  return iso(+date + shift * day);
}

export function gdjbEpisode(date, url, title, description) {
  if (!/^https:\/\/gdjb\.podbean\.com\/e\/[\w-]+\/$/.test(url)) throw Error("Invalid GDJB source");
  const tracklist = [];
  let header = "", guest;
  const lines = description.replace(/<(?:\/p|br|\/div)\b[^>]*>/gi, "\n").replace(/<[^>]+>/g, "").split(/\r?\n/);
  for (const raw of lines) {
    const line = decode(raw).replace(/\s+/g, " ").trim();
    if (!line) continue;
    const match = line.match(/^(\d+)\.\s*(.+)$/);
    if (!match) {
      if (/^\d{1,3}[):–-]\s/.test(line)) throw Error("Unexpected GDJB numbering");

      header = line;
      continue;
    }
    // Guest sections restart numbering, followed by the host's running order.
    if (header) {
      guest = tracklist.length && +match[1] === 1 && !/Markus Schulz|Studio Mix|Final 30|Countdown|Tracklist/i.test(header)
        ? header.replace(/\s*\(Guest Mix\)$/i, "") : undefined;
      header = "";
    }
    const parsed = creditTime(match[2]);
    const credit = parsed.text.replace("KRISPR -n ", "KRISPR - ")
      .replace("This Town (Club Mix]", "This Town (Club Mix)")
      .replace("[Robert's Theme)", "(Robert's Theme)").replace("[Ottima Remix)", "(Ottima Remix)")
      .replace("Remix)]", "Remix)").replace("{Deeper Shades]", "[Deeper Shades]")
      .replace("Innocente (Falling in Love (", "Innocente (Falling in Love) (");
    const feature = credit.match(/\s+\[([^\]]+)\]$/)?.[1];
    const text = feature ? credit.slice(0, credit.lastIndexOf("[")).trim() : credit;
    const pair = text.match(/^(.+?)\s+[-–—]\s*(.+)$/);
    if (!pair && text !== "ID") throw Error("Unrecognized GDJB credit at " + match[1]);
    const artist = pair?.[1] ?? "ID";
    const name = pair?.[2] ?? "ID";
    const track = { artist, title: name };
    if (parsed.startSeconds != null) track.startSeconds = parsed.startSeconds;
    if (guest) track.guest = guest;
    if (feature) track.feature = feature.replace("Deeper Shdaes", "Deeper Shades");
    tracklist.push(track);
  }
  if (tracklist.length < 10) throw Error("Incomplete GDJB tracklist");
  const subtitle = decode(title).replace(/^(?:Markus Schulz - )?Global DJ Broadcast[: -]*/i, "")
    .replace(/^Marksu Schulz /, "Markus Schulz ").replace(/^Markus Schulz Year in Review/, "Year in Review")
    .replace(/ (Part \d)$/, " · $1").replace(/ \([A-Z][a-z]{2} \d{1,2} 20\d\d\)$/, "");
  if (!subtitle.trim()) throw Error("Missing GDJB title");
  return { show: "gdjb", number: null, date, title: subtitle, sources: [url], tracklist };
}

export function parseFeed(xml) {
  const items = [];
  for (const [, body] of xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)) {
    const tag = name => {
      const value = body.match(new RegExp("<" + name + ">([\\s\\S]*?)</" + name + ">", "i"))?.[1].trim() ?? "";
      return value.startsWith("<![CDATA[") ? value.slice(9, -3) : decode(value);
    };
    const published = Date.parse(tag("pubDate"));
    if (!Number.isFinite(published)) continue;
    const date = airDate(TranceSchedule.broadcastDate("gdjb", published));
    if (date) items.push({ date, url: tag("link"), title: tag("title"), description: tag("description") });
  }
  if (!items.length) throw Error("No dated GDJB items in feed");
  return items;
}

function selectPost(date, items, old, summary) {
  const candidates = [];
  const verified = old?.sources?.find(url => url.startsWith("https://gdjb.podbean.com/e/"));
  for (const { url, title, description } of items) {
    if (old && url !== verified) continue;
    if (!old && (url.endsWith("/afterdark2025/") || /\bbonus\b/i.test(title) || /[/_-]bonus[/_-]/i.test(url))) continue;
    try {
      candidates.push(gdjbEpisode(date, url, title, description));
    } catch (error) {
      const message = `GDJB ${date} rejected a podcast entry. ${error.message}`;
      if (!summary.includes(message)) summary.push(message);
      console.warn("::warning::" + message);
    }
  }
  if (old && !items.some(item => item.url === verified)) {
    summary.push(`GDJB ${date} kept the saved source. No matching podcast URL in this feed.`);
  }
  // Copies of the same post can include a later, longer description.
  // Only a matching prefix establishes that one supersedes the other.
  candidates.sort((a, b) => b.tracklist.length - a.tracklist.length);
  const [first, ...rest] = candidates;
  if (rest.some(item => item.sources[0] !== first.sources[0] || item.title !== first.title ||
      !isDeepStrictEqual(item.tracklist, first.tracklist.slice(0, item.tracklist.length)))) {
    summary.push(`GDJB ${date} conflicting podcast entries. Held for review.`);
    return;
  }
  return first;
}

export async function collectGdjb(show, episodes, now, request, summary) {
  const saved = new Map(episodes.filter(e => e.show === "gdjb").map(e => [e.date, e]));
  let changed = false;
  try {
    const response = await request(feed);
    if (!response.ok) throw Error("Feed HTTP " + response.status);
    const items = parseFeed(await response.text());
    summary.push("GDJB checked " + items.length + " podcast entries through " +
      items.map(item => item.date).sort().at(-1) + ".");
    const weeks = Map.groupBy(items, item => item.date);
    for (const date of [...weeks.keys()].sort()) {
      if (date < TranceShows.shows.gdjb.firstWeeklyDate || !TranceSchedule.slot(show, date, +now).finished) continue;
      const old = saved.get(date);
      if (old && +now - Date.parse(date) > 14 * day) continue;
      const episode = selectPost(date, weeks.get(date), old, summary);
      if (!episode) continue;
      if (old) {
        if (mergeCredits(old, episode.tracklist, episode.sources[0], now, summary)) changed = true;
      } else {
        episodes.push(episode);
        saved.set(date, episode);
        changed = true;
        summary.push("GDJB " + date + " added with " + episode.tracklist.length + " tracks.");
      }
    }
  } catch (error) {
    summary.push("GDJB podcast feed unavailable or invalid.");
    console.warn("::warning::GDJB update unavailable. " + error.message);
  }
  // Keep the first gap due even if a later podcast arrives before it.
  let due = show.nextEpisode.date;
  while (saved.has(due)) {
    const { title, date } = saved.get(due);
    show.latestEpisode = { date, title, number: null };
    due = iso(Date.parse(date) + 7 * day);
    show.nextEpisode = { date: due, number: null };
    changed = true;
  }
  if (TranceSchedule.slot(show, due, +now).finished) {
    summary.push("GDJB " + due + " pending.");
  } else {
    summary.push("GDJB next due " + due + ".");
  }
  return changed;
}
