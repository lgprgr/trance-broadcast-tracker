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
const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
$("zone").options[0].textContent = localZone.replaceAll("_", " ");
function formatted(value) {
  return new Date(value).toLocaleString(undefined, {
    timeZone: $("zone").value === "UTC" ? "UTC" : localZone,
    year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
    second: "2-digit", timeZoneName: "short",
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
function age(ms) {
  const minutes = Math.max(0, Math.floor(ms / 60000));
  if (!minutes) return "under a minute";
  if (minutes < 60) return minutes + " min";
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? hours + "h " + minutes % 60 + "m" : Math.floor(hours / 24) + "d " + hours % 24 + "h";
}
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
function details(title, data) {
  const box = node("details");
  box.append(node("summary", title));
  if (data) box.append(node("pre", JSON.stringify(data, null, 2)));
  return box;
}
const primaryName = i => ({ article: "official episode articles", youtube: "official YouTube channel",
  rss: "publisher’s podcast feed" })[i.primaryType] || "primary source";
const showName = id => globalThis.TranceShows?.shows[id]?.name ?? (id === "workflow" ? "Tracker" : id.toUpperCase());
function subject(i) {
  const suffix = i.episode?.slice(i.show.length + 1);
  const number = i.number ?? (/^\d+$/.test(suffix) ? suffix : null);
  const date = i.date ?? (/^\d{4}-\d\d-\d\d$/.test(suffix) ? suffix : null);
  return [showName(i.show), number && "#" + number, date?.replaceAll("-", "‑"), !date && !number && suffix].filter(Boolean).join(" · ");
}
const sourceNames = {
  "cue-secondary": "CueNation tracklist", "cue-index": "CueNation episode list",
  "rss-feed": "publisher’s podcast feed", "rss-primary": "podcast tracklist", "rss-replay": "podcast audio",
  "article-index": "official article list", "article-primary": "official episode article",
  "youtube-upcoming": "YouTube upcoming broadcasts", "youtube-recent": "recent YouTube videos",
  "youtube-primary": "YouTube description", "youtube-metadata": "YouTube video details",
  "youtube-replay": "YouTube replay", "youtube-refresh": "YouTube recording check",
  "gdjb-player": "official live player", reconcile: "tracklist comparison",
  youtube: "YouTube listing", rss: "podcast listing", gdjb: "official schedule",
};
function explain(i) {
  const primary = primaryName(i);
  const source = sourceNames[i.operation] || "source";
  const result = (type, title, why, kept, action) => ({ type, title, why, kept, action });
  if (i.code === "manual") {
    const edition = i.operation === "cue-secondary";
    return result("Manual choices", edition ? "Chosen CueNation edition" :
      i.reviewed ? "Protected track credits" : "New information about a protected credit",
      edition ? "You selected a recording for this episode." : "The original source warning has cleared. Your choices remain protected.",
      "Normal checks continue within the original time limits.",
      edition ? "Remove the preference to return to normal selection. Existing imports stay saved." :
        "Compare the current primary credit with the saved play. Keep, change or undo your choice below.");
  }
  if (i.code === "source-gap") {
    const behind = i.behind === "SEC" ? "CueNation" : "the " + primary;
    return result("Source gaps", (i.behind === "SEC" ? "CueNation" : "Primary source") + " is " + i.difference + " episodes behind · Primary #" + i.primaryNumber + " vs CueNation #" + i.secondaryNumber,
      "The " + primary + " lists #" + i.primaryNumber + ". CueNation lists #" + i.secondaryNumber +
      ". A gap of " + i.limit + " or more in either direction triggers this warning. It compares the latest published numbers, not the number of missing tracklists.",
      "The tracker keeps both sources and checks again on the next run. This comparison alone changes no episodes.",
      "Open both listings below. If " + behind +
      " has a newer episode than shown here, send the listing and this diagnostic for a check of the show mapping or number reader. If the numbers match, the publisher may be behind. You can wait for it to catch up.");
  }
  if (i.code === "ambiguous" && i.operation === "cue-secondary") {
    if (i.manualEdition?.at && i.reviewed && !i.reason) return result("Episode matches", "CueNation edition selected",
      "You selected one recording for this episode.", "The next eligible check will use that edition.",
      "If the edition is wrong, choose another or remove your preference.");
    if (i.reason) return result("Episode matches", i.reason === "changed" ? "The CueNation editions changed" :
      "Your CueNation edition is missing", "The latest listings differ from the ones you reviewed.",
      "Your choice stays protected. A missing edition cannot be replaced automatically.",
      "Check the date and recording against the available editions below.");
    return result("Episode matches", i.countCandidates + " CueNation listings match this episode",
      "The tracker found more than one possible edition when looking for an extra tracklist and track times on CueNation. It cannot tell which recording matches. This affects the whole episode.",
      "The tracker skipped the credits and times from these candidates. The saved episode is unchanged.",
      "Compare the date, guests and length with the broadcast. Select an edition only when it matches. If these are different cuts, keep them separate.");
  }
  if (i.code === "ambiguous") return result("Episode matches", i.operation === "cue-number" ?
    "Another episode already has this CueNation number" : "Uncertain match for a " + source,
    i.title || "The listing could refer to a different slot, replacement or extra edition.",
    "The tracker held the uncertain match to prevent duplicate plays.",
    "Check the date and edition against the official schedule. If it is a separate special, send both links with the diagnostic.");
  if (i.code === "discrepancy") {
    const b = i.blocked;
    if (i.reason === "conflict") return result("Protected credits",
      b ? "A proposed change would affect track #" + b.current.position : "A proposed change conflicts with the saved tracklist",
      b?.rule === "manual-credit" ? "The tracker could not safely locate your protected play in the proposed list." :
      b?.rule === "uncertain-id" ? "There are too few reliable neighboring credits to identify the unknown track safely." :
      b?.rule === "missing-reference" ? "The new identification lacks a source reference." :
      "The proposed list would change a protected credit or its position. An extra intro, for example, can shift all later tracks.",
      "The tracker rejected this list update and kept the saved order and times.",
      "Check where the recordings start. Compare this position and the surrounding tracks. If an extra intro or a different cut explains the shift, share the two lists for review before changing any credits.");
    const n = i.conflicts;
    const rejected = (i.rejected || []).map(role => role === "SEC" ? "CueNation" : "primary").join(" and ");
    const held = rejected ? "The new " + rejected + " list failed a completeness check. It may be shorter, lose known credits or times, or have too few matching tracks. The previous version was retained. " : "";
    const c = i.comparison;
    return result("Track differences", n ? n + (n === 1 ? " section differs" : " sections differ") + " between the primary list and CueNation" : "The new " + rejected + " list was held back",
      held + (n ? "Each section is a stretch of credits the tracker could not confidently match in order. One section may contain several tracks. Differences can be as small as a spelling change or as significant as a different remix." : ""),
      (n ? "Your saved choices come first. Elsewhere the tracker favors the primary credits and skips uncertain CueNation additions. " : "") +
      (c ? "The episode has " + i.tracks + " saved tracks. " + (c.timing ? "Track times come only from " +
        (c.timing === "PRI" ? "the primary list" : "CueNation") + ". Unmatched times stay blank." : "No track times are available.") : ""),
      c ? "Choose a credit for each saved play you want to fix. Other plays stay open. Accepting a credit protects both artist and title. Editing locks only the fields you change." :
        "Compare the source lists. A shorter or reordered tracklist needs a separate check before changing the archive.");
  }
  if (i.code === "source" || i.code === "video-refresh") {
    const video = i.code === "video-refresh";
    const causes = {
      "api-key": "The updater could not find its YouTube credential.",
      "rate-limit": "The provider is limiting requests.", timeout: "The provider took too long to respond.",
      offline: "The provider could not be reached.", empty: "The response was empty.",
      layout: "The page did not contain the expected episode information.", xml: "The feed was unreadable.",
      "xml-timeout": "The feed reader ran out of time.", media: "The audio sample could not be confirmed as a full recording.",
      identity: "The publisher, channel or episode identity did not match.", unavailable: "The video was missing or could not be confirmed as playable.",
      unconfirmed: "There was not enough information to confirm the episode.", conflict: "The source details conflict with the expected episode or duration.",
      fragment: "The list appears incomplete.", duplicate: "The list contains repeated data or times.",
      numbering: "The track numbering is inconsistent.", credit: "A track credit could not be read.",
      publisher: "The feed identity did not match this show.", http: "The provider returned an error.",
    };
    return result("Source checks", video ? "A saved YouTube video could not be verified" : "Could not verify the " + source,
      (causes[i.reason] || "The tracker could not safely read this response.") + (i.status ? " HTTP " + i.status + "." : ""),
      "Saved data was retained. The updater retries eligible checks automatically.",
      i.reason === "api-key" || i.status === 403 && i.operation.startsWith("youtube") ? "Check the Actions secret, YouTube API access and project quota. Never share the key." :
      video ? "Open the recording and check its channel, visibility, episode number and length. Share the diagnostic if the recording is correct." :
      "Open the source and check the episode number and format. If it looks correct and the warning repeats, send the diagnostic so the reader can be checked.");
  }
  const other = {
    "missing-primary": ["Primary tracklist missing", "The primary check window ended. " +
      ({ "secondary-only": "Only CueNation supplied a list.", failed: "A primary check failed.", pending: "No primary list was found." }[i.reason] || ""),
      "Any saved list stays visible. CueNation can still supply information during its own window.",
      "Check the " + primary + " for a late tracklist. Share the official link if it has appeared."],
    "missing-list": ["No tracklist by the deadline", "Neither list arrived during the check windows.", "The episode remains on file.", "If a list exists, share the source link for manual review."],
    "missing-evidence": ["No evidence this episode aired", "Only the recurring schedule supports this episode.", "The slot is hidden but preserved.", "Check for a skipped week or special. Share any confirmed replay or tracklist."],
    shift: ["Broadcast times have shifted", "Several regular broadcasts differ from the schedule by " + i.minutes + " minutes.", "The weekly rule stays unchanged.", "Check the broadcaster’s local clock and whether the change is permanent."],
    gap: ["A scheduled check may have been missed", "The interval between updates exceeded the schedule.", "The updater recovers slots within their original deadlines.", "Check the run history for missed dates and expired checks."],
    "refresh-delay": ["Video checks are overdue", i.overdue + " videos have reached the refresh target.", "Expired labels fall back to the archive.", "Check recent runs and YouTube quota."],
    display: ["Temporary video details unavailable", "The previous display file was missing or invalid.", "The archive stays available while the file rebuilds.", "Check the previous run’s video artifact if this repeats."],
    deployment: ["The last publication failed", "Pages did not finish deploying.", "Visitors may see an older version.", "Check the failed deployment in GitHub Actions and rerun it after fixing the error."],
    "missing-report": ["An earlier run has no saved report", "That run was interrupted or could not finish.", "The last saved report remains available.", "Check the affected run in GitHub Actions for a cancellation or failed save."],
    unsafe: ["Update could not be saved", "The candidate failed a safety check or write.", "The last validated snapshot remains the reference.", "Check validation, permissions and concurrent edits before retrying."],
    rule: ["Weekly schedule needs confirmation", "The weekly rule changed.", "Automatic recovery for the affected show paused.", "Confirm the new rule and effective date before resuming."],
  };
  return result("Other checks", ...(other[i.code] || ["Review needed", "An unexpected check needs review.", "See the last saved report.", "Download the diagnostic for investigation."]));
}
function comparison(box, i) {
  reviews.editions(box, i);
  if (i.listings?.length && !i.manualEdition?.pending) {
    box.append(node("h3", "Possible editions on CueNation"));
    const list = node("ul");
    for (const entry of i.listings) list.append(node("li", entry.title));
    box.append(list);
  }
  if (i.controls?.length) {
    box.append(node("h3", "Protected plays"));
    for (const row of i.controls) {
      box.append(node("small", "Primary #" + row.position + " · " + reviews.credit(row)));
      reviews.play(box, i, row, []);
    }
  }
  const c = i.comparison, b = i.blocked;
  if (!c && !b) {
    if (i.conflicts) box.append(node("p", "This report has only the count. No matching pair of saved lists was available for a track breakdown.", "muted"));
    return;
  }
  box.append(node("h3", b ? "First protected position" : "Where the lists differ"));
  if (c) box.append(node("p", (c.legacy ? "Primary shows the archived list. " : "") +
    "Each source numbers its own tracks. Choose a credit only for the same play. Leave any others open." +
    (c.truncated ? " This view shows up to 40 sections and 80 tracks per side in each." : ""), "muted"));
  const table = node("div", null, "compare");
  function column(label, tracks) {
    const col = node("div");
    col.append(node("b", label));
    if (!tracks.length) col.append(node("span", "No entry in this section", "muted"));
    for (const t of tracks) {
      const line = node("div", null, "credit");
      line.append(node("span", "#" + t.position, "position"), node("span", reviews.credit(t)));
      col.append(line);
    }
    return col;
  }
  const groups = b ? [{pri: [b.current], sec: [b.proposed]}] : c.groups;
  groups.forEach((g, index) => {
    const pair = node("div", null, "pair");
    pair.append(column(b ? "Saved track" : "Section " + (index + 1) + " · Primary list (" + c.pri + " tracks)", g.pri),
      column(b ? "Proposed by " + (b.provider === "SEC" ? "CueNation" : "the primary list") : "CueNation (" + c.sec + " tracks)", g.sec));
    table.append(pair);
    for (const row of g.pri) reviews.play(table, i, row, g.sec);
  });
  box.append(table);
}
function issueBody(i, message) {
  const body = node("div", null, "body");
  reviews.warning(body, i);
  const info = i.comparison && !i.rejected?.length ? details("Why these tracks were flagged and how changes work") : body;
  if (info !== body) body.append(info);
  info.append(node("h3", "What happened"), node("p", message.why));
  if (i.reviewedAt) {
    const note = node("p", "Source evidence rechecked separately on ", "muted");
    note.append(time(i.reviewedAt));
    info.append(note);
  }
  info.append(node("h3", "What the tracker did"), node("p", message.kept),
    node("h3", "What you can check"), node("p", message.action));
  const links = node("div", null, "actions");
  for (const [url, label] of [[i.officialLink, "Open " + primaryName(i)], [i.cueLink, "Open CueNation listings"]]) {
    if (!url?.startsWith("https://")) continue;
    const a = node("a", label + " ↗");
    a.href = url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    links.append(a);
  }
  body.append(links);
  comparison(body, i);
  const { officialLink, cueLink, ...issue } = i;
  const share = node("a", "Link to this issue");
  share.href = "#issue-" + i.key;
  links.append(share, download({ issue, explanation: message }));
  const raw = details("Technical details · UTC", issue);
  raw.className = "technical";
  body.append(raw);
  return body;
}
function issueList(issues) {
  const reviewed = issues.filter(i => i.reviewed).length;
  $("attention").textContent = "Needs review · " + (issues.length - reviewed);
  $("reviewed").textContent = "Reviewed · " + reviewed;
  let showReviewed = false;
  const priority = issue => issue.level === "maintenance" ? 0 :
    issue.code === "source-gap" ? 1 : issue.code === "discrepancy" ? 3 : 2;
  const rows = [], types = new Map();
  for (const i of [...issues].sort((a, b) => priority(a) - priority(b) || Date.parse(a.first) - Date.parse(b.first))) {
    const message = explain(i);
    const box = details(""), summary = box.firstChild;
    box.id = "issue-" + i.key;
    const left = node("span"), label = node("span", null, "subject");
    label.append(node("span", i.reviewed ? "Reviewed" : i.level === "maintenance" ? "Needs attention" : "Warning",
      "badge " + (i.reviewed ? "healthy" : i.level)), subject(i));
    left.append(label, node("span", message.title, "headline"));
    if (i.comparison && (i.handled || i.pending)) left.append(node("small", i.handled + " protected · " + i.pending +
      " undecided" + (i.comparison.groups.some(g => g.pri.length !== g.sec.length) ? " · Different list lengths" : "")));
    if (i.changed || i.controls?.some(t => t.saved.changed)) {
      left.append(node("small", "New evidence for a protected credit", "warning"));
    }
    const right = node("span", null, "dates");
    const first = node("span", "First seen "), last = node("span", "Last seen ");
    first.append(time(i.first));
    last.append(time(i.last));
    if (i.code !== "manual") {
      right.append(first, last, node("span", (i.reviewed ? "" : "Open for " + age(Date.now() - Date.parse(i.first)) +
        " · ") + "Seen in " + i.count + (i.count === 1 ? " run" : " runs")));
    }
    if (i.checked || i.code === "manual") {
      const stamp = node("span", i.checked ? "Reviewed " : "Chosen ");
      stamp.append(time(i.checked?.at ?? i.first));
      right.append(stamp);
    }
    summary.append(left, right);
    box.ontoggle = () => {
      if (box.open && box.childElementCount === 1) box.append(issueBody(i, message));
    };
    $("issues").append(box);
    const type = message.type;
    types.set(type, (types.get(type) ?? 0) + 1);
    const text = [i.show, subject(i), i.episode, i.date, i.number, message.title, message.why, JSON.stringify(i.comparison),
      JSON.stringify(i.blocked), JSON.stringify(i.listings), JSON.stringify(i.controls), i.manualEdition?.title].join(" ").toLowerCase();
    rows.push({ box, type, text, reviewed: !!i.reviewed });
  }
  const filter = $("filter"), search = $("search");
  for (const [type, n] of types) filter.add(new Option(type + " (" + n + ")", type));
  function apply() {
    const words = search.value.toLowerCase().trim().split(/\s+/);
    let visible = 0;
    for (const row of rows) {
      row.box.hidden = showReviewed !== row.reviewed || !!filter.value && filter.value !== row.type || !words.every(w => row.text.includes(w));
      if (!row.box.hidden) visible++;
    }
    $("attention").setAttribute("aria-pressed", String(!showReviewed));
    $("reviewed").setAttribute("aria-pressed", String(showReviewed));
    $("issues").setAttribute("aria-labelledby", showReviewed ? "reviewed" : "attention");
    $("count").textContent = !visible && (search.value || filter.value) ? "No matches. Clear the search or change the filter." :
      showReviewed ? "Checked warnings and saved choices. Checks continue on schedule. Changed evidence returns to Needs review." :
      !visible ? "Nothing needs your review." : visible + " shown · First seen means when the tracker first noticed the issue.";
  }
  for (const id of ["reviewed", "attention"]) $(id).onclick = () => {
    showReviewed = id === "reviewed";
    apply();
  };
  search.oninput = filter.onchange = apply;
  apply();
  function openLinkedIssue() {
    if (!location.hash.startsWith("#issue-")) return;
    const box = $(location.hash.slice(1));
    if (!box) {
      $("count").textContent = "The linked issue is no longer in the open list.";
      return;
    }
    if (box.hidden) {
      showReviewed = rows.find(r => r.box === box).reviewed;
      search.value = filter.value = "";
      apply();
    }
    box.open = true;
    requestAnimationFrame(() => box.scrollIntoView());
  }
  window.addEventListener("hashchange", openLinkedIssue);
  openLinkedIssue();
}
function inspect(run) {
  const cell = node("td");
  cell.colSpan = 12;
  if (run.id !== "0") cell.append(link(run.id), " · ");
  const { checks, changes, ...summary } = run;
  cell.append(download(run), details("Run, validation, recovery and save", summary));
  const rows = [...checks, ...changes];
  for (const show of [...new Set(rows.map(item => item.show))].sort()) {
    const items = rows.filter(item => item.show === show);
    const box = details(showName(show) + " · " + items.length + " operations");
    for (const id of new Set(items.map(item => item.episode))) {
      box.append(details(id || "Source listings", items.filter(item => item.episode === id)));
    }
    cell.append(box);
  }
  return cell;
}
function historyTable(runs) {
  const table = node("table"), head = node("tr");
  for (const title of ["Check started", "Trigger", "Result", "Duration", "Shows", "New / updated",
    "Replays", "Tracklists", "Timing", "Warnings", "Errors", "Save"]) head.append(node("th", title));
  table.append(head);
  for (const run of [...runs].reverse()) {
    const row = node("tr"), toggle = node("button", time(run.start)), content = node("tr");
    toggle.setAttribute("aria-expanded", "false");
    toggle.onclick = () => {
      if (!content.firstChild) content.append(inspect(run));
      content.hidden = !content.hidden;
      toggle.setAttribute("aria-expanded", String(!content.hidden));
    };
    const start = node("td");
    start.append(toggle);
    row.append(start);
    for (const value of [run.trigger === "workflow_dispatch" ? "Manual" : run.trigger === "schedule" ? "Scheduled" : "Local", run.status, duration(run.ms), run.shows, run.created + " / " + run.updated,
      run.replays, run.tracks, run.times, run.warnings, run.errors, run.save === "no-change" ? "No episode changes" : run.save]) {
      row.append(node("td", value, value === run.status ? run.status : ""));
    }
    content.hidden = true;
    table.append(row, content);
  }
  $("history").append(table);
}
function metric(label, value, note, style) {
  const box = node("div");
  box.append(node("dt", label), node("dd", value, style), node("small", note));
  $("summary").append(box);
  return box;
}
function videoProgress(r) {
  const box = $("video");
  box.hidden = false;
  const header = node("div", null, "row"), completed = r.total - r.remaining;
  header.append(node("h3", "YouTube metadata checks"), node("strong", completed.toLocaleString() + " of " +
    r.total.toLocaleString() + " IDs verified at least once"));
  const bar = node("progress");
  bar.max = r.total || 1;
  bar.value = completed;
  bar.setAttribute("aria-label", "Video IDs verified at least once");
  const note = node("div", null, "muted");
  note.append(node("span", r.remaining.toLocaleString() + " awaiting a first successful check · " + r.overdue + " overdue",
    r.expired ? "maintenance" : r.overdue ? "warning" : ""), " · Oldest check or wait " + (r.oldestDays ? r.oldestDays + (r.oldestDays === 1 ? " day" : " days") : "under a day"));
  const more = details("What gets checked and stored?");
  more.append(node("p", "Last run verified " + r.verified + " IDs. It requested " + r.requested +
    " in the rotation and reused " + r.reused + " results from show searches. " + r.rejected + " failed verification."),
    node("p", "The tracker asks YouTube about the channel, visibility, episode identity and available duration. It includes upcoming broadcasts. It does not play the audio or verify song times."),
    node("p", "A video can count in more than one run. The progress bar counts each current ID once. Checks repeat on a rolling basis with a 21-day target."),
    node("p", "Refreshed titles and durations are in a temporary public file outside Git. The site stops using them after 28 days without a successful refresh. Saved episode credits, links and track times remain in the archive."));
  box.append(header, bar, note, more);
}
async function load() {
  const data = await get("./data/monitoring.json");
  const run = data.runs.at(-1);
  if (!run) {
    $("overview").textContent = "No published update attempt yet.";
    $("summary").hidden = true;
    if (location.hostname.endsWith("github.io")) {
      try {
        const list = await get(api + "workflows/update-data.yml/runs?branch=main&per_page=1");
        const last = list.workflow_runs[0];
        if (last && Number.isSafeInteger(last.id)) $("remote").append("Latest workflow · ", link(last.id), " · " + (last.conclusion ?? last.status));
      } catch { $("remote").append("GitHub status unavailable."); }
    }
    return;
  }
  const overdue = Date.now() > Date.parse(data.next);
  const status = $("overview");
  const pending = data.issues.filter(i => !i.reviewed).length;
  status.textContent = pending + " awaiting review · " + run.errors + " requiring maintenance · " + run.shows + " shows checked";
  status.className = run.errors ? "maintenance" : pending ? "warning" : "healthy";
  const attempt = metric("Latest update started", time(run.start), "Collection and validation took " + duration(run.ms) + ".");
  metric("Last saved report generated", time(data.generated), age(Date.now() - Date.parse(data.generated)) +
    " ago · " + (run.save === "no-change" ? "No episode or schedule changes." : "Changes saved."));
  metric("Next scheduled check", time(data.next), overdue ? "Overdue. GitHub may have delayed or missed this run." :
    "Expected in " + age(Date.parse(data.next) - Date.now()) + ". GitHub can delay the start.", overdue ? "warning" : "");
  if (run.refresh) videoProgress(run.refresh);
  issueList(data.issues);
  reviews.init(data);
  historyTable(data.runs);
  if (!location.hostname.endsWith("github.io")) {
    $("remote").append("Local preview. Deployment unverified.");
    return;
  }
  try {
    const list = await get(api + "workflows/update-data.yml/runs?branch=main&per_page=10");
    const last = list.workflow_runs[0];
    if (!last || !Number.isSafeInteger(last.id)) throw Error();
    const same = String(last.id) === run.id && String(last.run_attempt) === run.attempt;
    const state = (last.conclusion ?? last.status).replaceAll("_", " ");
    if (!same) attempt.querySelector("dd").replaceChildren(time(last.run_started_at ?? last.created_at));
    const note = attempt.querySelector("small");
    note.textContent = state === "success" ? "GitHub finished successfully." : "GitHub reports " + state + ".";
    if (same) note.append(" Checks took " + duration(run.ms) + ".");
    else note.append(" The published check started ", time(data.lastSave), " and took " + duration(run.ms) + ".");
    if (!same || last.conclusion !== "success") attempt.querySelector("small").className = "warning";
    $("remote").append(link(last.id), " · " + state);
    const { jobs } = await get(api + "runs/" + last.id + "/jobs");
    const steps = jobs.flatMap(job => job.steps ?? []);
    const save = steps.find(s => s.name === "Commit refreshed data");
    const verify = steps.find(s => s.name === "Verify published files");
    if (save?.conclusion === "failure") $("remote").append(" · Save failed. Check push access and newer commits.");
    if (verify?.conclusion === "success" && same) $("remote").append(" · Published files verified");
    else $("remote").append(" · Publication unverified");
    for (const job of jobs.filter(j => ["failure", "cancelled", "timed_out"].includes(j.conclusion))) {
      $("remote").append(node("p", job.name + " · " + job.conclusion, "failed"));
    }
  } catch {
    $("remote").append(" GitHub status unavailable. Check the saved report time below.");
  }
}
load().catch(() => {
  $("overview").className = "failed";
  $("overview").textContent = "Monitoring data unavailable. Check the update and deployment jobs.";
});
