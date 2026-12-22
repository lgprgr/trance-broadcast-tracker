import { sources, day, iso, dateOf, addDays, settings, windows, gdjbPlayer } from "./config.mjs";
import { numberOf, digest } from "./parsers.mjs";
import "../stats.js";
import { details, detailLocked } from "./review.mjs";
import { isDeepStrictEqual } from "node:util";

const definition = id => TranceShows.shows[id];
const { reference, regularStart, broadcastDate, broadcasts } = TranceSchedule;
const eligible = (entry, now) => entry.status !== "CANCELLED" && reference(entry) > +now;
export const key = e => e.id ?? e.show + "-" + (e.number ?? e.date);
const rule = id => JSON.stringify([definition(id).weekday("9999-12-31"), definition(id).slot ?? "date"]);
const episode = (show, date) => ({
  show, id: show + "-" + date, originalDate: date, date, number: null, status: "EXPECTED",
  ...(!definition(show).podcast && { expectedStart: iso(regularStart(show, date)) }),
});

function firstDate(id, now) {
  let date = definition(id).podcast ? dateOf(now) : broadcastDate(id, +now);
  date = addDays(date, (definition(id).weekday(date) - new Date(date).getUTCDay() + 7) % 7);
  return eligible(episode(id, date), now) ? date : addDays(date, 7);
}

// The saved first slot and every occupied original date form the checkpoint.
// Every slot is created in the episode array and updated there for its lifetime.
export function prepare(show, archive, now, config = settings) {
  const { id } = show;
  show.category = definition(id).podcast ? "podcast" : "broadcast";
  const history = archive.filter(e => e.show === id);
  if (!show.firstSlot) {
    show.activatedAt = iso(now);
    show.firstSlot = show.nextEpisode?.date ?? firstDate(id, now);
    show.rule = rule(id);
    if (show.latestEpisode) {
      const { date, number } = show.latestEpisode;
      show.coverage = { date, number };
      delete show.latestEpisode;
    }
    // Import only already verified announcement evidence. Never use projected
    // sequence numbers as episode identities.
    for (const event of broadcasts(show)) {
      const original = addDays(show.firstSlot,
        Math.round((Date.parse(event.startsAt) - regularStart(id, show.firstSlot)) / (7 * day)) * 7);
      if (history.some(e => e.broadcast?.videoId === event.videoId)) continue;
      const entry = episode(id, original);
      if (history.some(e => e.id === entry.id)) {
        delete entry.originalDate;
        delete entry.expectedStart;
        entry.id = id + "-extra-" + digest(event.videoId);
        entry.extra = true;
      }
      Object.assign(entry, { status: "CONFIRMED", title: event.specialTitle ?? event.title,
        date: broadcastDate(id, Date.parse(event.startsAt)), number: event.number ?? null,
        startsAt: event.startsAt, videoId: event.videoId, ...(event.specialTitle && { special: true }),
        ...(event.endsAt && { endsAt: event.endsAt }), streams: { youtube: event.videoId } });
      archive.push(entry);
      history.push(entry);
    }
    delete show.announcement;
    delete show.laterAnnouncements;
    delete show.pendingBroadcasts;
    delete show.nextEpisode;
  }
  if (show.rule !== rule(id)) return { uncertain: true, added: [] };
  const occupied = new Map(history.filter(e => !e.extra).map(e => [e.originalDate ?? e.date, e]));
  const added = [];
  let upcoming = 0;
  for (let date = show.firstSlot; upcoming < config.upcoming; date = addDays(date, 7)) {
    let entry = occupied.get(date);
    if (!entry) {
      entry = episode(id, date);
      added.push(entry);
      archive.push(entry);
    }
    if (eligible(entry, now)) upcoming++;
  }
  return { added };
}

export const excerpt = /\b(?:preview|trailer|teaser|clip|highlights?|shortened|subscriber.only|members.only|exclusive excerpt|shorts?)\b/i;

export function classify(id, item) {
  const { title, provider } = item;
  if (!title || excerpt.test(title)) return;
  const alias = sources[id].alias;
  const series = alias.test(title);
  const dedicated = provider === "rss";
  if (!series && !dedicated) return;
  if (dedicated && !series && !/^(?:episode |#)\d+|special|year ?mix|anniversary|countdown/i.test(title)) return;
  if (id === "gdjb" && (/afterdark2025/.test(item.reference) || /\bbonus compilation\b/i.test(title))) return;
  if (/^(?:journey to )/i.test(title) && id !== "abgt") return;
  const number = item.number ?? numberOf(id, title);
  const edition = title.match(/\b(?:anniversary|milestone|special|year ?mix|year in review|best of|journey to|countdown|festival|marathon|extended|xxl|guest[- ]hosted|bonus|extra|christmas|top\s*\d+)\b/i)?.[0];
  if (provider === "youtube" && !number && !edition &&
      /(?:live (?:at|from)|dj set|backstage|official (?:video|audio)|@\s*\w)/i.test(title)) return;
  const cancelled = /\b(?:cancelled|canceled|not airing)\b/i.test(title);
  if (!number && !edition && id !== "gdjb" && !cancelled && !dedicated) return { ambiguous: true };
  return { number, special: !!edition || !number && id !== "gdjb", edition,
    guest: title.match(/\b(?:guest mix by|guest[: ]+|with Above & Beyond and)\s*([^|()[\]]{2,80})/i)?.[1].trim(),
    extra: /\b(?:bonus|extra|additional)\b/i.test(title), cancelled };
}

function matchDate(id, item) {
  const time = item.actualStart ?? item.scheduled ?? (item.upcoming ? null : item.published);
  if (!time) return;
  if (definition(id).podcast) return time.slice(0, 10);
  const date = broadcastDate(id, Date.parse(time));
  if (id !== "gdjb" || item.provider !== "rss") return date;
  const shift = 4 - new Date(date).getUTCDay();
  return shift >= -2 && shift <= 1 ? addDays(date, shift) : undefined;
}

function plan(show, entries, item, now, config, display) {
  const { id } = show;
  const info = classify(id, item);
  if (!info) return;
  const date = matchDate(id, item);
  const podcast = definition(id).podcast;
  if (podcast && date && date < show.firstSlot && date < show.activatedAt.slice(0, 10)) return;
  const live = !podcast && item.provider === sources[id].details;
  const direct = entries.find(e => item.provider === "youtube" ?
    item.external === e.videoId || item.external === e.broadcast?.videoId :
    item.provider === "rss" && (item.external === e.guid || item.external === e.podcast?.guid ||
      id === "gdjb" && item.reference !== sources.gdjb.feed && e.sources?.includes(item.reference)));
  const numbered = info.number && entries.find(e => e.number === info.number && e.status !== "CANCELLED");
  const titleOf = e => detailLocked(e, "title") ? e.title : display?.get(e.videoId)?.title ?? e.title;
  const named = info.special && entries.find(e => e.special && titleOf(e) &&
    TranceStats.normalize(titleOf(e)) === TranceStats.normalize(item.title) &&
    (!date || !e.date || Math.abs(Date.parse(date) - Date.parse(e.date)) <= 7 * day));
  let entry = direct || numbered || named;
  // A podcast video can appear days later. Only the publisher feed owns
  // the release. A video must match a known identity, never a guessed day.
  if (podcast && item.provider !== "rss" && !entry) return;
  const ambiguous = (candidates, reason = "conflict") => ({ item, ambiguous: true, candidates, reason });
  if (entry?.status === "CANCELLED") return;
  if (!entry && !date && item.published && Date.parse(item.published) < Date.parse(show.activatedAt)) return;
  if (!entry && date && date < show.firstSlot && date < show.activatedAt.slice(0, 10) &&
      !entries.some(e => e.date === date && !e.id)) return;
  if (!entry && date && Date.parse(date) < +now - (config.collectionDays + 1) * day) return;
  if (info.ambiguous && !direct) return ambiguous([entry, numbered].filter(Boolean), "no-identity");
  if (entry && numbered && entry !== numbered) return ambiguous([entry, numbered], "number");
  if (!entry && date && !info.extra) {
    const near = entries.filter(e => !e.extra && Math.abs(Date.parse(e.originalDate ?? e.date) - Date.parse(date)) <= 3 * day);
    const exact = near.find(e => e.date === date || e.originalDate === date);
    if (exact || !info.special && near.length === 1) entry = exact ?? near[0];
    else if (!info.special) return ambiguous(near, near.length ? "competing" : "no-slot");
    if (entry?.status === "CANCELLED") return;
    if (entry && (entry.number && info.number && entry.number !== info.number ||
        entry.special && info.special && !info.number && titleOf(entry) &&
        TranceStats.normalize(titleOf(entry)) !== TranceStats.normalize(item.title) ||
        entry.special && !info.special && !entry.number)) return ambiguous([entry]);
  }
  if (!entry) {
    if (!info.special || !podcast && !live && item.provider !== "rss") return ambiguous([], "no-slot");
    if (item.published && Date.parse(item.published) < Date.parse(show.activatedAt) && !item.scheduled &&
        (!date || date < show.firstSlot)) return;
    entry = { id: id + "-extra-" + digest(item.external), show: id, extra: true,
      status: "EXPECTED", number: null, special: true, ...(date && { date }) };
    // An upload date alone never establishes when an extra broadcast aired.
    if (!podcast && !item.scheduled && !item.actualStart) delete entry.date;
  }
  const w = windows(entry, now, config);
  if (w.due && !w.open) return;
  if (item.provider === "rss" && !podcast && !w.due && !entry.extra) return;
  if (!direct && entry.date && date && Math.abs(Date.parse(date) - Date.parse(entry.date)) > 7 * day) {
    return ambiguous([entry], "date");
  }
  if (!direct && !numbered && !named && entry.date && date && !podcast && item.provider === "youtube" &&
      !item.scheduled && !item.actualStart && entry.date !== date) return ambiguous([entry]);
  if (item.provider === "rss") {
    const verified = entry.guid ?? entry.podcast?.guid;
    const post = id === "gdjb" && entry.sources?.find(u => u.startsWith("https://gdjb.podbean.com/e/"));
    if (verified && item.external !== verified || post && item.reference !== post) return ambiguous([entry]);
  }
  if (!direct && entry.videoId && item.provider === "youtube" && !numbered && !named) return ambiguous([entry]);
  if (info.cancelled && item.provider !== sources[id].details) return;
  return { entry, item, info, date, live, direct: !!direct };
}

// Decide competing claims together. An existing provider ID wins regardless of
// listing order. Two different posts cannot race to fill a single slot.
export function matchItems(show, entries, items, now, report, config = settings) {
  const plans = [];
  const matches = [];
  const flag = p => report.ambiguous(show.id, p.item, p.candidates ?? [p.entry], p.reason ?? "competing");
  for (const item of items) {
    const candidate = plan(show, entries, item, now, config, report.display);
    if (candidate?.ambiguous) flag(candidate);
    else if (candidate) plans.push(candidate);
  }
  for (const group of Map.groupBy(plans, p => key(p.entry)).values()) {
    const choice = group.find(p => p.direct) ?? group[0];
    const distinct = group.filter(p => p.item.external !== choice.item.external);
    if (distinct.length && !choice.direct) {
      group.forEach(flag);
      continue;
    }
    // A known stream still owns DETAILS. If it has no playable archive,
    // accept a single full replacement with the same verified episode number.
    const alternatives = distinct.filter(p => p.item.provider === "youtube" && p.item.playable &&
      p.info.number && p.info.number === choice.entry.number && !choice.item.playable &&
      windows(choice.entry, now, config).open);
    const replacement = alternatives.length === 1 ? alternatives[0] : null;
    distinct.filter(p => p !== replacement).forEach(flag);
    const { entry, item, info, live, date } = choice;
    if (info.number && entries.some(e => e !== entry && e.number === info.number && e.status !== "CANCELLED")) {
      flag(choice);
      continue;
    }
    if (!entries.includes(entry)) entries.push(entry);
    report.matched(show.id, item, entry);
    const before = entry.verified || entry.manual ? structuredClone(entry) : null;
    if (info.cancelled) {
      if (entry.id && !detailLocked(entry, "status")) entry.status = "CANCELLED";
      else if (entry.id) report.issue("protected", show.id, "episode", entry);
      continue;
    }
    if (entry.id) {
      if (info.number && (!entry.number || choice.direct)) entry.number = info.number;
      if (item.provider === "rss" && report.videoTitles.has(entry) && !report.videoTitles.get(entry) &&
          !detailLocked(entry, "title") && item.title !== "(title withheld)") report.videoTitles.set(entry, item.title);
      if (live || !entry.title || definition(show.id).podcast && item.provider === "rss") {
        // Keep the original independent title for storage. In-memory matching
        // can still use the full special title during this run.
        if (item.provider === "youtube" && !report.videoTitles.has(entry)) report.videoTitles.set(entry, entry.title);
        if (item.title !== "(title withheld)") entry.title = item.title;
      }
      if (info.special) entry.special = true;
      if (item.provider !== "youtube") {
        if (info.edition) entry.edition = info.edition;
        if (info.guest) entry.guest = info.guest;
      }
      if (date && !entry.date && (definition(show.id).podcast || item.scheduled || item.actualStart)) entry.date = date;
      if (item.provider === "youtube" && !live && !entry.videoId) entry.videoId = item.external;
      if (live) {
        if (item.provider === "youtube" && (item.scheduled || item.actualStart || !entry.videoId)) {
          entry.videoId = item.external;
          if (entry.streams?.youtube) entry.streams.youtube = item.external;
        }
        if (item.scheduled) {
          if (entry.startsAt !== item.scheduled) delete entry.endsAt;
          entry.startsAt = item.scheduled;
          entry.status = "CONFIRMED";
        }
        if (item.scheduledEnd && item.scheduled && Date.parse(item.scheduledEnd) > Date.parse(item.scheduled)) {
          entry.endsAt = item.scheduledEnd;
        }
        if (item.actualStart) {
          entry.actualStart = item.actualStart;
          entry.startsAt ??= item.actualStart;
          entry.status = "CONFIRMED";
        }
        if (item.actualEnd) entry.actualEnd = item.actualEnd;
        if (item.scheduled || item.actualStart) entry.date = date;
      }
      if (item.provider === "rss") entry.guid = item.external;
      if (definition(show.id).podcast && item.provider === "rss" && item.published) {
        entry.releasedAt = item.published;
        entry.date = entry.releasedAt.slice(0, 10);
      }
      entry.evidence = true;
    }
    if (before) {
      const changed = details.filter(field => detailLocked(before, field) && !isDeepStrictEqual(before[field], entry[field]));
      const identityConflict = changed.some(f => ["number", "videoId", "guid", "streams"].includes(f));
      for (const field of identityConflict ? details : changed) {
        if (field in before) entry[field] = before[field];
        else delete entry[field];
      }
      const manual = changed.filter(f => before.manual?.includes(f) || before.manual?.includes("episode"));
      if (manual.length) report.event(show.id, "episode", entry, "adapted", { fields: manual });
      const fields = changed.filter(f => !manual.includes(f));
      if (fields.length) report.issue("protected", show.id, "episode", entry, { fields });
      else if (item.provider === sources[show.id].details) report.resolve("protected/" + show.id + "/episode/" + key(entry));
      if (identityConflict) continue;
    }
    if (replacement) report.matched(show.id, replacement.item, entry);
    matches.push(replacement ?? choice);
  }
  return matches;
}

export function streams(show, entries, now) {
  for (const entry of entries) {
    if (!entry.id || detailLocked(entry, "streams") || !eligible(entry, now)) continue;
    for (const provider of sources[show.id].streams) {
      const destination = provider === "gdjb" && show.player ? gdjbPlayer :
        provider === "youtube" && entry.videoId && entry.status === "CONFIRMED" ? entry.videoId : null;
      if (destination) (entry.streams ??= {})[provider] = destination;
    }
  }
}

// Compare each regular slot once. No observation means unknown, never
// a good result and never a delay. Keep the last ten completed slots.
export function scheduleCheck(id, entries, now, config = settings) {
  const { podcast, slot } = definition(id);
  const recent = entries.filter(e => e.originalDate && !e.extra && !e.special &&
    e.status !== "CANCELLED" && reference(e) <= +now)
    .sort((a, b) => a.originalDate.localeCompare(b.originalDate)).slice(-config.sample);
  let checked = 0, missed = 0, streak = 0, example;
  for (const e of recent) {
    const start = podcast ? Date.parse(e.originalDate) : regularStart(id, e.originalDate);
    const observations = podcast ? [["release", start, e.releasedAt?.slice(0, 10)]] : [
      ["start", start, e.actualStart ?? e.startsAt],
      ["end", start + (slot.durationMinutes ?? 120) * 60000, e.actualEnd ?? e.endsAt],
    ];
    if (observations.some(([, , value]) => value)) checked++;
    const miss = observations.find(([, expected, value]) => value &&
      Math.abs(Date.parse(value) - expected) > (podcast ? 0 : config.toleranceMinutes * 60000));
    streak = miss ? streak + 1 : 0;
    if (miss) {
      missed++;
      const [part, expected, observed] = miss;
      example = { part, date: e.originalDate, expected: podcast ? e.originalDate : iso(expected), observed };
    }
  }
  return { checked, missed, streak, sample: recent.length,
    ...(streak >= config.consecutive || missed >= config.misses ? example : {}) };
}
