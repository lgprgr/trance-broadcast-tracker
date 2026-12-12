import { readFileSync } from "node:fs";

// Pinned official editions take precedence over catalog discovery.
const albums = JSON.parse(readFileSync(new URL("./official-albums.json", import.meta.url), "utf8"));

export function albumUrl(episode) {
  return albums[episode.show + "-" + episode.number];
}

function officialEdition(episode, name, releaseDate) {
  const prefix = episode.show === "asot" ? "^ASOT\\s*" : "^Group Therapy ";
  return new RegExp(prefix + episode.number + "\\b", "i").test(name) &&
    /DJ Mix/i.test(name) &&
    Math.abs(Date.parse(releaseDate) - Date.parse(episode.date)) <= 2 * 86400000;
}

// The catalog supplies a possible URL only. The album itself has to pass
// the same artist, date, episode and recording checks as pinned releases.
export async function discoverAlbum(episode, fetchImpl) {
  const asot = episode.show === "asot";
  const term = (asot ? "ASOT " : "Group Therapy ") + episode.number;
  const response = await fetchImpl("https://itunes.apple.com/search?entity=album&country=us&limit=10&term=" +
    encodeURIComponent(term));
  if (!response.ok) return null;
  const { results } = await response.json();
  const editions = results.filter(item =>
    item.artistId === (asot ? 17976294 : 20318188) &&
    officialEdition(episode, item.collectionName, item.releaseDate) &&
    /^https:\/\/music\.apple\.com\/us\/album\/[\w-]+\/\d+$/.test(item.collectionViewUrl));
  return editions.length === 1 ? editions[0].collectionViewUrl : null;
}

export function isId(track) {
  return /\bid\b/i.test(`${track.artist} ${track.title}`);
}

function normalize(value) {
  return value.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "")
    .replace(/ø/g, "o").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function artistKey(artist) {
  return normalize(artist.replace(/^The /i, "").replace(/\s+(?:feat\.?|ft\.?|x|and)\s+/gi, " "));
}

function key(track) {
  return artistKey(track.artist) + "|" + normalize(track.title);
}

// Apple lists the recording IDs in the album schema, while individual artist
// credits are in the track list. Join on recording ID, retaining missing slots.
export function appleCredits(episode, html, url = albumUrl(episode)) {
  const schema = html.match(/<script id=schema:music-album type="application\/ld\+json">([\s\S]*?)<\/script>/);
  const payload = html.match(/<script type="application\/json" id="serialized-server-data">([\s\S]*?)<\/script>/);
  if (!schema || !payload) return [];
  const album = JSON.parse(schema[1]);
  const asot = episode.show === "asot";
  const artist = asot ? "armin-van-buuren/17976294" : "above-beyond/20318188";
  if (!url || album.url !== url || !officialEdition(episode, album.name, album.datePublished) ||
      album.byArtist?.[0]?.url !== "https://music.apple.com/us/artist/" + artist) return [];
  const credits = new Map();
  const prefix = "track-lockup - " + album.url.split("/").at(-1) + " - ";
  JSON.parse(payload[1], (_, item) => {
    if (item?.artistName && item.id?.startsWith?.(prefix)) credits.set(item.id.slice(prefix.length), item);
    return item;
  });
  const tracks = [];
  for (const song of album.tracks) {
    const item = credits.get(song.url.split("/").at(-1));
    if (!item || item.title !== song.name || !Number.isInteger(item.trackNumber) ||
        item.trackNumber <= tracks.length || item.trackNumber > 500) return [];
    // Territory restrictions can omit earlier songs. Preserve any holes.
    while (tracks.length < item.trackNumber - 1) tracks.push(null);
    let artist = item.artistName;
    let title = item.title.replace(/\s*[([]Mixed[)\]]/gi, "")
      .replace(/\s*\((?:Push the Button|Record of the Week|First Play|Flashback)\)/ig, "")
      .replace(new RegExp(" *[([](?:ABGT|ASOT) *" + episode.number + "[)\\]]", "i"), "")
      .trim();
    const guest = title.match(/\s*\[feat\. ([^\]]+)\]$/i);
    if (guest) {
      artist += " feat. " + guest[1];
      title = title.slice(0, guest.index);
    }
    tracks.push({ artist, title, duration: item.duration / 1000 });
  }
  return tracks;
}

function timedAlbumMatch(episode, index, candidate) {
  const row = episode.tracklist[index];
  const elapsed = episode.tracklist[index + 1].startSeconds - row.startSeconds;
  return episode.show === "abgt" && candidate.duration > 0 &&
    Math.abs(elapsed - candidate.duration) <= 6;
}

function compatible(original, candidate) {
  if (!candidate?.artist || !candidate.title || isId(candidate) ||
      !artistKey(candidate.artist) || !normalize(candidate.title) ||
      candidate.title === candidate.artist || /\b(?:remix|mix|edit|rework)\b/i.test(candidate.label ?? "") ||
      /\b(?:unknown|unreleased|tba|tbd|untitled|intro|outro|interview|recap|shoutouts?)\b|\?/i.test(
        candidate.artist + " " + candidate.title)) return false;
  if (original.label && candidate.label && normalize(original.label) !== normalize(candidate.label)) return false;
  if (original.artist !== "ID" && artistKey(original.artist) !== artistKey(candidate.artist)) {
    const collaborators = candidate.artist.split(/\s+(?:feat\.?|ft\.?|x|and|&)\s+|,\s*/i);
    if (collaborators.length < 2 || artistKey(collaborators[0]) !== artistKey(original.artist)) return false;
  }
  if (original.title === "ID") return true;
  // A release of the original song is not evidence for an unknown remix.
  const remix = original.title.match(/^(.*?)\s*[([]ID remix[)\]]$/i);
  const named = candidate.title.match(/^(.*?)\s*[([](.+?) remix[)\]]$/i);
  if (remix) return named && normalize(named[1]) === normalize(remix[1]);
  return original.artist === "ID" && normalize(original.title) === normalize(candidate.title);
}

function uniqueIndex(rows, anchor) {
  const value = key(anchor);
  const index = rows.findIndex(row => row && key(row) === value);
  return index >= 0 && !rows.slice(index + 1).some(row => row && key(row) === value) ? index : -1;
}

// Compare complete gaps between two independently identified neighbours.
// Never realign the rest of a list by assuming equal track numbers.
export function resolveIds(episode, sources, checkedAt) {
  const rows = episode.tracklist;
  const changes = [];
  for (let i = 0; i < rows.length;) {
    if (!isId(rows[i])) { i++; continue; }
    const start = i;
    while (i < rows.length && isId(rows[i])) i++;
    const size = i - start;
    if (!start || i === rows.length || size > 2) continue;
    const left = rows[start - 1], right = rows[i];
    if (uniqueIndex(rows, left) !== start - 1 || uniqueIndex(rows, right) !== i) continue;
    const aligned = [];
    for (const source of sources) {
      const a = uniqueIndex(source.tracks, left), b = uniqueIndex(source.tracks, right);
      if (a < 0 || b - a !== size + 1) continue;
      const gap = source.tracks.slice(a + 1, b);
      if (gap.some(t => !t)) continue;
      if (source.kind === "apple" && episode.show === "abgt" &&
          gap.some((t, j) => !timedAlbumMatch(episode, start + j, t))) continue;
      if (source.kind === "youtube" && [left, ...rows.slice(start, i), right].some((row, j) =>
        row.startSeconds != null && row.startSeconds !== source.tracks[a + j].startSeconds)) continue;
      aligned.push({ ...source, gap });
    }
    // A changed chapter list can invalidate stored ABGT timings.
    if (episode.show === "abgt" && sources.some(s => s.kind === "youtube") &&
        !aligned.some(s => s.kind === "youtube")) continue;
    for (let j = 0; j < size; j++) {
      const original = rows[start + j];
      const evidence = aligned.filter(s => !isId(s.gap[j]));
      if (!evidence.length) continue;
      const candidate = evidence[0].gap[j];
      if (evidence.some(s => key(s.gap[j]) !== key(candidate) || !compatible(original, s.gap[j]))) continue;
      // Edited albums alone need independent timing evidence.
      if (evidence.length === 1) {
        const kind = evidence[0].kind;
        if (kind === "apple" && episode.show !== "abgt") continue;
        if (kind === "album" || (kind !== "apple" && size > 1 && original.artist === "ID")) continue;
      }
      if (evidence.some(s => s.gap.some((t, k) => k !== j && key(t) === key(candidate)))) continue;
      const youtube = evidence.find(s => s.kind === "youtube");
      const replacement = {
        ...original, artist: candidate.artist, title: candidate.title,
        label: original.label || candidate.label || "",
        resolution: {
          original: { artist: original.artist, title: original.title, label: original.label },
          sources: evidence.map(s => s.url), checkedAt,
        },
      };
      if (youtube) replacement.startSeconds = youtube.gap[j].startSeconds;
      changes.push({ index: start + j, replacement });
    }
  }
  for (const { index, replacement } of changes) rows[index] = replacement;
  return changes;
}
