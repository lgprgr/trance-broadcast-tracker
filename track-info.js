(function (root) {
  const { applyFilters, ranked, trackKey, playHistory } = root.TranceStats;

  function validReleases(data) {
    const official = /^https:\/\/(?:anjunabeats\.com\/products|anjunadeep\.com\/us\/products|www\.armadamusic\.com\/music|www\.monstercat\.com\/release)\/[\w-]+$/;
    return Object.fromEntries(Object.entries(data).filter(([, row]) =>
      typeof row?.url === "string" && official.test(row.url) &&
      /^\d{4}-\d\d-\d\d$/.test(row.date) && Number.isFinite(Date.parse(row.date)) &&
      new Date(row.date).toISOString().slice(0, 10) === row.date));
  }

  function releaseFact(first, last, release) {
    if (!release || !first) return;
    // Catalogs give a calendar date, not a time of day. Compare UTC date
    // strings from the archive so the visitor's time zone cannot change it.
    const days = (Date.parse(release.date) - Date.parse(first.date)) / 86400000;
    if (days > 0) {
      return ["early", first.show.toUpperCase() + " played this " + days +
        (days === 1 ? " day" : " days") + " before this release."];
    }
    let years = Number(last.date.slice(0, 4)) - Number(release.date.slice(0, 4));
    if (last.date.slice(5) < release.date.slice(5)) years--;
    if (years >= 5) return ["classic", "Classic · " + last.show.toUpperCase() +
      " played this " + years + " years after release."];
  }

  function runs(episodes, plays, year) {
    const streaks = [], returns = [];
    for (const id of new Set(plays.map(p => p.show))) {
      const numbers = new Set(plays.filter(p => p.show === id).map(p => p.number));
      const schedule = episodes.filter(e => e.show === id && Number.isInteger(e.number))
        .sort((a, b) => a.number - b.number);
      let start, previous, lastPlay;
      for (const { number, date } of schedule) {
        // No streak or comeback claim across an unarchived episode.
        if (number !== previous + 1) start = lastPlay = undefined;
        previous = number;
        if (!numbers.has(number)) {
          start = undefined;
          continue;
        }
        start ??= number;
        const length = number - start + 1;
        const active = number === schedule.at(-1).number;
        const gap = number - lastPlay - 1;
        // The run can start in December and continue into January.
        if (date.startsWith(year)) {
          if (length >= 3) streaks.push({ id, start, number, length, active });
          if (gap >= 12) returns.push({ id, gap, number });
        }
        lastPlay = number;
      }
    }
    const best = streaks.sort((a, b) => b.active - a.active || b.length - a.length)[0];
    const comeback = returns.sort((a, b) => b.gap - a.gap)[0];
    return { best, comeback };
  }

  // Build both standings once per year and show selection. Search, hiding
  // singles and the table's remix toggle never change a recording's rank.
  function create(episodes, tracks, year, selectedShows) {
    function standings(merged) {
      const rows = applyFilters(tracks, { selectedShows, hideIds: true, mergeRemixes: merged });
      return new Map(ranked(rows).map(row => [trackKey(row, merged), row]));
    }
    const versions = standings(false);
    const groups = standings(true);
    return function describe(track, grouped, releases = {}) {
      const key = trackKey(track);
      const group = groups.get(trackKey(track, true));
      const row = grouped ? group : versions.get(key);
      if (!row) return null;
      const rankings = [];
      for (const [entry, name] of [[grouped ? null : row, "This version"], [group, "Remixes combined"]]) {
        if (!entry || entry.rank > 3 || entry.plays < 3) continue;
        rankings.push(name + " " + (entry.tied ? "tied " : "") + "#" + entry.rank);
      }
      const counts = Object.entries(row.perShow).map(([id, count]) => id.toUpperCase() + " " + count);
      const total = row.plays + (row.plays === 1 ? " play" : " plays");
      const summary = counts.length === 1 ? total + " on " + row.shows[0].toUpperCase()
        : total + " · " + counts.join(" · ");
      if (grouped) return { summary, rankings, facts: [["versions", row.variants.length +
        " versions · Select a version for its release details."]] };

      const history = playHistory(episodes, "", { ...row, perShow: selectedShows });
      const plays = history.map(p => p.episode);
      const annual = plays.filter(e => e.date.startsWith(year));
      const label = history.find(p => p.track.label)?.track.label;
      const release = releases[key];
      const { best, comeback } = runs(episodes, plays, year);
      const facts = [];
      if (best?.active) facts.push(["hot", "On fire · " + best.length + " straight " +
        best.id.toUpperCase() + " episodes (" + best.start + "–" + best.number + ")."]);
      const timing = releaseFact(plays.at(-1), annual[0], release);
      if (timing) facts.push(timing);
      if (best && !best.active) facts.push(["run", best.length + " straight " +
        best.id.toUpperCase() + " episodes (" + best.start + "–" + best.number + ")."]);
      if (comeback) facts.push(["return", "Back on " + comeback.id.toUpperCase() + " " +
        comeback.number + " after " + comeback.gap + " episodes away."]);
      if (counts.length > 1) {
        const first = annual.at(-1);
        const next = annual.slice().reverse().find(e => e.show !== first.show);
        const gap = (Date.parse(next.date) - Date.parse(first.date)) / 86400000;
        facts.push(["shows", first.show.toUpperCase() + " and " + next.show.toUpperCase() +
          (gap ? " first played it " + gap + (gap === 1 ? " day" : " days") + " apart in " + year + "."
            : " both played it on " + first.date + ".")]);
      }
      const visible = facts.slice(0, 2);
      const showCount = row.plays > 1 && best?.length !== row.plays;
      if (!visible.length && !showCount && annual.length) {
        const first = annual.at(-1);
        visible.push(["play", first.show.toUpperCase() + " " + (first.number ?? "special") +
          " · Track " + history.find(p => p.episode === first).position + " · " + first.date]);
      }
      return { label, release, rankings, summary: showCount ? summary : "", facts: visible };
    };
  }

  root.TranceInfo = { create, validReleases };
})(globalThis);
