// A column can carry successive shows from the same host. The archive and
// statistics always use individual show IDs, even during a handover week.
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
    gdjb: {
      name: "Global DJ Broadcast", host: "Markus Schulz", column: "markus",
      slot: { zone: "America/New_York", hour: 12 },
      debut: "2002-03-26", archiveFrom: "2025", firstWeeklyDate: "2025-01-02", dateBased: true, weekday: () => 4,
      logo: "gdjb.jpg", artistLogo: "markus.png",
    },
  };

  function available(year) {
    return Object.keys(shows).filter(id => {
      const { debut, finale } = shows[id];
      return (!shows[id].archiveFrom || year >= shows[id].archiveFrom) && debut <= year + "-12-31" && (!finale || finale >= year + "-01-01");
    });
  }

  // Keep consecutive shows by the same host in one lane during a handover.
  // Completed lanes precede the upcoming queue. Start at the first live or
  // upcoming lane unless the visitor has moved the window manually.
  function windowFor(ids, next, last, offset = null) {
    const lanes = new Map();
    for (const id of ids) {
      const key = shows[id].column;
      if (!lanes.has(key)) lanes.set(key, { ids: [], next: Infinity, last: 0 });
      const lane = lanes.get(key);
      lane.ids.push(id);
      lane.next = Math.min(lane.next, next[id] ?? Infinity);
      lane.last = Math.max(lane.last, last[id] ?? 0);
    }
    const queue = [...lanes.values()].sort((a, b) => {
      if (a.next === Infinity && b.next === Infinity) return a.last - b.last;
      if (a.next === Infinity) return -1;
      if (b.next === Infinity) return 1;
      return a.next - b.next;
    });
    const first = queue.findIndex(lane => Number.isFinite(lane.next));
    const total = queue.length;
    if (total <= 2) return { ids: queue.flatMap(lane => lane.ids), start: 0, total };
    const start = Math.max(0, Math.min(total - 2, offset ?? first));
    return {
      ids: queue.slice(start, start + 2).flatMap(lane => lane.ids), start, total,
      previous: queue[start - 1]?.ids.at(-1), next: queue[start + 2]?.ids.at(-1),
    };
  }

  // Dated follow-ups must keep their own tracklist IDs and statistics.
  function multipartLabels(episodes) {
    const parts = new Map();
    const series = new Set();
    for (const episode of episodes) {
      if (episode.show !== "asot" || episode.number != null) continue;
      const match = episode.title?.match(/^ASOT (\d+) · Part (\d+)$/i);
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
    const columns = [...new Set(ids.map(id => shows[id].column))];
    const counts = Object.fromEntries(ids.map(id => [id, 0]));
    const weeks = new Map();
    // Descending air date. For one event shared by two shows, put the successor first.
    const annual = rows.filter(e => e.date.startsWith(year) && ids.includes(e.show)).sort((a, b) =>
      b.date.localeCompare(a.date) || shows[b.show].debut.localeCompare(shows[a.show].debut) ||
      b.number - a.number);
    for (const entry of annual) {
      const day = new Date(entry.date);
      const monday = day.getTime() - ((day.getUTCDay() + 6) % 7) * 86400000;
      if (!weeks.has(monday)) weeks.set(monday, columns.map(() => []));
      weeks.get(monday)[columns.indexOf(shows[entry.show].column)].push(entry);
      counts[entry.show]++;
    }
    const headings = columns.map(column => ids.findLast(id => shows[id].column === column));
    const top = [...headings];
    const lines = [];
    for (const week of weeks.values()) {
      const height = Math.max(...week.map(entries => entries.length));
      for (let i = 0; i < height; i++) {
        const entries = week.map(list => list[i]);
        const changed = entries.map((entry, j) => {
          if (!entry || headings[j] === entry.show) return null;
          headings[j] = entry.show;
          return entry.show;
        });
        lines.push({ entries, changed });
      }
    }
    return { top, counts, lines };
  }

  root.TranceShows = { shows, available, calendar, windowFor, multipartLabels };
})(globalThis);
