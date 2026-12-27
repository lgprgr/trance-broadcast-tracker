import "../shows.js";
import "../schedule.js";

export const day = 86400000;
export const settings = {
  version: 8, upcoming: 2, collectionDays: TranceSchedule.collectionDays,
  // Leave two days for expiry of the Actions artifact that carries the file.
  refreshBatch: 50, refreshDays: 21, refreshExpiryDays: 28,
  failures: 3, toleranceMinutes: TranceShows.toleranceMinutes, consecutive: 3, misses: 5, sample: 10,
  historyDays: 90, utcHours: [0, 12], minute: 0,
};
export const gdjbPlayer = "https://www.markusschulz.com/gdjb.html";
export const sources = {
  asot: {
    channel: "UCu5jfQcpRLm9xhmlSd5S8xw", alias: /\b(?:a state of trance|asot)(?=\b|\d)/i,
    index: "https://www.astateoftrance.com/category/episodes/", primary: "article",
  },
  abgt: {
    channel: "UCVE-ybBDg3UHSUylEVdPAsw", alias: /\b(?:group therapy(?: radio)?|abgt)(?=\b|\d)/i,
    primary: "youtube",
  },
  fsoe: {
    channel: "UCNVeD_tHABqF-fvbe20ZsPA", alias: /\b(?:future sound of egypt|fsoe)(?=\b|\d)/i,
    index: "https://futuresoundofegypt.com/blogs/blog/tagged/fsoe", primary: "article",
  },
  gdjb: {
    alias: /\b(?:global dj broadcast|gdjb)\b/i, primary: "rss",
    feed: "https://feed.podbean.com/gdjb/feed.xml", media: "mcdn.podbean.com",
  },
  vonyc: {
    channel: "UCodQo76JWa75exuuEpucVeA", alias: /\bvon[y]+c sessions?\b/i, primary: "youtube",
  },
  resonation: {
    channel: "UCjNKLcXS79kibFItBzaOf8A", alias: /\bresonation(?: radio)?\b/i,
    feed: "https://corstenscountdown.radiopush.net/podcast.xml", media: "corstenscountdown.radiopush.net", primary: "rss",
  },
  prismatic: {
    channel: "UCPk3RMMXAfLhMJPFpQhye9g", alias: /\bprismatic(?: by ti[eë]sto)?\b/i,
    feed: "https://feeds.acast.com/public/shows/593eded1acfa040562f3480b", media: "sphinx.acast.com", primary: "youtube",
  },
  ptr: {
    channel: "UCd38kQ8vm-KWq3GFkjQ1VXA", alias: /\b(?:pure trance radio|ptr)\b/i,
    feed: "https://feed.podbean.com/richve/feed.xml", media: "mcdn.podbean.com", primary: "rss",
  },
  perfecto: {
    channel: "UC3J9EIm0n-NU1RBPlsWIT7g", alias: /\bplanet perfecto(?: radio)?\b/i,
    feed: "https://rss.libsyn.com/shows/18681/destinations/13439.xml", media: "traffic.libsyn.com", primary: "rss",
  },
  sunsets: {
    alias: /\bsun[: -]?sets\b/i,
    feed: "https://portal-api.thisisdistorted.com/xml/chicane-presents-sun-sets", media: "audio.thisisdistorted.com", primary: "rss",
  },
};
for (const [id, source] of Object.entries(sources)) {
  const details = TranceShows.shows[id].podcast ? "rss" : id === "gdjb" ? "gdjb" : "youtube";
  source.details = details;
  source.streams = details === "rss" ? [] : [details];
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
  if (!sources[entry.show] || entry.status === "CANCELLED") return { due: false, open: false, active: false };
  const end = TranceSchedule.reference(entry);
  const age = (+now - (Number.isFinite(end) ? end : Date.parse(entry.date) + day)) / day;
  const due = age >= 0, active = age < config.collectionDays;
  return { age, due, active, open: due && active };
}
