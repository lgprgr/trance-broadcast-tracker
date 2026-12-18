// Shared by the browser and importer so that a tracklist cannot advance the
// calendar while its broadcast is still on air.
(function (root) {
  const hour = 3600000;
  const day = 24 * hour;
  const week = 7 * day;
  const zones = { gdjb: "America/New_York", asot: "Europe/Amsterdam", abgt: "Europe/London" };

  const hourFormats = new Map();
  const dateFormats = new Map();

  function eveningTime(date, zone, localHour) {
    const reference = Date.parse(date + "T19:00:00Z");
    if (!hourFormats.has(zone)) {
      hourFormats.set(zone, new Intl.DateTimeFormat("en-GB", {
        timeZone: zone, hour: "2-digit", hourCycle: "h23",
      }));
    }
    const atReference = hourFormats.get(zone).format(reference);
    return reference + (localHour - Number(atReference)) * hour;
  }

  function isoDate(time, zone) {
    if (!dateFormats.has(zone)) dateFormats.set(zone, new Intl.DateTimeFormat("sv-SE", { timeZone: zone }));
    return dateFormats.get(zone).format(time);
  }

  function regularStart(id, date) {
    return eveningTime(date, zones[id], { asot: 20, abgt: 19, gdjb: 12 }[id]);
  }

  function broadcastEnd(start, announcement) {
    const end = Date.parse(announcement?.endsAt);
    return end > start && end <= start + day ? end : start + 2 * hour;
  }

  function broadcastDate(id, start) {
    return isoDate(start, zones[id]);
  }

  function broadcasts(show) {
    // Older snapshots stored just the latest pending numbered broadcast.
    return [show.announcement, ...(show.laterAnnouncements ?? []),
      ...(show.pendingBroadcasts ?? []), show.lastBroadcast].filter(Boolean);
  }

  function slot(show, date, now) {
    const regular = regularStart(show.id, date);
    // A moved broadcast replaces its nearest weekly slot. Keep subsequent
    // projections on their normal weekday, even after an off-day special.
    const matches = item => Math.abs(Date.parse(item?.startsAt) - regular) < week / 2;
    const announcement = broadcasts(show).find(matches);
    const start = announcement ? Date.parse(announcement.startsAt) : regular;
    const end = broadcastEnd(start, announcement);
    return { start, end, announcement, live: now >= start && now < end, finished: now >= end };
  }

  function calendar(show, now, zone) {
    const next = show.nextEpisode;
    if (!next) return { upcoming: null, pending: [] };
    const first = Date.parse(next.date);
    const pending = [];
    // Include the first unimported episode even if an older tracklist has
    // blocked imports. Never invent later numbers by counting elapsed weeks.
    const dates = new Set([next.date]);
    for (const item of broadcasts(show)) {
      const start = Date.parse(item.startsAt);
      if (item.specialTitle && now >= broadcastEnd(start, item)) {
        pending.push({ show: show.id, number: null, title: item.specialTitle,
          date: broadcastDate(show.id, start), broadcast: item, pending: true });
      }
      const n = Math.round((Date.parse(item.startsAt) - regularStart(show.id, next.date)) / week);
      if (n >= 0) dates.add(new Date(first + n * week).toISOString().slice(0, 10));
    }
    for (const date of dates) {
      const { start, announcement, finished } = slot(show, date, now);
      if (!finished || announcement?.specialTitle) continue;
      if (show.id === "gdjb" && date === next.date) {
        pending.push({ show: show.id, number: null, date, pending: true });
        continue;
      }
      const number = announcement?.number ?? (date === next.date ? next.number : null);
      if (!number || number < next.number || pending.some(row => row.number === number)) continue;
      const broadcast = (number === next.number && next.broadcast) || announcement;
      pending.push({ show: show.id, number, date: isoDate(start, zones[show.id]), broadcast, pending: true });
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

  root.TranceSchedule = { calendar, countdown, eveningTime, regularStart, slot, broadcastEnd,
    broadcastDate, broadcasts };
})(globalThis);
