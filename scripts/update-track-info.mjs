import "../stats.js";
import "../track-info.js";
import { readFile, writeFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { pathToFileURL } from "node:url";

const { normalize, trackKey, isIdTrack } = TranceStats;
const armada = "https://www.armadamusic.com";
const catalogs = ["https://anjunabeats.com", "https://anjunadeep.com/us"];
const armadaLabel = /^(armada\b|a state of trance$|armind$|who.s afraid of 138)/i;

// Preserve artist order and version names. Only fold credit separators.
const artistKey = value => normalize(value.replace(/\s+(?:and|x)\s+/gi, " ").replace(/\bft\.?\s+/gi, "feat "));
const identity = track => artistKey(track.artist) + "|" + (normalize(track.title) || track.title.trim());

function catalogState(html) {
  const json = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
  const state = JSON.parse(json?.[1] ?? "null")?.props.pageProps.__APOLLO_STATE__;
  if (!state) throw new Error("Missing release catalog");
  return state;
}

export function anjunaReleases(html, base, pendingEPs = []) {
  const state = catalogState(html);
  const releases = [];
  for (const item of Object.values(state)) {
    if (item.__typename !== "product_groups" || item.reference_type !== "release" ||
        !["single", "ep"].includes(item.type) || !/^\d+-[\w-]+$/.test(item.slug)) continue;
    const artist = state[item.artist?.__ref]?.name;
    const label = state[item.label?.__ref]?.name;
    if (!artist || !label || !item.release_date || !item.title) continue;
    const release = { label, date: item.release_date.slice(0, 10), url: base + "/products/" + item.slug };
    if (item.type === "ep") {
      const refs = item['tracks({"sort":"position"})'];
      if (!refs) pendingEPs.push({ artist, ...release });
      for (const ref of refs ?? []) {
        const track = state[ref.__ref];
        const credit = state[track?.artist?.__ref]?.name;
        if (credit && track.title) releases.push({ artist: credit, title: track.title, ...release });
      }
      continue;
    }
    // A double A-side names both tracks. Never assign a remix package's
    // release date to the original included in its tracklist.
    for (const title of item.title.split(" / ")) {
      releases.push({ artist, title, ...release });
    }
  }
  return releases;
}

export function armadaRelease(html, url) {
  const json = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  const album = JSON.parse(json?.[1] ?? "null")?.["@graph"]?.find(item =>
    item["@type"] === "MusicAlbum" && item.url === url);
  const credits = html.match(/<title>([^<]+) \| Armada Music<\/title>/)?.[1]
    ?.replace(/&amp;/g, "&").replace(/&#0?39;/g, "'");
  // Structured credits can omit collaborators or a remix suffix. Require
  // the page title, recording and release URL to agree.
  if (!album?.name || album.track?.["@type"] !== "MusicRecording" ||
      album.track.name !== album.name || !credits?.endsWith(" - " + album.name) ||
      url !== armada + "/music/" + normalize(album.name).replaceAll(" ", "-")) return;
  const artist = credits.slice(0, -album.name.length - 3);
  return { artist, title: album.name, date: album.datePublished, url };
}

export function matchReleases(tracks, releases, today) {
  const candidates = new Map();
  for (const release of releases) {
    const { date } = release;
    if (!/^\d{4}-\d\d-\d\d$/.test(date) || date > today || !Number.isFinite(Date.parse(date)) ||
        new Date(date).toISOString().slice(0, 10) !== date) continue;
    const key = identity(release);
    if (!candidates.has(key)) candidates.set(key, []);
    // A single can appear on both the label and artist pages.
    const rows = candidates.get(key);
    if (!rows.some(r => r.url === release.url && r.date === date && r.label === release.label)) {
      rows.push(release);
    }
  }
  const matches = {};
  const ambiguous = new Set();
  for (const track of tracks) {
    if (isIdTrack(track)) continue;
    const found = candidates.get(identity(track))?.filter(release =>
      release.label ? normalize(release.label) === normalize(track.label) :
        armadaLabel.test(track.label));
    if (!found?.length) continue;
    const key = trackKey(track);
    if (ambiguous.has(key)) continue;
    const [{ date, url }] = found;
    if (found.length !== 1 || (matches[key] && (matches[key].date !== date || matches[key].url !== url))) {
      delete matches[key];
      ambiguous.add(key);
      continue;
    }
    matches[key] = { date, url };
  }
  return matches;
}

async function get(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(12000), redirect: "error" });
  if (!response.ok) throw new Error("HTTP " + response.status);
  return response.text();
}

function rotate(list, now, step, limit) {
  const offset = Math.floor(+now / 86400000) * step % Math.max(1, list.length);
  return list.slice(offset).concat(list.slice(0, offset)).slice(0, limit);
}

// Look beyond the recent release grid using only artist links published by
// the same catalog. Artist pages provide candidates, never a looser match.
async function olderSingles(base, music, tracks, now, request, limit) {
  const label = base === catalogs[0] ? "anjunabeats" : "anjunadeep";
  const wanted = new Set(tracks.filter(t => normalize(t.label) === label).map(t => artistKey(t.artist)));
  if (!wanted.size) return [];
  const urls = new Set();
  function collect(html) {
    for (const row of Object.values(catalogState(html))) {
      if (row.__typename === "artists" && row.name && wanted.has(artistKey(row.name)) &&
          /^\d+-[\w-]+$/.test(row.slug)) urls.add(base + "/artists/" + row.slug);
    }
  }
  collect(music);
  try {
    collect(await request(base + "/artists"));
  } catch (error) {
    console.warn("Skipping artist directory for " + base, error.message);
  }
  const releases = [];
  for (const url of rotate([...urls], now, 2, limit)) {
    await sleep(500);
    try {
      releases.push(...anjunaReleases(await request(url), base));
    } catch (error) {
      console.warn("Skipping " + url, error.message);
    }
  }
  return releases;
}

export async function discover(tracks, now, request = get, limit = 12) {
  const releases = [];
  // Bound the work by distinct full credits and label, not annual play count.
  tracks = [...new Map(tracks.map(t => [JSON.stringify([trackKey(t), normalize(t.label)]), t])).values()];
  const artists = new Set(tracks.map(t => normalize(t.label) + "|" + artistKey(t.artist)));
  const today = now.toISOString().slice(0, 10);
  for (const base of catalogs) {
    try {
      const eps = [];
      const music = await request(base + "/music");
      const found = anjunaReleases(music, base, eps);
      if (!found.length && !eps.length) throw new Error("No singles or EPs found");
      releases.push(...found);
      releases.push(...await olderSingles(base, music, tracks, now, request, limit > 12 ? 30 : 2));
      const relevant = eps.filter(ep => ep.date <= today &&
        artists.has(normalize(ep.label) + "|" + artistKey(ep.artist)));
      for (const ep of rotate(relevant, now, 6, 6)) {
        try {
          const details = anjunaReleases(await request(ep.url), base);
          releases.push(...details.filter(t => t.url === ep.url && t.date === ep.date));
        } catch (error) {
          console.warn("Skipping " + ep.url, error.message);
        }
      }
    } catch (error) {
      console.warn("::warning::" + base + " unavailable. " + error.message);
    }
  }
  try {
    const index = await request(armada + "/sitemaps-music-section-index.xml");
    const pages = [...index.matchAll(/<loc>(https:\/\/www\.armadamusic\.com\/sitemaps-music-section-page-\d+\.xml)<\/loc>/g)];
    if (!pages.length) throw new Error("No music sitemaps found");
    const wanted = new Set(tracks.filter(t => armadaLabel.test(t.label))
      .map(t => normalize(t.title).replaceAll(" ", "-")));
    const urls = new Set();
    for (const [, page] of [pages[0], ...rotate(pages.slice(1), now, 4, 4)]) {
      const xml = await request(page);
      for (const [, url, slug] of xml.matchAll(/<loc>(https:\/\/www\.armadamusic\.com\/music\/([\w-]+))<\/loc>/g)) {
        if (wanted.has(slug)) urls.add(url);
      }
    }
    // Rotate older candidates without keeping a file of failed lookups.
    for (const url of rotate([...urls], now, 12, limit)) {
      await sleep(500);
      try {
        const item = armadaRelease(await request(url), url);
        if (item) releases.push(item);
      } catch (error) {
        console.warn("Skipping " + url, error.message);
      }
    }
  } catch (error) {
    console.warn("::warning::Armada unavailable. " + error.message);
  }
  return TranceInfo.validReleases(matchReleases(tracks, releases, today));
}

const apple = "https://music.apple.com/";
const eligible = t => !isIdTrack(t) && !TranceStats.isAsotTheme(t) && normalize(t.artist) && t.title.trim();

// Require the exact recording and its own single, never an album, DJ mix
// or a search result selected by popularity. Reject conflicting dates.
export function singleRelease(track, results, today) {
  if (!eligible(track)) return;
  const hits = [];
  for (const row of results) {
    if (row.kind !== "song" || !row.artistName || !row.trackName ||
        !row.collectionName?.endsWith(" - Single") ||
        trackKey({ ...track, title: row.collectionName.slice(0, -9) }) !== trackKey(track) ||
        identity({ artist: row.artistName, title: row.trackName }) !== identity(track) ||
        !Number.isSafeInteger(row.trackId) || !Number.isSafeInteger(row.collectionId)) continue;
    const url = row.trackViewUrl?.split("&")[0];
    if (!url?.startsWith(apple) || !url.endsWith("/" + row.collectionId + "?i=" + row.trackId)) continue;
    const date = row.releaseDate?.slice(0, 10);
    if (date <= today && TranceInfo.validReleases({ hit: { date, url } }).hit) hits.push({ date, url });
  }
  if (new Set(hits.map(hit => hit.date)).size === 1) return hits[0];
}

// Alphabetic cursors survive insertions and deletions between runs. Keep
// separate budgets so recent plays never displace the archive indefinitely.
export async function reviewCatalog(episodes, saved, now, cursors = {}, request = get, pause = 3200) {
  const all = new Map(), recent = new Map(), found = {};
  for (const episode of episodes) {
    for (const t of episode.tracklist) {
      if (!eligible(t)) continue;
      const key = trackKey(t);
      if (saved[key] && !saved[key].url.startsWith(apple)) continue;
      all.set(key, t);
      if (Date.parse(episode.date) >= +now - 14 * 86400000) recent.set(key, t);
    }
  }
  let failures = 0;
  const tried = new Set();
  for (const [name, pool, budget] of [["recent", recent, 24], ["archive", all, 36]]) {
    const keys = [...pool.keys()].sort();
    const start = Math.max(0, keys.findIndex(k => k > (cursors[name] || "")));
    let count = 0;
    for (const key of keys.slice(start).concat(keys.slice(0, start))) {
      if (count >= budget) break;
      if (tried.has(key)) continue;
      if (tried.size && pause) await sleep(pause);
      const t = pool.get(key);
      tried.add(key);
      count++;
      try {
        const query = encodeURIComponent(t.artist + " " + t.title);
        const json = await request("https://itunes.apple.com/search?country=us&entity=song&limit=50&term=" + query);
        const hit = singleRelease(t, JSON.parse(json).results, now.toISOString().slice(0, 10));
        if (hit && (!saved[key] || saved[key].url === hit.url)) found[key] = hit;
        failures = 0;
      } catch (error) {
        console.warn("::warning::Single lookup unavailable. " + error.message);
        if (error.message === "HTTP 429" || ++failures >= 3) return found;
      }
      cursors[name] = key;
    }
  }
  console.log("Reviewed", tried.size, "singles including recent plays and older credits.");
  return found;
}

export async function refreshLabels(tracks, saved, now, request = get) {
  const urls = [...new Set(Object.values(saved).map(r => r.url)
    .filter(url => [...catalogs, armada].some(base => url.startsWith(base + "/"))))].sort();
  const candidates = [];
  for (const url of rotate(urls, now, 6, 6)) {
    try {
      const html = await request(url);
      const base = catalogs.find(base => url.startsWith(base + "/"));
      const items = base ? anjunaReleases(html, base) : [armadaRelease(html, url)];
      candidates.push(...items.filter(t => t?.url === url));
    } catch (error) {
      console.warn("::warning::Release check failed for " + url, error.message);
    }
  }
  return matchReleases(tracks, candidates, now.toISOString().slice(0, 10));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const load = async name => JSON.parse(await readFile("data/" + name + ".json", "utf8"));
  const saved = await load("track-info");
  const episodes = await load("episodes");
  const tracks = episodes.flatMap(e => e.tracklist).filter(t => t.label && eligible(t));
  const now = new Date();
  const cursorFile = process.env.REVIEW_CURSOR;
  const cursors = cursorFile ? JSON.parse(await readFile(cursorFile, "utf8").catch(() => "{}")) : {};
  const found = {};
  if (!process.argv.includes("--singles-only")) {
    const labels = await discover(tracks, now, get, process.argv.includes("--backfill") ? 120 : 12);
    const reviewed = await refreshLabels(tracks, saved, now);
    for (const [key, hit] of Object.entries({ ...labels, ...reviewed })) {
      if (!saved[key] || saved[key].url.startsWith(apple) || saved[key].url === hit.url) found[key] = hit;
    }
  }
  Object.assign(found, await reviewCatalog(episodes, { ...saved, ...found }, now, cursors));
  if (cursorFile) await writeFile(cursorFile, JSON.stringify(cursors));
  const changes = Object.keys(found).filter(k => found[k].date !== saved[k]?.date || found[k].url !== saved[k]?.url);
  console.log("New or corrected release links:", changes.length);
  if (changes.length) {
    const entries = Object.entries({ ...saved, ...found }).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
    await writeFile("data/track-info.json", JSON.stringify(Object.fromEntries(entries), null, 2) + "\n");
  }
}
