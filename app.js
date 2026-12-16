const state = {
  year: String(new Date().getFullYear()),
  query: "",
  shows: {
    asot: true,
    abgt: true,
  },
  hideIds: true,
  mergeRemixes: true,
  hideSingles: true,
  spotifyMode: "app",
};

const SHOWS = {
  asot: {
    name: "A State of Trance",
    host: "Armin van Buuren",
    logo:
      "https://www.astateoftrance.com/wp-content/uploads/2025/02/NEW-LOGO-AVB-OCT-2015-PNGwhite.png",
  },
  abgt: {
    name: "Group Therapy",
    host: "Above & Beyond",
    logo: "https://www.biggerthanallofus.com/logo.svg",
  },
};

function $(selector) {
  return document.querySelector(selector);
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function formatDate(value, show) {
  const date = new Date(`${value}T12:00:00Z`);
  const usualDay = show === "asot" ? 4 : 5;
  return new Intl.DateTimeFormat("en", {
    weekday: date.getUTCDay() === usualDay ? undefined : "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

const visitorZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Detroit";

const { eveningTime } = TranceSchedule;

function dailyCheck(now = new Date()) {
  const zone = "America/Detroit";
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: zone }).format(now);
  const tonight = eveningTime(today, zone, 18);
  const tomorrow = new Date(tonight + 86400000).toISOString().slice(0, 10);
  return new Date(tonight > now ? tonight : eveningTime(tomorrow, zone, 18));
}

function upcomingEpisode(show, now = Date.now()) {
  return TranceSchedule.calendar(show, now, visitorZone).upcoming;
}

function eventStatus(next) {
  if (next.live) {
    return '<strong class="on-air" title="Based on the broadcast schedule" aria-label="Live according to schedule">Live</strong>';
  }
  return next.announcement
    ? '<span class="confirmation confirmed">Announced</span>'
    : '<span class="confirmation">Not yet announced</span>';
}

function broadcastProgress(next) {
  if (next.live) {
    const end = new Date(next.end).toLocaleTimeString("en-US", {
      hour: "numeric", minute: "2-digit", timeZone: visitorZone,
    });
    return `<span class="start-in">Until <time>${end}</time></span>`;
  }
  if (!next.countdown) return "";
  const label = next.announcement ? "Starts in" : "Expected in";
  return `<span class="start-in">${label} <time role="timer" data-start="${next.start}">${TranceSchedule.countdown(next.start - Date.now())}</time></span>`;
}

function renderBroadcastTime(instant, today) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: visitorZone, weekday: "short", month: "short", day: "numeric",
  }).formatToParts(instant);
  const { weekday, month, day } = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const time = new Intl.DateTimeFormat("en-US", {
    timeZone: visitorZone, hour: "numeric", minute: "2-digit", timeZoneName: "short",
  }).format(instant);
  return `<time class="calendar-event-date" datetime="${instant.toISOString()}">
    <span>${today ? "Today" : weekday}</span><strong>${day}</strong><span>${month}</span>
    <span class="broadcast-time">${time}</span>
  </time>`;
}

function youtubeIcon(width, height) {
  return `<svg width="${width}" height="${height}" viewBox="0 0 20 14" aria-hidden="true">
    <rect width="20" height="14" rx="4" fill="currentColor"/>
    <path d="M8 4v6l5-3z" fill="white"/>
  </svg>`;
}

function youtubeLink(broadcast, fallback) {
  const name = escapeHtml(broadcast?.title || fallback);
  const icon = youtubeIcon(19, 14);
  if (!/^[\w-]{11}$/.test(broadcast?.videoId ?? "")) {
    const label = `YouTube link unavailable for ${name}`;
    return `<span class="youtube-link" role="img" aria-label="${label}" title="${label}">${icon}</span>`;
  }
  const seconds = broadcast.durationSeconds;
  const minutes = Math.round(seconds / 60);
  const exact = seconds
    ? ` · ${Math.floor(seconds / 3600)}:${String(Math.floor(seconds / 60) % 60).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`
    : "";
  const runtime = seconds >= 135 * 60
    ? `<span class="runtime">${Math.floor(minutes / 60)}h ${minutes % 60}m</span>`
    : "";
  const label = `Watch ${name} on YouTube${exact} (opens in a new tab)`;
  return `<a class="youtube-link" href="https://www.youtube.com/watch?v=${broadcast.videoId}"
    target="_blank" rel="noopener noreferrer" aria-label="${label}" title="${label}">${icon}${runtime}</a>`;
}

function renderAnnouncement(announcement) {
  if (!announcement) return "";
  const { title } = announcement;
  const subtitle = title.replace(/^(?:A State of Trance|Group Therapy)\s+/i, "")
    .replace(/^(\d+)\s+with Above & Beyond and /i, "Episode $1 · ")
    .replace(/^Episode (\d+)\s+-\s+/i, "Episode $1 · ");
  return `<span class="announcement" title="${escapeHtml(title)}">${escapeHtml(subtitle)}</span>`;
}

async function fetchJson(url) {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`Data request failed (${response.status})`);
  }
  return response.json();
}

function renderShows(shows) {
  const upcoming = shows.shows
    .map((show) => ({ ...show, nextEpisode: upcomingEpisode(show) }))
    .filter((show) => show.nextEpisode?.date.startsWith(state.year));

  if (!upcoming.length) {
    $("#show-grid").innerHTML =
      '<div class="empty-calendar">No upcoming shows for this year.</div>';
  } else {
    $("#show-grid").innerHTML = upcoming
      .map((show) => {
        const next = show.nextEpisode;
        const artist = SHOWS[show.id];
        return `
          <article class="calendar-event ${show.id}${next.today ? " today" : ""}${next.live ? " is-live" : ""}">
            <div class="calendar-event-top">
              <img class="artist-logo" src="${artist.logo}" alt="${escapeHtml(artist.host)}" />
              ${renderBroadcastTime(next.instant, next.today)}
              ${broadcastProgress(next)}
              ${eventStatus(next)}
            </div>
            <div class="calendar-event-footer">
              <h3>${escapeHtml(show.name)}</h3>
              ${youtubeLink(next.announcement, show.name)}
              ${renderAnnouncement(next.announcement)}
            </div>
          </article>
        `;
      })
      .join("");
  }

  const localTime = dailyCheck().toLocaleTimeString("en-US", {
    hour: "numeric", minute: "2-digit", timeZoneName: "short", timeZone: visitorZone,
  });
  $("#schedule").textContent = localTime;
  for (const [selector, value] of [["#last-check", shows.checkedAt], ["#data-status", shows.updatedAt]]) {
    const field = $(selector);
    if (!value) {
      field.textContent = "—";
      continue;
    }
    const date = new Date(value);
    field.dateTime = value;
    field.textContent = date.toLocaleString("en-US", {
      month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: visitorZone,
    });
    field.title = date.toLocaleString("en-US", {
      dateStyle: "full", timeStyle: "long", timeZone: visitorZone,
    });
  }
}

function firstPlayBadge(label) {
  if (!label) return "";
  const other = label.startsWith("New to");
  const explanation = other
    ? "Previously played on " + (label.endsWith("ASOT") ? "ABGT" : "ASOT")
    : label === "New track" ? "First appearance of this track across both shows"
    : "First appearance of this version across both shows";
  return `<span class="first-play ${other ? "show-first" : label === "New track" ? "" : "mix-first"}"
    title="${explanation} in the saved archive">${label}</span>`;
}

const spotifyIcon = `<svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="12" fill="currentColor"/>
      <g stroke="#101511" stroke-linecap="round" fill="none">
        <path d="M5 8Q12 5.6 19.4 9.5" stroke-width="2.4"/>
        <path d="M5.9 12Q12 10 18 13.4" stroke-width="2"/>
        <path d="M6.7 15.8Q12 14.2 16.7 17" stroke-width="1.7"/>
      </g>
    </svg>`;

function spotifyLink(artist, title) {
  const label = escapeHtml(`Search Spotify for ${artist} – ${title}`);
  const url = TranceStats.spotifySearch(artist, title, state.spotifyMode);
  return `<a class="spotify-link" data-artist="${escapeHtml(artist)}" data-title="${escapeHtml(title)}" href="${escapeHtml(url)}" aria-label="${label}" title="${label}"
    ${state.spotifyMode === "web" ? 'target="_blank" rel="noopener noreferrer"' : ""}>
    ${spotifyIcon}</a>`;
}

function trackActions(artist, title, grouped = false) {
  const spotify = spotifyLink(artist, title);
  if (TranceStats.isIdTrack({ artist, title })) return spotify;
  const label = escapeHtml(`Track information for ${title} by ${artist}`);
  return `<span class="track-actions"><button type="button" class="info-button" popovertarget="track-info"
    data-artist="${escapeHtml(artist)}" data-title="${escapeHtml(title)}" data-grouped="${grouped}"
    aria-label="${label}" aria-haspopup="dialog">
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5">
      <circle cx="8" cy="8" r="6.6"/><path d="M8 7v4" stroke-linecap="round"/>
      <circle cx="8" cy="4.7" r="0.9" fill="currentColor" stroke="none"/>
    </svg></button>${spotify}</span>`;
}

const infoIcons = {
  release: "📅", label: "💿", plays: "🎧", ranks: "🏆", hot: "🔥", early: "💡",
  classic: "🎂", run: "📻", return: "↩️", shows: "🔄", play: "📻", versions: "🎛️",
};

function renderTrackInfo(info, scope) {
  const lines = [];
  const add = (kind, content) => lines.push(
    `<p><span aria-hidden="true">${infoIcons[kind]}</span><span>${content}</span></p>`);
  const { release, label, rankings, summary, facts } = info;
  if (release) {
    const date = new Date(release.date).toLocaleDateString("en-US", {
      month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
    });
    add("release", `Released ${date} · <a href="${escapeHtml(release.url)}" target="_blank"
      rel="noopener noreferrer">${escapeHtml(label || "Official release")} ↗</a>`);
  } else if (label) add("label", escapeHtml(label));
  if (summary) add("plays", escapeHtml(summary));
  if (rankings.length) add("ranks", rankings.map(escapeHtml).join("<br>"));
  for (const [kind, text] of facts) add(kind, escapeHtml(text));
  $("#info-details").innerHTML = lines.join("") + `<small>${escapeHtml(scope)}</small>`;
}

function setupTrackInfo(snapshot) {
  const panel = $("#track-info");
  let anchor, describe, version, releases = {}, refreshed = 0, loading;
  function position() {
    if (!anchor || !panel.matches(":popover-open")) return;
    if (!anchor.isConnected) return panel.hidePopover();
    if (matchMedia("(max-width: 600px)").matches) {
      panel.style.left = panel.style.top = "";
      return;
    }
    const rect = anchor.getBoundingClientRect();
    if (rect.bottom < 0 || rect.top > innerHeight) return panel.hidePopover();
    const top = rect.bottom + 8 + panel.offsetHeight <= innerHeight - 10
      ? rect.bottom + 8 : rect.top - panel.offsetHeight - 8;
    panel.style.top = Math.max(10, top) + "px";
    panel.style.left = Math.max(10, Math.min(rect.left - 32, innerWidth - panel.offsetWidth - 10)) + "px";
  }
  function fill() {
    const { episodes, stats, shows } = snapshot();
    const selection = anchor.closest("#statistics") ? state.shows
      : Object.fromEntries(shows.shows.map(s => [s.id, true]));
    const ids = Object.keys(selection).filter(id => selection[id]);
    const key = JSON.stringify([stats.updatedAt, state.year, ids]);
    if (key !== version) {
      describe = TranceInfo.create(episodes, stats.years[state.year].tracks, state.year, selection);
      version = key;
    }
    const { artist, title, grouped } = anchor.dataset;
    const info = describe({ artist, title }, grouped === "true", releases);
    $("#info-title").textContent = title;
    $("#info-artist").textContent = artist;
    $("#info-details").replaceChildren();
    if (info) renderTrackInfo(info, state.year + " · " + ids.join(" + ").toUpperCase());
  }
  document.addEventListener("click", event => {
    const button = event.target.closest(".info-button");
    if (!button) return;
    anchor = button;
    fill();
    // Optional release data never holds up the calendar or local statistics.
    if (!loading && Date.now() - refreshed > 300000) {
      refreshed = Date.now();
      loading = fetchJson("./data/track-info.json").then(data => {
        releases = TranceInfo.validReleases(data);
        if (anchor?.isConnected && panel.matches(":popover-open")) {
          fill();
          position();
        }
      }).catch(() => { /* Keep the last verified releases. */ })
        .finally(() => { loading = null; });
    }
  });
  panel.addEventListener("toggle", position);
  window.addEventListener("resize", position);
  window.addEventListener("scroll", position, { passive: true });
}

function setupSpotify() {
  try {
    if (localStorage.getItem("spotifyMode") === "web") state.spotifyMode = "web";
  } catch { /* Storage may be unavailable in private browsing. */ }
  const template = $("#spotify-controls");
  document.body.classList.toggle("show-spotify", template.content.querySelector(".spotify-toggle").checked);
  for (const id of ["tracklist", "statistics"]) {
    const heading = $(`#${id} .panel-heading`);
    heading.append(template.content.cloneNode(true));
    const toggle = heading.querySelector(".spotify-toggle");
    toggle.id = id === "statistics" ? "spotify-links" : "episode-spotify-links";
    toggle.addEventListener("change", () => {
      document.body.classList.toggle("show-spotify", toggle.checked);
      document.querySelectorAll(".spotify-toggle").forEach(input => input.checked = toggle.checked);
    });
    heading.querySelector(".spotify-settings").insertAdjacentHTML("afterbegin", spotifyIcon);
  }

  const options = $("#spotify-options");
  function markDestination() {
    for (const choice of options.querySelectorAll("[data-mode]")) {
      choice.setAttribute("aria-pressed", String(choice.dataset.mode === state.spotifyMode));
    }
  }
  markDestination();
  options.addEventListener("click", event => {
    const choice = event.target.closest("[data-mode]");
    if (!choice) return;
    options.hidePopover();
    const mode = choice.dataset.mode;
    if (mode === state.spotifyMode) return;
    state.spotifyMode = mode;
    markDestination();
    // Keep the current scroll position, open tracklists and play histories.
    document.querySelectorAll(".spotify-link").forEach(link => {
      link.href = TranceStats.spotifySearch(link.dataset.artist, link.dataset.title, mode);
      if (mode === "web") {
        link.target = "_blank";
        link.rel = "noopener noreferrer";
      } else {
        link.removeAttribute("target");
        link.removeAttribute("rel");
      }
    });
    try { localStorage.setItem("spotifyMode", mode); } catch { /* Session only. */ }
  });
}

function trackTimestamp(episode, track) {
  const seconds = track.startSeconds;
  const video = episode.broadcast;
  if (!Number.isSafeInteger(seconds) || seconds < 0 || !(seconds < video?.durationSeconds) ||
      !/^[\w-]{11}$/.test(video.videoId)) return "";
  const pad = value => String(value).padStart(2, "0");
  const hours = Math.floor(seconds / 3600);
  const time = (hours ? hours + ":" : "") + pad(Math.floor(seconds / 60) % 60) + ":" + pad(seconds % 60);
  const label = `Play ${escapeHtml(track.title)} at ${time} on YouTube (opens in a new tab)`;
  return `<a class="track-timestamp" href="https://www.youtube.com/watch?v=${video.videoId}&amp;t=${seconds}s"
    target="_blank" rel="noopener noreferrer" aria-label="${label}" title="${label}">
    ${youtubeIcon(16, 12)}${time}</a>`;
}

function renderTracklist(episode, badges) {
  return episode.tracklist
    .map(
      (track, index) => `
        <article class="track-row">
          <span class="track-number">${String(index + 1).padStart(2, "0")}</span>
          <div>
            <span class="track-title">${escapeHtml(track.title)}${trackActions(track.artist, track.title)} ${firstPlayBadge(badges.get(track))}</span>
            <span class="track-artist">${escapeHtml(track.artist)}</span>
          </div>
          <div class="track-meta">
            <span class="track-label">${escapeHtml(track.label || "Label pending")}</span>
            ${trackTimestamp(episode, track)}
          </div>
        </article>
      `,
    )
    .join("");
}

function pendingEpisodes(shows, episodes) {
  return shows.shows.flatMap(show => TranceSchedule.calendar(show, Date.now(), visitorZone).pending)
    .filter(row => !episodes.some(entry => entry.show === row.show && entry.number === row.number));
}

function episodeWeeks(shows, episodes) {
  const rows = [...episodes, ...pendingEpisodes(shows, episodes)];
  const weeks = new Map();
  for (const entry of rows.sort((a, b) => b.date.localeCompare(a.date))) {
    if (!entry.date.startsWith(state.year)) continue;
    const day = new Date(entry.date);
    const monday = day.getTime() - ((day.getUTCDay() + 6) % 7) * 86400000;
    if (!weeks.has(monday)) weeks.set(monday, { asot: [], abgt: [] });
    weeks.get(monday)[entry.show].push(entry);
  }
  return [...weeks.values()];
}

function episodeSubtitle(entry) {
  const title = entry.broadcast?.title;
  if (!title) return "";
  if (!entry.number) return title.replace(/^Group Therapy\s+/i, "");
  return title
    .replace(/^(?:A State of Trance (?:Episode )?|ASOT\s*#?)\d+\s*[:–—-]?\s*/i, "")
    .replace(/\s*\(?@astateoftrance\)?$/i, "")
    .replace(/^(?:Above & Beyond: )?Group Therapy \d+\s*/i, "")
    .replace(/^with Above & Beyond and /i, "With ")
    .replace(/^with Above & Beyond - /i, "")
    .replace(/^live at /i, "Live at ")
    .replace(/\s*\(Official\) #ABGT\d+$/i, "");
}

function episodeButton(entry, showId, id) {
  if (!entry) return '<div class="episode-gap" aria-hidden="true">—</div>';
  const subtitle = episodeSubtitle(entry);
  const name = entry.number ? `Episode ${entry.number}` : subtitle ? "Special" : entry.title;
  const status = entry.pending ? "Tracklist pending" : `${entry.tracklist.length} tracks`;
  const content = `
    <strong>${escapeHtml(name)}</strong>
    ${subtitle ? `<small title="${escapeHtml(entry.broadcast.title)}">${escapeHtml(subtitle)}</small>` : ""}
    <time datetime="${entry.date}">${formatDate(entry.date, showId)}</time>
    <span>${status}</span>`;
  const fallback = SHOWS[showId].name + " " + name;
  const summary = entry.pending
    ? `<div class="episode-summary pending">${content}</div>`
    : `<button type="button" class="episode-summary" aria-expanded="false"
        aria-label="${escapeHtml(entry.broadcast?.title ?? fallback)}, ${formatDate(entry.date, showId)}, ${status}"
        aria-controls="${id}">${content}</button>`;
  return `<div class="episode-cell">${summary}${youtubeLink(entry.broadcast, fallback)}</div>`;
}

function renderTracklists(shows, episodes) {
  const weeks = episodeWeeks(shows, episodes);
  const badges = TranceStats.firstPlays(episodes);
  const showIds = ["asot", "abgt"];
  const headings = showIds.map((id) => {
    const show = SHOWS[id];
    const count = weeks.reduce((total, week) => total + week[id].length, 0);
    return `<div class="show-column-heading ${id}-column">
      <img class="artist-logo" src="${show.logo}" alt="${escapeHtml(show.host)}" />
      <h3>${escapeHtml(show.name)}</h3>
      <span class="show-count">${count} ${count === 1 ? "episode" : "episodes"}</span>
    </div>`;
  }).join("");

  const entries = new Map();
  const rows = weeks.flatMap((week, weekIndex) => {
    // A special and the regular show can both land in the same week.
    return Array.from({ length: Math.max(week.asot.length, week.abgt.length) }, (_, index) => {
      const panels = [];
      const buttons = showIds.map((showId) => {
        const entry = week[showId][index];
        const id = `tracks-${showId}-${weekIndex}-${index}`;
        if (entry && !entry.pending) {
          entries.set(id, entry);
          panels.push(`<div id="${id}" class="episode-tracklist ${showId}" hidden></div>`);
        }
        return episodeButton(entry, showId, id);
      });
      return `<div class="episode-week">${buttons.join("")}${panels.join("")}</div>`;
    });
  });
  const grid = $("#tracklist-content");
  grid.innerHTML = `<div class="show-headings">${headings}</div>` +
    (rows.join("") || '<p class="empty-show">No stored episodes for this year.</p>');
  grid.onclick = (event) => {
    const button = event.target.closest("button[aria-controls]");
    if (!button) return;
    const id = button.getAttribute("aria-controls");
    const panel = document.getElementById(id);
    if (panel.hidden && window.matchMedia("(max-width: 800px)").matches) {
      const other = button.closest(".episode-week").querySelector('[aria-expanded="true"]');
      if (other) {
        other.setAttribute("aria-expanded", "false");
        document.getElementById(other.getAttribute("aria-controls")).hidden = true;
      }
    }
    if (!panel.hasChildNodes()) panel.innerHTML = renderTracklist(entries.get(id), badges);
    panel.hidden = !panel.hidden;
    button.setAttribute("aria-expanded", String(!panel.hidden));
  };
}

function playButton(track, show = "") {
  const count = show ? track.perShow[show] ?? 0 : track.plays;
  const text = show ? `${show.toUpperCase()} ${count}` : count;
  if (!count) return `<span>${text}</span>`;
  const label = `${count} ${show.toUpperCase()} plays of ${track.title} by ${track.artist}`;
  return `<button type="button" data-history="${show}" aria-expanded="false"
    aria-label="${escapeHtml(label)}" title="View episode history">${text}</button>`;
}

function toggleHistory(button, track, episodes) {
  const row = button.closest("tr");
  const close = button.getAttribute("aria-expanded") === "true";
  const open = row.querySelector('[aria-expanded="true"]');
  if (open) {
    open.setAttribute("aria-expanded", "false");
    row.nextElementSibling.remove();
  }
  if (close) return;
  const plays = TranceStats.playHistory(episodes, state.year, track, button.dataset.history);
  const list = plays.map(({ episode, track, position }) => `
    <li>
      <strong>${episode.show.toUpperCase()} ${episode.number ?? "Special"}</strong>
      <time datetime="${episode.date}">${formatDate(episode.date, episode.show)}</time>
      <span>#${position} · ${escapeHtml(track.title)}${trackActions(track.artist, track.title)} ${trackTimestamp(episode, track)}</span>
    </li>`).join("");
  row.insertAdjacentHTML("afterend", `<tr class="play-history"><td colspan="3">
    <ol aria-label="Episode history">${list}</ol></td></tr>`);
  button.setAttribute("aria-expanded", "true");
}

function renderStats(stats, episodes) {
  const yearData = stats.years[state.year] ?? { tracks: [], totalEpisodes: 0 };
  let tracks = TranceStats.ranked(TranceStats.applyFilters(yearData.tracks, {
    selectedShows: state.shows,
    hideIds: state.hideIds,
    mergeRemixes: state.mergeRemixes,
    hideSingles: state.hideSingles,
  }));

  const query = TranceStats.normalize(state.query);
  if (query) {
    tracks = tracks.filter((track) => {
      const variantTitles = track.variants?.map((variant) => variant.title) ?? [];
      return TranceStats.normalize([track.artist, track.title, ...variantTitles].join(" "))
        .includes(query);
    });
  }

  if (!tracks.length) {
    $("#stats-body").innerHTML = `
      <tr class="empty-row">
        <td colspan="3">
          ${!yearData.totalEpisodes
            ? "No episodes stored for " + state.year + "."
            : !Object.values(state.shows).some(Boolean)
              ? "Select a show to see tracks."
            : "No tracks match the current filters."}
        </td>
      </tr>
    `;
    return;
  }

  $("#stats-body").onclick = event => {
    const button = event.target.closest("button[data-history]");
    if (button) toggleHistory(button, tracks[button.closest("tr").dataset.index], episodes);
  };
  $("#stats-body").innerHTML = tracks
    .map(
      (track, index) => `
        <tr data-index="${index}">
          <td>${String(track.rank).padStart(2, "0")}</td>
          <td>
            <span class="table-track">${escapeHtml(track.title)}${trackActions(track.artist,
              track.variants?.length === 1 ? track.variants[0].title : track.title, track.variants?.length > 1)}</span>
            <span class="table-artist">${escapeHtml(track.artist)}${track.occurrence
              ? ` · ${track.occurrence.show.toUpperCase()} ${track.occurrence.number ?? "Special"} · #${track.occurrence.position}`
              : ""}</span>
            ${
              state.mergeRemixes && track.variants?.length > 1
                ? `<span class="merged-remixes">${track.variants
                    .map(
                      (variant) =>
                        `<span>${escapeHtml(variant.title)}${trackActions(track.artist, variant.title)} <b>${variant.plays}</b></span>`,
                    )
                    .join("")}</span>`
                : ""
            }
          </td>
          <td>
            <span class="table-plays">${playButton(track)}</span>
            ${
              Object.values(state.shows).filter(Boolean).length > 1 && track.perShow
                ? `<span class="play-breakdown">${Object.keys(state.shows).filter(id => state.shows[id])
                    .map(id => playButton(track, id)).join(" ")}</span>`
                : ""
            }
          </td>
        </tr>
      `,
    )
    .join("");
}

function renderYear(shows, episodes, stats) {
  renderShows(shows);
  renderTracklists(shows, episodes);
  renderStats(stats, episodes);
  document.querySelectorAll("[data-year]").forEach((button) => {
    const selected = button.dataset.year === state.year;
    button.classList.toggle("active", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
}

async function boot() {
  let shows, episodes, stats;
  let loading = false;
  let pendingKey, eventKey;
  const pendingSignature = () => JSON.stringify(pendingEpisodes(shows, episodes));
  const eventSignature = () => JSON.stringify(shows.shows.map(show => upcomingEpisode(show)));

  function tick(force = false) {
    if (document.hidden) return;
    // Only replace cards on a state transition. Clock ticks preserve focus,
    // open tracklists and media links, even when the network is offline.
    const key = eventSignature();
    if (force || key !== eventKey) {
      eventKey = key;
      renderShows(shows);
      const pending = pendingSignature();
      if (pendingKey !== pending) {
        pendingKey = pending;
        renderTracklists(shows, episodes);
      }
      const years = shows.shows.map(show => upcomingEpisode(show)?.date.slice(0, 4));
      if (years.some(year => year && !document.querySelector(`[data-year="${year}"]`))) {
        renderYearOptions();
      }
    }
    for (const clock of document.querySelectorAll("[data-start]")) {
      clock.textContent = TranceSchedule.countdown(Number(clock.dataset.start) - Date.now());
    }
  }
  let calendarYear = state.year;

  function renderYearOptions() {
    const years = new Set([calendarYear, ...Object.keys(stats.years)]);
    for (const show of shows.shows) {
      const next = upcomingEpisode(show);
      if (next) years.add(next.date.slice(0, 4));
    }
    for (const pending of pendingEpisodes(shows, episodes)) years.add(pending.date.slice(0, 4));
    $(".year-switch").replaceChildren(...[...years].sort().map((year) => {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.year = year;
      button.classList.toggle("active", year === state.year);
      button.setAttribute("aria-pressed", String(year === state.year));
      button.textContent = year;
      button.addEventListener("click", () => {
        state.year = year;
        renderYear(shows, episodes, stats);
      });
      return button;
    }));
  }

  // Follow local New Year even without a new data release. Keep manual
  // selections intact during ordinary refreshes throughout the year.
  function checkCalendarYear() {
    const year = String(new Date().getFullYear());
    if (calendarYear === year) return;
    calendarYear = year;
    state.year = year;
    renderYearOptions();
    renderYear(shows, episodes, stats);
  }

  function scheduleMidnight() {
    const midnight = new Date();
    midnight.setHours(24, 0, 0, 0);
    setTimeout(() => {
      checkCalendarYear();
      tick();
      scheduleMidnight();
    }, midnight.getTime() - Date.now());
  }

  async function sync() {
    if (loading || document.hidden && shows) return;
    loading = true;
    try {
      const latest = await fetchJson("./data/shows.json?t=" + Date.now());
      if (shows && latest.updatedAt === shows.updatedAt) {
        const changed = JSON.stringify(latest) !== JSON.stringify(shows);
        shows = latest;
        tick(changed);
        return;
      }
      const version = encodeURIComponent(latest.updatedAt);
      const [rows, totals] = await Promise.all([
        fetchJson("./data/episodes.json?v=" + version),
        fetchJson("./data/stats.json?v=" + version),
      ]);
      if (latest.updatedAt !== totals.updatedAt ||
          Object.values(totals.years).reduce((sum, year) => sum + year.totalEpisodes, 0) !== rows.length) {
        throw new Error("A data update is in progress. Reload the calendar in a moment.");
      }
      shows = latest;
      episodes = rows;
      stats = totals;
      pendingKey = pendingSignature();
      eventKey = eventSignature();
      renderYearOptions();
      renderYear(shows, episodes, stats);
    } finally {
      loading = false;
    }
  }

  try {
    setupSpotify();
    setupTrackInfo(() => ({ shows, episodes, stats }));
    await sync();
    checkCalendarYear();
    scheduleMidnight();
    const refresh = () => {
      checkCalendarYear();
      tick();
      sync().catch(error => console.warn("Keeping saved calendar", error));
    };
    setInterval(tick, 1000);
    setInterval(refresh, 60000);
    document.addEventListener("visibilitychange", refresh);

    $("#show-asot").addEventListener("change", (event) => {
      state.shows.asot = event.target.checked;
      renderStats(stats, episodes);
    });

    $("#show-abgt").addEventListener("change", (event) => {
      state.shows.abgt = event.target.checked;
      renderStats(stats, episodes);
    });

    $("#track-search").addEventListener("input", (event) => {
      state.query = event.target.value;
      renderStats(stats, episodes);
    });

    $("#hide-ids").addEventListener("change", (event) => {
      state.hideIds = event.target.checked;
      renderStats(stats, episodes);
    });

    $("#merge-remixes").addEventListener("change", (event) => {
      state.mergeRemixes = event.target.checked;
      renderStats(stats, episodes);
    });

    $("#hide-singles").addEventListener("change", (event) => {
      state.hideSingles = event.target.checked;
      renderStats(stats, episodes);
    });

  } catch (error) {
    document.querySelector("main").innerHTML =
      `<section class="calendar-panel"><h1>Calendar unavailable</h1><p>${escapeHtml(error.message)}</p></section>`;
  }
}

boot();
