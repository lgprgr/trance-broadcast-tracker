(function (root) {
  const { applyFilters, ranked, trackKey, isIdTrack, isAsotTheme } = root.TranceStats;

  function validReleases(data) {
    const official = /^https:\/\/(?:anjunabeats\.com\/products|anjunadeep\.com\/us\/products|www\.armadamusic\.com\/music|www\.monstercat\.com\/release)\/[\w-]+$/;
    const single = /^https:\/\/music\.apple\.com\/us\/album\/[\w%-]+\/[1-9]\d*\?i=[1-9]\d*$/;
    return Object.fromEntries(Object.entries(data).filter(([, row]) =>
      typeof row?.url === "string" && (official.test(row.url) || single.test(row.url)) &&
      /^\d{4}-\d\d-\d\d$/.test(row.date) && Number.isFinite(Date.parse(row.date)) &&
      new Date(row.date).toISOString().slice(0, 10) === row.date));
  }

  function releaseFact(first, last, release) {
    if (!release || !first) return;
    const classic = classicFact(last, release);
    if (classic) return classic;
    // Catalogs give a calendar date, not a time of day. Compare UTC date
    // strings from the archive so the visitor's time zone cannot change it.
    const days = (Date.parse(release.date) - Date.parse(first.date)) / 86400000;
    if (days > 0) {
      return ["early", first.show.toUpperCase() + " played this " + days +
        (days === 1 ? " day" : " days") + " before this release."];
    }
  }

  function classicFact(last, release) {
    if (!last || !release) return;
    let years = Number(last.date.slice(0, 4)) - Number(release.date.slice(0, 4));
    if (last.date.slice(5) < release.date.slice(5)) years--;
    if (years >= 5) return ["classic", "Classic · " + last.show.toUpperCase() +
      " played this " + years + " years after release."];
  }

  // Weekly shows use their own first archived weekday as the origin.
  const week = 7 * 86400000;
  const origin = id => root.TranceShows?.shows[id]?.firstWeeklyDate;
  function sequence(episode) {
    const start = origin(episode.show);
    return start ? (Date.parse(episode.date) - Date.parse(start)) / week : episode.number;
  }

  function episodeLabel(id, number) {
    return origin(id) ? new Date(Date.parse(origin(id)) + number * week).toISOString().slice(0, 10) : number;
  }

  // Index once per selection. A missing numbered episode breaks both a run
  // and a possible comeback. Specials and duplicate plays never extend one.
  function activity(episodes, year, selectedShows) {
    const byVersion = new Map();
    for (const id of Object.keys(selectedShows).filter(id => selectedShows[id])) {
      const schedule = episodes.filter(e => e.show === id)
        .sort((a, b) => a.date.localeCompare(b.date) || a.number - b.number);
      const latest = Math.max(...schedule.map(e => sequence(e) ?? -1));
      const previous = new Map();
      let lastNumber;
      for (const episode of schedule) {
        const { date, tracklist } = episode;
        const number = sequence(episode);
        const numbered = Number.isInteger(number);
        if (numbered && number !== lastNumber + 1) previous.clear();
        if (numbered) lastNumber = number;
        const annual = date.startsWith(year);
        const seen = new Set();
        for (const [index, track] of tracklist.entries()) {
          if (isAsotTheme(track) || isIdTrack(track)) continue;
          const key = trackKey(track);
          if (!byVersion.has(key)) byVersion.set(key, { streaks: [] });
          const item = byVersion.get(key);
          if (track.label && (!item.labelDate || date > item.labelDate)) {
            item.label = track.label;
            item.labelDate = date;
          }
          if (seen.has(key)) continue;
          seen.add(key);
          if (annual) {
            item.debuts ??= new Map();
            if (!item.debuts.has(id)) item.debuts.set(id, { episode, position: index + 1 });
          }
          if (!item.first || date < item.first.date) item.first = { date, show: id };
          if (annual && (!item.last || item.last.date < date)) item.last = { date, show: id };
          if (!numbered) continue;
          const prior = previous.get(key);
          const start = prior?.number === number - 1 ? prior.start : number;
          previous.set(key, { start, number });
          if (!annual) continue;
          const length = number - start + 1;
          const gap = number - prior?.number - 1;
          if (length >= 3) item.streaks.push({ id, start, number, length, active: number === latest });
          if (gap >= 12 && gap > (item.comeback?.gap ?? 0)) item.comeback = { id, gap, number };
        }
      }
    }
    for (const item of byVersion.values()) {
      item.streaks.sort((a, b) => b.active - a.active || b.length - a.length);
    }
    return byVersion;
  }

  function streakFact(run) {
    return [run.active ? "hot" : "run", (run.active ? "On fire · " : "") +
      run.length + " straight " + run.id.toUpperCase() + " episodes (" + episodeLabel(run.id, run.start) + "–" + episodeLabel(run.id, run.number) + ")."];
  }

  function comebackFact(comeback) {
    return ["return", "Back on " + comeback.id.toUpperCase() + " " +
      episodeLabel(comeback.id, comeback.number) + " after " + comeback.gap + " episodes away."];
  }

  // These facts also appear in the popover. Use the index so rendering the
  // whole table doesn't scan the archive once for each row.
  function annualHighlights(item, release) {
    const best = item.streaks[0];
    return [
      best?.active && streakFact(best),
      releaseFact(item.first, item.last, release),
      item.comeback && comebackFact(item.comeback),
    ].filter(Boolean);
  }

  // Build both standings once per year and show selection. Search, hiding
  // singles and the table's remix toggle never change a recording's rank.
  function create(episodes, tracks, year, selectedShows) {
    // Keep earlier plays for cross-year streaks and debuts. Later broadcasts
    // must not change a closed year's final streaks or supply future labels.
    episodes = episodes.filter(episode => episode.date.slice(0, 4) <= year);
    function standings(merged) {
      const rows = applyFilters(tracks, { selectedShows, hideIds: true, mergeRemixes: merged });
      return new Map(ranked(rows).map(row => [trackKey(row, merged), row]));
    }
    const versions = standings(false);
    const groups = standings(true);
    const playsByVersion = activity(episodes, year, selectedShows);

    function ranking(track, merged) {
      const entry = merged ? groups.get(trackKey(track, true)) : versions.get(trackKey(track));
      if (!entry || entry.rank > 3 || entry.plays < 3) return;
      const name = merged ? "Remixes combined" : "This version";
      return name + " " + (entry.tied ? "tied " : "") + "#" + entry.rank;
    }

    function rankingsFor(track, grouped) {
      return [!grouped && ranking(track, false), ranking(track, true)].filter(Boolean);
    }

    function highlights(track, grouped, releases = {}, episode, merged = grouped) {
      const key = trackKey(track);
      const item = playsByVersion.get(key);
      if (isIdTrack(track) || isAsotTheme(track)) return { markers: [], classic: false };
      if (!episode) {
        // A merged row can still be a single version. Use the displayed
        // standings for the trophy, and exact versions for all other facts.
        const rank = ranking(track, merged);
        const markers = !grouped && item?.last ? annualHighlights(item, releases[key]) : [];
        if (rank) markers.splice(markers[0]?.[0] === "hot" ? 1 : 0, 0, ["ranks", year + " · " + rank]);
        return { markers: markers.slice(0, 3), classic: false };
      }
      if (grouped || !item?.last) return { markers: [], classic: false };

      const run = item.streaks.find(r => r.id === episode.show && r.number === sequence(episode));
      const timing = classicFact(episode, releases[key]);
      const rankings = rankingsFor(track, false);
      const marker = run ? ["hot", streakFact(run)[1]]
        : rankings.length ? ["ranks", year + " · " + rankings.join(" · ")]
        : timing;
      return { markers: marker ? [marker] : [], classic: Boolean(timing) };
    }

    function describe(track, grouped, releases = {}, episode) {
      // An ID can have a published label, but never shares history with another ID.
      if (episode && track.label && isIdTrack(track)) {
        return { label: track.label, rankings: [], facts: [] };
      }
      const key = trackKey(track);
      const row = grouped ? groups.get(trackKey(track, true)) : versions.get(key);
      if (!row) return null;
      const rankings = rankingsFor(track, grouped);
      const counts = Object.entries(row.perShow).map(([id, count]) => id.toUpperCase() + " " + count);
      const total = row.plays + (row.plays === 1 ? " play" : " plays");
      const summary = counts.length === 1 ? total + " on " + row.shows[0].toUpperCase()
        : total + " · " + counts.join(" · ");
      if (grouped) return { summary, rankings, facts: [["versions", row.variants.length +
        " versions · Select a version for its release details."]] };

      const item = playsByVersion.get(key);
      const label = track.label || item?.label;
      const release = releases[key];
      if (!item?.debuts) return { label, release, rankings, summary, facts: [] };
      const annual = [...item.debuts.values()].sort((a, b) => a.episode.date.localeCompare(b.episode.date));
      const first = annual[0].episode;
      const { streaks, comeback } = item;
      const current = episode && streaks.find(r => r.id === episode.show && r.number === sequence(episode));
      const best = current || streaks[0];
      const facts = episode ? [] : annualHighlights(item, release);
      if (episode) {
        if (current || best?.active) facts.push(streakFact(best));
        const timing = releaseFact(item.first, episode, release);
        if (timing) facts.push(timing);
      }
      const limit = Math.max(2, facts.length);
      if (best && !current && !best.active) facts.push(streakFact(best));
      if (episode && comeback) facts.push(comebackFact(comeback));
      if (annual.length > 1) {
        const next = annual[1].episode;
        const gap = (Date.parse(next.date) - Date.parse(first.date)) / 86400000;
        facts.push(["shows", first.show.toUpperCase() + " and " + next.show.toUpperCase() +
          (gap ? " first played it " + gap + (gap === 1 ? " day" : " days") + " apart in " + year + "."
            : " both played it on " + first.date + ".")]);
      }
      const visible = facts.slice(0, limit);
      const showCount = row.plays > 1 && best?.length !== row.plays;
      if (!visible.length && !showCount && annual.length) {
        visible.push(["play", first.show.toUpperCase() + (origin(first.show) ? "" : " " + (first.number ?? first.specialNumber ?? "special")) +
          " · Track " + annual[0].position + " · " + first.date]);
      }
      return { label, release, rankings, summary: showCount ? summary : "", facts: visible };
    }
    describe.highlights = highlights;
    return describe;
  }

  root.TranceInfo = { create, validReleases };
})(globalThis);
