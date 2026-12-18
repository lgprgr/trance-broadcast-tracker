import "../shows.js";
import "../schedule.js";
import "../stats.js";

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
export function airDate(published) {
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
    const credit = match[2].replace("KRISPR -n ", "KRISPR - ")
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
    if (guest) track.guest = guest;
    if (feature) track.feature = feature.replace("Deeper Shdaes", "Deeper Shades");
    tracklist.push(track);
  }
  if (tracklist.length < 10) throw Error("Incomplete GDJB tracklist");
  if (!title.trim()) throw Error("Missing GDJB title");
  const subtitle = decode(title).replace(/^(?:Markus Schulz - )?Global DJ Broadcast[: -]*/i, "")
    .replace(/^Marksu Schulz /, "Markus Schulz ").replace(/^Markus Schulz Year in Review/, "Year in Review")
    .replace(/ (Part \d)$/, " · $1").replace(/ \([A-Z][a-z]{2} \d{1,2} 20\d\d\)$/, "");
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

export async function collectGdjb(show, episodes, now, request, summary) {
  const saved = new Map(episodes.filter(e => e.show === "gdjb").map(e => [e.date, e]));
  let changed = false;
  try {
    const response = await request(feed);
    if (!response.ok) throw Error("Feed HTTP " + response.status);
    const items = parseFeed(await response.text());
    summary.push("GDJB checked " + items.length + " podcast entries through " +
      items.map(item => item.date).sort().at(-1) + ".");
    for (const { date, url, title, description } of items) {
      if (date < TranceShows.shows.gdjb.firstWeeklyDate || !TranceSchedule.slot(show, date, +now).finished) continue;
      const old = saved.get(date);
      if (old && (!old.sources?.includes(url) || (!old.tracklist.some(TranceStats.isIdTrack) && +now - Date.parse(date) > 14 * day))) continue;
      try {
        const episode = gdjbEpisode(date, url, title, description);
        if (old) {
          // Only resolve IDs in a matching list. Preserve any existing enrichment.
          if (old.tracklist.length > episode.tracklist.length ||
              old.tracklist.some((t, i) => !TranceStats.isIdTrack(t) &&
                TranceStats.trackKey(t) !== TranceStats.trackKey(episode.tracklist[i]))) continue;
          if (old.tracklist.length < episode.tracklist.length) {
            if (old.tracklist.some((t, i) => TranceStats.trackKey(t) !== TranceStats.trackKey(episode.tracklist[i]))) continue;
            const extra = episode.tracklist.slice(old.tracklist.length);
            old.tracklist.push(...extra);
            summary.push("GDJB " + date + " appended " + extra.length + " newly published credits.");
            changed = true;
            continue;
          }
          old.tracklist.forEach((track, i) => {
            if (TranceStats.isIdTrack(track) && !TranceStats.isIdTrack(episode.tracklist[i])) {
              old.tracklist[i] = episode.tracklist[i];
              changed = true;
              summary.push("GDJB " + date + " resolved track " + (i + 1));
            }
          });
        } else {
          episodes.push(episode);
          saved.set(date, episode);
          changed = true;
          summary.push("GDJB " + date + " added with " + episode.tracklist.length + " tracks.");
        }
      } catch (error) {
        console.warn("::warning::GDJB " + date + " skipped. " + error.message);
      }
    }
  } catch (error) {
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
  if (TranceSchedule.slot(show, due, +now).finished) console.warn("::warning::GDJB " + due + " pending.");
  return changed;
}
