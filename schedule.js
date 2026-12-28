import { roster, stream } from "./shows.js";
// Shared by the browser and importer so that a tracklist cannot advance the
// calendar while its broadcast is still on air.
(function (root) {
  const hour = 3600000;
  const day = 24 * hour;
  const week = 7 * day;
  // One rolling window for automatic collection and unsupported calendar slots.
  const { collectionDays } = roster.settings;
  const definition = id => root.TranceShows.shows[id];
  function weeklySlot(id) {
    const slot = definition(id)?.slot;
    if (!slot) throw new Error("No weekly schedule for " + id);
    return slot;
  }

  const formats = new Map();
  const dateFormats = new Map();

  // Convert a wall-clock date, including half-hour offsets and local midnight.
  function eveningTime(date, zone, localHour, minute = 0) {
    if (!formats.has(zone)) {
      formats.set(zone, new Intl.DateTimeFormat("en-GB", {
        timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit",
        hour: "2-digit", minute: "2-digit", hourCycle: "h23",
      }));
    }
    const target = Date.parse(date) + localHour * hour + minute * 60000;
    let instant = target;
    for (let i = 0; i < 3; i++) {
      const parts = Object.fromEntries(formats.get(zone).formatToParts(instant).map(p => [p.type, +p.value]));
      const delta = target - Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute);
      if (!delta) return instant;
      instant += delta;
    }
    throw new Error("Nonexistent broadcast time on " + date + " in " + zone);
  }

  function isoDate(time, zone) {
    if (!dateFormats.has(zone)) dateFormats.set(zone, new Intl.DateTimeFormat("sv-SE", { timeZone: zone }));
    return dateFormats.get(zone).format(time);
  }

  function regularStart(id, date) {
    const { zone, hour, minute } = weeklySlot(id);
    return eveningTime(date, zone, hour, minute);
  }

  function broadcastEnd(start, announcement, id) {
    const end = Date.parse(announcement?.announcedEnd);
    const duration = TranceShows.normalMinutes(id);
    return end > start && end <= start + day ? end : start + duration * 60000;
  }

  function broadcastDate(id, start) {
    return isoDate(start, weeklySlot(id).zone);
  }

  function reference(entry) {
    if (definition(entry.show).podcast) {
      return entry.releasedAt ? Date.parse(entry.releasedAt) : Date.parse(entry.date) + day;
    }
    if (!definition(entry.show).slot) return Date.parse(entry.date) + day;
    const time = entry.announcedStart ?? entry.actualStart ?? entry.expectedStart;
    const start = time ? Date.parse(time) :
      entry.date && !entry.extra ? regularStart(entry.show, entry.date) : NaN;
    return entry.actualEnd ? Date.parse(entry.actualEnd) : broadcastEnd(start, entry, entry.show);
  }

  function cardTiming(start, now, zone, podcast = false) {
    const clock = podcast ? "UTC" : zone;
    const date = isoDate(start, clock);
    const remaining = start - now;
    const withinDay = !podcast && remaining > 0 && remaining <= day;
    return { date, instant: new Date(start), today: date === isoDate(now, clock),
      withinDay, finalHour: withinDay && remaining <= hour };
  }

  function calendar(show, now, zone) {
    const pending = [], upcoming = [];
    for (const entry of show.occurrences) {
      if (!entry.date) continue;
      if (["CANCELLED", "UNCONFIRMED", "RELEASED"].includes(entry.status)) {
        pending.push({ ...entry, pending: true });
        continue;
      }
      const end = reference(entry);
      if (now >= end) {
        pending.push({ ...entry, pending: true });
        continue;
      }
      const podcast = !!definition(show.id).podcast;
      const start = podcast ? Date.parse(entry.date) : Date.parse(entry.announcedStart ?? entry.actualStart ?? entry.expectedStart);
      if (!Number.isFinite(start)) continue;
      upcoming.push({ ...cardTiming(start, now, zone, podcast), start, end, podcast,
        live: !podcast && now >= start,
        streams: entry.streams, title: entry.title,
        announcement: entry.status === "CONFIRMED" ? {
          title: entry.title ?? definition(show.id).name + (entry.number ? " " + entry.number : ""),
          videoId: stream(entry) } : null });
    }
    return { pending, upcoming: upcoming.sort((a, b) => a.start - b.start)[0] ?? null };
  }

  function countdown(ms) {
    // Keep the last minute visible until the live state takes over.
    const minutes = Math.max(0, Math.ceil(ms / 60000));
    return [Math.floor(minutes / 60), minutes % 60]
      .map(value => String(value).padStart(2, "0")).join(":");
  }

  // Build a small in-memory index once per episode version. Classification
  // remains a live browser decision, including while the network is offline.
  function calendarShows(shows, episodes) {
    const pending = new Map(shows.map(s => [s.id, []]));
    for (const entry of episodes) {
      if (entry.status && (!entry.tracklist?.length || ["CANCELLED", "UNCONFIRMED"].includes(entry.status))) pending.get(entry.show)?.push(entry);
    }
    return shows.map(show => ({ ...show, occurrences: pending.get(show.id) }));
  }

  root.TranceSchedule = { collectionDays, calendarShows, reference, calendar, countdown, regularStart, broadcastEnd,
    broadcastDate };
})(globalThis);
