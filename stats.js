(function (root) {
  function normalize(value) {
    return String(value)
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim();
  }

  function isIdTrack(track) {
    return /\bid\b/i.test(`${track.artist ?? ""} ${track.title ?? ""}`);
  }

  // Only the standard show themes. Named Year Mix pieces are separate recordings.
  function isAsotTheme(track) {
    return /^A State of Trance \((?:Intro|Outro)\)$/i.test(track.title.trim());
  }

  function spotifySearch(artist, title, mode) {
    const query = [artist, title].join(" ").normalize("NFC")
      .replace(/[\u200B\uFEFF]/g, "").replace(/\s+/g, " ").trim();
    const prefix = mode === "app" ? "spotify:search:" : "https://open.spotify.com/search/";
    return prefix + encodeURIComponent(query);
  }

  function hasChapter(episode, track) {
    const seconds = track.startSeconds;
    const video = episode.broadcast;
    if (episode.tracklistSource?.startsWith("https://www.youtube.com/watch?v=") &&
        !episode.tracklistSource.endsWith("=" + video?.videoId)) return false;
    return Number.isSafeInteger(seconds) && seconds >= 0 && video && (video.durationSeconds == null ? !!episode.tracklistSource ||
      ["verified", "manual"].some(k => episode[k]?.includes("timestamps") || track[k]?.includes("startSeconds")) : seconds < video.durationSeconds) &&
      /^[\w-]{11}$/.test(video.videoId);
  }

  function chapterKey(track, slot) {
    return slot ? JSON.stringify([slot.show, slot.date, slot.number, slot.position, slot.id]) : trackKey(track);
  }

  // One pass per ranking view, independent of the number of songs displayed.
  function rankingChapters(episodes, year, enabled) {
    const chapters = new Map();
    for (const episode of episodes) {
      if (!episode.tracklist || episode.status === "CANCELLED" || !enabled[episode.show] || !episode.date.startsWith(year) || !episode.broadcast) continue;
      episode.tracklist.forEach((track, index) => {
        if (!hasChapter(episode, track)) return;
        const slot = isIdTrack(track) ? { ...episode, position: index + 1 } : null;
        const key = chapterKey(track, slot);
        const previous = chapters.get(key);
        if (!previous || previous.episode.date < episode.date) chapters.set(key, { episode, track });
      });
    }
    return (artist, title, slot) => chapters.get(chapterKey({ artist, title }, slot));
  }

  function baseTitle(title) {
    let result = String(title).trim();
    let previous;

    do {
      previous = result;
      result = result
        .replace(
          /\s*(?:\([^)]*(?:remix|rework|edit|mix|vip|bootleg|dub)\b[^)]*\)|\[[^\]]*(?:remix|rework|edit|mix|vip|bootleg|dub)\b[^\]]*\])\s*$/i,
          "",
        )
        .trim();
    } while (result !== previous);

    return result || String(title).trim();
  }

  // Count only the selected broadcasts. Keep the original position of each
  // unknown credit so repeats and dated extras have independent histories.
  function annual(episodes, year, enabled) {
    const versions = new Map(), tracks = [];
    let totalEpisodes = 0, totalTrackplays = 0;
    for (const episode of episodes) {
      const { show, tracklist, date, number, id } = episode;
      if (!tracklist || episode.status === "CANCELLED" || enabled && !enabled[show] || !date.startsWith(year)) continue;
      totalEpisodes++;
      for (const [index, track] of tracklist.entries()) {
        if (isAsotTheme(track)) continue;
        totalTrackplays++;
        const key = isIdTrack(track) ? null : trackKey(track);
        let row = versions.get(key);
        if (!row) {
          row = { artist: track.artist, title: track.title, plays: 0, shows: [], perShow: {} };
          if (key) versions.set(key, row);
          else row.occurrence = { show, date, number, position: index + 1, ...(id && { id }) };
          tracks.push(row);
        }
        row.plays++;
        if (!row.perShow[show]) row.shows.push(show);
        row.perShow[show] = (row.perShow[show] ?? 0) + 1;
      }
    }
    tracks.sort((a, b) => b.plays - a.plays || a.title.localeCompare(b.title));
    return { totalEpisodes, totalTrackplays, tracks };
  }

  function mergeRemixes(tracks) {
    const merged = [];
    const byKey = new Map();

    tracks.forEach((track) => {
      if (isIdTrack(track)) {
        merged.push(track);
        return;
      }
      const title = baseTitle(track.title);
      const key = trackKey(track, true);
      let entry = byKey.get(key);

      if (!entry) {
        entry = {
          artist: track.artist,
          title,
          plays: 0,
          shows: [],
          perShow: {},
          variants: [],
        };
        byKey.set(key, entry);
        merged.push(entry);
      }

      entry.plays += track.plays;
      Object.entries(track.perShow).forEach(([show, plays]) => {
        entry.perShow[show] = (entry.perShow[show] ?? 0) + plays;
      });
      entry.variants.push({
        title: track.title,
        plays: track.plays,
      });
      track.shows.forEach((show) => {
        if (!entry.shows.includes(show)) entry.shows.push(show);
      });
    });

    return merged;
  }

  // Only a group with several versions has separate remix frames.
  function displayTitle(row) {
    return row.variants?.length === 1 ? row.variants[0].title : row.title;
  }

  function projectShows(tracks, selectedShows) {
    const enabledShows = Object.entries(selectedShows)
      .filter(([, enabled]) => enabled)
      .map(([show]) => show);

    if (!enabledShows.length) return [];

    return tracks.flatMap((track) => {
      const projectedPerShow = {};
      let plays = 0;

      enabledShows.forEach((show) => {
        const count = track.perShow[show] ?? 0;
        if (count > 0) {
          projectedPerShow[show] = count;
          plays += count;
        }
      });

      if (!plays) return [];

      return [{
        ...track,
        plays,
        shows: enabledShows.filter((show) => projectedPerShow[show]),
        perShow: projectedPerShow,
      }];
    });
  }

  function applyFilters(tracks, options) {
    let filtered = projectShows(
      tracks,
      options.selectedShows ?? Object.fromEntries(tracks.flatMap(track =>
        Object.keys(track.perShow).map(id => [id, true]))),
    );

    if (options.hideIds) {
      filtered = filtered.filter((track) => !isIdTrack(track));
    }

    if (options.mergeRemixes) {
      filtered = mergeRemixes(filtered);
    }

    return filtered.sort(
      (a, b) => b.plays - a.plays || a.title.localeCompare(b.title),
    );
  }

  // applyFilters sorts by descending plays after show selection and remix grouping.
  function playRange(sorted, preferred = 5) {
    const maximum = sorted[0]?.plays ?? 1;
    const minimum = Math.min(preferred, maximum);
    const tracks = minimum === 1 ? sorted : sorted.filter(track => track.plays >= minimum);
    return { maximum, minimum, tracks };
  }

  function trackKey(track, grouped = false) {
    // Some releases have symbol-only titles, including two on ABGT 656.
    const title = grouped ? baseTitle(track.title) : track.title;
    return normalize(track.artist) + "|" + (normalize(title) || title.trim());
  }

  // Competition ranks for an already sorted annual table. A tie for
  // second makes the next rank fourth, regardless of alphabetical order.
  function ranked(rows) {
    let rank = 0;
    return rows.map((row, i) => {
      if (!i || row.plays !== rows[i - 1].plays) rank = i + 1;
      return { ...row, rank, tied: row.plays === rows[i + 1]?.plays || rank !== i + 1 };
    });
  }

  function playHistory(episodes, year, row, show = "") {
    // Limit to the exact versions left after filtering and grouping.
    const keys = new Set((row.variants ?? [row]).map(variant =>
      trackKey({ artist: row.artist, title: variant.title })));
    const plays = [];
    for (const episode of episodes) {
      if (!episode.tracklist || episode.status === "CANCELLED" || !episode.date.startsWith(year) || !row.perShow[episode.show] ||
          (show && show !== episode.show)) continue;
      const slot = row.occurrence;
      if (slot && (episode.date !== slot.date || episode.number !== slot.number || episode.show !== slot.show || slot.id && episode.id !== slot.id)) continue;
      episode.tracklist.forEach((track, index) => {
        if (slot && index + 1 !== slot.position) return;
        if (keys.has(trackKey(track))) plays.push({ episode, track, position: index + 1 });
      });
    }
    return plays.sort((a, b) => b.episode.date.localeCompare(a.episode.date));
  }

  function firstPlays(episodes, enabled) {
    const badges = new WeakMap();
    const songs = new Set();
    const versions = new Map();
    for (const episode of episodes.filter(e => (!enabled || enabled[e.show]) && e.tracklist && e.status !== "CANCELLED").sort((a, b) => a.date.localeCompare(b.date))) {
      for (const track of episode.tracklist) {
        if (isIdTrack(track) || !normalize(track.artist) || !track.title.trim()) continue;
        if (isAsotTheme(track)) continue;
        const song = trackKey(track, true);
        const version = trackKey(track);
        const aired = versions.get(version) ?? new Set();
        if (!songs.has(song)) {
          badges.set(track, "New track");
        } else if (!aired.size) {
          badges.set(track, song === version ? "New version" : "New remix");
        } else if (!aired.has(episode.show)) {
          badges.set(track, "New to " + episode.show.toUpperCase());
        }
        songs.add(song);
        aired.add(episode.show);
        versions.set(version, aired);
      }
    }
    return badges;
  }

  root.TranceStats = {
    annual,
    trackKey,
    ranked,
    firstPlays,
    playHistory,
    normalize,
    applyFilters,
    playRange,
    baseTitle,
    displayTitle,
    isAsotTheme,
    isIdTrack,
    mergeRemixes,
    spotifySearch,
    hasChapter,
    rankingChapters,
  };
})(globalThis);
