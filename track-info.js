(function (root) {
  const { applyFilters, ranked, trackKey, isIdTrack, isAsotTheme } = root.TranceStats;

  function classicFact(first, last) {
    if (!first || !last) return;
    let years = Number(last.date.slice(0, 4)) - Number(first.date.slice(0, 4));
    if (last.date.slice(5) < first.date.slice(5)) years--;
    if (years >= 5) return ["classic", "Classic · " + years + " years since first play."];
  }

  // Use the broadcast week for dated shows. Earlier GDJB slots ran on
  // Mondays. Off-schedule specials are plays but cannot extend a run.
  const week = 7 * 86400000;
  const origin = id => root.TranceShows?.shows[id]?.firstWeeklyDate;
  function sequence(episode) {
    if (episode.extra) return null;
    const start = origin(episode.show);
    if (!start) return episode.number;
    const day = new Date(episode.date).getUTCDay();
    const expected = root.TranceShows.shows[episode.show].weekday?.(episode.date) ?? new Date(start).getUTCDay();
    if (day !== expected) return null;
    return Math.round((Date.parse(episode.date) - Date.parse(start)) / week);
  }

  function episodeLabel(id, number) {
    if (!origin(id)) return number;
    const date = new Date(Date.parse(origin(id)) + number * week);
    const day = root.TranceShows.shows[id].weekday?.(date.toISOString().slice(0, 10));
    if (day != null) date.setUTCDate(date.getUTCDate() + day - date.getUTCDay());
    return date.toISOString().slice(0, 10);
  }

  // Index once per selection. A missing numbered episode breaks both a run
  // and a possible comeback. Specials and duplicate plays never extend one.
  function activity(episodes, year, selectedShows) {
    // A version's first archived play is independent of the show switches.
    const byVersion = new Map();
    for (const episode of episodes) {
      if (episode.date.slice(0, 4) > year) continue;
      for (const track of episode.tracklist) {
        if (isAsotTheme(track) || isIdTrack(track)) continue;
        const key = trackKey(track);
        const item = byVersion.get(key);
        if (!item || episode.date < item.first.date) byVersion.set(key, { first: episode, streaks: [], runs: [] });
      }
    }
    for (const id of Object.keys(selectedShows).filter(id => selectedShows[id])) {
      const schedule = episodes.filter(e => e.show === id)
        .sort((a, b) => a.date.localeCompare(b.date) || a.number - b.number);
      const latest = Math.max(...schedule.filter(e => e.date.slice(0, 4) <= year).map(sequence).filter(Number.isInteger));
      const previous = new Map();
      let lastNumber;
      for (const episode of schedule) {
        const { date, tracklist } = episode;
        const number = sequence(episode);
        const numbered = Number.isInteger(number);
        if (numbered && number !== lastNumber + 1) previous.clear();
        if (numbered) lastNumber = number;
        const annual = date.startsWith(year);
        const future = date.slice(0, 4) > year;
        // Only follow runs that can still extend the selected year.
        if (future && numbered && !previous.size) break;
        const seen = new Set();
        for (const [index, track] of tracklist.entries()) {
          if (isAsotTheme(track) || isIdTrack(track)) continue;
          const key = trackKey(track);
          const item = byVersion.get(key);
          if (!item) continue;
          if (!future && track.label && (!item.labelDate || date > item.labelDate)) {
            item.label = track.label;
            item.labelDate = date;
          }
          if (seen.has(key)) continue;
          seen.add(key);
          if (annual) {
            item.debuts ??= new Map();
            if (!item.debuts.has(id)) item.debuts.set(id, { episode, position: index + 1 });
          }
          if (annual && (!item.last || item.last.date < date)) item.last = { date, show: id };
          if (!numbered) continue;
          const prior = previous.get(key);
          if (future && prior?.number !== number - 1) continue;
          const start = prior?.number === number - 1 ? prior.start : number;
          previous.set(key, { start, number });
          const length = number - start + 1;
          // Episode badges follow the entire run, even across New Year.
          // Keep annual standings frozen at their own year end.
          if (length >= 3 && (annual || future)) {
            const last = item.runs.at(-1);
            const run = { id, start, number, length, active: number === latest };
            if (last?.id === id && last.start === start) item.runs.pop();
            item.runs.push(run);
          }
          if (!annual) continue;
          const gap = number - prior?.number - 1;
          if (length >= 3) item.streaks.push({ id, start, number, length, active: number === latest });
          if (gap >= 12 && gap > (item.comeback?.gap ?? 0)) item.comeback = { id, gap, number };
        }
        if (future && numbered) {
          for (const [key, play] of previous) if (play.number !== number) previous.delete(key);
        }
      }
    }
    for (const item of byVersion.values()) {
      item.streaks.sort((a, b) => b.active - a.active || b.length - a.length);
    }
    return byVersion;
  }

  function episodeRun(item, episode) {
    const n = sequence(episode);
    return Number.isInteger(n) && item.runs.find(r => r.id === episode.show && r.start <= n && n <= r.number);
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
  function annualHighlights(item) {
    const best = item.streaks[0];
    return [
      best?.active && streakFact(best),
      classicFact(item.first, item.last),
      item.comeback && comebackFact(item.comeback),
    ].filter(Boolean);
  }

  // Build both standings once per year and show selection. Search, hiding
  // singles and the table's remix toggle never change a recording's rank.
  function create(episodes, tracks, year, selectedShows) {
    // Keep earlier plays for cross-year streaks and debuts. Later broadcasts
    // must not change a closed year's final streaks or supply future labels.
    function standings(merged) {
      if (!tracks) return new Map();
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

    function highlights(track, grouped, episode, merged = grouped) {
      const key = trackKey(track);
      const item = playsByVersion.get(key);
      if (isIdTrack(track) || isAsotTheme(track)) return { markers: [], classic: false };
      if (!episode) {
        // A merged row can still be a single version. Use the displayed
        // standings for the trophy, and exact versions for all other facts.
        const rank = ranking(track, merged);
        const markers = !grouped && item?.last ? annualHighlights(item) : [];
        if (rank) markers.splice(markers[0]?.[0] === "hot" ? 1 : 0, 0, ["ranks", year + " · " + rank]);
        return { markers: markers.slice(0, 3), classic: false };
      }
      if (grouped || !item?.last) return { markers: [], classic: false };

      const run = episodeRun(item, episode);
      const timing = classicFact(item.first, episode);
      const rankings = rankingsFor(track, false);
      const marker = run ? ["hot", streakFact(run)[1]]
        : rankings.length ? ["ranks", year + " · " + rankings.join(" · ")]
        : timing;
      return { markers: marker ? [marker] : [], classic: Boolean(timing) };
    }

    function describe(track, grouped, episode) {
      // An ID can have a published label, but never shares history with another ID.
      if (episode && track.label && isIdTrack(track)) {
        return { label: track.label, rankings: [], facts: [] };
      }
      const key = trackKey(track);
      const row = grouped ? groups.get(trackKey(track, true)) : versions.get(key);
      // During the rankings pause, episode facts come directly from plays.
      if (!row && (tracks || !episode || grouped)) return null;
      const rankings = rankingsFor(track, grouped);
      let summary;
      if (row) {
        const counts = Object.entries(row.perShow).map(([id, count]) => id.toUpperCase() + " " + count);
        const total = year + " · " + row.plays + (row.plays === 1 ? " play" : " plays");
        summary = counts.length === 1 ? total + " on " + row.shows[0].toUpperCase()
          : total + " · " + counts.join(" · ");
      }
      if (grouped) return { summary, rankings, facts: [["versions", row.variants.length +
        " versions · Select a version for its details."]] };

      const item = playsByVersion.get(key);
      const label = track.label || item?.label;
      if (!item?.debuts) return { label, rankings, summary, facts: [] };
      const annual = [...item.debuts.values()].sort((a, b) => a.episode.date.localeCompare(b.episode.date));
      const first = annual[0].episode;
      const { streaks, comeback } = item;
      const current = episode && episodeRun(item, episode);
      const best = current || streaks[0];
      const facts = episode ? [] : annualHighlights(item);
      if (episode) {
        if (current || best?.active) facts.push(streakFact(best));
        const timing = classicFact(item.first, episode);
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
      const debut = item.first;
      const number = debut.number ?? debut.specialNumber;
      const broadcast = debut.show.toUpperCase() + (number == null ? "" : " " + number);
      const firstPlay = { date: debut.date, broadcast };
      return { label, rankings, summary, firstPlay, facts: facts.slice(0, limit) };
    }
    describe.highlights = highlights;
    return describe;
  }

  root.TranceInfo = { create };
})(globalThis);
