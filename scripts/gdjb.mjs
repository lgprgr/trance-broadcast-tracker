import { creditTime, sectionBoundaries } from "./credits.mjs";

function decode(value) {
  const entities = { amp: "&", apos: "'", quot: '"', lt: "<", gt: ">", nbsp: " ", ndash: "–", rsquo: "’" };
  return value.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (raw, key) =>
    key.startsWith("#") ? String.fromCodePoint(Number(key.slice(1).replace(/^x/i, "0x"))) : entities[key] ?? raw);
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
      .replace(/^Chicane featuring Moya Brennan = Saltwater\b/, "Chicane featuring Moya Brennan - Saltwater")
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
    if (guest) track.sectionStart = "Guest Mix · " + guest;
    if (feature) track.feature = TranceShows.shows.gdjb.featureAliases[feature] ?? feature;
    tracklist.push(track);
  }
  if (!tracklist.length) throw Error("Incomplete GDJB tracklist");
  const subtitle = decode(title).replace(/^(?:Markus Schulz - )?Global DJ Broadcast[: -]*/i, "")
    .replace(/^Marksu Schulz /, "Markus Schulz ").replace(/^Markus Schulz Year in Review/, "Year in Review")
    .replace(/ (Part \d)$/, " · $1").replace(/ \([A-Z][a-z]{2} \d{1,2} 20\d\d\)$/, "");
  if (!subtitle.trim()) throw Error("Missing GDJB title");
  return { show: "gdjb", date, title: subtitle, tracklistSource: [url], tracklist: sectionBoundaries(tracklist) };
}
