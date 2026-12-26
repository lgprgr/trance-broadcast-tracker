import "./shows.js?v=5";
import { activity, category, forecast, groupRun, nextSlot } from "./monitor-model.js";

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
$("local-zone").textContent = "Local time · " + localZone.replaceAll("_", " ");
const fmt = (instant, options, zone = localZone) => new Date(instant).toLocaleString(undefined,
  { timeZone: zone, ...options });
function time(value, year = false) {
  if (!value) return "—";
  const stamp = node("time", fmt(value, {
    ...((year || new Date(value).getFullYear() !== new Date().getFullYear()) && { year: "numeric" }), month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
  }));
  stamp.dateTime = new Date(value).toISOString();
  stamp.title = fmt(value, {dateStyle:"full", timeStyle:"long"});
  return stamp;
}
const duration = ms => (ms / 1000).toFixed(1) + "s";
const get = async (url, timeout = 12000) => {
  const result = await fetch(url, { cache: "no-store", credentials: "omit", signal: AbortSignal.timeout(timeout) });
  if (!result.ok) throw Error();
  return result.json();
};
function link(id, label = "GitHub ↗") {
  const element = node("a", label);
  element.target = "_blank";
  element.rel = "noopener noreferrer";
  if (/^\d+$/.test(id)) element.href = actions + id;
  return element;
}
function download(data) {
  const exportButton = node("button", "Diagnostics ↓");
  exportButton.title = "Download the latest run and findings as JSON for troubleshooting";
  exportButton.setAttribute("aria-label", exportButton.title);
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

function date(value) {
  if (!value) return "—";
  return value.includes("T") ? time(value, true) : new Date(value).toLocaleDateString(undefined,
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
function showLabel(series) {
  const label = node("strong", showName(series.id));
  if (TranceShows.validColor(series.color)) label.style.color = series.color;
  return label;
}
const amount = (n, noun) => n + " " + noun + (n === 1 ? "" : "s");
const changes = new Map();
const names = { episode: "All episode details", date: "Episode date", number: "Episode number", title: "Title", edition: "Edition", special: "Special",
  guest: "Guest", startsAt: "Announced start", endsAt: "Announced end", actualStart: "Actual start", actualEnd: "Actual end",
  releasedAt: "Release", broadcast: "YouTube replay", podcast: "Audio replay", tracklist: "Tracklist credits",
  timestamps: "All timestamps", artist: "Artist", label: "Label", startSeconds: "Timestamp", section: "Section", feature: "Feature" };
Object.assign(names, { streams: "Live links", videoId: "Video ID", hidden: "Visibility", status: "Confirmation",
  evidence: "Source confirmed", guid: "Podcast ID", tracklistSource: "Tracklist source", originalDate: "Original date" });
const human = key => names[key] ?? key;
const part = (name, ...children) => {
  const el = node(name);
  el.append(...children.filter(v => v != null));
  return el;
};
const muted = text => node("small", text);
const stack = (label, note) => part("div", label, note != null ? muted(note) : null);
const actor = i => [showName(i.show), i.number ? "#" + i.number : i.date ?? i.episode,
  i.position && "Track " + i.position].filter(Boolean).join(" · ");
const runtime = n => Math.floor(n / 3600) + "h " + String(Math.floor(n % 3600 / 60)).padStart(2, "0") + "m";
const tag = (label, style = "") => node("span", label, "tag " + style);
const number = n => n == null ? "—" : n.toLocaleString();
const rule = () => node("div", null, "rule");
const published = id => data.series.find(s => s.id === id);
let data, run;
const archives = new Map();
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
async function episodeIndex(id) {
  if (!archives.has(id)) {
    const url = "./data/" + TranceShows.episodeFile(id) + "?v=" + encodeURIComponent(data.record);
    archives.set(id, get(url).then(rows => new Map(TranceShows.checkedEpisodes(id, rows)
      .map(e => [e.id ?? e.show + "-" + (e.number ?? e.date), e]))));
  }
  return archives.get(id);
}
function fieldChoices(i, record) {
  const grid = node("div", null, "choices");
  for (const field of i.options) {
    const undo = i.confirmed.includes(field);
    const flag = i.position ? "track." + i.position + "." + field : field;
    const label = (undo ? "Undo · " : "Verify · ") + human(field);
    grid.append(pick(i, [undo ? "undo" : "verify", i.episode, flag, i.record],
      label, part("span", fieldValue(record, field), " · ", node("code", field)),
      !undo && !i.position && !!i.fields?.includes(field) && i.code === "protected"));
  }
  return grid;
}
async function savedFields(target, i) {
  target.textContent = "Loading the saved entry…";
  try {
    const entry = (await episodeIndex(i.show)).get(i.episode);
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
    if (i.options?.length) {
      content.append(node("p", "Verify protects the selected value. Undo keeps any correction.", "muted"));
      content.append(fieldChoices(i, record));
    }
    if (entry.tracklist && !i.position) {
      const affected = new Set(i.code === "source" ? [] : i.positions);
      const focus = detail("Affected tracks · " + affected.size);
      const selected = node("ol"), order = node("ol");
      const list = detail(affected.size ? "Other credits and timestamps" :
        "Inspect " + amount(entry.tracklist.length, "credit") + " and timestamps");
      if (entry.tracklistSource) list.append(sourceLink(
        entry.tracklistSource.endsWith(".xml") ? published(entry.show)?.officialLink : entry.tracklistSource,
        "Open tracklist source ↗"));
      for (const [index, track] of entry.tracklist.entries()) {
        const title = track.artist + " – " + track.title +
          (track.startSeconds != null ? " · " + track.startSeconds + "s" : "");
        const row = detail(title);
        const options = data.creditFields.filter(k => track[k] != null && track[k] !== "");
        row.ontoggle = () => {
          if (row.open && row.childElementCount === 1)
            row.append(fieldChoices({ ...i, position: index + 1, options, confirmed: track.verified ?? [] }, track));
        };
        const li = part("li", row);
        li.value = index + 1;
        (affected.has(li.value) ? selected : order).append(li);
      }
      if (selected.childElementCount) {
        focus.append(selected);
        focus.open = affected.size <= 3;
        content.append(focus);
      }
      if (order.childElementCount) {
        list.append(order);
        content.append(list);
      }
    }
    target.replaceChildren(content);
  } catch {
    archives.delete(i.show);
    target.textContent = "The saved entry could not be loaded. Refresh before reviewing it.";
  }
}
function controls(box, i) {
  const undo = i.level === "verified";
  if (i.flag || i.stamp && i.level !== "maintenance") {
    const row = [undo ? "undo" : "verify", i.flag ? i.episode : i.key, i.flag || "finding", i.flag ? i.first : i.stamp];
    const label = undo ? "Undo verification" : i.flag ? "Verify this deviation" : "Mark this finding checked";
    const note = i.flag ? "Accept only this exception. Checks continue." :
      "Reopens on changed evidence or escalation.";
    box.append(pick(i, row, label, undo ? "Return this finding to Open." : note, !!i.flag && !undo));
  }
  if (i.level === "maintenance") box.append(node("p", "This check must succeed before the alert can close.", "failed"));
  if (i.missing?.length) {
    const recovery = detail("Save missing episode details");
    recovery.append(node("p", "Enter independently confirmed details only. Leave unknowns blank. Saved values appear in Edits.", "muted"));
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
    if (!i.code || i.code === "protected" || i.reason === "timestamp") fields.open = true;
    box.append(fields);
  }
}

// All three tables share the same responsive rows and inline expansion.
function table(id, headers, rows, cells, expand, compact = false) {
  const el = node("table", null, compact ? "compact" : "");
  el.setAttribute("aria-label", id);
  const columns = expand ? [...headers, "Details"] : headers;
  const body = node("tbody");
  const headings = columns.map(h => typeof h === "string" ? node("th", h) : part("th", h[0],muted(h[1])));
  el.append(part("thead", part("tr", ...headings)), body);
  rows.forEach((item, index) => {
    const tr = node("tr");
    cells(item).forEach((value, col) => {
      const td = node("td", value ?? "—", id === "Findings" && col === 1 ? "ticket-title" : "");
      if (col) td.dataset.label = Array.isArray(headers[col]) ? headers[col].join(" ") : headers[col];
      tr.append(td);
    });
    body.append(tr);
    if (!expand) return;
    const more = node("tr", null, "expanded");
    more.hidden = true;
    more.id = id + "-detail-" + index;
    const label = id === "Runs" ? "Details" : "Review";
    const button = node("button", label);
    const target = item.show ? actor(item) : fmt(item.start, {dateStyle:"short",timeStyle:"short"});
    button.setAttribute("aria-expanded","false");
    button.setAttribute("aria-controls",more.id);
    button.setAttribute("aria-label",label + " " + target);
    button.onclick = () => {
      if (!more.childElementCount) {
        const td = node("td", expand(item));
        td.colSpan = columns.length;
        more.append(td);
      }
      more.hidden = !more.hidden;
      tr.classList.toggle("selected", !more.hidden);
      button.textContent = more.hidden ? label : "Close";
      button.setAttribute("aria-label",button.textContent + " " + target);
      button.setAttribute("aria-expanded",String(!more.hidden));
      if (!more.hidden && (button.getBoundingClientRect().bottom > innerHeight * .6 ||
          tr.getBoundingClientRect().top < 0)) tr.scrollIntoView({ block: "start" });
    };
    tr.append(node("td", button, "action"));
    body.append(more);
  });
  return el;
}
function pager(id, count, size, page, change) {
  const container = $(id);
  container.replaceChildren();
  if (count <= size) return;
  function step(label, n) {
    const button = node("button", label);
    button.disabled = page+n < 0 || (page+n)*size >= count;
    button.onclick = () => {
      change(page + n);
      container.closest("section").scrollIntoView();
    };
    return button;
  }
  container.append(step("Previous",-1), "Page " + (page + 1) + " of " + Math.ceil(count/size), step("Next",1));
}

const trigger = r => r.trigger === "schedule" ? "Scheduled" : r.trigger === "local" ? "Local" : "Manual";
const health = r => part("span", node("span", amount(r.warnings,"warning"), r.warnings ? "warning" : "muted"),
  " · ", node("span", amount(r.errors,"error"), r.errors ? "failed" : "muted"));
const validation = r => r.steps?.find(s => s.name === "validate")?.status === "ok" ? "Passed" : "Unknown";
const asCount = (n, unit) => n == null ? "—" : n + " " + unit;
const clock = (value, zone = localZone) => fmt(value, { hour:"numeric", minute:"2-digit" }, zone);
function overview() {
  const a = activity(run);
  const upcoming = data.series.reduce((n, s) => n + s.scheduled, 0);
  const title = value => node("div", value, "big");
  const fresh = run.findings?.filter(f => f.first === run.start && f.level !== "verified").length;
  $("last").append(title(time(run.start,true)), part("div", trigger(run), " · ", health(run), fresh ? " · " + fresh + " new" : null),
    table("Last check", ["Area","Checked","Result"], [
      ["Schedule", asCount(a.schedules,"shows"), asCount(a.shifts,"alerts")],
      ["Upcoming", asCount(upcoming,"slots"), asCount(run.created,"new slots")],
      ["Episode details", asCount(a.matches,"matched"), asCount(a.details,"changed")],
      ["Live streams", asCount(a.streams,"slots"), asCount(a.streamChanges,"changed")],
      ["Replays", asCount(a.replays,"links"), asCount(run.replays,"added")],
      ["Tracklists", asCount(a.tracklists,"episodes"), asCount(run.tracks,"changed")],
      ["Timestamps", asCount(a.timestamps,"found"), amount(run.times,"tracklist") + " changed"],
    ], row => row),
    muted("Validation " + validation(run).toLowerCase()));
  const now = Date.now(), next = nextSlot(data.schedule, now);
  const schedule = data.schedule.utcHours.map(h => String(h).padStart(2,"0") + ":" +
    String(data.schedule.minute).padStart(2,"0")).join(" & ");
  const remote = node("div",null,"muted");
  remote.id = "remote";
  const late = now - Date.parse(data.next) > 3600000;
  $("next").append(title(time(next,true)), muted("Daily · " + schedule + " UTC"),
    rule(), node("p", "Following check", "muted"), time(nextSlot(data.schedule, next)),
    rule(), node("p", "Latest update", "muted"), remote);
  if (late) {
    const notice = node("p", "Awaiting the report due ", "warning");
    notice.append(time(data.next), ".");
    $("next").append(notice);
  }
  $("next").append(muted("GitHub can delay scheduled runs."));
  remote.append(link(run.id,"View on GitHub ↗"));
  const r = run.refresh, box = $("youtube");
  const plan = forecast(data, now);
  if (!plan) {
    box.append(muted("No refresh history available."));
    return;
  }
  const { window: w, limits } = data;
  const done = r.total - r.remaining;
  const bar = node("progress");
  bar.max = r.total;
  bar.value = done;
  bar.setAttribute("aria-label","Videos checked successfully at least once");
  box.firstChild.append(tag(plan.state, plan.state === "On track" ? "healthy" :
    plan.state === "Expired" ? "failed" : "warning"));
  box.append(title(number(done) + " / " + number(r.total) + " checked"), bar,
    muted("Last run · " + r.reused + " reused + " + r.requested + " requested"),
    muted(r.verified + " passed · " + r.rejected + " failed · " + number(r.remaining) + " unchecked"),
    rule(), facts(["Archive pace", plan.pace + " / run"],
      [r.remaining ? "First pass estimate" : "Rolling cycle", r.remaining ? time(plan.finish) : "~" + plan.days + " days"],
      ["Earliest refresh due", time(plan.target)], ["Oldest check", time(w.oldest)], ["Latest check", time(w.newest)]),
    muted("~" + amount(plan.runs, "run") + " if on schedule · " + limits.refreshDays + "-day target · " +
      limits.expiryDays + "-day expiry"),
    muted("Reuses discovery checks, then refreshes the oldest videos."));
  if (plan.unanswered) box.append(node("small",amount(plan.unanswered,"video") + " without results","warning"));
  if (w.retrying || r.overdue || r.expired) box.append(node("small",
    w.retrying + " retrying · " + r.overdue + " overdue · " + r.expired + " expired", "warning"));
}

const feeds = { gdjb: "Podbean", resonation: "RadioPush", prismatic: "Acast",
  ptr: "Podbean", perfecto: "Libsyn", sunsets: "This Is Distorted" };
const operations = { schedule: "Schedule", streams: "Live stream", youtube: "YouTube", rss: "Podcast",
  "youtube-recent": "Channel uploads", "youtube-upcoming": "Upcoming broadcasts", "youtube-metadata": "Video details",
  "youtube-refresh": "YouTube refresh", "rss-feed": "Podcast feed", "gdjb-player": "Live schedule",
  "article-index": "Episode directory", "rss-replay": "Podcast replay", "youtube-replay": "YouTube replay",
  "article-primary": "Website tracklist", "rss-primary": "Podcast tracklist", "youtube-primary": "YouTube tracklist",
  "episode": "Episode", "tracklist": "Tracklist", "missing-report": "Missing report", actions: "GitHub Actions" };
const operation = id => operations[id] ?? id?.replaceAll("-", " ") ?? "Check";
const outcome = { accepted: "OK", rejected: "Failed", matched: "Matched", pending: "Pending",
  skipped: "Skipped", adapted: "Kept edit", warning: "Warning", unverified: "Unconfirmed" };
function trackPositions({ positions, code }) {
  if (!positions?.length) return "";
  const spans = [];
  for (let j = 0; j < positions.length; j++) {
    const first = positions[j];
    while (positions[j+1] === positions[j]+1) j++;
    spans.push(positions[j] === first ? first : first + "–" + positions[j]);
  }
  return (code === "source" ? "Publisher " : "") + (positions.length === 1 ? "Track " : "Tracks ") + spans.join(", ");
}
const episodeName = row => row.episode?.replace(row.show + "-", "") ?? "";
function checkText(c) {
  const parts = [operation(c.operation), episodeName(c), outcome[c.outcome] ?? c.outcome];
  if (c.operation === "schedule") parts.push(c.checked ? c.missed + " off schedule in " + c.checked : "No timing sample");
  if (c.operation.endsWith("-primary") && c.accepted) parts.push(amount(c.accepted,"track"),amount(c.timed ?? 0,"timestamp"));
  if (c.operation === "rss-feed" && c.accepted) parts.push(amount(c.accepted,"episode"));
  if (c.outcome === "rejected") {
    if (reasons[c.reason]) parts.push(reasons[c.reason]);
    if (c.status) parts.push("HTTP " + c.status);
  }
  if (c.fields) parts.push(c.fields.map(human).join(", "));
  parts.push(trackPositions(c));
  return parts.filter(Boolean).join(" · ");
}
function runDetails(r) {
  const box = node("div");
  box.append(part("div", health(r), " · ", link(r.id,"Open GitHub run ↗")),
    facts(["Elapsed",duration(r.ms)], ["Requests / retries", r.requests + " / " + r.retries],
      ["Data", r.save === "no-change" ? "Unchanged" : r.save], ["Validation",validation(r)],
      ["Publication",r.deployment === "verified" ? "Confirmed" : r.deployment === "failed" ? "Failed" : "Check GitHub"],
      ["YouTube",r.refresh && r.refresh.reused + " reused · " + r.refresh.requested + " requested · " + r.refresh.rejected + " failed"]));
  if (r.checks) {
    const a = activity(r);
    box.append(muted([amount(a.matches,"matched episode"), amount(a.streams,"live slot"),
      amount(a.replays,"replay check"), amount(a.tracklists,"tracklist check"),
      amount(a.timestamps,"timestamp")].join(" · ")));
  }
  const groups = groupRun(r);
  if (!groups.length) box.append(muted("This earlier run has totals only."));
  const content = node("div", null, "run-groups");
  for (const group of groups) {
    const { findings, changes, checks } = group;
    const section = detail(showName(group.show));
    const flags = findings.filter(i => i.level !== "verified");
    const held = checks.filter(c => c.outcome === "pending").length;
    if (flags.length) section.firstChild.append(tag(amount(flags.length,"finding"),"warning"));
    section.firstChild.append(muted([amount(changes.length,"change"), held && held + " pending"].filter(Boolean).join(" · ")));
    const lines = (heading, items) => {
      if (items.length) section.append(node("h4", heading), part("ul", ...items.map(t => node("li",t))));
    };
    lines("Findings", findings.map(i => {
      const { title, actual, expected } = describe(i);
      const text = value => value instanceof Node ? value.textContent : value;
      return [episodeName(i), title, trackPositions(i), text(actual), "Expected " + text(expected),
        i.level === "verified" && "Verified"].filter(Boolean).join(" · ");
    }));
    lines("Saved changes", changes.map(c => (c.action === "created" ? "Created " : "Updated ") +
      episodeName(c) + " · " + c.fields.map(human).join(", ")));
    const grouped = new Map();
    for (const c of checks) {
      const text = checkText(c);
      grouped.set(text, (grouped.get(text) ?? 0) + 1);
    }
    lines("Checks", [...grouped].map(([text,n]) => text + (n > 1 ? " × " + n : "")));
    content.append(section);
  }
  box.append(content);
  return box;
}
function historyTable(page = 0) {
  const rows = [...data.runs].reverse(), size = +$("limit").value;
  $("retention").textContent = rows.length + " reports · " + data.limits.historyDays + " days retained";
  $("history").replaceChildren(table("Runs",
    ["Started","Shows","Episodes",["Live links","changed"],["Replays","added"],["Tracklists","changed"],
      ["Timestamps","episodes changed"],["YouTube","passed"],"Findings"],
    rows.slice(page*size,(page+1)*size), r => {
      const a = activity(r);
      return [stack(time(r.start),trigger(r)),r.shows,stack(r.created + " new",r.updated + " updated"),
        ...[a.streamChanges, r.replays, r.tracks, r.times, r.refresh?.verified].map(n => node("span", number(n), n ? "" : "zero")),
        stack(node("span",amount(r.warnings,"warning"),r.warnings ? "warning" : ""),node("span",amount(r.errors,"error"),r.errors ? "failed" : ""))];
    }, runDetails, true));
  pager("run-pager",rows.length,size,page,historyTable);
}
// One ticket format for current issues, accepted findings and saved corrections.
const reasons = {
  "api-key": "API access missing", "rate-limit": "Request limit reached", "xml-timeout": "Feed timed out",
  timeout: "Request timed out", offline: "No connection", layout: "Format not recognized", xml: "Unreadable feed",
  empty: "No usable entries", parser: "Could not read response", oversize: "Response too large",
  conflict: "Conflicting episode details", identity: "Different publisher or ID", publisher: "Unexpected publisher",
  numbering: "Track numbering changed", fragment: "Incomplete tracklist", credit: "Unreadable credit",
  duplicate: "Repeated section or invalid times", media: "Audio unavailable", unconfirmed: "Identity unconfirmed",
  "no-identity": "No number or named special", "no-slot": "No matching slot", competing: "Competing matches",
  date: "Dates disagree", number: "Number conflicts with recording", missing: "Video missing",
  visibility: "Video is private or hidden", unavailable: "Video cannot play", title: "Title unavailable",
  length: "Runtime unavailable", publication: "No publication date", timestamp: "Timestamp beyond recording",
};
function describe(i) {
  const issue = (title, actual, expected, action) => ({ title, actual, expected, action });
  const why = reasons[i.reason];
  const days = data.limits.collectionDays;
  switch (i.code) {
    case "range": {
      const tracks = i.operation === "tracks";
      const length = data.videos.get(i.videoId)?.durationSeconds;
      const actual = tracks ? amount(i.tracks,"track") : length ? runtime(length) :
        i.observed ? i.observed + " min" : i.reason === "long" ? "Above range" : "Below range";
      return issue(tracks ? "Track count" : i.operation === "youtube" ? "YouTube runtime" : "Podcast runtime",
        actual, i.minimum + "–" + i.maximum + (tracks ? " tracks" : " min"),
        tracks ? "Check for missing sections or a special edition." : "Check the episode number and both ends of the recording.");
    }
    case "shift": return issue("Schedule · " + i.part, date(i.observed), date(i.expected),
      i.missed + " of " + i.sample + " regular episodes differed. Confirm the weekly slot.");
    case "source": {
      if (i.operation === "gdjb-player" && i.reason === "layout")
        return issue("Live schedule unreadable", i.status ? "Page opened · HTTP " + i.status : "Format not recognized", "Recognizable live schedule", "Check the player layout. The podcast is checked separately.");
      if (i.reason === "timestamp") return issue("Publisher timestamps", why, "Before the recording ends", "Check the indicated publisher positions against the replay.");
      if (i.notesNumber) return issue("Episode numbers differ", "Tracklist #" + i.notesNumber,
        i.number ? "Episode #" + i.number : "Matching number", "Compare the published episode and its notes.");
      return issue(operation(i.operation), [why, i.status && "HTTP " + i.status].filter(Boolean).join(" · ") || "Unavailable",
        "Valid publisher response", "Open the source. If it works and the failure repeats, check the reader.");
    }
    case "ambiguous": return issue("Episode match", why || (i.candidates?.length ? "Multiple candidates" : "No confirmed match"),
      "One matching episode", "Compare the number and date. No new link was assigned.");
    case "video-refresh": return issue("YouTube replay", why || "Check failed",
      "Matching, playable video", "Check the recording. Saved data stays intact while checks retry.");
    case "protected": return issue(i.reason === "fragment" ? "Incomplete tracklist" : "Protected data kept",
      i.fields?.map(human).join(", ") || (i.proposed != null ? amount(i.proposed,"track") + " proposed" : "Publisher differs"),
      i.tracks != null ? amount(i.tracks,"track") + " saved" : "Match saved values",
      "Compare saved fields with the publisher. Correct any mismatch with the owner or AI.");
    case "unconfirmed": return issue("Episode unconfirmed", "No confirmation", "Within 24 hours", "Check for a delay or a skipped week.");
    case "missing-evidence": return issue("Episode hidden", "No release evidence", "Within " + days + " days", "Confirm whether it aired before backfilling.");
    case "missing-list": return issue("Tracklist missing", "Collection ended", "Within " + days + " days", "Check the publisher during backfill.");
    case "refresh-delay": return issue("Late video checks", i.overdue + " overdue · " + i.expired + " expired",
      "Within " + data.limits.refreshDays + " days", "Check the API quota and recent runs.");
    case "display": return issue("Video labels missing", "Temporary file unavailable", "Matching display file", "Check the previous run’s artifact.");
    case "rule": return issue("Schedule changed", "Weekly rule differs", "Registered slot", "Verify the weekday and time zone.");
    case "gap": return issue("Missed checks", i.restored != null ? i.restored + " slots restored" : "Gap between runs", "Twice daily", "Check older slots for missing tracklists.");
    case "missing-report": return issue("Report missing", i.reason === "cancelled" ? "Cancelled" : "No published result", "Saved report", "Check the run log on GitHub.");
    case "deployment": return issue("Publication failed", "Deployment error", "Published site", "Inspect the Pages job.");
    default: return issue("Update failed", "Snapshot held", "Validated data", "Check the validation and save steps on GitHub.");
  }
}

function sourceLinks(i) {
  const links = node("div", null, "links"), s = published(i.show);
  if (i.videoId) links.append(sourceLink("https://www.youtube.com/watch?v=" + i.videoId, "Recording ↗"));
  if (s) {
    const url = i.operation?.startsWith("rss") ? s.feedLink : i.operation?.startsWith("youtube") ? s.videoLink :
      i.operation?.includes("article") || i.operation === "tracks" ? s.officialLink : s.detailsLink;
    if (url) links.append(sourceLink(url,"Publisher ↗"));
    if (url !== s.officialLink) links.append(sourceLink(s.officialLink,"Tracklist source ↗"));
  }
  if (i.code === "missing-report") links.append(link(i.ref.split("-")[0]));
  else if (i.show === "workflow") links.append(link(run.id));
  return links;
}
function ticketDetails(i) {
  const box = node("div");
  box.append(node("h3", actor(i)));
  if (i.code) {
    const info = describe(i), video = data.videos.get(i.videoId);
    const prior = i.code === "source" && data.runs.findLast(r => r.start < i.last &&
      r.checks?.some(c => c.operation === i.operation && c.show === i.show &&
        (!i.episode || c.episode === i.episode) && c.outcome === "accepted"));
    const feed = i.operation === "gdjb-player" && run.checks?.find(c => c.show === i.show && c.operation === "rss-feed");
    const special = i.reason === "long" && /\b(?:marathon|top\s*\d+)\b/i.test(video?.title);
    box.append(node("p",special ? "Special edition detected. The next recording check will apply the extended limit." : info.action));
    if (video?.title || i.title) box.append(node("p",video?.title ?? i.title,"muted"));
    box.append(facts(["Observed",info.actual],["Expected",info.expected],
      ["First seen",time(i.first,true)],["Last seen", time(i.last,true)],["Observations",i.count],
      ["Last success",prior ? time(prior.start,true) : null],["Podcast feed",feed ? outcome[feed.outcome] : null],
      ["Candidates", i.candidates?.join(", ")],["Recording ID",i.videoId],
      ["Track positions",trackPositions(i)],["From",i.from ? date(i.from) : null],["Until",i.to ? date(i.to) : null],
      ["Episode", i.episode || null],["Decision",i.flag ? TranceShows.episodeFile(i.show) + " · verified" : i.stamp && i.level !== "maintenance" ? "monitoring.json · finding" : null]));
  } else {
    const kept = run.checks?.some(c => c.episode === i.episode && c.outcome === "adapted" &&
      (!i.position || c.positions?.includes(i.position)));
    box.append(node("p", TranceShows.episodeFile(i.show) + " · " + i.episode,"muted"));
    if (i.fields && kept) box.append(node("p","Publisher differs. Saved edit kept.","assisted"));
  }
  box.append(sourceLinks(i));
  controls(box,i);
  return box;
}

function ticketCells(i) {
  const subject = part("div",node("strong",showName(i.show)),
    muted([i.number && "#" + i.number, i.date ? date(i.date) : i.episode,
      i.position ? "Track " + i.position : trackPositions(i)].filter(Boolean).join(" · ")));
  if (i.code) {
    const info = describe(i);
    const style = i.level === "verified" ? "healthy" : i.level === "maintenance" ? "failed" : "warning";
    const video = data.videos.get(i.videoId);
    const hint = i.videoId && i.code === "ambiguous" ?
      sourceLink("https://www.youtube.com/watch?v=" + i.videoId, "Video " + i.videoId + " ↗") : i.reason === "long" ?
      video?.edition ?? video?.title?.match(/\b(?:marathon|top\s*\d+)\b/i)?.[0] : null;
    return [subject, stack(node("span",info.title,style), category(i) + (i.level === "maintenance" ? " · Error" : "")),
      stack(info.actual,hint), info.expected, time(i.first,true), stack(time(i.last,true),amount(i.count,"observation"))];
  }
  const fields = i.fields?.length ? i.fields : i.original ? ["artist","title"] : i.confirmed;
  const value = node("span","Loading…"), prior = node("span",i.fields ? "Not recorded" : "—");
  // Resolve visible rows only. Full credits and source text stay out of the diagnostics file.
  episodeIndex(i.show).then(entries => {
    const entry = entries.get(i.episode);
    const row = i.position ? entry.tracklist[i.position-1] : entry;
    value.replaceChildren(...fields.map(f => node("div",fieldValue(row,f))));
    const original = row.resolution?.original;
    if (original) prior.textContent = original.artist + " – " + original.title;
  }).catch(() => { archives.delete(i.show); value.textContent = "Refresh to load"; });
  return [subject,stack(node("span",i.original ? "ID resolved" : i.fields ? "Edited" : "Verified",i.fields ? "assisted" : "healthy"),
    fields.map(human).join(", ")),value,prior,i.checkedAt ? time(i.checkedAt,true) : "—",
    i.confirmed.length ? node("span",i.confirmed.map(human).join(", "),"healthy") : "Unverified"];
}

let tickets, findingTab = "open", referenceTab = "shows";
function findings(page = 0) {
  const open = findingTab === "open", edits = findingTab === "edits";
  const filter = $("filter").value, kind = $("kind").value;
  const rows = tickets[findingTab].filter(i => (!filter || filter === i.show) &&
    (!kind || edits || (i.code ? category(i) : "Fields") === kind));
  $("kind").hidden = edits;
  $("intro").textContent = open ? "Review a finding or verify individual saved fields." :
    edits ? "Owner and AI corrections. Verification is separate." : "Checks continue. Undo removes the selected approval.";
  const columns = edits ? ["Show / episode","Edit","Saved","Original","Checked","Verified fields"] :
    ["Show / episode","Finding","Observed" + (open ? "" : " / saved"),"Expected", open ? "First seen" : "First seen / checked",open ? "Last seen" : "Last seen / fields"];
  $("results").replaceChildren(rows.length ? table("Findings",columns,rows.slice(page*10,page*10+10),ticketCells,ticketDetails) :
    node("p", filter || kind ? "No matching findings." : open ? "No open findings." : "No entries yet.", "blank muted"));
  pager("pager",rows.length,10,page,findings);
}
const weekly = s => {
  const def = TranceShows.shows[s.id];
  const provisional = def.provisional || def.slot?.provisional ? " · provisional" : "";
  if (s.category === "podcast") {
    const day = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"][def.weekday(s.next ?? data.lastSave.slice(0,10))];
    return stack(day,"Release day · UTC" + provisional);
  }
  if (!s.scheduleStart) return "—";
  const start = Date.parse(s.scheduleStart), end = start + s.minutes * 60000;
  const slot = zone => {
    const day = t => fmt(t, {weekday:"short"},zone);
    return day(start) + " " + clock(start,zone) + " – " + (day(end) !== day(start) ? day(end) + " " : "") + clock(end,zone);
  };
  return stack(slot(localZone), slot(def.slot.zone) + " · " + def.slot.zone.split("/").at(-1).replaceAll("_"," ") + provisional);
};
const podcast = s => s.category === "podcast";
const source = (url,label) => url ? sourceLink(url,label + " ↗") : "—";
const trackSource = s => source(s.officialLink, s.primaryType === "rss" ? feeds[s.id] + " notes" :
  s.primaryType === "article" ? "Episode page" : "YouTube description");
function reference() {
  const l = data.limits;
  const titles = { shows:"Shows", sources:"Sources", tracklists:"Tracklists", guide:"Rules" };
  const title = titles[referenceTab];
  const rows = data.series;
  const render = (note, headers, cells, items = rows) => {
    $("reference-note").textContent = note;
    $("reference-table").replaceChildren(table(title,headers,items,cells));
  };
  if (referenceTab === "shows") {
    render("Broadcasts use local time. Podcasts use the publisher’s release date. Archives have no collection schedule.",
      ["Show","Weekly slot or archive dates","Next episode","Runtime","Schedule checks"], s => {
        if (s.category === "archive") {
          const { debut, finale } = TranceShows.shows[s.id];
          return [stack(showLabel(s), "Archive"), date(debut) + " – " + date(finale), "Ended", "—", "Not scheduled"];
        }
        const check = run.checks?.find(c => c.operation === "schedule" && c.show === s.id);
        return [stack(showLabel(s), podcast(s) ? "Podcast" : "Broadcast"), weekly(s),
          stack(date(s.next), s.next ? s.status === "CONFIRMED" ? "Confirmed" : "Expected" : "No slot"),
          stack(s.minutes + " min",(s.minutes-l.tolerance) + "–" + (s.minutes+l.tolerance) + " min"),
          stack(podcast(s) ? "Release day" : "Start & end ±" + l.tolerance + " min",
            check?.checked ? check.missed + " off schedule in " + check.checked + " checked" : "No timing sample yet")];
      });
  } else if (referenceTab === "sources") {
    render("Open a publisher’s page to compare details. Podcast links show the feed publisher. Sun:Sets opens in Apple Podcasts.",
      ["Show","Episode details","Live stream","Video replay","Audio replay","Tracklist & timestamps"], s => {
        const name = s.id === "gdjb" ? "GDJB player" : podcast(s) ? feeds[s.id] : "YouTube";
        return [showLabel(s),source(s.detailsLink,name), podcast(s) ? "—" : source(s.detailsLink,name),
          source(s.videoLink,"YouTube"),source(s.feedLink,feeds[s.id]),trackSource(s)];
      }, rows.filter(s => s.category !== "archive"));
  } else if (referenceTab === "tracklists") {
    render("All saved tracklists, including backfills. Only explicit timestamps are used. Pending includes aired episodes awaiting credits.",
      ["Show","Official source","Usual tracks","Saved tracklists","Timed / total tracks","Pending"], s =>
        [showLabel(s),trackSource(s),s.category === "archive" ? "Archive" : s.minTracks + "–" + s.maxTracks,number(s.savedTracklists),
          number(s.savedTimes) + " / " + number(s.savedCredits), s.waiting]);
  } else {
    render("Verify a deviation to accept the alert. Verify a field to protect its value.",
      ["Category","What triggers it","What to check","Stored in"], row => row, [
        ["Limits","Runtime or track count outside the show’s range. Specials may run longer.",
          "Compare the recording or tracklist. Acceptance is saved under verified.",
          stack("YouTube runtime · temporary","Podcast · podcast.durationSeconds")],
        ["Limits","Schedule drift in " + l.consecutive + " consecutive shows or " + l.misses + " of " + l.sampleSize + ".",
          "Check the fixed slot against announced and actual times.","Episode · startsAt, endsAt, actualStart, actualEnd, releasedAt"],
        ["Sources","Publisher unreadable or replay unavailable. Repeated failures escalate after " + l.failures + " checks.",
          "Try the publisher link. Keep saved data.","Monitoring · issues"],
        ["Matching","Conflicting identity, order, timestamps or protected fields.",
          "Compare the episode or credit. Check the track’s startSeconds.","Episode or track · verified"],
        ["Missing","Unconfirmed after a day or missing credits after " + l.collectionDays + " days.",
          "Check for a delay, then backfill if needed.","Episode · date, tracklist, tracklistSource"],
        ["System","Missed runs, overdue API checks, validation or deployment failures.",
          "Inspect the GitHub job and restore service.","Monitoring · runs and issues"],
        ["Edits","Owner or AI corrected a field or resolved an ID.",
          "Review original credits and citations. Undo keeps the edit.","Episode or track · manual, resolution"],
      ]);
  }
}
function tabs(id, labels, selected, counts) {
  const nav = $(id);
  for (const [key,label] of Object.entries(labels)) {
    const a = node("a",label);
    a.href = "#" + key;
    if (key === selected) a.setAttribute("aria-current","page");
    if (counts) a.append(tag(counts[key].length, key === "open" && counts[key].length ? "warning" :
      key === "verified" ? "healthy" : "assisted"));
    nav.append(a);
  }
}
function navigate() {
  const key = location.hash.slice(1);
  const tab = key === "attention" ? "open" : key;
  const section = Object.hasOwn(tickets,tab) ? "findings" :
    ["shows","sources","tracklists","guide"].includes(tab) ? "reference" : null;
  if (!section) return;
  const target = section === "findings" ? $("tabs") : $("sections");
  for (const a of target.children) {
    if (a.hash === "#" + tab) a.setAttribute("aria-current","page");
    else a.removeAttribute("aria-current");
  }
  if (section === "findings") {
    findingTab = tab;
    $("kind").value = $("filter").value = "";
    findings();
  } else {
    referenceTab = tab;
    reference();
  }
  $(section).scrollIntoView({block:"start"});
}
async function status() {
  if (!location.hostname.endsWith("github.io")) return;
  try {
    const list = await get(api + "workflows/update-data.yml/runs?branch=main&per_page=1");
    const latest = list.workflow_runs[0];
    if (!Number.isSafeInteger(latest?.id)) throw Error();
    const same = String(latest.id) === run.id && String(latest.run_attempt) === run.attempt;
    const state = latest.conclusion ?? latest.status;
    $("remote").replaceChildren(link(latest.id,"GitHub ↗")," · ",state.replaceAll("_"," "));
    if (!same || state !== "success") {
      $("remote").className = "warning";
      if (!same) $("remote").append(muted("Newer run than this report."));
    }
  } catch {
    $("remote").append(muted("GitHub status unavailable."));
  }
}
async function load() {
  const display = get("./data/video-display.json",3000).catch(() => []);
  data = await get("./data/monitoring.json");
  run = data.runs.at(-1);
  if (!run || !data.series || !data.limits?.historyDays) {
    $("overview").textContent = "Waiting for the latest report. Refresh shortly.";
    return;
  }
  tickets = {
    open: data.issues.filter(i => i.level !== "verified"),
    verified: [...data.issues.filter(i => i.level === "verified"), ...data.reviewed],
    edits: data.edits,
  };
  overview();
  $("overview").hidden = true;
  $("summary").hidden = false;
  $("count").append(tag(tickets.open.length,tickets.open.length ? "warning" : "healthy"));
  $("download").append(download({issues:data.issues,run}));
  status();
  const videos = await display;
  data.videos = new Map((Array.isArray(videos) ? videos : []).filter(r => r.expires > Date.now()).map(r => [r.id,r]));
  tabs("tabs",{open:"Open",verified:"Verified",edits:"Edits"},findingTab,tickets);
  tabs("sections",{shows:"Shows",sources:"Sources",tracklists:"Tracklists",guide:"Rules"},referenceTab);
  $("filter").append(new Option("All shows",""));
  const ids = new Set([...data.series.map(s=>s.id),...Object.values(tickets).flat().map(i=>i.show)]);
  for (const id of ids) $("filter").append(new Option(showName(id),id));
  $("kind").append(new Option("All categories",""));
  for (const label of ["Limits","Sources","Matching","Missing","System","Fields"]) $("kind").append(new Option(label,label));
  $("limit").onchange = () => historyTable();
  $("filter").onchange = $("kind").onchange = () => findings();
  historyTable();
  findings();
  reference();
  $("content").hidden = false;
  window.addEventListener("hashchange",navigate);
  if (["summary","runs","findings","reference"].includes(location.hash.slice(1))) $(location.hash.slice(1)).scrollIntoView();
  else navigate();
}
load().catch(() => {
  $("overview").hidden = false;
  $("overview").className = "failed";
  $("overview").textContent = "Monitoring data unavailable. Check the update and deployment jobs.";
});
