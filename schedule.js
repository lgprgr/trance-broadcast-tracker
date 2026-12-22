// Shared by the browser and importer so that a tracklist cannot advance the
// calendar while its broadcast is still on air.
(function (root) {
  const hour = 3600000;
  const day = 24 * hour;
  const week = 7 * day;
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
    const end = Date.parse(announcement?.endsAt);
    const duration = definition(id)?.slot?.durationMinutes ?? 120;
    return end > start && end <= start + day ? end : start + duration * 60000;
  }

  function broadcastDate(id, start) {
    return isoDate(start, weeklySlot(id).zone);
  }

  function broadcasts(show) {
    return [show.announcement, ...(show.laterAnnouncements ?? []),
      ...(show.pendingBroadcasts ?? [])].filter(Boolean);
  }

  function slot(show, date, now) {
    const regular = regularStart(show.id, date);
    // A moved broadcast replaces its nearest weekly slot. Keep subsequent
    // projections on their normal weekday, even after an off-day special.
    const matches = item => Math.abs(Date.parse(item?.startsAt) - regular) < week / 2;
    const announcement = broadcasts(show).find(matches);
    const start = announcement ? Date.parse(announcement.startsAt) : regular;
    const end = broadcastEnd(start, announcement, show.id);
    return { start, end, announcement, live: now >= start && now < end, finished: now >= end };
  }

  function reference(entry) {
    if (definition(entry.show).podcast) {
      return entry.releasedAt ? Date.parse(entry.releasedAt) : Date.parse(entry.date) + day;
    }
    const start = entry.startsAt || entry.expectedStart ? Date.parse(entry.startsAt ?? entry.expectedStart) :
      entry.date && !entry.extra ? regularStart(entry.show, entry.date) : NaN;
    return entry.actualEnd ? Date.parse(entry.actualEnd) : broadcastEnd(start, entry, entry.show);
  }

  function managedCalendar(show, now, zone) {
    const pending = [], upcoming = [];
    for (const entry of show.occurrences) {
      if (entry.status === "CANCELLED" || entry.hidden || !entry.date) continue;
      const end = reference(entry);
      if (now >= end) {
        pending.push({ ...entry, pending: true });
        continue;
      }
      const podcast = !!definition(show.id).podcast;
      const start = podcast ? Date.parse(entry.date) : Date.parse(entry.startsAt ?? entry.expectedStart);
      if (!Number.isFinite(start)) continue;
      const date = podcast ? entry.date : isoDate(start, zone);
      const remaining = start - now;
      upcoming.push({ date, instant: new Date(start), start, end, podcast,
        live: !podcast && now >= start, today: date === isoDate(now, podcast ? "UTC" : zone),
        withinDay: !podcast && remaining > 0 && remaining <= day,
        countdown: !podcast && remaining > 0 && remaining <= hour,
        streams: entry.streams, title: entry.title,
        announcement: entry.status === "CONFIRMED" ? {
          title: entry.title ?? definition(show.id).name + (entry.number ? " " + entry.number : ""),
          videoId: entry.videoId } : null });
    }
    return { pending, upcoming: upcoming.sort((a, b) => a.start - b.start)[0] ?? null };
  }

  function calendar(show, now, zone) {
    if (show.occurrences) return managedCalendar(show, now, zone);
    const next = show.nextEpisode;
    if (!next) return { upcoming: null, pending: [] };
    const first = Date.parse(next.date);
    const pending = [];
    // Include the first unimported episode even if an older tracklist has
    // blocked imports. Never invent later numbers by counting elapsed weeks.
    const dates = new Set([next.date]);
    for (const item of broadcasts(show)) {
      const start = Date.parse(item.startsAt);
      if (item.specialTitle && now >= broadcastEnd(start, item, show.id)) {
        pending.push({ show: show.id, number: null, title: item.specialTitle,
          date: broadcastDate(show.id, start), broadcast: item, pending: true });
      }
      const n = Math.round((Date.parse(item.startsAt) - regularStart(show.id, next.date)) / week);
      if (n >= 0) dates.add(new Date(first + n * week).toISOString().slice(0, 10));
    }
    for (const date of dates) {
      const { start, announcement, finished } = slot(show, date, now);
      if (!finished || announcement?.specialTitle) continue;
      if (definition(show.id).dateBased && date === next.date) {
        pending.push({ show: show.id, number: null, date, pending: true });
        continue;
      }
      const number = announcement?.number ?? (date === next.date ? next.number : null);
      if (!number || number < next.number || pending.some(row => row.number === number)) continue;
      const broadcast = (number === next.number && next.broadcast) || announcement;
      pending.push({ show: show.id, number, date: broadcastDate(show.id, start), broadcast, pending: true });
    }
    const index = Math.max(0, Math.floor((now - first) / week) - 1);
    for (let i = index; i <= index + 3; i++) {
      const date = new Date(first + i * week).toISOString().slice(0, 10);
      const current = slot(show, date, now);
      if (current.finished) continue;
      const local = isoDate(current.start, zone);
      const remaining = current.start - now;
      return { pending, upcoming: { ...current, date: local, instant: new Date(current.start),
        today: local === isoDate(now, zone), withinDay: remaining > 0 && remaining <= day,
        countdown: remaining > 0 && remaining <= hour } };
    }
    return { upcoming: null, pending };
  }

  function countdown(ms) {
    if (ms > hour) return Math.floor(ms / hour) + "h";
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
      if (entry.id && !entry.tracklist) pending.get(entry.show)?.push(entry);
    }
    return shows.map(show => ({ ...show, occurrences: pending.get(show.id) }));
  }

  root.TranceSchedule = { calendarShows, reference, calendar, countdown, regularStart, slot, broadcastEnd,
    broadcastDate, broadcasts };
})(globalThis);
