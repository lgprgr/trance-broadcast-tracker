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
const get = async (url, timeout = 12000) => {
  const result = await fetch(url, { cache: "no-store", credentials: "omit", signal: AbortSignal.timeout(timeout) });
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
  if (i.code === "source" && i.operation === "gdjb-player" && i.reason === "layout")
    return ["Live schedule could not be read", "The page opened, but the updater could not confirm the show branding and live schedule or read the embedded event. Check the player page. The podcast feed is checked separately."];
  const retry = "Open the source and check whether it loads. If it looks correct and the warning repeats, check the reader against the publisher’s current format.";
  switch (i.code) {
    case "range": {
      const list = i.operation === "tracks";
      const what = list ? "Official list" : i.operation === "youtube" ? "YouTube recording" : "Podcast audio";
      const low = ["short", "few"].includes(i.reason);
      const observed = list ? i.tracks : i.observed;
      const unit = list ? " tracks" : " min";
      const length = data.videos?.get(i.videoId)?.durationSeconds;
      const headline = what + (observed ? " · " + (length ? runtime(length) : observed + unit) :
        low ? " is shorter than usual" : " is longer than usual");
      const action = list ? "Check for a missing section or a special edition." : "Check the episode number, beginning and ending of the recording.";
      const state = i.level === "verified" ? "This exception is accepted. Checks continue." :
        "Verify only if you accept this exception. All other checks continue.";
      return [headline, "Usually " + i.minimum + "–" + i.maximum + unit + ". " + action + " " + state];
    }
    case "source":
      if (i.notesNumber) return ["The playlist says #" + i.notesNumber,
        "The episode title and the playlist give different numbers. Check the publisher’s notes before accepting the list."];
      return [source + " check failed" + (i.status >= 400 ? " (HTTP " + i.status + ")" : ""), reasons[i.reason] ?? retry];
    case "ambiguous": {
      const why = { "no-identity": "No reliable number or named special was found.", "no-slot": "No suitable scheduled slot was found.",
        date: "The date conflicts with the saved episode.", number: "The number and recording point to different episodes.",
        competing: "More than one listing could occupy the same slot.", conflict: "The publisher identifiers do not agree." };
      return [i.candidates?.length ? "Episode match uncertain" : "No matching episode",
        (why[i.reason] ?? "No single episode could be confirmed.") + " Compare the title, number and date at the source. No new link was assigned."];
    }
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
    case "deployment": return ["Pages deployment failed", "Check the deploy job and published checksums. The last working version may still be live."];
    case "missing-report": return ["Update has no published report", "Open the Actions log for the missing run and check checkout, collection, validation and push."];
    case "unsafe": return ["Snapshot failed validation", "The candidate was held. Compare the failing validation with the previous snapshot."];
    case "gap": return ["Scheduled checks were missed", "Check the update runs. Missing dates are recovered automatically, but older tracklists may need a backfill."];
    default: return ["Publication needs checking", "Open the latest GitHub run and check validation, saving and publication. The last published copy remains available."];
  }
}

const amount = (n, noun) => n + " " + noun + (n === 1 ? "" : "s");
const changes = new Map();
const names = { episode: "All episode details", date: "Episode date", number: "Episode number", title: "Title", edition: "Edition", special: "Special",
  guest: "Guest", startsAt: "Announced start", endsAt: "Announced end", actualStart: "Actual start", actualEnd: "Actual end",
  releasedAt: "Release", broadcast: "YouTube replay", podcast: "Audio replay", tracklist: "All ordered credits",
  timestamps: "All timestamps", artist: "Artist", label: "Label", startSeconds: "Timestamp", section: "Section", feature: "Feature" };
const human = key => names[key] ?? key;
const part = (name, ...children) => {
  const el = node(name);
  el.append(...children.filter(v => v != null));
  return el;
};
const muted = text => node("small", text);
const stack = (label, note) => part("div", label, note != null ? muted(note) : null);
const actor = i => [showName(i.show), i.number ? "#" + i.number : i.date, i.position && "Track " + i.position].filter(Boolean).join(" · ");
const runtime = n => Math.floor(n / 3600) + "h " + String(Math.floor(n % 3600 / 60)).padStart(2, "0") + "m";
const panels = { attention: "Needs attention", verified: "Verified", edits: "Assisted edits",
  shows: "Active shows", tracklists: "Tracklists", runs: "Runs", guide: "Checks & fields" };
let data, run, open, accepted, page = 0, archive;
const current = () => Object.hasOwn(panels, location.hash.slice(1)) ? location.hash.slice(1) : "attention";
const decisionKey = row => JSON.stringify(row.slice(1, 3));
function select(row, label, on) {
  const id = decisionKey(row);
  if (on) changes.set(id, { row, label });
  else changes.delete(id);
  const picked = [...changes.values()];
  $("batch").hidden = !picked.length;
  $("selection").textContent = amount(picked.length, "change") + " selected";
  $("chosen").replaceChildren(...picked.map(c => node("li", c.label)));
  $("payload").value = JSON.stringify(picked.map(c => c.row));
  $("copy-status").textContent = "";
  for (const el of document.querySelectorAll("input[data-choice]")) {
    if (el.type === "checkbox") el.checked = changes.has(el.dataset.choice);
  }
}
$("clear").onclick = () => {
  changes.clear();
  $("batch").hidden = true;
  $("inspect").open = false;
  $("payload").value = "";
  $("chosen").replaceChildren();
  document.querySelectorAll("[data-choice]").forEach(el => {
    if (el.type === "checkbox") el.checked = false;
    else el.value = "";
  });
};
$("copy").onclick = async () => {
  const text = $("payload").value;
  $("inspect").open = true;
  try {
    await navigator.clipboard.writeText(text);
    if ($("payload").value === text) $("copy-status").textContent = "Copied. Confirm on GitHub to save.";
  } catch {
    $("copy-status").textContent = "Copy the selected text, then confirm on GitHub.";
    $("payload").select();
  }
  $("batch").scrollIntoView({ block: "nearest" });
};
function pick(i, row, label, note, recommended = false) {
  const undo = row[0] === "undo";
  const input = node("input");
  input.type = "checkbox";
  input.dataset.choice = decisionKey(row);
  input.checked = changes.has(input.dataset.choice);
  input.onchange = () => select(row, actor(i) + " · " + label, input.checked);
  const caption = part("span", label, recommended ? node("strong", "Recommended", "tag") : null, muted(note));
  const box = node("label", input, undo ? "pick undo" : "pick healthy");
  box.append(caption);
  return box;
}
function facts(...pairs) {
  const dl = node("dl", null, "facts");
  for (const [title, value] of pairs) if (value != null && value !== "") {
    dl.append(part("div", node("dt", title), node("dd", value)));
  }
  return dl;
}
const detail = title => part("details", node("summary", title));
function fieldValue(row, name) {
  if (name === "episode") return "All details and replays";
  if (name === "tracklist") return amount(row.tracklist.length, "track");
  if (name === "timestamps") return amount(row.tracklist.filter(t => t.startSeconds != null).length, "time");
  if (name === "broadcast") return row.broadcast.videoId;
  if (name === "podcast") return new URL(row.podcast.url).hostname;
  if (name === "startSeconds") return row.startSeconds + " seconds";
  if (["releasedAt","startsAt","endsAt","actualStart","actualEnd"].includes(name)) return time(row[name]);
  return String(row[name]);
}
async function episodeIndex() {
  if (!archive) archive = get("./data/episodes.json?v=" + encodeURIComponent(data.record)).then(rows =>
    new Map(rows.map(e => [e.id ?? e.show + "-" + (e.number ?? e.date), e])));
  return archive;
}
function fieldChoices(i, record) {
  const grid = node("div", null, "choices");
  for (const field of i.options) {
    const undo = i.confirmed.includes(field);
    const flag = i.position ? "track." + i.position + "." + field : field;
    const label = (undo ? "Undo · " : "Verify · ") + human(field);
    grid.append(pick(i, [undo ? "undo" : "verify", i.episode, flag, i.record],
      label, part("span", fieldValue(record, field), " · ", node("code", field))));
  }
  return grid;
}
async function savedFields(target, i) {
  target.textContent = "Loading the saved entry…";
  try {
    const entry = (await episodeIndex()).get(i.episode);
    const record = i.position ? entry.tracklist[i.position - 1] : entry;
    const content = node("div");
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(record)));
    if (Array.from(new Uint8Array(hash).slice(0, 12), n => n.toString(16).padStart(2, "0")).join("") !== i.record)
      throw Error();
    if (record.resolution) {
      const r = record.resolution;
      content.append(facts(["Originally credited", r.original.artist + " – " + r.original.title],
        ["Saved credit", record.artist + " – " + record.title], ["Researched", time(r.checkedAt)]));
      const sources = node("div", null, "links");
      for (const url of r.sources) sources.append(sourceLink(url, new URL(url).hostname + " ↗"));
      content.append(sources);
    }
    if (i.positions?.length) {
      const list = node("ul");
      for (const p of i.positions) {
        const t = entry.tracklist?.[p - 1];
        if (t) list.append(node("li", "Track " + p + " · " + t.artist + " – " + t.title));
      }
      content.append(list);
    }
    if (i.options?.length) {
      content.append(node("p", "Verify only the saved values you checked. Each selection protects that field from automatic changes. Undo keeps any assisted correction.", "muted"));
      content.append(fieldChoices(i, record));
    }
    if (entry.tracklist && !i.position) {
      const list = detail("Inspect " + amount(entry.tracklist.length, "credit") + " and timestamps");
      const order = node("ol");
      if (entry.tracklistSource) list.append(sourceLink(entry.tracklistSource, "Open saved source ↗"));
      for (const [index, track] of entry.tracklist.entries()) {
        const title = track.artist + " – " + track.title +
          (track.startSeconds != null ? " · " + track.startSeconds + "s" : "");
        const row = detail(title);
        const options = data.creditFields.filter(k => track[k] != null && track[k] !== "");
        row.ontoggle = () => {
          if (row.open && row.childElementCount === 1)
            row.append(fieldChoices({ ...i, position: index + 1, options, confirmed: track.verified ?? [] }, track));
        };
        order.append(part("li", row));
      }
      list.append(order);
      content.append(list);
    }
    target.replaceChildren(content);
  } catch {
    archive = null;
    target.textContent = "The saved entry could not be loaded. Refresh before reviewing it.";
  }
}
function controls(box, i) {
  const undo = i.level === "verified";
  if (i.flag || i.stamp && i.level !== "maintenance") {
    const row = [undo ? "undo" : "verify", i.flag ? i.episode : i.key, i.flag || "finding", i.flag ? i.first : i.stamp];
    const label = undo ? "Undo verification" : i.flag ? "Verify this deviation" : "Mark this finding checked";
    const note = i.flag ? "Only this exception. The saved data and all checks stay unchanged." :
      "Only this finding. Changed evidence or escalation brings it back. No episode data changes.";
    box.append(pick(i, row, label, note, !!i.flag && !undo));
  }
  if (i.level === "maintenance") box.append(node("p", "This check must succeed before the alert can close.", "failed"));
  if (i.missing?.length) {
    const recovery = detail("Save missing episode details");
    recovery.append(node("p", "Enter only independently confirmed details for this unavailable recording. Leave unknown values blank. Saved fields count as assisted edits.", "muted"));
    const grid = node("div", null, "choices");
    for (const field of i.missing) {
      const row = ["save", i.episode, field, i.stamp];
      const input = node("input");
      input.maxLength = 160;
      input.autocomplete = "off";
      input.dataset.choice = decisionKey(row);
      input.value = changes.get(input.dataset.choice)?.row[4] ?? "";
      input.oninput = () => select([...row, input.value.trim()],
        actor(i) + " · Save " + human(field) + " · " + input.value.trim(), !!input.value.trim());
      const label = node("label", human(field), "recovery");
      label.append(input);
      grid.append(label);
    }
    recovery.append(grid);
    box.append(recovery);
  }
  if (i.options?.length) {
    const fields = detail(i.code ? "Review individual saved fields" : "Review saved values");
    const target = node("div");
    fields.append(target);
    fields.ontoggle = () => {
      if (fields.open && !target.childElementCount) savedFields(target, i);
    };
    if (!i.code) fields.open = true;
    box.append(fields);
  }
}

function issueInfo(i) {
  const [headline, explanation] = explain(i);
  const s = data.series.find(s => s.id === i.show);
  const box = node("div");
  box.append(node("h3", headline), node("p", explanation));
  const lastGood = i.code === "source" && data.runs.findLast(r => r.checks?.some(c => c.operation === i.operation && c.show === i.show &&
    (!i.episode || c.episode === i.episode) && ["accepted", "matched"].includes(c.outcome)));
  const video = data.videos?.get(i.videoId);
  const feed = i.operation === "gdjb-player" && run.checks?.find(c => c.show === i.show && c.operation === "rss-feed");
  const observed = i.operation === "tracks" ? amount(i.tracks, "track") : i.observed && i.code === "range" ?
    video?.durationSeconds ? runtime(video.durationSeconds) : i.observed + " min" : null;
  const fields = [
    ["First seen", time(i.first)], ["Last seen", time(i.last)], ["Occurrences", i.count],
    ["Episode date", date(i.date)], ["Expected", i.code === "range" ?
      i.minimum + "–" + i.maximum + (i.operation === "tracks" ? " tracks" : " min") : i.expected && date(i.expected)],
    ["Observed", observed ?? (i.code === "shift" ? date(i.observed) : null)],
    ["HTTP response", i.code === "source" && i.status ? i.status + (i.status === 200 ? " · Page returned" : "") : null],
    ["Separate podcast feed", feed ? feed.outcome + (feed.accepted ? " · " + amount(feed.accepted, "item") : "") : null],
    ["Previous successful check", i.code === "source" && lastGood ? time(lastGood.start) : null],
    ["Check", i.operation.replaceAll("-", " ")], ["Schedule comparison", i.part], ["Affected fields", i.fields?.map(human).join(", ")], ["Recording", i.videoId], ["Candidate episodes", i.candidates?.join(", ") || (i.code === "ambiguous" ? "None identified" : null)],
    ["Saved / proposed tracks", i.proposed != null ? i.tracks + " / " + i.proposed : null],
    ["Affected positions", i.positions?.join(", ")],
    ["Decision stored in", node("code", i.flag ? "episodes.json · verified" : "monitoring.json · issues")],
    ["Episode record", i.episode ? node("code", "episodes.json · " + i.episode) : null],
  ];
  box.append(facts(...fields.filter(([name]) => name !== "Episode date" || i.date)));
  if (video?.title || i.title) box.append(node("p", video?.title ?? i.title, "muted"));
  if (i.reason === "long" && /\b(?:marathon|top\s*\d+)\b/i.test(video?.title))
    box.append(node("p", "The title indicates a special edition. The next successful check will apply the extended runtime rule.", "assisted"));
  const links = node("div", null, "links");
  if (i.videoId) links.append(sourceLink("https://www.youtube.com/watch?v=" + i.videoId, "Open recording ↗"));
  if (s) {
    const link = i.operation.startsWith("rss") ? s.feedLink : i.operation.startsWith("youtube") ? s.videoLink :
      i.operation === "tracks" || i.operation.includes("article") ? s.officialLink : s.detailsLink;
    links.append(sourceLink(link ?? s.detailsLink, "Check publisher ↗"));
    if (s.officialLink !== link) links.append(sourceLink(s.officialLink, "Tracklist source ↗"));
  }
  if (i.code === "missing-report") links.append(link(i.ref.split("-")[0]));
  box.append(links);
  controls(box, i);
  return box;
}

function weekly(s) {
  const def = TranceShows.shows[s.id], slot = def.slot;
  const day = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"][def.weekday(s.next?.slice(0, 10) ?? data.lastSave.slice(0, 10))];
  if (!slot) return stack(day, "Release day · UTC");
  const start = slot.hour * 60 + (slot.minute ?? 0);
  const format = n => [Math.floor(n / 60) % 24, n % 60].map(v => String(v).padStart(2, "0")).join(":");
  return stack(day + " " + format(start) + "–" + format(start + s.minutes), slot.zone.replaceAll("_", " "));
}
function showCells(s) {
  const check = run.checks?.find(c => c.show === s.id && c.operation === "schedule");
  const links = node("div");
  if (s.videoLink) links.append(sourceLink(s.videoLink, "YouTube ↗"));
  if (s.feedLink) links.append(node("div", sourceLink(s.feedLink, "Audio feed ↗")));
  links.append(node("div", sourceLink(s.officialLink, providers[s.primaryType] + " list ↗")));
  const count = open.filter(i => i.show === s.id).length;
  const margin = data.limits.tolerance;
  const source = s.id === "gdjb" ? "Live player" : s.category === "broadcast" ? "YouTube live" : "Release feed";
  return [stack(showName(s.id), s.category === "broadcast" ? "Broadcast" : "Podcast"), weekly(s),
    stack(date(s.next), s.status === "CONFIRMED" ? "Confirmed" : "Expected"),
    stack(s.minutes + " min", (s.minutes - margin) + "–" + (s.minutes + margin) + " min"),
    stack(sourceLink(s.detailsLink, source + " ↗"), check?.checked ? check.missed + " off schedule in " + check.checked + " checked · " + check.streak + " in a row" : "No clock sample yet"),
    links, node("span", count ? amount(count, "issue") : "OK", count ? "warning" : "healthy")];
}
function trackCells(s) {
  const last = (run.checks ?? []).filter(c => c.show === s.id && c.operation === s.primaryType + "-primary");
  const failures = last.filter(c => c.outcome === "rejected").length;
  return [showName(s.id), sourceLink(s.officialLink, providers[s.primaryType] + " ↗"), s.minTracks + "–" + s.maxTracks,
    s.latest ? date(s.latest) : "None yet", s.latest ? s.latestTimed + " / " + s.latestCount : "—", s.waiting,
    failures ? node("span", amount(failures, "failure"), "warning") : last.length ? amount(last.length, "check") : "No list due"];
}
function runCells(r) {
  return [time(r.start), stack(r.status, r.trigger === "schedule" ? "Scheduled" : r.trigger === "local" ? "Local" : "Manual"),
    r.shows, r.tracks, r.replays, r.warnings + r.errors, r.id !== "0" ? link(r.id) : "Local"];
}
function runDetails(r) {
  const box = node("div");
  box.append(facts(["Requests", r.requests], ["Retries", r.retries], ["Elapsed", duration(r.ms)],
    ["Data", r.save], ["Deployment", r.deployment], ["Recordings checked", r.refresh?.verified]));
  for (const [label, list] of [["Findings",r.findings],["Changes",r.changes],["Checks",r.checks]]) {
    if (!list?.length) continue;
    const section = detail(label + " · " + list.length);
    const ul = node("ul");
    for (const c of list) ul.append(node("li", [c.episode ?? c.show, c.operation, c.outcome ?? c.action ?? c.code, c.reason, c.fields?.join(", "), c.positions?.join(", ")].filter(Boolean).join(" · ")));
    section.append(ul);
    box.append(section);
  }
  return box;
}
function findingCells(i) {
  if (!i.code) return [actor(i), stack("Saved fields", i.confirmed.map(human).join(", ")), stack(date(i.date), "Episode date"), "Verified"];
  const [headline] = explain(i);
  const hint = i.code === "range" ? "Expected " + i.minimum + "–" + i.maximum + (i.operation === "tracks" ? " tracks" : " min") :
    i.code === "source" ? i.reason === "layout" ? "Page format or identity" : i.reason :
    i.code === "ambiguous" ? i.videoId ?? i.title ?? i.operation : i.operation;
  const who = stack(actor(i), i.number ? date(i.date) : i.show === "workflow" ? "Workflow" : null);
  return [who, stack(node("span", headline, i.level === "maintenance" ? "failed" : i.level === "verified" ? "healthy" : "warning"), hint),
    time(i.first), stack(time(i.last), amount(i.count, "observation"))];
}
function editCells(i) {
  const state = i.fields.length ? i.fields.map(human).join(", ") : "Resolved ID";
  return [actor(i), date(i.date), node("span", state, "assisted"), i.checkedAt ? time(i.checkedAt) : "No date recorded",
    i.confirmed.length ? i.confirmed.map(human).join(", ") : "Unverified"];
}
function editDetails(i) {
  const box = node("div");
  const label = i.original ? "Documented identification" : i.fields ? "Assisted edit" : "Verified fields";
  box.append(node("p", label + " · " + i.episode, i.fields ? "assisted" : "healthy"));
  const check = run.checks?.find(c => c.episode === i.episode && c.outcome === "adapted" &&
    (!i.position || c.positions?.includes(i.position)));
  if (i.fields && check) box.append(node("p", "The latest publisher check differed. The assisted value was kept."));
  controls(box, i);
  return box;
}
function guide() {
  const l = data.limits;
  return [
    ["Schedule", l.consecutive + " consecutive or " + l.misses + " of " + l.sampleSize + " regular episodes outside ±" + l.tolerance + " min at the start or end. Podcasts use the UTC release day.", "originalDate · startsAt · endsAt · actualStart · actualEnd · releasedAt"],
    ["Discovery", "Check the official publisher, number, date and identity. Hold competing matches. An unconfirmed regular slot is flagged after a day.", "id · number · date · videoId · guid · status"],
    ["Replays", "Validate channel, availability, publication, episode number, recording length and timestamps. Retry failures. Repeated missing or private videos lose only their public link.", "broadcast.videoId · podcast · verified"],
    ["Credits", "One official list for " + l.collectionDays + " days. Flag missing, conflicting, shorter or unusual lists. Preserve explicit seconds, even zero. No estimated times.", "tracklistSource · tracklist · startSeconds"],
    ["Specials", "Publisher-marked specials and longer announced slots waive upper limits for runtime and track count. Short recordings still receive a check.", "special · edition · endsAt"],
    ["Verification", "Accept a deviation to change its status. Verify a saved field to protect that value. Mark a warning checked until its evidence changes or it escalates. Workflow failures require recovery.", "verified on the episode or track · issues in monitoring.json"],
    ["Assisted edits", "A correction by the owner or AI stays protected. Expected differences are recorded separately. An unsafe match or missing section still needs attention.", "manual · resolution.original · resolution.sources"],
    ["Source failure", "Check the link and the HTTP result. A source failing " + l.failures + " times escalates. A working page may still be missing a recognizable schedule or feed.", "monitoring.json · issues · runs[].checks"],
    ["Publication", "Track missed runs, stale video checks, invalid snapshots and failed deployments. These require recovery. A missing report can only be detected by a later update.", "monitoring.json · runs · GitHub Actions"],
  ].map(([name, text, fields]) => [name, text, node("code", fields)]);
}
function view(id) {
  const { tolerance, collectionDays } = data.limits;
  const findings = ["Show / episode","Finding","First seen","Last seen"];
  switch (id) {
    case "shows": return ["Weekly times use the publisher’s clock. Next episodes follow your selected zone. Start and end allow ±" + tolerance + " min. Podcasts use the UTC release day.",
      ["Show","Weekly slot","Next episode","Runtime","Details / live","Replays & list","Status"], data.series, showCells];
    case "tracklists": return ["One official list per episode for " + collectionDays + " days. Only supplied timestamps are saved. Unusual counts prompt a review.",
      ["Show","List & timestamps","Usual tracks","Latest list","Timed / tracks","Pending","Last run"], data.series, trackCells];
    case "runs": return ["Published updates, newest first. Open a run for checks and changes.",
      ["Started","Result","Shows","Lists saved","Replays added","Open issues","Actions"], [...data.runs].reverse(), runCells, runDetails];
    case "guide": return ["Where checks apply and what each decision changes. Episode data lives in episodes.json.",
      ["Check","What happens","Relevant fields"], guide(), row => row];
    case "edits": return ["Owner and AI corrections, including historical identifications. A saved correction and a completed review are recorded separately.",
      ["Show / episode","Air date","Change","Checked","Verified fields"], data.edits, editCells, editDetails];
    case "verified": return ["Accepted findings are still checked. Verified fields stay protected until you undo them.",
      ["Show / episode","Accepted item","First seen / date","Latest status"], accepted, findingCells, i => i.code ? issueInfo(i) : editDetails(i)];
    default: return ["Open a finding to compare the evidence and choose what to verify.",
      findings, open, findingCells, issueInfo];
  }
}
function draw() {
  const id = current();
  const [intro, headers, items, cells, expand] = view(id);
  for (const a of $("tabs").children) {
    if (a.hash === "#" + id) a.setAttribute("aria-current","page");
    else a.removeAttribute("aria-current");
  }
  $("page").hidden = false;
  $("heading").textContent = panels[id];
  $("intro").textContent = intro;
  const filterable = ["attention","edits","verified"].includes(id);
  $("filter").hidden = !filterable;
  const filtered = filterable && $("filter").value ? items.filter(i => i.show === $("filter").value) : items;
  const table = node("table");
  table.setAttribute("aria-label", panels[id]);
  const columns = expand ? [...headers, "Details"] : headers;
  const head = node("tr");
  for (const title of columns) head.append(node("th", title));
  const body = node("tbody");
  table.append(part("thead", head), body);
  const size = 10;
  filtered.slice(page * size, (page + 1) * size).forEach((item, index) => {
    const tr = node("tr");
    cells(item).forEach((value, n) => {
      const td = node("td", value, n === 1 && filterable ? "wide" : "");
      if (n) td.dataset.label = headers[n];
      tr.append(td);
    });
    body.append(tr);
    if (!expand) return;
    const more = node("tr", null, "expanded");
    more.hidden = true;
    more.id = "detail-" + index;
    const button = node("button", id === "runs" ? "Details" : "Review");
    button.setAttribute("aria-expanded","false");
    button.setAttribute("aria-controls",more.id);
    button.setAttribute("aria-label",button.textContent + " " + (item.show ? actor(item) : item.start));
    const closed = button.textContent;
    button.onclick = () => {
      if (!more.childElementCount) {
        const td = node("td", expand(item));
        td.colSpan = columns.length;
        more.append(td);
      }
      more.hidden = !more.hidden;
      tr.classList.toggle("selected", !more.hidden);
      button.textContent = more.hidden ? closed : "Close";
      button.setAttribute("aria-expanded",String(!more.hidden));
      if (!more.hidden && button.getBoundingClientRect().bottom > innerHeight * .67)
        tr.scrollIntoView({ block: "start" });
    };
    tr.append(node("td", button, "action"));
    body.append(more);
  });
  $("results").className = "panel";
  $("results").replaceChildren(filtered.length ? table : node("p", "No matching items.", "blank muted"));
  $("pager").replaceChildren();
  if (filtered.length > size) {
    const step = (label, n) => {
      const button = node("button", label);
      button.disabled = page + n < 0 || (page + n) * size >= filtered.length;
      button.onclick = () => { page += n; draw(); $("tabs").scrollIntoView(); };
      return button;
    };
    $("pager").append(step("Previous",-1), "Page " + (page + 1) + " of " + Math.ceil(filtered.length / size), step("Next",1));
  }
}

async function load() {
  const display = get("./data/video-display.json", 3000).catch(() => []);
  data = await get("./data/monitoring.json");
  run = data.runs.at(-1);
  if (!run || !data.series || !data.limits) {
    $("overview").textContent = "Waiting for the latest published report. Refresh shortly.";
    return;
  }
  open = data.issues.filter(i => i.level !== "verified");
  accepted = [...data.issues.filter(i => i.level === "verified"), ...data.reviewed];
  for (const [id, name] of Object.entries(panels)) {
    const a = node("a", name);
    a.href = "#" + id;
    const count = { attention: open.length, verified: accepted.length, edits: data.edits.length }[id];
    if (count != null) a.append(node("span", count, id === "attention" && count ? "warning" : id === "verified" ? "healthy" : "assisted"));
    $("tabs").append(a);
  }
  $("filter").append(new Option("All shows",""));
  for (const s of data.series) $("filter").append(new Option(showName(s.id),s.id));
  $("filter").onchange = () => { page = 0; draw(); };
  window.onhashchange = () => { page = 0; $("filter").value = ""; draw(); };
  const overdue = Date.now() - Date.parse(data.next) > 3600000;
  const count = open.length;
  const status = $("overview");
  status.textContent = count ? count + (count === 1 ? " issue needs attention" : " issues need attention") :
    overdue ? "The scheduled report is overdue" :
    "All " + run.shows + " shows checked · No open issues";
  status.className = count || overdue ? "warning" : "healthy";
  $("summary").hidden = false;
  metric("Last published check", time(run.start),
    amount(run.tracks, "list") + " saved · " + amount(run.replays, "replay") + " added");
  metric("Next scheduled check", time(data.next), overdue ? "Check GitHub for a delayed or missed run." :
    "Daily at 00:00 and 12:00 UTC", overdue ? "warning" : "");
  if (run.refresh) {
    const { total, verified, remaining, rejected } = run.refresh;
    metric("YouTube videos checked at least once", (total - remaining).toLocaleString() + " of " + total.toLocaleString(),
      "Last API check · " + verified + " passed · " + rejected + " failed", rejected ? "warning" : "");
  }
  $("download").append(download({ issues: data.issues, run }));
  const videos = await display;
  data.videos = new Map((Array.isArray(videos) ? videos : []).filter(r => r.expires > Date.now()).map(r => [r.id,r]));
  for (const issue of data.issues) {
    const sample = data.videos.get(issue.videoId);
    if (issue.code === "range" && sample?.durationSeconds) issue.observed = Math.round(sample.durationSeconds / 60);
  }
  draw();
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
