"use strict";
const repo = "lgprgr/trance-broadcast-tracker";
const actions = "https://github.com/" + repo + "/actions/runs/";
const api = "https://api.github.com/repos/" + repo + "/actions/";
const $ = id => document.getElementById(id);
const node = (tag, text, style) => {
  const el = document.createElement(tag);
  if (text != null) el.append(text instanceof Node ? text : String(text));
  if (style) el.className = style;
  return el;
};
const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
$("zone").options[0].textContent = localZone.replaceAll("_", " ");
function formatted(value) {
  return new Date(value).toLocaleString(undefined, {
    timeZone: $("zone").value === "UTC" ? "UTC" : localZone,
    year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
    timeZoneName: "short",
  });
}
function time(value) {
  if (!value) return node("span", "Unknown");
  const stamp = node("time", formatted(value));
  stamp.dateTime = value;
  stamp.title = new Date(value).toUTCString();
  return stamp;
}
$("zone").onchange = () => {
  for (const stamp of document.querySelectorAll("time")) stamp.textContent = formatted(stamp.dateTime);
};
const duration = ms => (ms / 1000).toFixed(1) + "s";
const get = async url => {
  const result = await fetch(url, { cache: "no-store", credentials: "omit", signal: AbortSignal.timeout(12000) });
  if (!result.ok) throw Error();
  return result.json();
};
function link(id) {
  const element = node("a", "GitHub run " + id);
  if (/^\d+$/.test(id)) element.href = actions + id;
  return element;
}
function download(data) {
  const exportButton = node("button", "Download diagnostics");
  exportButton.onclick = () => {
    const anchor = node("a");
    const file = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    anchor.href = URL.createObjectURL(file);
    anchor.download = "tracker-diagnostics.json";
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(anchor.href), 1000);
  };
  return exportButton;
}

function metric(label, value, note, style) {
  const row = node("div");
  row.append(node("dt", label), node("dd", value, style), node("small", note));
  $("summary").append(row);
}
function date(value) {
  if (!value) return "—";
  return value.includes("T") ? time(value) : new Date(value).toLocaleDateString(undefined,
    { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}
function sourceLink(url, label) {
  const a = node("a", label);
  if (url?.startsWith("https://")) a.href = url;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  return a;
}
const showName = id => TranceShows.shows[id]?.name ?? "Update workflow";
const providers = { article: "Official site", rss: "Podcast notes", youtube: "YouTube" };
function showRow(s, data, run) {
  const tr = node("tr");
  function cell(value, label, style) {
    const td = node("td", value, style);
    if (label) td.dataset.label = label;
    tr.append(td);
    return td;
  }
  const issues = data.issues.filter(i => i.show === s.id && i.level !== "verified");
  const schedule = run.checks?.find(c => c.show === s.id && c.operation === "schedule");
  cell(showName(s.id)).append(node("small", s.category === "podcast" ? "Podcast" : "Broadcast"));
  const next = cell(date(s.next), "Next episode");
  if (s.next) next.append(node("small", s.status === "CONFIRMED" ? "Confirmed" : "Expected"));
  const saved = cell(s.latest ? date(s.latest) : "None yet", "Latest list");
  if (s.waiting) saved.append(node("small", s.waiting + " pending"));
  cell(sourceLink(s.officialLink, providers[s.primaryType]), "Tracklist source");
  const incomplete = run.checks?.some(c => c.show === s.id && (c.outcome === "rejected" || c.reason === "provider-paused"));
  const status = issues.length ? issues.length + (issues.length === 1 ? " issue" : " issues") :
    !schedule ? "Awaiting check" : incomplete ? "Partly checked" : s.waiting ? "Waiting for list" : "OK";
  const result = cell(status, "Status", issues.length || incomplete ? "warning" : status === "OK" ? "healthy" : "");
  if (schedule?.missed) result.append(node("small", schedule.missed + " of " + schedule.sample + " off schedule"));
  $("shows").append(tr);
}

function explain(i) {
  const source = i.operation.startsWith("youtube") ? "YouTube" : i.operation.startsWith("rss") ? "Podcast feed" :
    i.operation === "gdjb-player" ? "GDJB player" : "Official episode page";
  const reasons = {
    "api-key": "The updater cannot access the YouTube API key. Check the Actions secret.",
    "rate-limit": "The provider limited requests. Check the next run before changing anything.",
    conflict: "The published details disagree with the episode number or recording. Check the number in the notes and the length of the replay.",
    unconfirmed: "The show notes do not confirm the episode number. Check whether the publisher has added it.",
    fragment: "The tracklist appears incomplete. Check for a cut-off description or missing section.",
    duplicate: "The list repeats a section or has timestamps out of order. Check the original sequence.",
    numbering: "Track numbers skip or repeat. Check where the publisher starts a new section.",
    media: "The audio file could not be verified. Check the official episode and try its play button.",
    identity: "The channel or episode identifier differs from the saved one. Confirm the publisher and date.",
    publisher: "The feed does not match the expected show and host. Verify the feed address.",
    "xml-timeout": "The feed reader timed out twice. Check the next run and the feed size.",
  };
  const retry = "Open the source and check whether it loads. If it looks correct and the warning repeats, check the reader against the publisher’s current format.";
  switch (i.code) {
    case "range": {
      const list = i.operation === "tracks";
      const what = list ? "Official list" : i.operation === "youtube" ? "YouTube recording" : "Podcast audio";
      const low = ["short", "few"].includes(i.reason);
      const observed = list ? i.tracks : i.observed;
      const unit = list ? " tracks" : " min";
      const headline = what + (observed ? " · " + observed + unit : low ? " is shorter than usual" : " is longer than usual");
      const action = list ? "Check for a missing section or a special edition." : "Check the episode number, beginning and ending of the recording.";
      const state = i.level === "verified" ? "This exception is accepted. Checks continue." :
        "Verify only if you accept this exception. All other checks continue.";
      return [headline, "Usually " + i.minimum + "–" + i.maximum + unit + ". " + action + " " + state];
    }
    case "source":
      if (i.notesNumber) return ["The playlist says #" + i.notesNumber,
        "The episode title and the playlist give different numbers. Check the publisher’s notes before accepting the list."];
      return [source + " check failed" + (i.status >= 400 ? " (HTTP " + i.status + ")" : ""), reasons[i.reason] ?? retry];
    case "ambiguous": return ["Unclear episode match", "Multiple entries may fit, or a date or number conflicts. Compare the publisher’s title and date with the calendar before assigning a special."];
    case "shift": return ["The weekly schedule may have changed", i.missed + " of the last " + i.sample +
      " regular episodes were off schedule. Check the publisher’s weekly schedule before changing the fixed rule."];
    case "unconfirmed": return ["Official details still missing", "A day has passed without confirmation. Check for a delay, a skipped week or a changed feed. Collection continues for up to 15 days."];
    case "missing-evidence": return ["No release confirmed in 15 days", "Check whether the show aired. An unconfirmed calendar slot is hidden until someone checks the archive."];
    case "missing-list": return ["No official list after 15 days", "Automatic collection has ended for this episode. Check the publisher’s notes during the next backfill."];
    case "protected": {
      if (i.reason === "fragment") return ["The new list looks incomplete",
        "The publisher supplied fewer tracks or timestamps. The previous list was kept."];
      return ["Protected " + (i.fields?.join(", ") || i.operation) + " kept", i.positions ?
        "Reviewed values differ from the official list at positions " + i.positions.join(", ") + ". Other entries can still update. Check the credits and times against the source." :
        "The source differs from a protected value or the track order is uncertain. Compare the saved entry with the publisher before editing."];
    }
    case "rule": return ["Weekly rule changed", "Check the first slot and the saved schedule before restarting collection for this show."];
    case "video-refresh": {
      const problem = {
        unconfirmed: "The API returned a video, but its visibility, length, title or publication date failed a check.",
        missing: "YouTube did not return this recording.",
        unavailable: "The video could not be played.",
        identity: "The channel or video ID has changed.",
        visibility: "YouTube did not mark the recording as public.",
        title: "The title was missing or could not be safely displayed.",
        length: "The recording had no usable runtime.",
        publication: "YouTube did not supply a valid publication date.",
        timestamp: "A saved track starts beyond the end of this video.",
        conflict: "The title suggests an excerpt or a different episode number.",
      };
      return ["Recording could not be verified", (problem[i.reason] ?? "The response was incomplete.") +
        " Check the recording and episode. Saved episode details and credits are kept while the updater retries."];
    }
    case "refresh-delay": return ["YouTube checks are behind", i.overdue + " checks are overdue. Check the API quota and recent update runs."];
    case "display": return ["Temporary YouTube data unavailable", "Check the last run’s video file. Display details return as the videos are checked."];
    case "gap": return ["Scheduled checks were missed", "Check the update runs. Missing dates are recovered automatically, but older tracklists may need a backfill."];
    default: return ["Publication needs checking", "Open the latest GitHub run and check validation, saving and publication. The last published copy remains available."];
  }
}
const changes = new Map();
function selectChange(id, value) {
  if (value) changes.set(id, value);
  else changes.delete(id);
  $("batch").hidden = !changes.size;
  $("selection").textContent = changes.size + (changes.size === 1 ? " change" : " changes") + " ready to submit";
  $("payload").value = JSON.stringify([...changes.values()]);
  $("copy-status").textContent = "";
}
$("copy").onclick = async () => {
  const payload = $("payload").value;
  try {
    await navigator.clipboard.writeText(payload);
    if ($("payload").value === payload) $("copy-status").textContent = "Copied. Confirm the batch on GitHub to save it.";
  } catch {
    $("inspect").open = true;
    $("payload").select();
    $("copy-status").textContent = "Copy the selected text, then confirm it on GitHub.";
  }
};
function warning(i, series) {
  const [headline, detail] = explain(i);
  const box = node("details", null, "panel");
  const header = node("summary");
  const subject = [showName(i.show), i.number ? "#" + i.number : i.date, i.title].filter(Boolean).join(" · ");
  const verified = i.level === "verified";
  header.append(node("b", subject, verified ? "healthy" : i.level === "maintenance" ? "failed" : "warning"), headline);
  const seen = node("small", "First seen ");
  seen.append(time(i.first));
  if (i.first !== i.last) seen.append(" · Last seen ", time(i.last));
  if (i.count > 1) seen.append(" · Seen " + i.count + " times");
  header.append(seen);
  const body = node("div", node("p", detail), "explanation");
  if (i.code === "shift") {
    const part = i.part === "release" ? "Podcast release" : "Broadcast " + i.part;
    const sample = node("p", part + " · Expected ");
    sample.append(date(i.expected), " · Reported ", date(i.observed));
    body.append(sample);
  }
  if (i.candidates?.length) body.append(node("p", "Possible matches · " + i.candidates.join(", ")));
  const show = series.find(s => s.id === i.show);
  if (show) {
    const links = node("div", null, "row");
    links.append(sourceLink(show.detailsLink, "Episode source ↗"));
    if (!i.videoId && show.detailsLink !== show.officialLink) links.append(sourceLink(show.officialLink, "Tracklist source ↗"));
    if (/^[\w-]{11}$/.test(i.videoId)) {
      links.append(sourceLink("https://www.youtube.com/watch?v=" + i.videoId, "Recording ↗"));
    }
    body.append(links);
  }
  if (i.flag) {
    const choice = node("input");
    choice.type = "checkbox";
    choice.onchange = () => selectChange(i.key, choice.checked &&
      [verified ? "undo" : "verify", i.episode, i.flag, i.first]);
    const label = node("label", choice, "pick");
    label.append(verified ? "Undo verification" : "Verify this deviation");
    body.append(label);
  }
  box.append(header, body);
  $(verified ? "verified" : "issues").append(box);
}

const amount = (n, label) => n + " " + label + (n === 1 ? "" : "s");

function history(run, current) {
  const item = node("div", null, "row");
  const detail = node("div", time(run.start));
  const total = run.errors + run.warnings;
  const summary = !current ? "Earlier workflow" : total ? amount(total, "open issue") : "No open issues";
  detail.append(node("small", [summary, amount(run.shows, "show"), amount(run.tracks, "list") + " saved",
    amount(run.replays, "replay"), duration(run.ms)].join(" · ")));
  item.append(detail);
  if (run.id !== "0") item.append(link(run.id));
  $("history").append(item);
}
async function load() {
  const data = await get("./data/monitoring.json");
  const run = data.runs.at(-1);
  if (!run || !data.series) {
    $("overview").textContent = "Waiting for the first published report.";
    return;
  }
  const pending = run.config !== data.version;
  const overdue = Date.now() - Date.parse(data.next) > 3600000;
  const count = data.issues.filter(i => i.level !== "verified").length;
  $("accepted").hidden = count === data.issues.length;
  const status = $("overview");
  status.textContent = count ? count + (count === 1 ? " issue needs attention" : " issues need attention") :
    overdue ? "The scheduled report is overdue" : pending ? "Waiting for the first check under the new rules" :
    "All " + run.shows + " shows checked · No open issues";
  status.className = count || overdue ? "warning" : pending ? "" : "healthy";
  $("summary").hidden = false;
  metric("Last published check", time(run.start), pending ? "Earlier workflow" :
    amount(run.tracks, "list") + " saved · " + amount(run.replays, "replay") + " added");
  metric("Next scheduled check", time(data.next), overdue ? "Check GitHub for a delayed or missed run." :
    "Daily at 00:00 and 12:00 UTC", overdue ? "warning" : "");
  if (run.refresh) {
    const { total, verified, remaining, rejected } = run.refresh;
    metric("YouTube videos checked", (total - remaining).toLocaleString() + " of " + total.toLocaleString(),
      verified + " verified last run · " + rejected + " rejected");
  }
  $("attention").hidden = !count;
  const videos = data.issues.filter(i => i.code === "range" && i.videoId);
  if (videos.length) {
    const rows = await get("./data/video-display.json").catch(() => []);
    for (const issue of videos) {
      const row = Array.isArray(rows) && rows.find(r => r.id === issue.videoId && r.expires > Date.now());
      if (row?.durationSeconds) issue.observed = Math.round(row.durationSeconds / 60);
    }
  }
  for (const issue of data.issues) warning(issue, data.series);
  for (const show of data.series) showRow(show, data, run);
  for (const saved of data.runs.slice(-6).reverse()) history(saved, saved.config === data.version);
  $("download").append(download({ issues: data.issues, run }));
  if (!location.hostname.endsWith("github.io")) return;
  try {
    const list = await get(api + "workflows/update-data.yml/runs?branch=main&per_page=1");
    const last = list.workflow_runs[0];
    if (!Number.isSafeInteger(last?.id)) throw Error();
    const same = String(last.id) === run.id && String(last.run_attempt) === run.attempt;
    const state = (last.conclusion ?? last.status).replaceAll("_", " ");
    $("remote").append(link(last.id), " · " + state + (same ? "" : " · Newer than this report"));
    if (!same || state !== "success") {
      $("remote").className = "warning";
      status.className = "warning";
      if (!count) status.textContent = "Latest update · " + state;
    }
  } catch {
    $("remote").textContent = "GitHub status unavailable. Showing the last published report.";
  }
}
load().catch(() => {
  $("overview").className = "failed";
  $("overview").textContent = "Monitoring data unavailable. Check the update and deployment jobs.";
});
