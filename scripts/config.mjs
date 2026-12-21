import "../shows.js";
import "../schedule.js";

export const day = 86400000;
export const settings = {
  version: 3, upcoming: 2, replayDays: 15, primaryDays: 15, secondaryDays: 65,
  // Leave two days for expiry of the Actions artifact that carries the file.
  refreshBatch: 50, refreshDays: 21, refreshExpiryDays: 28,
  failures: 3, shifts: 3, episodeGapWarning: 3, historyDays: 90, utcHours: [5, 17], minute: 17,
};
export const gdjbPlayer = "https://www.markusschulz.com/gdjb.html";
export const sources = {
  asot: {
    channel: "UCu5jfQcpRLm9xhmlSd5S8xw", cue: "asot", alias: /\b(?:a state of trance|asot)(?=\b|\d)/i,
    index: "https://www.astateoftrance.com/category/episodes/", primary: "article",
  },
  abgt: {
    channel: "UCVE-ybBDg3UHSUylEVdPAsw", cue: "abgt", alias: /\b(?:group therapy(?: radio)?|abgt)(?=\b|\d)/i,
    primary: "youtube",
  },
  fsoe: {
    channel: "UCNVeD_tHABqF-fvbe20ZsPA", cue: "fsoe", alias: /\b(?:future sound of egypt|fsoe)(?=\b|\d)/i,
    index: "https://futuresoundofegypt.com/blogs/blog/tagged/fsoe", primary: "article",
  },
  gdjb: {
    cue: "gdjb", alias: /\b(?:global dj broadcast|gdjb)\b/i, primary: "rss",
    feed: "https://feed.podbean.com/gdjb/feed.xml", media: "mcdn.podbean.com",
  },
  vonyc: {
    channel: "UCodQo76JWa75exuuEpucVeA", cue: "vonyc", alias: /\bvon[y]+c sessions?\b/i, primary: "youtube",
  },
  resonation: {
    channel: "UCjNKLcXS79kibFItBzaOf8A", cue: "resonationradio", alias: /\bresonation(?: radio)?\b/i,
    feed: "https://corstenscountdown.radiopush.net/podcast.xml", media: "corstenscountdown.radiopush.net", primary: "rss",
  },
  prismatic: {
    channel: "UCPk3RMMXAfLhMJPFpQhye9g", cue: "prismatic", alias: /\bprismatic(?: by ti[eë]sto)?\b/i,
    feed: "https://feeds.acast.com/public/shows/593eded1acfa040562f3480b", media: "sphinx.acast.com", primary: "youtube",
  },
  ptr: {
    channel: "UCd38kQ8vm-KWq3GFkjQ1VXA", cue: "puretranceradio", alias: /\b(?:pure trance radio|ptr)\b/i,
    feed: "https://feed.podbean.com/richve/feed.xml", media: "mcdn.podbean.com", primary: "rss",
  },
  perfecto: {
    channel: "UC3J9EIm0n-NU1RBPlsWIT7g", cue: "planetperfecto", alias: /\bplanet perfecto(?: radio)?\b/i,
    feed: "https://rss.libsyn.com/shows/18681/destinations/13439.xml", media: "traffic.libsyn.com", primary: "rss",
  },
  sunsets: {
    cue: "sunsets", alias: /\bsun[: -]?sets\b/i,
    feed: "https://portal-api.thisisdistorted.com/xml/chicane-presents-sun-sets", media: "audio.thisisdistorted.com", primary: "rss",
  },
};
for (const [id, source] of Object.entries(sources)) {
  const details = TranceShows.shows[id].podcast ? null : id === "gdjb" ? "gdjb" : "youtube";
  source.details = details;
  source.streams = details ? [details] : [];
  source.replays = [source.channel && "youtube", source.feed && "rss"].filter(Boolean);
}
export const iso = ms => new Date(ms).toISOString();
export const dateOf = ms => iso(ms).slice(0, 10);
export const addDays = (date, n) => dateOf(Date.parse(date) + n * day);

export function mediaAllowed(id, url) {
  return typeof url === "string" && /^https:\/\/[a-z0-9.-]+\/[\w./%+=-]+\.(mp3|m4a)(?:\?dest-id=13439)?$/i.test(url) &&
    new URL(url).hostname === sources[id]?.media;
}
export function windows(entry, now, config = settings) {
  const age = (+now - TranceSchedule.reference(entry)) / day;
  const due = age >= 0 && entry.status !== "CANCELLED";
  return { age, due, replay: due && age < config.replayDays,
    primary: due && age < config.primaryDays, secondary: due && age < config.secondaryDays };
}
