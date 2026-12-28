import "../shows.js";
import "../stats.js";

export function creditTime(value) {
  const match = value.match(/^\[?\(?(?:(\d{1,2}):)?(\d{1,3}):([0-5]\d)\)?\]?\s+(.+)$/);
  if (!match || match[1] && +match[2] >= 60) return { text: value };
  return { text: match[4], ytStartSeconds: +(match[1] ?? 0) * 3600 + +match[2] * 60 + +match[3] };
}

const ASOT_FEATURES = TranceShows.shows.asot.features;
const ABGT_FEATURES = TranceShows.shows.abgt.features;

// Show features belong to a particular play, never to the song identity.
function readFeature(line, features) {
  const guest = features === ABGT_FEATURES && line.match(/^GUEST MIX:\s*([^:]+):\s*/i);
  if (guest) return { text: line.slice(guest[0].length), sectionStart: "Guest Mix · " + guest[1].trim() };
  const feature = features.find(name => line.toLowerCase().startsWith(name.toLowerCase() + ":"));
  return feature ? { text: line.slice(feature.length + 1).trim(), feature } : { text: line };
}

export function decodeHtml(value) {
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

export function cleanHtml(value) {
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
    let expected = 1, heading = false, segment;
    for (const [, tag, raw] of section.matchAll(/<(li|p)\b[^>]*>([\s\S]*?)<\/\1>/gi)) {
      const item = articleLine(raw);
      if (!item) continue;
      if (/^(?:hour\s*\d+|guest mix)\b/i.test(item)) {
        heading = true;
        const guest = item.match(/^guest mix(?: by)?[: ]+(.+?)\s*:?$/i);
        segment = guest ? "Guest Mix · " + guest[1] : undefined;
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
      const parsed = creditTime(item.replace(/^\d+\.\s*/, ""));
      let { text, ...feature } = readFeature(parsed.text, ASOT_FEATURES);
      if (number < 438 && /^(?:ASOT Radio )?Classic: /i.test(text)) {
        feature = { feature: "ASOT Radio Classic" };
        text = text.replace(/^(?:ASOT Radio )?Classic: /i, "");
      }
      const pair = splitCredit(text.replace(/\s*\[[^\]]+\]\s*$/, "").trim());
      if (!pair) return [];
      tracks.push({ ...pair, ...feature, ...(segment && { sectionStart: segment }) });
    }
    if (heading) return [];
    const part = tracks.slice(start);
    if (part.length > 1) {
      const key = JSON.stringify(part);
      if (seen.has(key)) return [];
      seen.add(key);
    }
  }
  return sectionBoundaries(tracks);
}

export function splitCredit(text) {
  if (/^ID(?:\s*[-–—]\s*ID)?$/i.test(text)) return { artist: "ID", title: "ID" };
  const pair = text.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  return pair && { artist: pair[1].trim(), title: pair[2].trim() };
}

// A section spans its first through its last credited track, inclusively.
export function sectionBoundaries(tracks) {
  let active;
  for (const [i, track] of tracks.entries()) {
    const name = track.sectionStart;
    if (name === active) delete track.sectionStart;
    else if (active) tracks[i - 1].sectionEnd = true;
    active = name;
  }
  if (active) tracks.at(-1).sectionEnd = true;
  return tracks;
}

export function parseABGTTracklist(description, timed = false) {
  const heading = /\btrack\s*list\s*:/i.exec(description);
  const source = heading ? description.slice(heading.index + heading[0].length) : description;
  const tracks = [];
  let previous = -1, section;
  for (const raw of source.split(/\r?\n/)) {
    const line = raw.trim();
    const heading = line.match(/^Guest Mix(?: by)?[: ]+([^:]+?)\s*:?$/i);
    if (heading && !/ [-–—] /.test(line)) { section = "Guest Mix · " + heading[1]; continue; }
    if (/^(?:Above & Beyond|Final 30|End of Guest Mix)\s*:?$/i.test(line)) { section = undefined; continue; }
    const match = line.match(/^\(?(?:(\d{1,2}):)?(\d{1,3}):([0-5]\d)\)?\s+(.+)$/);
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
    const pair = splitCredit(suffix?.[1].trim() ? text.slice(0, suffix.index).trim() : text);
    if (!pair) return [];
    tracks.push({ ...pair, ...(section && { sectionStart: section }), ...feature, ...(timed && { ytStartSeconds: seconds }) });
  }
  return sectionBoundaries(tracks);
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

export function asotUrl(number) {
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

export async function fetchASOTEpisode(number, fetchImpl = fetch, { airDate, tracklistSource } = {}) {
  const page = await asotPage(number, fetchImpl, tracklistSource?.find(asotArticle));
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
    tracklistSource: [source],
    tracklist,
  };
}

const fsoeBlog = "https://futuresoundofegypt.com/blogs/blog";
export function fsoeEpisode({ number, date }, html, url) {
  const body = html.split('article__content rte">')[1]?.split('class="article__aside"')[0];
  const rows = body?.split(/<\/(?:li|div|p)>|<br[^>]*>|\n/gi);
  const matches = html.includes('rel="canonical" href="' + fsoeBlog + '/future-sound-of-egypt-' + number + '-');
  if (!rows || !matches) return null;
  const tracklist = [];
  for (const raw of rows) {
    let text = decodeHtml(cleanHtml(raw)).replace(/\s+/g, " ").trim()
      .replace(/^\d{1,3}\s*[.)]\s*/, "").replace(/[–—]/g, "-");
    if (!text || /^(?:(?:FSOE(?: -)? )?(?:Intro|Outro)$|Listen Live|Spotify|https?:|<div)/i.test(text)) continue;
    const parsed = creditTime(text);
    text = parsed.text;
    const names = TranceShows.shows.fsoe;
    const wonder = [...names.features, ...Object.keys(names.featureAliases)].find(name =>
      text.replace(/[\])]$/, "").toLowerCase().endsWith(name.toLowerCase()));
    if (wonder) text = text.replace(/[\])]$/, "").slice(0, -wonder.length).replace(/[\[(]$/, "");
    text = text.trim()
      .replace(/UV\[\]$/, "[UV]").replace(/\[([^\[\]]+)\)$/, "[$1]")
      .replace(/\[(FSOE|Fables)$/i, "[$1]").replace(/\]\s*[-/]?\s*(Black Hole|FSOE)$/i, "]");
    const suffix = text.match(/\s*\[([^\]]+)\](?: : \(Kontor\))?$/) ??
      ([949, 951, 952, 955].includes(number) && text.match(/\s*\(([^()]+)\)$/));
    if (suffix) text = text.slice(0, suffix.index).trim();
    const parts = text.match(/^(.+?)\s+-\s+(.+)$/) ?? text.match(/^(.+?)-\s+(.+)$/);
    if (!parts && text !== "ID") throw new Error("Unrecognized FSOE credit: " + text.slice(0, 90));
    const track = { artist: parts?.[1] ?? "ID", title: parts?.[2] ?? "ID" };
    if (wonder) track.feature = names.featureAliases[wonder] ?? wonder;
    tracklist.push(track);
  }
  if (!tracklist.some(t => !TranceStats.isIdTrack(t))) return null;
  const title = cleanHtml(html.match(/property="og:title" content="([^"]+)/i)?.[1] ?? "")
    .split(/with Aly & Fila\s*[:–-]\s*/i)[1]?.split(" | ")[0]?.trim();
  return { show: "fsoe", number, date, ...(title && { title }), tracklistSource: [url], tracklist };
}
