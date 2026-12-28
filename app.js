import { roster, replay, stream, displayNumber, listed } from "./shows.js";
import "./schedule.js";
import "./stats.js";
import "./track-info.js";
import "./timeline.js";
const SHOWS = TranceShows.shows;
const preferencesKey = "tbt.preferences";
let saved;
try { saved = JSON.parse(localStorage.getItem(preferencesKey)); } catch { /* Use defaults. */ }
const state = {
  year: String(new Date().getFullYear()),
  query: "",
  offset: null,
  pair: null,
  ...TranceShows.preferences(saved),
  spotifyMode: "app",
};

function savePreferences() {
  const { shows, hideIds, mergeRemixes, minPlays } = state;
  try {
    localStorage.setItem(preferencesKey, JSON.stringify({ shows, hideIds, mergeRemixes, minPlays }));
  } catch { /* Keep settings for this tab when storage is blocked. */ }
}

function availableShows() {
  return TranceShows.available(state.year);
}

function selectedShows() {
  const ids = availableShows();
  return Object.fromEntries(ids.map(id => [id, state.shows[id]]));
}

function mark(id) {
  return '<img class="radio-logo" src="./marks/' + SHOWS[id].logo + '" alt="">';
}

function showLogos(id) {
  const { artistLogo, host } = SHOWS[id];
  return `<span class="show-logos" data-tip="${escapeHtml(TranceShows.showLabel(id))}">
    ${mark(id)}
    <img class="artist-logo" src="./marks/${artistLogo}" alt="${escapeHtml(host)}">
  </span>`;
}

// Highlight show names in generated facts without interpreting track text as HTML.
function showText(value) {
  return escapeHtml(value).replace(/\b[A-Z]{2,}\b/g, name => {
    const id = name.toLowerCase();
    return Object.hasOwn(SHOWS, id) ? `<b data-show="${id}">${name}</b>` : name;
  });
}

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
  const usualDay = SHOWS[show].weekday?.(value);
  return new Intl.DateTimeFormat("en", {
    weekday: date.getUTCDay() === usualDay ? undefined : "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

const visitorZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Detroit";

// Presentation only. Never mutate the downloaded archive or timing evidence.
let videoDisplay = new Map(), displayVersion, nextExpiry = Infinity;
let unavailableTargets = new Set();
function protectedTitle(entry) {
  return ["title", "episode"].some(k => Object.hasOwn(entry.verified, k) ||
    entry.resolutions.some(r => r.fields.includes(k)));
}
async function syncVideoDisplay(version) {
  if (version === displayVersion) return false;
  let rows = [];
  if (version) {
    try {
      rows = await fetchJson("./data/video-display.json?v=" + encodeURIComponent(version), AbortSignal.timeout(5000));
      const bytes = new TextEncoder().encode(JSON.stringify(rows));
      const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
      if (!Array.isArray(rows) || Array.from(hash, b => b.toString(16).padStart(2, "0")).join("") !== version) return false;
    } catch {
      return false; // A missing or propagating overlay never blocks the calendar.
    }
  }
  videoDisplay = new Map(rows.filter(r => r.expires > Date.now()).map(r => [r.id, r]));
  displayVersion = version;
  nextExpiry = Math.min(...Array.from(videoDisplay.values(), r => r.expires));
  return true;
}

function upcomingEpisode(show, now = Date.now()) {
  const next = TranceSchedule.calendar(show, now, visitorZone).upcoming;
  const display = videoDisplay.get(next?.announcement?.videoId);
  const entry = show.occurrences?.find(e => stream(e) === display?.id);
  if (display?.title && entry && !protectedTitle(entry) && (!entry.title || entry.title === TranceShows.defaultTitle(entry))) {
    next.title = next.announcement.title = display.title;
  }
  return next;
}

function eventStatus(next) {
  if (next.podcast) return '<span class="card-status" data-tip="Expected release date (UTC)">Podcast</span>';
  if (next.live) {
    const end = new Date(next.end);
    const localEnd = end.toLocaleTimeString("en-US", {
      hour: "numeric", minute: "2-digit", timeZone: visitorZone,
    }).replace(":00", "");
    return `<strong class="on-air" data-tip="Based on the broadcast schedule">LIVE <span>until <time datetime="${end.toISOString()}">${localEnd}</time></span></strong>`;
  }
  const detail = next.announcement ? "Time announced by the broadcaster" : "Time based on the weekly schedule";
  return `<span class="card-status${next.announcement ? " confirmed" : ""}" data-tip="${detail}" aria-description="${detail}">Upcoming</span>`;
}

function broadcastProgress(next) {
  if (next.podcast || !next.withinDay) return "";
  return `<span class="start-in" role="timer" aria-label="Time until broadcast in hours and minutes">Starts in <b data-start="${next.start}">${TranceSchedule.countdown(next.start - Date.now())}</b></span>`;
}

function renderBroadcastTime({ instant, date, today, podcast }) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: podcast ? "UTC" : visitorZone, weekday: "short", month: "short", day: "numeric",
  }).formatToParts(instant);
  const { weekday, month, day } = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const time = podcast ? "" : new Intl.DateTimeFormat("en-US", {
    timeZone: visitorZone, hour: "numeric", minute: "2-digit", timeZoneName: "short",
  }).format(instant);
  return `<time class="calendar-event-date" datetime="${podcast ? date : instant.toISOString()}">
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

function youtubeLink(video, subject, live = false, subtitle = "") {
  const icon = youtubeIcon(19, 14);
  if (!/^[\w-]{11}$/.test(video?.target ?? "")) {
    return "";
  }
  const seconds = video.durationSeconds;
  const exact = seconds
    ? `${Math.floor(seconds / 3600)}:${String(Math.floor(seconds / 60) % 60).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`
    : "";
  const label = escapeHtml(mediaHint("youtube", subject, {
    action: live ? "Watch live" : "Play episode",
    detail: [live ? video.title : subtitle, exact].filter(Boolean).join(" · "),
  }));
  if (!live && unavailableTargets.has(video.target))
    return disabledLink("youtube-link", label, icon);
  return `<a class="youtube-link" href="https://www.youtube.com/watch?v=${video.target}"
    target="_blank" rel="noopener noreferrer" aria-label="${label} (opens in a new tab)">${icon}</a>`;
}

function renderAnnouncement(announcement) {
  if (!announcement) return "";
  const { title } = announcement;
  const subtitle = title.replace(/^(?:A State of Trance|Group Therapy)\s+/i, "")
    .replace(/^(\d+)\s+with Above & Beyond and /i, "Episode $1 · ")
    .replace(/^Episode (\d+)\s+-\s+/i, "Episode $1 · ");
  return `<span class="announcement" tabindex="0" data-tip="${escapeHtml(title)}">${escapeHtml(subtitle)}</span>`;
}

async function fetchJson(url, signal) {
  const response = await fetch(url, { cache: "no-store", signal });
  if (!response.ok) {
    throw new Error(`Data request failed (${response.status})`);
  }
  return response.json();
}

function renderDataStatus(shows) {
  for (const [selector, value] of [["#last-check", shows.checkedAt], ["#data-status", shows.updatedAt]]) {
    const field = $(selector);
    if (!value) {
      delete field.dataset.tip;
      field.textContent = "—";
      continue;
    }
    const date = new Date(value);
    field.dateTime = value;
    field.textContent = date.toLocaleString("en-US", {
      month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: visitorZone,
    });
    const detail = selector === "#last-check" ? "Check for broadcast updates started" : "TBT data last changed";
    field.dataset.tip = detail + " · " + date.toLocaleString("en-US", {
      dateStyle: "full", timeStyle: "long", timeZone: visitorZone,
    });
  }
}

// Measure the two cards before the swap. The shared card travels between
// its actual slots (side by side or stacked), while the ends turn on edge.
function turnShows(direction, update) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return update();
  const grid = $("#show-grid");
  const wheel = grid.parentElement;
  wheel.querySelector(".leaving")?.remove();
  // A second turn may start before the previous one has settled.
  const before = [...grid.children].map(card => {
    for (const motion of card.getAnimations()) motion.cancel();
    return { card, rect: card.getBoundingClientRect() };
  });
  update();
  const after = [...grid.children];
  const timing = { duration: 420, easing: "cubic-bezier(.22,.72,.22,1)" };
  const edge = side => `perspective(850px) translateX(${side * 53}%) rotateY(${side * 74}deg) scale(.74)`;

  for (const card of after) {
    const old = before.find(item => item.card.dataset.show === card.dataset.show);
    if (old) {
      const rect = card.getBoundingClientRect();
      const move = `translate(${old.rect.left - rect.left}px, ${old.rect.top - rect.top}px)`;
      card.animate([{ transform: move }, { transform: "none" }], timing);
    } else {
      card.animate([{ transform: edge(direction), opacity: 0 }, { transform: "none", opacity: 1 }], timing);
    }
  }
  const departed = before.find(({ card }) => !after.some(el => el.dataset.show === card.dataset.show));
  if (departed) {
    const { card, rect } = departed;
    const bounds = wheel.getBoundingClientRect();
    card.inert = true;
    card.classList.add("leaving");
    Object.assign(card.style, {
      left: rect.left - bounds.left + "px", top: rect.top - bounds.top + "px",
      width: rect.width + "px", height: rect.height + "px",
    });
    wheel.append(card);
    const motion = card.animate([{ transform: "none", opacity: 1 }, { transform: edge(-direction), opacity: 0 }], timing);
    motion.onfinish = () => card.remove();
  }
}

const turnArrow = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
  stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>`;

function renderPreview(button, id, event) {
  const previous = button.id === "pair-prev";
  const face = button.querySelector(".turn-face");
  button.classList.remove("pointer-over");
  button.disabled = !id;
  if (!id) {
    button.removeAttribute("data-show");
    delete button.dataset.tip;
    button.removeAttribute("aria-controls");
    button.setAttribute("aria-label", previous ? "No previous show" : "No next show");
    face.innerHTML = turnArrow;
    return;
  }
  const show = SHOWS[id];
  const date = event?.instant;
  const when = date ? new Intl.DateTimeFormat("en-US", {
    month: "short", day: "numeric", timeZone: event.podcast ? "UTC" : visitorZone,
  }).format(date) : "";
  const detail = event?.podcast ? "Podcast" : event?.live ? "Live" : event ? new Intl.DateTimeFormat("en-US", {
    hour: "numeric", minute: "2-digit", timeZone: visitorZone,
  }).format(date) : "";
  button.dataset.show = id;
  button.dataset.tip = [TranceShows.showLabel(id), previous ? "Previous show" : "Next show", when, detail]
    .filter(Boolean).join(" · ");
  button.setAttribute("aria-label", `${previous ? "Previous" : "Next"} show, ${show.name}${event ? `, ${when} ${detail}` : ""}`);
  button.setAttribute("aria-controls", "shows tracklist");
  face.innerHTML = `
    ${mark(id)}
    <b>${id.toUpperCase()}</b>
    ${turnArrow}
    ${event ? `<span>${when}</span><small>${detail}</small>` : ""}`;
}

function showHeading(id) {
  const { name, shortName } = SHOWS[id];
  return escapeHtml(state.pair.ids.length > 1 && shortName ? shortName : name);
}

function archiveCard(id) {
  return `<article class="calendar-event archive-event" data-show="${id}">
    ${showLogos(id)}
    <h3>${showHeading(id)}</h3>
  </article>`;
}

function renderShows(shows) {
  const enabled = selectedShows();
  const ids = Object.keys(enabled).filter(id => enabled[id]);
  const active = state.year === String(new Date().getFullYear());
  const upcoming = {};
  if (active) {
    for (const show of shows.shows) {
      if (!enabled[show.id]) continue;
      const event = upcomingEpisode(show);
      if (!event) continue;
      upcoming[show.id] = { ...event, show };
    }
  }
  const pair = TranceShows.windowFor(ids, upcoming, state.offset);
  state.pair = pair;
  $("#tracklist").hidden = $("#statistics").hidden = !ids.length;
  const empty = $("#empty-selection");
  empty.hidden = !!ids.length;
  empty.textContent = ids.length ? "" :
    `No enabled shows in ${state.year}. Turn on ${availableShows().map(id => id.toUpperCase()).join(" or ")} above, or choose another year.`;
  document.body.style.setProperty("--companion", SHOWS[pair.ids.at(-1)]?.color ?? "var(--accent)");
  const cards = pair.ids;
  $("#show-grid").style.setProperty("--columns", pair.ids.length);

  renderDataStatus(shows);
  const panel = $("#shows");
  panel.hidden = !cards.length;
  const wheel = $("#shows .show-wheel");
  wheel.classList.toggle("paired", pair.total === 2);
  wheel.classList.toggle("multiple", pair.total >= 2);
  for (const [key, id] of [["prev", pair.previous], ["next", pair.next]]) {
    const button = $("#pair-" + key);
    button.hidden = !pair.previous && !pair.next;
    if (button.hidden) continue;
    renderPreview(button, id, upcoming[id]);
  }
  $("#show-grid").innerHTML = cards
      .map(id => {
        const next = upcoming[id];
        if (!next) return archiveCard(id);
        const { show } = next;
        const highlighted = next.podcast ? next.today : next.withinDay;
        const highlight = next.live ? " is-live" : highlighted ? " within-day" : "";
        return `
          <article style="--slot: ${pair.ids.indexOf(id) + 1}" data-show="${show.id}" class="calendar-event${next.today ? " today" : ""}${highlight}${next.finalHour ? " starting-soon" : ""}">
            <div class="calendar-event-top">
              ${showLogos(show.id)}
              ${renderBroadcastTime(next)}
              ${broadcastProgress(next)}
              ${eventStatus(next)}
            </div>
            <div class="calendar-event-footer">
              <h3>${escapeHtml(show.name)}</h3>
              <div class="media-links">${upcomingLinks(show, next)}</div>
              ${renderAnnouncement(next.announcement)}
            </div>
          </article>
        `;
      })
      .join("");
}

function firstPlayBadge(label) {
  if (!label) return "";
  const other = label.startsWith("New to");
  const explanation = other
    ? "Previously played on another enabled show"
    : label === "New track" ? "First appearance of this track across enabled shows"
    : "First appearance of this version across enabled shows";
  return `<span class="first-play ${other ? "show-first" : label === "New track" ? "" : "mix-first"}"
    data-tip="${explanation} in the saved archive">${label}</span>`;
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
  const label = escapeHtml(mediaHint("spotify", `${artist} – ${title}`));
  const url = TranceStats.spotifySearch(artist, title, state.spotifyMode);
  return `<a class="spotify-link" data-artist="${escapeHtml(artist)}" data-title="${escapeHtml(title)}" href="${escapeHtml(url)}" aria-label="${label}"
    ${state.spotifyMode === "web" ? 'target="_blank" rel="noopener noreferrer"' : ""}>
    ${spotifyIcon}</a>`;
}

function trackActions(artist, title, grouped = false) {
  const unidentified = TranceStats.isIdTrack({ artist, title });
  if (TranceStats.isAsotTheme({ title }) || unidentified) return "";
  const spotify = grouped ? "" : spotifyLink(artist, title);
  const label = escapeHtml(`Track information · ${artist} – ${title}`);
  return `<span class="track-actions"><button type="button" class="info-button" popovertarget="track-info"
    data-artist="${escapeHtml(artist)}" data-title="${escapeHtml(title)}" data-grouped="${grouped}"
    aria-label="${label}" aria-haspopup="dialog">
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5">
      <circle cx="8" cy="8" r="6.6"/><path d="M8 7v4" stroke-linecap="round"/>
      <circle cx="8" cy="4.7" r="0.9" fill="currentColor" stroke="none"/>
    </svg></button>${spotify}</span>`;
}

// Use the same shapes and colours for compact markers and their explanations.
const infoIcons = {
  // Discogs mark from https://simpleicons.org/?q=discogs
  discogs: '<path fill="currentColor" stroke="none" d="M1.7422 11.982c0-5.6682 4.61-10.2782 10.2758-10.2782 1.8238 0 3.5372.48 5.0251 1.3175l.8135-1.4879C16.1768.588 14.2474.036 12.1908.0024h-.1944C5.4091.0144.072 5.3107 0 11.886v.1152c.0072 3.4389 1.4567 6.5345 3.7748 8.7207l1.1855-1.2814c-1.9798-1.8743-3.218-4.526-3.218-7.4585zM20.362 3.4053l-1.1543 1.2406c1.903 1.867 3.0885 4.4636 3.0885 7.3361 0 5.6658-4.61 10.2758-10.2758 10.2758-1.783 0-3.4605-.456-4.922-1.2575l-.8542 1.5214c1.7086.9384 3.6692 1.4735 5.7546 1.4759C18.6245 23.9976 24 18.6246 24 11.9988c-.0048-3.3717-1.399-6.4146-3.638-8.5935zM1.963 11.982c0 2.8701 1.2119 5.4619 3.146 7.2953l1.1808-1.2767c-1.591-1.5166-2.587-3.6524-2.587-6.0186 0-4.586 3.7293-8.3152 8.3152-8.3152 1.483 0 2.875.3912 4.082 1.0751l.8351-1.5262C15.481 2.395 13.8034 1.927 12.018 1.927 6.4746 1.9246 1.963 6.4362 1.963 11.982zm18.3702 0c0 4.586-3.7293 8.3152-8.3152 8.3152-1.4327 0-2.7837-.3648-3.962-1.0055l-.852 1.5166c1.4303.7823 3.0718 1.2287 4.814 1.2287 5.5434 0 10.055-4.5116 10.055-10.055 0-2.8077-1.1567-5.3467-3.0165-7.1729l-1.183 1.2743c1.519 1.507 2.4597 3.5924 2.4597 5.8986zm-1.9486 0c0 3.5109-2.8558 6.3642-6.3642 6.3642a6.3286 6.3286 0 01-3.0069-.756l-.8471 1.507c1.147.624 2.4597.9768 3.854.9768 4.4636 0 8.0944-3.6308 8.0944-8.0944 0-2.239-.9143-4.2692-2.3902-5.7378l-1.1783 1.267c1.1351 1.152 1.8383 2.731 1.8383 4.4732zm-14.4586 0c0 2.3014.9671 4.382 2.515 5.8578l1.1734-1.2695c-1.207-1.159-1.9606-2.786-1.9606-4.5883 0-3.5108 2.8557-6.3642 6.3642-6.3642 1.1423 0 2.215.3048 3.1437.8352l.8303-1.5167c-1.1759-.6647-2.5317-1.0487-3.974-1.0487-4.4612 0-8.092 3.6308-8.092 8.0944zm12.5292 0c0 2.4502-1.987 4.4372-4.4372 4.4372a4.4192 4.4192 0 01-2.0614-.5088l-.8351 1.4879a6.1135 6.1135 0 002.8965.727c3.3885 0 6.1434-2.7548 6.1434-6.1433 0-1.6774-.6767-3.1989-1.7686-4.3076l-1.1615 1.2503c.7559.7967 1.2239 1.8718 1.2239 3.0573zm-10.5806 0c0 1.7374.7247 3.3069 1.8886 4.4252L8.92 15.1569l.0144.0144c-.8351-.8063-1.3559-1.9366-1.3559-3.1869 0-2.4502 1.9846-4.4372 4.4372-4.4372.8087 0 1.5646.2184 2.2174.5976l.8207-1.4975a6.097 6.097 0 00-3.0381-.8063c-3.3837-.0048-6.141 2.7525-6.141 6.141zm6.681 0c0 .2952-.2424.5351-.5376.5351-.2952 0-.5375-.24-.5375-.5351 0-.2976.24-.5375.5375-.5375.2952 0 .5375.24.5375.5375zm-3.9405 0c0-1.879 1.5239-3.4029 3.4005-3.4029 1.879 0 3.4005 1.5215 3.4005 3.4029 0 1.879-1.5239 3.4005-3.4005 3.4005S8.6151 13.861 8.6151 11.982zm.1488 0c.0048 1.7974 1.4567 3.2493 3.2517 3.2517 1.795 0 3.254-1.4567 3.254-3.2517-.0023-1.7974-1.4566-3.2517-3.254-3.254-1.795 0-3.2517 1.4566-3.2517 3.254Z"/>',
  hot: '<path fill="currentColor" stroke="none" fill-rule="evenodd" d="M12 1c1 6-6 7-3 13 2-1 4-3 5-6 3 2 6 5 5 9a7.4 7.4 0 0 1-14-2c-.5-3 1-6 3-8-1 4 1.5 4 4-6ZM12 13c-.2 2-3 3-2 5a2.3 2.3 0 1 0 4-2Z"/>',
  ranks: '<path fill="currentColor" d="M6 3h12v5c0 4-2 7-6 7s-6-3-6-7Z"/><path d="M6 5H2c0 5 2 7 6 7m10-7h4c0 5-2 7-6 7m-4 2v6m-5 1h10"/>',
  classic: '<circle cx="12" cy="12" r="7.6" stroke-width="6"/><circle cx="12" cy="12" r="1"/><path d="M5 12a7 7 0 0 1 7-7m7 7a7 7 0 0 1-7 7" stroke="#443466" stroke-width="1.5"/>',
  plays: '<path d="M3 17v-5a9 9 0 0 1 18 0v5M3 14h4v7H5q-2 0-2-2Zm18 0h-4v7h2q2 0 2-2Z"/>',
  return: '<path d="m9 4-6 6 6 6m-6-6h12a5 5 0 1 1 0 10h-2"/>',
  shows: '<path d="M3 7h18l-4-4m4 14H3l4 4"/>',
  play: '<circle cx="12" cy="12" r="9"/><path d="m10 8 6 4-6 4Z" fill="currentColor"/>',
  versions: '<path d="m2 7 10-5 10 5-10 5Zm0 5 10 5 10-5M2 17l10 5 10-5"/>',
};

function infoIcon(kind) {
  if (kind === "run") kind = "hot";
  return `<svg class="fact-icon ${kind}" viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"
    fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${infoIcons[kind]}</svg>`;
}

function renderTrackInfo(info, track, scope) {
  const lines = [];
  const add = (kind, content) => lines.push(
    `<p>${infoIcon(kind)}<span>${content}</span></p>`);
  const { rankings, summary, facts } = info;
  if (summary) add("plays", showText(summary));
  if (info.firstPlay) {
    const { date, broadcast } = info.firstPlay;
    const when = new Date(date).toLocaleDateString("en-US", {
      year: "numeric", month: "short", day: "numeric", timeZone: "UTC",
    });
    add("play", `First played · ${when} · ${showText(broadcast)}`);
  }
  if (rankings.length) add("ranks", rankings.map(escapeHtml).join("<br>"));
  for (const [kind, text] of facts) add(kind, showText(text));
  if (!TranceStats.isIdTrack(track)) {
    const query = encodeURIComponent(track.artist + " " + track.title);
    lines.push(`<p><a href="https://www.discogs.com/search/?type=all&amp;q=${query}" target="_blank"
      rel="noopener noreferrer">${infoIcon("discogs")}<span>Search Discogs ↗</span></a></p>`);
  }
  $("#info-details").innerHTML = lines.join("") + `<small>${showText(scope)}</small>`;
}

let trackInfo;
function setupTrackInfo() {
  const panel = $("#track-info");
  const episodeFor = new WeakMap();
  let anchor, describe, ids;

  function update(episodes, tracks) {
    if (panel.matches(":popover-open")) panel.hidePopover();
    anchor = null;
    ids = availableShows().filter(id => state.shows[id]);
    // Include earlier plays from enabled series that ended before this year.
    describe = TranceInfo.create(episodes, tracks, state.year, state.shows);
  }

  function decorate(container, episode) {
    if (episode) episodeFor.set(container, episode);
    for (const number of container.querySelectorAll(".track-number")) {
      const row = number.closest(".track-row, tr");
      const button = row.querySelector(".track-title .info-button, .table-track .info-button");
      if (!button) continue;
      const { markers, classic } = describe.highlights(button.dataset, button.dataset.grouped === "true", episode, state.mergeRemixes);
      row.classList.toggle("is-classic", classic);
      number.querySelector(".track-highlights")?.remove();
      if (markers.length) {
        const icons = markers.map(([kind, text]) => `<span class="track-highlight" role="img"
          aria-label="${escapeHtml(text)}">${infoIcon(kind)}</span>`).join("");
        number.insertAdjacentHTML("beforeend", `<span class="track-highlights">${icons}</span>`);
      }
    }
  }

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
    const episode = episodeFor.get(anchor.closest(".episode-tracklist"));
    const { artist, title, grouped } = anchor.dataset;
    const info = describe(anchor.dataset, grouped === "true", episode);
    panel.dataset.show = episode?.show ?? (ids.length === 1 ? ids[0] : "");
    $("#info-title").textContent = title;
    $("#info-artist").textContent = artist;
    $("#info-details").replaceChildren();
    if (info) renderTrackInfo(info, anchor.dataset, "Based on enabled shows’ tracklists");
  }
  document.addEventListener("click", event => {
    const button = event.target.closest(".info-button");
    if (!button) return;
    anchor?.classList.remove("is-active");
    anchor = button;
    fill();
  });
  panel.addEventListener("beforetoggle", event => {
    anchor?.classList.toggle("is-active", event.newState === "open");
  });
  panel.addEventListener("toggle", position);

  window.addEventListener("resize", position);
  window.addEventListener("scroll", position, { passive: true });
  return { decorate, update };
}

function setupSpotify() {
  try {
    if (localStorage.getItem("spotifyMode") === "web") state.spotifyMode = "web";
  } catch { /* Storage may be unavailable in private browsing. */ }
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
  const video = replay(episode);
  if (!video || unavailableTargets.has(video.target)) return "";
  const data = videoDisplay.get(video.target);
  const seconds = data?.chapters?.find(([position]) => episode.tracklist[position] === track)?.[1] ?? track.ytStartSeconds;
  if (!TranceStats.hasChapter(episode, { ytStartSeconds: seconds }) ||
      data?.durationSeconds && seconds >= data.durationSeconds) return "";
  const pad = value => String(value).padStart(2, "0");
  const hours = Math.floor(seconds / 3600);
  const time = (hours ? hours + ":" : "") + pad(Math.floor(seconds / 60) % 60) + ":" + pad(seconds % 60);
  const label = escapeHtml(mediaHint("youtube", episodeLabel(episode), {
    action: "Jump to track", detail: `${track.artist} – ${track.title} · ${time}`,
  }));
  return `<a class="track-timestamp" href="https://www.youtube.com/watch?v=${video.target}&amp;t=${seconds}s"
    target="_blank" rel="noopener noreferrer" aria-label="${label} (opens in a new tab)">
    ${youtubeIcon(16, 12)}${time}</a>`;
}

function trackBadges(track, firstPlay) {
  const text = track.sectionStart ?? track.feature;
  const feature = text ? `<span class="show-feature">${escapeHtml(text)}</span>` : "";
  const badge = ["Flashback", "ASOT Radio Classic", "Old Skool Classic"].includes(track.feature)
    ? "" : firstPlayBadge(firstPlay);
  return feature || badge ? `<span class="track-badges">${feature}${badge}</span>` : "";
}

const services = {
  youtube: {
    name: "YouTube", action: "Watch live, play episodes or jump to tracks", icon: youtubeIcon(19, 14),
    matches: e => replay(e) || stream(e),
  },
  spotify: { name: "Spotify", action: "Search for tracks and artists", icon: spotifyIcon },
  mixcloud: {
    name: "Mixcloud", action: "Play episode", matches: e => replay(e, "mixcloud"),
    icon: '<svg width="22" height="16" viewBox="0 0 30 20" stroke="currentColor" fill="none" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 16a4.5 4.5 0 1 1 .5-9 6 6 0 0 1 11.5 1 4 4 0 1 1 0 8Z M23 6q4 5 0 10M26 3q6 8 0 16"/></svg>',
  },
  soundcloud: {
    name: "SoundCloud", action: "Play episode", matches: e => replay(e, "soundcloud"),
    icon: '<svg width="24" height="16" viewBox="0 0 32 18" fill="currentColor" aria-hidden="true"><path d="M13 4a8 8 0 0 1 14 5 4 4 0 1 1 1 8H13z"/><path stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M1 12v2m3-5v7m3-9v9m3-12v12"/></svg>',
  },
  podbean: {
    name: "Podcast", action: "Play episode", icon: infoIcon("plays"),
    matches: e => replay(e, "podcast") || replay(e, "podcastPage"),
  },
  live: {
    name: "Radio", action: "Listen live", show: "gdjb", matches: e => stream(e, "gdjb"),
    icon: '<svg width="19" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="2"/><path d="M8 7a7 7 0 0 0 0 10M16 7a7 7 0 0 1 0 10M5 4a11 11 0 0 0 0 16M19 4a11 11 0 0 1 0 16"/></svg>',
  },
  archive: {
    name: "Audio archive", action: "Play episode", icon: infoIcon("plays"),
    show: "tatw", matches: e => replay(e, "archiveAudio"),
  },
};

function mediaHint(key, subject, { action, detail } = {}) {
  const service = services[key];
  return [service.name, action || service.action, subject, detail].filter(Boolean).join(" · ");
}

function episodeLabel(entry) {
  const show = SHOWS[entry.show];
  const number = displayNumber(entry);
  return [show.shortName ?? show.name, number ? "Episode " + number : entry.date].join(" · ");
}

function setupTooltips() {
  const tip = $("#hover-tip");
  const selector = "[data-tip], a[aria-label], button[aria-label]:not(.episode-summary), .track-highlight, .episode-expand";
  let current, timer, keyboard = false;

  function dismiss() {
    clearTimeout(timer);
    current = null;
    if (tip.matches(":popover-open")) tip.hidePopover();
  }

  function hint(control) {
    if (control.matches(".episode-expand, [data-history]")) {
      const expanded = control.closest("button").getAttribute("aria-expanded") === "true";
      const detail = control.matches(".episode-expand") ? "tracklist" : "episode history";
      const id = control.dataset.history;
      return (expanded ? "Hide " : "Show ") + detail + (id ? " · " + SHOWS[id].name : "");
    }
    const text = control.dataset.tip || control.getAttribute("aria-label");
    return text?.replace(/ \(opens in a new tab\)$/, "");
  }

  function reveal(event) {
    if (event.pointerType === "touch" || (event.type === "focusin" && !keyboard)) return;
    const control = event.target.closest(selector);
    if (control === current) return;
    dismiss();
    if (!control || control.matches(":disabled")) return;
    current = control;
    queueHint();
  }

  function queueHint() {
    clearTimeout(timer);
    timer = setTimeout(showHint, 300);
  }

  function showHint() {
    const control = current;
    if (!control.getClientRects().length) return dismiss();
    const text = hint(control);
    if (!text) return dismiss();
    const rect = control.getBoundingClientRect();
    tip.textContent = text;
    tip.showPopover();
    const x = rect.left + (rect.width - tip.offsetWidth) / 2;
    const above = rect.top - tip.offsetHeight - 8;
    const y = above >= 8 ? above : rect.bottom + 8;
    tip.style.left = Math.max(8, Math.min(x, document.documentElement.clientWidth - tip.offsetWidth - 8)) + "px";
    tip.style.top = Math.max(8, Math.min(y, innerHeight - tip.offsetHeight - 8)) + "px";
  }

  function leave(event) {
    if (current?.contains(event.target) && !current.contains(event.relatedTarget)) dismiss();
  }
  document.addEventListener("pointerover", reveal);
  document.addEventListener("pointerout", leave);
  document.addEventListener("focusin", reveal);
  document.addEventListener("focusout", leave);
  document.addEventListener("pointerdown", () => { keyboard = false; dismiss(); });
  document.addEventListener("keydown", event => { keyboard = true; dismiss(); });
  document.addEventListener("click", dismiss);
  document.addEventListener("scroll", () => {
    // Tab can scroll for longer than the hint delay. Wait for the control to settle.
    if (keyboard && current?.contains(document.activeElement) && !tip.matches(":popover-open")) queueHint();
    else dismiss();
  }, true);
  window.addEventListener("blur", dismiss);
  window.addEventListener("resize", dismiss);
}

function setupStreams() {
  const list = $("#service-list");
  const captions = { podbean: "Podcast", live: "Radio", archive: "TATW" };
  function service(key) {
    const { show, icon } = services[key];
    const name = escapeHtml(mediaHint(key, show && TranceShows.showLabel(show)));
    const settings = key === "spotify" ? `
      <button type="button" class="spotify-settings" popovertarget="spotify-options"
        aria-label="Spotify · Choose app or web player">
        <svg viewBox="0 0 12 4" width="12" height="4" fill="currentColor" aria-hidden="true">
          <circle cx="2" cy="2" r="1.1"/><circle cx="6" cy="2" r="1.1"/><circle cx="10" cy="2" r="1.1"/>
        </svg>
      </button>` : "";
    return `<div class="service" data-service="${key}">
      <label class="logo-toggle" data-tip="${name}">
        <input type="checkbox" id="${key}-links" value="${key}" aria-label="${name}" checked>
        <span class="toggle-face">${icon}${captions[key] ?? ""}</span>
      </label>${settings}
    </div>`;
  }
  list.innerHTML = [["youtube", "spotify", "mixcloud", "soundcloud"], ["podbean", "live", "archive"]]
    .map(keys => `<div class="service-group">${keys.map(service).join("")}</div>`).join("");
  const inputs = [...list.querySelectorAll("input")];
  try {
    const saved = JSON.parse(localStorage.getItem("streamOptions"));
    // The former master switch never controlled Spotify.
    for (const input of inputs) {
      input.checked = saved?.[input.value] !== false && (input.value === "spotify" || saved?.enabled !== false);
    }
  } catch { /* Storage is optional. */ }
  function apply() {
    const choices = {};
    for (const { value, checked } of inputs) {
      choices[value] = checked;
      if (value === "spotify") document.body.classList.toggle("show-spotify", checked);
      else document.body.classList.toggle("hide-" + value, !checked);
    }
    try { localStorage.setItem("streamOptions", JSON.stringify(choices)); } catch { /* Session only. */ }
  }
  list.addEventListener("change", apply);
  apply();
}

const mixcloudUrl = /^https:\/\/www\.mixcloud\.com\/(?:aboveandbeyond|ArminvanBuuren|rogershah|rogershahpresentsmagicisland-m)\/(?:[\w-]|%[A-F0-9]{2})+\/$/;
const archiveUrl = /^https:\/\/cdn\.trancearoundtheworld\.co\.uk\/files\/tatw-\d{3}(?:\.\d+)?\.mp3$/;
let recordingMenu = 0;

function disabledLink(classes, label, icon) {
  return '<span class="' + classes + ' passive" role="link" aria-disabled="true" aria-label="' +
    label + ' · Unavailable" data-tip="Recording unavailable">' + icon + '</span>';
}

function audioLink(key, label, url) {
  const attrs = `class="audio-link ${key}" aria-label="${escapeHtml(label)}"`;
  const icon = services[key].icon;
  if (!url || !/^https:\/\//.test(url)) return "";
  if (unavailableTargets.has(url)) return disabledLink("audio-link " + key, escapeHtml(label), icon);
  return `<a ${attrs} href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${icon}</a>`;
}

function recordings(entry, key, links, pattern) {
  const sets = (links ?? []).map(({ part, target }) => [part, target]).filter(([, url]) => pattern.test(url));
  if (!sets.length) return "";
  const subject = episodeLabel(entry);
  if (sets.length === 1) {
    const [part, url] = sets[0];
    const detail = part === "Full episode" ? "" : part;
    return audioLink(key, mediaHint(key, subject, { detail }), url);
  }
  const label = escapeHtml(mediaHint(key, subject, { action: "Choose a recording" }));
  const id = "recordings-" + ++recordingMenu;
  return `<button class="audio-link ${key}" type="button" popovertarget="${id}"
    aria-label="${label}">${services[key].icon}</button>
    <div class="recording-menu" popover id="${id}" role="group" aria-label="${label}">
      ${sets.map(([part, url]) => unavailableTargets.has(url) ? disabledLink("part", escapeHtml(part), escapeHtml(part)) : `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer"
        aria-label="${escapeHtml(mediaHint(key, subject, { detail: part }))}">${escapeHtml(part)} ↗</a>`).join("")}
    </div>`;
}

function replayLinks(entry, subtitle) {
  const subject = episodeLabel(entry);
  const links = entry.replays;
  const video = replay(entry);
  const audio = replay(entry, "podcast") ?? replay(entry, "podcastPage");
  const cloud = replay(entry, "soundcloud");
  const duration = videoDisplay.get(video?.target)?.durationSeconds;
  return youtubeLink(video && { ...video, durationSeconds: duration ?? video.durationSeconds }, subject, false, subtitle)
    + audioLink("podbean", mediaHint("podbean", subject), audio?.target)
    + audioLink("soundcloud", mediaHint("soundcloud", subject), cloud?.target)
    + recordings(entry, "mixcloud", links.filter(r => r.provider === "mixcloud"), mixcloudUrl)
    + recordings(entry, "archive", links.filter(r => r.provider === "archiveAudio"), archiveUrl);
}

function upcomingLinks(show, next) {
  if (next.podcast) return "";
  const player = stream(next, "gdjb");
  if (player && player === SHOWS[show.id].sources.player)
    return audioLink("live", mediaHint("live", TranceShows.showLabel(show.id)), player);
  return youtubeLink({ target: stream(next), title: next.title }, show.name, true);
}

function citations(episode) {
  return [...new Set([...episode.tracklistSource, ...episode.resolutions.flatMap(r => r.sources),
    ...episode.tracklist.flatMap(t => t.resolutions.flatMap(r => r.sources))])];
}

function renderTracklist(episode, badges) {
  const sources = citations(episode).filter(url => /^https:\/\/[a-z0-9.-]+\//i.test(url)).map(url => {
    const host = escapeHtml(new URL(url).hostname.replace(/^www\./, ""));
    return '<a href="' + escapeHtml(url) + '" target="_blank" rel="noopener noreferrer">' + host + '</a>';
  });
  const note = sources.length ? '<p class="track-sources">Sources · ' + sources.join(" · ") +
    '. Coverage may be partial.</p>' : "";
  return note + episode.tracklist
    .map(
      (track, index) => `
        <article class="track-row">
          <span class="track-number">${String(index + 1).padStart(2, "0")}</span>
          <div>
            <span class="track-title">${escapeHtml(track.title)}${trackActions(track.artist, track.title)}
              ${trackBadges(track, badges.get(track))}</span>
            <span class="track-artist">${escapeHtml(track.artist)}</span>
          </div>
          ${trackTimestamp(episode, track)}
        </article>
      `,
    )
    .join("");
}

function pendingEpisodes(shows) {
  return shows.shows.flatMap(show => TranceSchedule.calendar(show, Date.now(), visitorZone).pending);
}

function episodeSubtitle(entry) {
  const title = entry.title;
  if (!title || title === TranceShows.defaultTitle(entry)) return "";
  if (!entry.number) return title;
  const prefix = entry.show.toUpperCase() + " " + entry.number + " · ";
  if (title.startsWith(prefix)) return title.slice(prefix.length).replace(/^[:|\s]+/, "");
  return title
    .replace(/^(?:A State of Trance (?:Episode )?|ASOT\s*#?)\d+\s*[:–—-]?\s*/i, "")
    .replace(/\s*[[(]\s*(?:#ASOT\d+|@a\s*state\s*of\s*trance)\s*[)\]]/gi, "")
    .replace(/^(?:Armin van Buuren|(.+?)\s+[-–—]\s+Armin van Buuren)$/i, "$1")
    .replace(/^[-–—]\s*/, "")
    .replace(/^(?:Above & Beyond: )?Group Therapy #?\d+\s*/i, "")
    .replace(/^with Above & Beyond, /i, "With ")
    .replace(/^with Above & Beyond and /i, "With ")
    .replace(/^with Above & Beyond - /i, "")
    .replace(/^live at /i, "Live at ")
    .replace(/\s*\(Official[^)]*\) #ABGT\d+$/i, "")
    .trim();
}

function episodeButton(entry, showId, id, multipart) {
  const display = videoDisplay.get(replay(entry)?.target);
  if (display?.title && !protectedTitle(entry) && (!entry.title || entry.title === TranceShows.defaultTitle(entry)))
    entry = { ...entry, title: display.title };
  const number = multipart?.number ?? displayNumber(entry);
  let subtitle = episodeSubtitle(entry);
  if (!entry.number && number) subtitle = subtitle.replace(/^[A-Z]+ \d+\.\d+ · /, "");
  if (multipart) {
    const full = episodeSubtitle({ ...entry, number });
    const detail = full.replace(/^\(?(?:part|pt\.?)\s*\d+\)?[\s·–—-]*/i, "")
      .replace(/\s*[–—-]\s*Armin van Buuren$/i, "").trim();
    subtitle = [`Part ${multipart.part}`, detail].filter(Boolean).join(" · ");
  }
  const name = SHOWS[showId].dateBased ? showId.toUpperCase() : number ? `${showId.toUpperCase()} ${number}` :
    entry.special || subtitle ? "Special" : showId.toUpperCase();
  const duration = TranceShows.unusualDuration(entry);
  const status = entry.status === "CANCELLED" ? "Cancelled" :
    entry.status === "UNCONFIRMED" ? "Unconfirmed" : entry.pending ? "Tracklist pending" : `${entry.tracklist.length} tracks`;
  const content = `
    <strong>${escapeHtml(name)}</strong>
    ${subtitle ? `<small data-tip="${escapeHtml(entry.title ?? subtitle)}">${escapeHtml(subtitle)}</small>` : ""}
    <time datetime="${entry.date}">${formatDate(entry.date, showId)}</time>
    <span>${status}${duration ? "<br>" + duration : ""}</span>`;
  const fallback = SHOWS[showId].name + " " + (number ?? entry.title ?? name) + (multipart ? " · " + subtitle : "");
  const summary = entry.pending
    ? `<div class="episode-summary pending">${content}</div>`
    : `<button type="button" class="episode-summary" aria-expanded="false"
        aria-label="${escapeHtml(entry.title ?? fallback)}, ${formatDate(entry.date, showId)}, ${status}${duration ? ", " + duration : ""}"
        aria-controls="${id}">${content}<i class="episode-expand" aria-hidden="true"></i></button>`;
  return `<div class="episode-cell" data-show="${showId}">${summary}<div class="media-links">${replayLinks(entry, subtitle)}</div></div>`;
}

// First appearances depend on the snapshot, so rotating the same archive
// can reuse them. A data refresh supplies a new array.
const badgesByArchive = new WeakMap();

function noEpisodesMessage() {
  return `No episodes stored for ${state.year}.`;
}

function renderTracklists(shows, episodes) {
  const { top, counts, lines } = TranceShows.calendar(state.year, [...episodes, ...pendingEpisodes(shows)], state.pair.ids);
  const parts = TranceShows.multipartLabels(episodes);
  const layout = top.length === 1 ? " single-show" : "";
  function heading(id) {
    const count = counts[id];
    return `<div class="show-column-heading" data-show="${id}">
      ${showLogos(id)}
      <h3>${showHeading(id)}</h3>
      <span class="show-count">${count} ${count === 1 ? "episode" : "episodes"}</span>
    </div>`;
  }

  const entries = new Map();
  const rows = lines.map(({ entries: cells }) => {
    const panels = [];
    const buttons = cells.map((entry, index) => {
      if (!entry) return '<div class="episode-gap" aria-hidden="true">—</div>';
      const showId = entry.show;
      const id = `tracks-${entry.id}`;
      if (!entry.pending) {
        entries.set(id, entry);
        panels.push(`<div id="${id}" class="episode-tracklist" data-show="${showId}"
          style="--column: ${index + 1}" hidden></div>`);
      }
      return episodeButton(entry, showId, id, parts.get(entry));
    });
    return `<div class="episode-week${layout}">${buttons.join("")}${panels.join("")}</div>`;
  });
  const grid = $("#tracklist-content");
  // A fresh snapshot may insert a new week. Keep the same episodes open
  // and rebuild their badges against the updated archive.
  const expanded = [...grid.querySelectorAll(".episode-tracklist:not([hidden])")].map(list => list.id);
  grid.style.setProperty("--columns", top.length);
  const headings = $("#tracklist-headings");
  headings.style.setProperty("--columns", top.length);
  headings.innerHTML = top.map(heading).join("");
  grid.innerHTML = rows.join("") || `<p class="empty-show">${noEpisodesMessage()}</p>`;
  function populate(panel) {
    const episode = entries.get(panel.id);
    if (!badgesByArchive.has(episodes)) badgesByArchive.set(episodes, TranceStats.firstPlays(episodes));
    panel.innerHTML = renderTracklist(episode, badgesByArchive.get(episodes));
    trackInfo.decorate(panel, episode);
  }
  for (const id of expanded) {
    if (!entries.has(id)) continue;
    const panel = document.getElementById(id);
    populate(panel);
    panel.hidden = false;
    grid.querySelector(`[aria-controls="${id}"]`).setAttribute("aria-expanded", "true");
  }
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
    if (!panel.hasChildNodes()) populate(panel);
    panel.hidden = !panel.hidden;
    button.setAttribute("aria-expanded", String(!panel.hidden));
  };
}

const playCodes = { resonation: "RR", prismatic: "PR", perfecto: "PP", sunsets: "S:S" };
function playButton(track, show = "") {
  const count = show ? track.perShow[show] : track.plays;
  const code = playCodes[show] ?? show.toUpperCase();
  const text = show ? `<span>${code}</span> <b>${count}</b>` : count;
  const label = `${count} ${show ? SHOWS[show].name + " " : ""}plays of ${TranceStats.displayTitle(track)} by ${track.artist}`;
  return `<button type="button" data-show="${show}" data-history="${show}" aria-expanded="false"
    aria-label="${escapeHtml(label)}">${text}</button>`;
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
    <li data-show="${escapeHtml(episode.show)}">
      <strong>${episode.show.toUpperCase()} ${displayNumber(episode) ?? (SHOWS[episode.show].dateBased ? "" : "Special")}</strong>
      <time datetime="${episode.date}">${formatDate(episode.date, episode.show)}</time>
      <span>#${position} · ${escapeHtml(track.title)}${trackActions(track.artist, track.title)} ${trackTimestamp(episode, track)}</span>
    </li>`).join("");
  row.insertAdjacentHTML("afterend", `<tr class="play-history"><td colspan="3">
    <ol aria-label="Episode history">${list}</ol></td></tr>`);
  button.setAttribute("aria-expanded", "true");
}

function tableTrack(track) {
  const title = TranceStats.displayTitle(track);
  const suffix = title.trim().slice(track.title.length).trim();
  const credit = suffix
    ? `${escapeHtml(track.title)} <span class="table-version">${escapeHtml(suffix)}</span>`
    : escapeHtml(title);
  const grouped = track.variants?.length > 1;
  return `<span class="table-track">${credit}${trackActions(track.artist, title, grouped)}</span>`;
}

function remixFrame(artist, variant) {
  // The heading already names the song. Keep the complete credit on both actions.
  const title = variant.title.trim();
  const suffix = title.slice(TranceStats.baseTitle(title).length).trim();
  const name = suffix.replace(/^\(([^()]+)\)$|^\[([^\[\]]+)\]$/, "$1$2") || title;
  return `<span>
    <span class="remix-name" data-tip="${escapeHtml(title)}">${escapeHtml(name)}</span>
    <span class="remix-tools">${trackActions(artist, variant.title)}<b>${variant.plays}</b></span>
  </span>`;
}

let moreRankings;
function renderStats(annualTracks, episodes) {
  moreRankings?.disconnect();
  moreRankings = null;
  const body = $("#stats-body");
  const enabled = selectedShows();
  const active = Object.keys(enabled).filter(id => enabled[id]);
  const scope = active.length > 3 ? active.length + " shows" : active.join(" + ").toUpperCase();
  $("#ranking-scope").textContent = state.year + " · " + scope;
  body.classList.toggle("merged", state.mergeRemixes);
  body.dataset.show = active.length === 1 ? active[0] : "";
  const filtered = TranceStats.applyFilters(annualTracks, {
    selectedShows: enabled,
    hideIds: state.hideIds,
    mergeRemixes: state.mergeRemixes,
  });
  // Limit the effective choice without losing it when visiting a smaller archive.
  const range = TranceStats.playRange(filtered, state.minPlays);
  const select = $("#min-plays");
  if (select.options.length !== range.maximum) {
    select.replaceChildren(...Array.from({ length: range.maximum }, (_, i) =>
      new Option(i === 9 ? "10+" : String(i + 1), String(i + 1))));
  }
  select.disabled = range.maximum === 1;
  select.value = String(range.minimum);
  let tracks = TranceStats.ranked(range.tracks);

  const query = TranceStats.normalize(state.query);
  if (query) {
    tracks = tracks.filter((track) => {
      const variantTitles = track.variants?.map((variant) => variant.title) ?? [];
      return TranceStats.normalize([track.artist, track.title, ...variantTitles].join(" "))
        .includes(query);
    });
  }

  if (!tracks.length) {
    body.onclick = null;
    body.innerHTML = `
      <tr class="empty-row">
        <td colspan="3">
          ${!episodes.some(e => enabled[e.show] && e.date.startsWith(state.year))
            ? noEpisodesMessage()
            : "No tracks match the current filters."}
        </td>
      </tr>
    `;
    return;
  }

  body.onclick = event => {
    const button = event.target.closest("button[data-history]");
    if (button) toggleHistory(button, tracks[button.closest("tr").dataset.index], episodes);
  };
  function renderRow(track, index) {
    return `
    <tr data-index="${index}">
      <td><span class="track-number">${String(track.rank).padStart(2, "0")}</span></td>
      <td>
        ${tableTrack(track)}
        <span class="table-artist">${escapeHtml(track.artist)}${track.occurrence
          ? ` · <b data-show="${track.occurrence.show}">${track.occurrence.show.toUpperCase()}</b> ${track.occurrence.number ?? (SHOWS[track.occurrence.show].dateBased ? track.occurrence.date : "Special")} · #${track.occurrence.position}`
          : ""}</span>
        ${
          state.mergeRemixes && track.variants?.length > 1
            ? `<span class="merged-remixes">${track.variants
                .map(variant => remixFrame(track.artist, variant))
                .join("")}</span>`
            : ""
        }
      </td>
      <td>
        <span class="plays-cell"><span class="table-plays">${playButton(track)}</span>
        ${
          active.length > 1
            ? `<span class="play-breakdown">${track.shows
                .map(id => playButton(track, id)).join("")}</span>`
            : ""
        }</span>
      </td>
    </tr>`;
  }

  // Rank and search the entire year, but build long tables as they are read.
  body.replaceChildren();
  const batchSize = 200;
  let start = 0;
  function appendRows() {
    const batch = document.createElement("tbody");
    batch.innerHTML = tracks.slice(start, start + batchSize)
      .map((track, i) => renderRow(track, start + i)).join("");
    trackInfo.decorate(batch);
    start += batch.childElementCount;
    body.append(...batch.children);
    if (start < tracks.length) moreRankings.observe(body.lastElementChild);
  }
  if (tracks.length > batchSize) {
    moreRankings = new IntersectionObserver(([entry], observer) => {
      if (observer !== moreRankings || !entry.isIntersecting) return;
      observer.disconnect();
      appendRows();
    }, { rootMargin: "1000px" });
  }
  appendRows();
}

// Use the same publisher roles as collection. Only list replay services
// and supplementary archives actually represented in the enabled files.
function footerSources(archive) {
  const groups = [$("#broadcast-sources"), $("#replay-sources"), $("#tracklist-sources")];
  for (const group of groups) group.replaceChildren();
  const names = {asot:"ASOT", abgt:"ABGT", tatw:"TATW", gdjb:"GDJB", fsoe:"FSOE",
    mi:"Magic Island", vonyc:"VONYC", resonation:"Resonation", ptr:"PTR"};
  const feeds = {gdjb:"Podbean", resonation:"RadioPush", prismatic:"Acast", ptr:"Podbean",
    perfecto:"Libsyn", sunsets:"Apple Podcasts"};
  const archives = new Map();
  function row(group, show, links) {
    const items = links.filter(Boolean);
    if (!items.length) return;
    const line = document.createElement("div");
    line.className = "source-row";
    const name = show ? names[show.id] ?? show.shortName ?? show.name : "";
    if (show) {
      line.dataset.show = show.id;
      line.append(name + " · ");
    }
    for (const [i, [label, url]] of items.entries()) {
      if (i) line.append(" / ");
      const a = document.createElement("a");
      a.textContent = label;
      a.href = url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      if (name) a.setAttribute("aria-label", name + " · " + label);
      line.append(a);
    }
    group.append(line);
  }
  const byShow = new Map();
  for (const entry of archive) {
    if (!byShow.has(entry.show)) byShow.set(entry.show, []);
    byShow.get(entry.show).push(entry);
  }
  for (const show of Object.values(SHOWS)) {
    const { id, sources: s } = show;
    if (!state.shows[id]) continue;
    const entries = byShow.get(id) ?? [];
    const recordings = entries.flatMap(e => e.replays);
    const has = provider => recordings.some(r => r.provider === provider);
    const citations = new Set(entries.flatMap(e => e.tracklistSource).map(u => new URL(u).hostname));
    const channel = s.channel && "https://www.youtube.com/channel/" + s.channel;
    const video = channel && ["YouTube", channel];
    const feed = s.page && [feeds[id] ?? "Podcast", s.page];
    row(groups[0], show, [s.details === "youtube" && ["YouTube", channel + "/streams"],
      s.details === "gdjb" && ["Live player", s.player], s.details === "rss" && feed]);
    const accounts = new Set(recordings.filter(r => r.provider === "mixcloud").map(r => new URL(r.target).pathname.split("/")[1]));
    row(groups[1], show, [has("youtube") && video, (has("podcast") || has("podcastPage")) && feed,
      has("soundcloud") && ["SoundCloud","https://soundcloud.com/alyandfila"],
      has("archiveAudio") && ["Audio archive","https://cdn.trancearoundtheworld.co.uk/podcasts/tatw/feed.xml"],
      ...Array.from(accounts, account => [accounts.size === 1 ? "Mixcloud" :
        account === "rogershah" ? "Mixcloud (Roger Shah)" : "Mixcloud (show)", "https://www.mixcloud.com/" + account + "/"])]);
    for (const [host, service] of [["cuenation.com","CueNation"], ["www.mixesdb.com","MixesDB"]]) {
      if (citations.has(host)) archives.set(service, "https://" + host + "/");
    }
    row(groups[2], show, [s.primary === "article" && ["Episodes", s.index],
      s.primary === "rss" && feed,
      (s.primary === "youtube" || entries.some(e => e.tracklist.some(t => t.ytStartSeconds != null))) && video,
      citations.has("miroppb.com") && ["MiroPPB", "https://miroppb.com/ASOT/"],
      citations.has("www.freezenet.ca") && ["Freezenet", "https://www.freezenet.ca/wiki/index.php?title=" +
        (id === "tatw" ? "Trance_Around_The_World" : "Future_Sound_of_Egypt")],
      citations.has("watchthedj.com") && ["Watch the DJ", "https://watchthedj.com/"],
      citations.has("tranceattack.net") && ["Trance Attack", "https://tranceattack.net/"]]);
  }
  row(groups[2], null, [...archives]);
}

function showLinks(archive) {
  footerSources(archive);
  for (const link of document.querySelectorAll(".footer-links a[data-show]")) {
    link.hidden = !link.dataset.show.split(" ").some(id => state.shows[id]);
  }
  for (const group of document.querySelectorAll(".footer-links nav")) {
    group.hidden = !group.querySelector("a:not([hidden])");
  }
  for (const service of document.querySelectorAll("[data-service]")) {
    const key = service.dataset.service;
    const { matches, show } = services[key];
    if (show) service.dataset.show = show;
    const input = service.querySelector("input");
    const ids = new Set();
    if (matches) {
      for (const episode of archive) if (matches(episode)) ids.add(episode.show);
    }
    input.disabled = !!matches && !ids.size;
    const names = show ? [show] : [...ids];
    const subject = names.length === 1 ? TranceShows.showLabel(names[0]) :
      names.map(id => SHOWS[id].shortName ?? SHOWS[id].name).join(", ");
    const detail = input.disabled ? "Unavailable for selected shows" : "";
    const tip = mediaHint(key, subject, { detail });
    input.setAttribute("aria-label", "Show links for " + tip);
    service.querySelector("label").dataset.tip = tip;
  }
}

async function boot() {
  let manifest, shows, episodes, annualTracks;
  const palette = document.createElement("style");
  document.head.append(palette);
  const loadArchive = TranceShows.archiveLoader((file, version) =>
    fetchJson("./data/" + file + "?v=" + encodeURIComponent(version), AbortSignal.timeout(30000)));
  let loading = false;
  let requested = state.shows;
  let pendingKey, eventKey;
  const pendingSignature = () => JSON.stringify(pendingEpisodes(shows));
  const eventSignature = () => JSON.stringify(shows.shows.map(show => upcomingEpisode(show)));

  function renderYear() {
    annualTracks = TranceStats.annual(episodes, state.year);
    trackInfo.update(episodes, annualTracks);
    renderShows(shows);
    renderTracklists(shows, episodes);
    renderStats(annualTracks, episodes);
    timeline.select(state.year, state.shows);
  }

  function applyArchive(latest, archive, enabled) {
    if (latest !== manifest) {
      timeline.load(latest.shows, calendarYear);
      for (const { id, color } of latest.shows) SHOWS[id].color = color;
      palette.textContent = latest.shows.map(({ id, color }) =>
        `[data-show="${id}"] { --accent: ${color}; }`).join("\n");
    }
    const schedule = latest.shows.filter(show => enabled[show.id]);
    manifest = latest;
    shows = { ...latest, shows: TranceSchedule.calendarShows(schedule, archive) };
    episodes = archive.filter(listed);
    state.shows = enabled;
    if (!TranceTimeline.selectable(state.year, enabled)) {
      state.year = TranceShows.openingYear(calendarYear, enabled);
    }
    pendingKey = pendingSignature();
    eventKey = eventSignature();
    showLinks(archive);
    renderYear();
  }

  async function changeShow({ target }) {
    // A slower download must never replace a newer choice.
    const next = { ...requested, [target.value]: target.checked };
    if (!Object.values(next).some(Boolean)) {
      target.checked = true;
      return;
    }
    requested = next;
    const status = $("#empty-selection");
    status.hidden = false;
    status.textContent = "Loading selected shows…";
    let archive;
    try {
      archive = await loadArchive(manifest, next);
    } catch {
      if (requested !== next) return;
      requested = state.shows;
      timeline.select(state.year, state.shows);
      status.textContent = "Could not load that selection. Your previous shows are still on. Try again shortly.";
      return;
    }
    if (requested !== next) return;
    state.offset = null;
    applyArchive(manifest, archive, next);
    savePreferences();
  }

  function tick(force = false) {
    if (document.hidden) return;
    if (Date.now() >= nextExpiry) {
      for (const [id, row] of videoDisplay) if (row.expires <= Date.now()) videoDisplay.delete(id);
      nextExpiry = Math.min(...Array.from(videoDisplay.values(), r => r.expires));
      renderTracklists(shows, episodes);
      force = true;
    }
    // Only replace cards on a state transition. Clock ticks preserve focus,
    // open tracklists and media links, even when the network is offline.
    const key = eventSignature();
    if (force || key !== eventKey) {
      eventKey = key;
      const prior = state.pair.ids.join();
      renderShows(shows);
      const pending = pendingSignature();
      if (pendingKey !== pending || prior !== state.pair.ids.join()) {
        pendingKey = pending;
        renderTracklists(shows, episodes);
      }
    }
    for (const clock of document.querySelectorAll("[data-start]")) {
      const value = TranceSchedule.countdown(Number(clock.dataset.start) - Date.now());
      if (clock.textContent !== value) clock.textContent = value;
    }
  }
  let calendarYear = state.year;

  const timeline = TranceTimeline.create(year => {
    if (year === state.year || !TranceTimeline.selectable(year, state.shows)) return;
    state.offset = null;
    state.year = year;
    renderYear();
  });

  // Follow local New Year even without a new data release. Keep manual
  // selections intact during ordinary refreshes throughout the year.
  function checkCalendarYear() {
    const year = String(new Date().getFullYear());
    if (calendarYear === year) return;
    calendarYear = year;
    if (TranceTimeline.selectable(year, state.shows)) {
      state.offset = null;
      state.year = year;
    }
    timeline.load(manifest.shows, calendarYear);
    renderYear();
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
    if (loading || requested !== state.shows || document.hidden && shows) return;
    loading = true;
    const selection = state.shows;
    try {
      const latest = manifest ? await fetchJson("./data/shows.json?t=" + Date.now()) : roster;
      if (latest.shows.length !== Object.keys(SHOWS).length ||
          new Set(latest.shows.map(s => s.id)).size !== latest.shows.length ||
          !latest.shows.every(show => Object.hasOwn(SHOWS, show.id) && TranceShows.validColor(show.color) &&
            (!latest.episodeDigests || Array.isArray(show.years) && show.years.every(y => /^\d{4}$/.test(y))) &&
            (SHOWS[show.id].finale ? show.category === "archive" : show.schedule && !show.occurrences))) {
        throw new Error("A newer show calendar is available. Reload the tracker.");
      }
      if (selection !== requested) return;
      const changed = !manifest || latest.updatedAt !== manifest.updatedAt ||
        JSON.stringify(latest.episodeDigests) !== JSON.stringify(manifest.episodeDigests);
      // In an unstaged checkout the small year index has not been built yet.
      if (!changed) latest.shows = manifest.shows;
      else if (!latest.episodeDigests) {
        const all = await loadArchive(latest);
        for (const show of latest.shows) {
          show.years = TranceShows.recordedYears(all.filter(e => e.show === show.id));
        }
      }
      const archive = changed && await loadArchive(latest, selection);
      if (selection !== requested) return;
      const refreshed = await syncVideoDisplay(latest.videoDigest);
      if (selection !== requested) return;
      const linksChanged = JSON.stringify(latest.unavailableTargets) !== JSON.stringify(manifest?.unavailableTargets);
      unavailableTargets = new Set(latest.unavailableTargets);
      if (changed) {
        applyArchive(latest, archive, selection);
      } else {
        const checked = latest.checkedAt !== manifest.checkedAt;
        manifest = latest;
        shows.checkedAt = latest.checkedAt;
        tick(checked || refreshed);
        if (refreshed || linksChanged) renderTracklists(shows, episodes);
        if (linksChanged) renderStats(annualTracks, episodes);
      }
    } finally {
      loading = false;
    }
  }

  try {
    setupTooltips();
    setupStreams();
    setupSpotify();
    trackInfo = setupTrackInfo();
    $("#hide-ids").checked = state.hideIds;
    $("#merge-remixes").checked = state.mergeRemixes;
    new ResizeObserver(() => {
      const width = $(".filter-switches").getBoundingClientRect().width;
      if (width) $(".stats-toolbar").style.setProperty("--filter-width", width + "px");
    }).observe($(".filter-switches"));
    for (;;) {
      try { await sync(); break; }
      catch {
        $("#last-check").textContent = "Calendar unavailable · retrying";
        await new Promise(resolve => setTimeout(resolve, 30000));
      }
    }
    checkCalendarYear();
    scheduleMidnight();
    const refresh = () => {
      if (document.hidden) return;
      checkCalendarYear();
      tick();
      sync().catch(error => console.warn("Keeping saved calendar", error));
    };
    setInterval(tick, 1000);
    setInterval(refresh, 60000);
    document.addEventListener("visibilitychange", refresh);

    $("#timeline-labels").addEventListener("change", changeShow);
    $("#track-search").addEventListener("input", event => {
      state.query = event.target.value;
      renderStats(annualTracks, episodes);
    });
    for (const [selector, key] of [["#hide-ids", "hideIds"], ["#merge-remixes", "mergeRemixes"], ["#min-plays", "minPlays"]]) {
      $(selector).addEventListener("change", ({ target }) => {
        state[key] = key === "minPlays" ? Number(target.value) : target.checked;
        savePreferences();
        renderStats(annualTracks, episodes);
      });
    }

    function slide(delta) {
      if (delta < 0 ? !state.pair.previous : !state.pair.next) return;
      state.offset = state.pair.start + delta;
      turnShows(delta, () => {
        renderShows(shows);
        renderTracklists(shows, episodes);
      });
    }
    for (const [button, delta] of [[$("#pair-prev"), -1], [$("#pair-next"), 1]]) {
      // A turn replaces the preview under a stationary pointer. Only a
      // fresh pointer entry should straighten the new preview.
      const resetTilt = () => button.classList.remove("pointer-over");
      button.onpointerenter = event => {
        if (!button.disabled && event.pointerType === "mouse") button.classList.add("pointer-over");
      };
      button.onpointerleave = button.onpointercancel = resetTilt;
      window.addEventListener("blur", resetTilt);
      button.onclick = () => slide(delta);
    }
  } catch (error) {
    document.querySelector("main").innerHTML =
      `<section class="calendar-panel"><h1>Calendar unavailable</h1><p>${escapeHtml(error.message)}</p></section>`;
  }
}

boot();
