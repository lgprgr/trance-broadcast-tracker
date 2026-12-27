// Host groups connect successor shows in the timeline and archive order.
(function (root) {
  const shows = {
    asot: {
      name: "A State of Trance", host: "Armin van Buuren", column: "armin",
      slot: { zone: "Europe/Amsterdam", hour: 20 },
      debut: "2001-05-18", weekday: () => 4,
      logo: "asot.png", artistLogo: "armin.png",
    },
    tatw: {
      name: "Trance Around the World", host: "Above & Beyond", column: "above-beyond",
      debut: "2004-01-13", finale: "2012-11-10", weekday: date => date < "2007-06-29" ? 2 : 5,
      logo: "tatw.jpg", artistLogo: "above-beyond.svg",
    },
    abgt: {
      name: "Group Therapy", host: "Above & Beyond", column: "above-beyond",
      slot: { zone: "Europe/London", hour: 19 },
      debut: "2012-11-10", weekday: () => 5,
      logo: "abgt.jpg", artistLogo: "above-beyond.svg",
    },
    fsoe: {
      name: "Future Sound of Egypt", host: "Aly & Fila", column: "aly-fila",
      slot: { zone: "Europe/Amsterdam", hour: 22, provisional: true },
      debut: "2006-02-28", weekday: date => date < "2008-04-01" ? 2 : date < "2017-06-14" ? 1 : 3,
      logo: "fsoe.svg", artistLogo: "aly-fila.png",
    },
    gdjb: {
      name: "Global DJ Broadcast", host: "Markus Schulz", column: "markus",
      slot: { zone: "America/New_York", hour: 12 },
      debut: "2002-03-26", firstWeeklyDate: "2025-01-02", dateBased: true,
      weekday: date => date < "2005-03-01" ? 1 : 4,
      logo: "gdjb.jpg", artistLogo: "markus.png",
    },
    mi: {
      name: "Magic Island · Music for Balearic People", shortName: "Magic Island", host: "Roger Shah", column: "roger-shah",
      debut: "2008-05-02", finale: "2020-12-25", weekday: () => 5,
      logo: "mi.svg", artistLogo: "roger-shah.svg",
    },
    vonyc: {
      debut: "2006-08-31",
      name: "VONYC Sessions", host: "Paul van Dyk", column: "pvd", logo: "vonyc.jpg", artistLogo: "pvd.png",
      slot: { zone: "Europe/Berlin", hour: 20 }, weekday: () => 0,
    },
    cc: {
      name: "Corsten’s Countdown", host: "Ferry Corsten", column: "ferry", logo: "cc.jpg", artistLogo: "ferry.svg",
      debut: "2007-07-04", finale: "2020-11-25",
    },
    resonation: {
      debut: "2020-12-02",
      name: "Resonation Radio", host: "Ferry Corsten", column: "ferry", logo: "resonation.jpg", artistLogo: "ferry.svg",
      slot: { zone: "Europe/Amsterdam", hour: 20, durationMinutes: 60 }, weekday: () => 3,
    },
    cl: {
      name: "Club Life", host: "Tiësto", column: "tiesto", logo: "cl.jpg", artistLogo: "tiesto.png",
      debut: "2007-04-06", finale: "2025-12-31",
    },
    prismatic: {
      debut: "2026-01-09",
      name: "PRISMATIC", host: "Tiësto", column: "tiesto", logo: "prismatic.jpg", artistLogo: "tiesto.png",
      podcast: true, durationMinutes: 60, weekday: () => 5,
    },
    si: {
      name: "Solaris International", host: "Solarstone", column: "solarstone", logo: "si.jpg", artistLogo: "solarstone.png",
      debut: "2008-07-17", finale: "2015-08-28",
    },
    ptr: {
      debut: "2015-09-04",
      name: "Pure Trance Radio", host: "Solarstone", column: "solarstone", logo: "ptr.jpg", artistLogo: "solarstone.png",
      podcast: true, durationMinutes: 120, weekday: () => 4, provisional: true,
    },
    gep: {
      name: "The Gareth Emery Podcast", host: "Gareth Emery", column: "emery", logo: "gep.jpg", artistLogo: "emery.png",
      debut: "2006-03-16", finale: "2014-11-10",
    },
    efl: {
      name: "Electric for Life", host: "Gareth Emery", column: "emery", logo: "efl.jpg", artistLogo: "emery.png",
      debut: "2014-11-22", finale: "2017-03-14", finalNumber: 120,
    },
    perfecto: {
      debut: "2010-11-11",
      name: "Planet Perfecto", host: "Paul Oakenfold", column: "oakenfold", logo: "perfecto.jpg", artistLogo: "oakenfold.png",
      podcast: true, durationMinutes: 60, weekday: () => 4,
    },
    sunsets: {
      debut: "2013-11-13",
      name: "Sun:Sets", host: "Chicane", column: "chicane", logo: "sunsets.jpg", artistLogo: "chicane.png",
      podcast: true, durationMinutes: 60, weekday: () => 5,
    },
  };

  // Include closed series in the archive, even though they have no schedule.
  function episodeFile(id) {
    if (!Object.hasOwn(shows, id)) throw Error("Unknown episode series");
    return "episodes_" + id + ".json";
  }

  function episodeId(show, date, rows) {
    const base = show + "-" + date;
    let id = base, suffix = 1;
    while (rows.some(row => row.id === id)) id = base + "-" + ++suffix;
    return id;
  }

  const toleranceMinutes = 15;
  function normalMinutes(show) {
    return shows[show].slot?.durationMinutes ?? shows[show].durationMinutes ?? 120;
  }

  function unusualDuration({ show, actualStart, actualEnd }) {
    const minutes = (Date.parse(actualEnd) - Date.parse(actualStart)) / 60000;
    if (!(minutes > 0) || Math.abs(minutes - normalMinutes(show)) <= toleranceMinutes) return "";
    const step = minutes < 45 ? 5 : 15;
    const rounded = Math.max(step, Math.round(minutes / step) * step);
    const hours = Math.floor(rounded / 60);
    const remainder = rounded % 60;
    return (hours ? hours + "h" : "") + (remainder ? remainder + "m" : "");
  }

  function defaultTitle({ show, number, date }) {
    return show.toUpperCase() + " " + (number ?? date);
  }

  function checkedEpisodes(id, rows) {
    if (!Array.isArray(rows) || !rows.every(row => row?.id?.startsWith(id + "-") && !("show" in row)))
      throw Error("Invalid records in " + episodeFile(id));
    return rows.map(row => ({ show: id, ...row }));
  }

  // Staged alongside the file digests so disabled shows need no download.
  function recordedYears(rows) {
    return [...new Set(rows.filter(e => e.tracklist?.length && e.status !== "CANCELLED")
      .map(e => e.date.slice(0, 4)))].sort();
  }

  function validColor(color) {
    return typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color);
  }

  // Keep the previous complete calendar until every changed file is verified.
  function archiveLoader(read) {
    const saved = {};
    return async ({ episodeDigests, updatedAt }, enabled = shows) => {
      if (episodeDigests && Object.keys(episodeDigests).length !== Object.keys(shows).length)
        throw Error("Unexpected episode file list");
      const ids = Object.keys(shows).filter(id => enabled[id]);
      const parts = await Promise.all(ids.map(async id => {
        const digest = episodeDigests?.[id];
        if (episodeDigests && !/^[a-f0-9]{64}$/.test(digest)) throw Error("Missing episode digest");
        const version = digest || updatedAt;
        if (version && saved[id]?.version === version) return saved[id];
        const file = await read(episodeFile(id), version);
        const rows = checkedEpisodes(id, file);
        if (digest) {
          const bytes = new TextEncoder().encode(JSON.stringify(file));
          const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
          if (Array.from(hash, b => b.toString(16).padStart(2, "0")).join("") !== digest)
            throw Error("Episode data is still updating.");
        }
        return { version, rows };
      }));
      ids.forEach((id, i) => { saved[id] = parts[i]; });
      return parts.flatMap(part => part.rows);
    };
  }

  function showLabel(id) {
    const { name, host } = shows[id];
    return name + " · " + host;
  }

  function available(year) {
    return Object.keys(shows).filter(id => {
      const { debut, finale } = shows[id];
      return debut <= year + "-12-31" && (!finale || finale >= year + "-01-01");
    });
  }

  function preferences(saved) {
    const ids = Object.keys(shows);
    const enabled = Object.fromEntries(ids.map(id => [id, saved?.shows?.[id] !== false]));
    if (!ids.some(id => enabled[id])) {
      for (const id of ids) enabled[id] = true;
    }
    return {
      shows: enabled,
      hideIds: saved?.hideIds !== false,
      mergeRemixes: saved?.mergeRemixes !== false,
      minPlays: Number.isSafeInteger(saved?.minPlays) && saved.minPlays > 0 ? Math.min(saved.minPlays, 10) : 5,
    };
  }

  function openingYear(current, enabled) {
    if (available(current).some(id => enabled[id])) return current;
    const ends = Object.keys(shows).filter(id => enabled[id] && shows[id].finale)
      .map(id => shows[id].finale.slice(0, 4));
    return ends.sort().at(-1) ?? current;
  }

  // Group the full roster before filtering so a successor keeps the original
  // premiere's place even if its predecessor is off or outside the chosen year.
  function timelineOrder() {
    const columns = new Map();
    const ids = Object.keys(shows).sort((a, b) => shows[a].debut.localeCompare(shows[b].debut));
    for (const id of ids) {
      const { column } = shows[id];
      if (!columns.has(column)) columns.set(column, []);
      columns.get(column).push(id);
    }
    return [...columns.values()].flat();
  }

  // Keep one position per enabled show, even during a host handover.
  function windowFor(ids, next, offset = null) {
    const archived = timelineOrder().filter(id => ids.includes(id) && !next[id]);
    const scheduled = ids.filter(id => next[id]).sort((a, b) => {
      const left = next[a], right = next[b];
      // Order by the dates on the cards. A date-only podcast follows even a 23:59 broadcast.
      if (left.date !== right.date) return left.date < right.date ? -1 : 1;
      if (!!left.podcast !== !!right.podcast) return left.podcast ? 1 : -1;
      return left.start - right.start;
    });
    const queue = archived.concat(scheduled);
    const total = queue.length;
    if (total <= 2) return { ids: queue, start: 0, total };
    const first = scheduled.length ? archived.length : 0;
    const start = Math.max(0, Math.min(total - 2, offset ?? first));
    return {
      ids: queue.slice(start, start + 2), start, total,
      previous: queue[start - 1], next: queue[start + 2],
    };
  }

  // Dated follow-ups keep their own tracklist IDs.
  function multipartLabels(episodes) {
    const parts = new Map();
    const series = new Set();
    for (const episode of episodes) {
      if (episode.show !== "asot" || episode.number != null) continue;
      const match = episode.title?.match(/^ASOT (\d+) · Part (\d+)(?: · |$)/i);
      if (!match) continue;
      series.add(+match[1]);
      parts.set(episode, { number: +match[1], part: +match[2] });
    }
    for (const episode of episodes) {
      if (episode.show === "asot" && series.has(episode.number)) {
        parts.set(episode, { number: episode.number, part: 1 });
      }
    }
    return parts;
  }

  function calendar(year, rows, ids = available(year)) {
    const counts = Object.fromEntries(ids.map(id => [id, 0]));
    const weeks = new Map();
    // Descending air date. For one event shared by two shows, put the successor first.
    const annual = rows.filter(e => e.date.startsWith(year) && ids.includes(e.show)).sort((a, b) =>
      b.date.localeCompare(a.date) || shows[b.show].debut.localeCompare(shows[a.show].debut) ||
      b.number - a.number);
    for (const entry of annual) {
      const day = new Date(entry.date);
      const monday = day.getTime() - ((day.getUTCDay() + 6) % 7) * 86400000;
      if (!weeks.has(monday)) weeks.set(monday, ids.map(() => []));
      weeks.get(monday)[ids.indexOf(entry.show)].push(entry);
      counts[entry.show]++;
    }
    const lines = [];
    for (const week of weeks.values()) {
      const height = Math.max(...week.map(entries => entries.length));
      for (let i = 0; i < height; i++) {
        const entries = week.map(list => list[i]);
        lines.push({ entries });
      }
    }
    return { top: ids, counts, lines };
  }

  root.TranceShows = { shows, episodeFile, episodeId, toleranceMinutes, normalMinutes, unusualDuration, defaultTitle, checkedEpisodes, recordedYears, validColor, archiveLoader, showLabel, available,
    preferences, openingYear, timelineOrder, calendar, windowFor, multipartLabels };
})(globalThis);
