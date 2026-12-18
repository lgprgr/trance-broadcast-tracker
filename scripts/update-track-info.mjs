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
    for (const [, page] of pages.slice(0, 5)) {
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

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const load = async name => JSON.parse(await readFile("data/" + name + ".json", "utf8"));
  const saved = await load("track-info");
  const tracks = (await load("episodes")).flatMap(e => e.tracklist)
    .filter(t => t.label && !isIdTrack(t) && !saved[trackKey(t)]);
  const found = await discover(tracks, new Date(), get, process.argv.includes("--backfill") ? 120 : 12);
  console.log("New verified release links:", Object.keys(found).length);
  if (Object.keys(found).length) {
    const entries = Object.entries({ ...saved, ...found }).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
    await writeFile("data/track-info.json", JSON.stringify(Object.fromEntries(entries), null, 2) + "\n");
  }
}
