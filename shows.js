// A column can carry successive shows from the same host. The archive and
// statistics always use individual show IDs, even during a handover week.
(function (root) {
  const shows = {
    asot: {
      name: "A State of Trance", host: "Armin van Buuren", column: "armin",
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
      debut: "2012-11-10", weekday: () => 5,
      logo: "abgt.jpg", artistLogo: "above-beyond.svg",
    },
  };

  function available(year) {
    return Object.keys(shows).filter(id => {
      const { debut, finale } = shows[id];
      return debut <= year + "-12-31" && (!finale || finale >= year + "-01-01");
    });
  }

  function calendar(year, rows) {
    const ids = available(year);
    const columns = [...new Set(ids.map(id => shows[id].column))];
    const counts = Object.fromEntries(ids.map(id => [id, 0]));
    const weeks = new Map();
    // Descending air date. For one event shared by two shows, put the successor first.
    const annual = rows.filter(e => e.date.startsWith(year)).sort((a, b) =>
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

  root.TranceShows = { shows, available, calendar };
})(globalThis);
