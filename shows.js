// One roster for the browser, collector, backfill tools and validation.
export const roster = typeof window === "undefined"
  ? JSON.parse(process.getBuiltinModule("fs").readFileSync(new URL("./data/shows.json", import.meta.url)))
  : await loadRoster();

async function loadRoster() {
  for (;;) {
    try {
      const response = await fetch("./data/shows.json", { cache: "no-store", signal: AbortSignal.timeout(30000) });
      if (response.ok) {
        const manifest = await response.json();
        if (manifest.settings && manifest.shows?.every(s => s.schedule && s.sources)) return manifest;
      }
    } catch { /* Retry temporary network and deployment failures. */ }
    const message = document.getElementById("last-check");
    if (message) message.textContent = "Calendar unavailable · retrying";
    await new Promise(resolve => setTimeout(resolve, 30000));
  }
}

export const replay = (entry, provider = "youtube") => entry.replays?.find(r => r.provider === provider);
export const stream = (entry, provider = "youtube") => entry.streams?.find(r => r.provider === provider)?.target;
export const listed = e => !!e.tracklist?.length && !["CANCELLED", "UNCONFIRMED"].includes(e.status);
export const displayNumber = e => e.number ?? e.title?.match(/^[A-Z]+ (\d+\.\d+)\b/)?.[1];

(function (root) {
  const shows = Object.fromEntries(roster.shows.map(show => {
    const { schedule } = show;
    const weekday = date => schedule.earlierWeekdays.find(item => date < item.before)?.weekday ?? schedule.weekday;
    return [show.id, { ...show, weekday, podcast: show.category === "podcast",
      slot: show.category === "broadcast" ? schedule : null }];
  }));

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

  const { toleranceMinutes } = roster.settings;
  function normalMinutes(show) {
    return shows[show].durationMinutes;
  }

  function unusualDuration({ show, actualStart, actualEnd }) {
    const minutes = (Date.parse(actualEnd) - Date.parse(actualStart)) / 60000;
    if (!normalMinutes(show) || !(minutes > 0) || Math.abs(minutes - normalMinutes(show)) <= toleranceMinutes) return "";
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
    return [...new Set(rows.filter(listed)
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
