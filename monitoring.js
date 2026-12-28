import { activity, category, nextSlot } from "./monitor-model.js";

const el = id => document.getElementById(id);
const names = { youtube:"YouTube", mixcloud:"Mixcloud", soundcloud:"SoundCloud",
  podcastPage:"Podcast pages", archiveAudio:"Archive audio", podcast:"Podcast audio" };
const time = t => t ? new Date(t).toLocaleString(undefined, {dateStyle:"medium",timeStyle:"short"}) : "Awaiting first run";
const node = (tag, text, cls) => {
  const item = document.createElement(tag);
  if (text != null) item.textContent = text;
  if (cls) item.className = cls;
  return item;
};
function metric(name, value, note) {
  const box = node("div", null, "metric");
  box.append(node("strong", name), node("span", value), node("small", note));
  return box;
}
const labels = {
  "unconfirmed":"No release evidence yet", "missing-evidence":"No release evidence at cutoff",
  "missing-list":"Missing tracklist at cutoff",
  "protected":"Conflict with saved data", "video-refresh":"YouTube metadata",
  "ambiguous":"Uncertain episode match", "range":"Outside normal range", "shift":"Repeated schedule change",
  "source":"Source check failed", "replay":"Check replay link", "gap":"Missed update",
};
const replayReasons = {
  "no-result":"Latest update has no matching replay run. Check Actions.",
  "api-key":"YouTube access not configured", "rate-limit":"Provider rate limit · retrying",
  access:"Access restricted · retrying", response:"Unexpected response · retrying",
  metadata:"Video metadata could not be confirmed · retrying", timeout:"Timed out · retrying",
  offline:"Connection error · retrying", overdue:"Refresh overdue",
  mismatch:"Different recording · link paused", unavailable:"Recording unavailable · link paused",
};
function finding(i) {
  const parts = [labels[i.code] ?? i.code, names[i.provider] ?? i.operation, i.part, i.code === "replay" ? replayReasons[i.reason] ?? i.reason : i.reason,
    i.status && "HTTP " + i.status, i.fields?.join(", "), i.positions?.length && "tracks " + i.positions.join(", "),
    i.tracks && i.tracks + " tracks", i.proposed && i.proposed + " proposed",
    i.expected && "expected " + time(i.expected), i.observed && "observed " +
      (typeof i.observed === "number" ? i.observed + " min" : time(i.observed)),
    i.minimum && "range " + i.minimum + "–" + i.maximum, i.candidates?.join(", "), i.title,
    i.code === "range" && i.operation + "-" + i.reason + ":" + i.ref,
    i.videoId ?? (i.operation === "youtube" && i.ref?.length === 11 ? i.ref : null)];
  const row = node("article", null, "issue");
  const header = node("div", null, "row");
  header.append(node("strong", i.episode || i.show), node("time",
    [i.count > 1 && i.count + " reports", time(i.checkedAt ?? i.last)].filter(Boolean).join(" · ")));
  row.append(header, node("div", parts.filter(Boolean).join(" · ")));
  return row;
}
function render(data) {
  const run = data.runs.at(-1);
  const playback = data.playback;
  const issues = [...data.issues.filter(i => i.level !== "verified"),
    ...playback.issues.map(i => ({ ...i, code:"replay" }))];
  el("summary").replaceChildren(metric("Last update", time(data.lastSave),
    (run?.shows ?? 0) + " shows · " + (run?.updated ?? 0) + " changed · " + (run?.created ?? 0) + " created"),
    metric("Next scheduled", time(nextSlot(data.schedule, Date.now())), "Local time · " + data.limits.collectionDays + "-day collection window"));
  el("caption").textContent = time(playback.start) + " · Bars show links with a definite result. Unavailable links remain saved.";
  for (const p of playback.providers) {
    const box = metric(names[p.provider], p.checked + " / " + p.total,
      p.attempted + " last run · " + p.down + " passive · " + p.retrying + " retrying" +
      (p.overdue ? " · " + p.overdue + " overdue" : ""));
    const bar = node("progress");
    bar.max = p.total || 1;
    bar.value = p.checked;
    bar.setAttribute("aria-label", names[p.provider] + " checked");
    box.insertBefore(bar, box.lastChild);
    el("progress").append(box);
  }
  const list = issues.map(i => ({ row: finding(i), group: i.code === "replay" ? "Replay checks" : category(i) }));
  const filter = el("filter"), search = el("search");
  for (const group of new Set(list.map(i => i.group))) filter.add(new Option(group, group));
  function refresh() {
    const query = search.value.toLowerCase().trim();
    const rows = list.filter(i => (!filter.selectedIndex || i.group === filter.value) &&
      i.row.textContent.toLowerCase().includes(query)).map(i => i.row);
    el("count").textContent = "Needs attention · " + rows.length;
    el("items").replaceChildren(...(rows.length ? rows : [node("p", "No issues in this view.")]));
  }
  filter.onchange = search.oninput = refresh;
  refresh();
  for (const run of data.runs.slice(-14).reverse()) {
    const row = node("div", null, "line");
    const a = activity(run);
    row.append(node("strong", time(run.start) + " · " + run.status),
      node("p", [a.matches + " matches", a.replays + " replay checks", a.tracklists + " lists",
        run.warnings + " warnings", run.errors + " errors"].join(" · ")));
    el("runs").append(row);
  }
  for (const s of data.series) {
    const row = node("div", null, "line");
    row.append(node("strong", s.id.toUpperCase() + " · " + s.category),
      node("p", s.savedTracklists + " lists · " + s.savedCredits + " credits · " + s.savedTimes + " timestamps"));
    if (s.officialLink) {
      const link = node("a", "Tracklist source");
      link.href = s.officialLink;
      row.append(link);
    }
    el("reference").append(row);
  }
}
fetch("./data/monitoring.json", { cache:"no-store" }).then(r => r.json()).then(render).catch(() => {
  el("summary").textContent = "Could not load monitoring data. Check the latest run in Actions.";
});
