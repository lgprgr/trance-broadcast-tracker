import "../shows.js";
import { lstatSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const ids = Object.keys(TranceShows.shows);
export const episodeFiles = ids.map(TranceShows.episodeFile);

export function checkEpisodeFiles(directory) {
  for (const file of readdirSync(directory)) {
    if (/^episodes(?:_.*)?\.json$/.test(file) && !episodeFiles.includes(file))
      throw Error("Unexpected episode file: " + file);
  }
  for (const file of episodeFiles) {
    if (!lstatSync(join(directory, file)).isFile()) throw Error("Expected a regular file: " + file);
  }
}

export function parseEpisodes(files) {
  return ids.flatMap(id => TranceShows.checkedEpisodes(id, JSON.parse(files[TranceShows.episodeFile(id)])));
}

export function readEpisodeFiles(directory) {
  checkEpisodeFiles(directory);
  return Object.fromEntries(episodeFiles.map(file => [file, readFileSync(join(directory, file), "utf8")]));
}

export const readEpisodes = directory => parseEpisodes(readEpisodeFiles(directory));

export function splitEpisodes(episodes) {
  const files = Object.fromEntries(episodeFiles.map(file => [file, []]));
  for (const { show, ...row } of episodes) files[TranceShows.episodeFile(show)].push(row);
  return files;
}

// Preserve untouched files byte-for-byte, even in a compacted checkout.
export function* changedFiles({ episodes, shows }, original) {
  const next = { ...splitEpisodes(episodes), "shows.json": shows };
  for (const [file, value] of Object.entries(next)) {
    if (JSON.stringify(value) !== JSON.stringify(JSON.parse(original[file])))
      yield [file, JSON.stringify(value, null, 2) + "\n"];
  }
}
