"use strict";
const repo = "lgprgr/trance-broadcast-tracker";
const actions = "https://github.com/" + repo + "/actions/runs/";
const api = "https://api.github.com/repos/" + repo + "/actions/";
const $ = id => document.getElementById(id);
const node = (tag, text, style) => {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (style) el.className = style;
  return el;
};
const time = value => value ? new Date(value).toISOString().replace("T", " ").slice(0, 19) + " UTC" : "Unknown";
const age = ms => Math.max(0, Math.floor(ms / 3600000)) + "h " + Math.max(0, Math.floor(ms / 60000) % 60) + "m";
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
const guidance = {
  "video-refresh": "The saved YouTube recording could not be verified. Check visibility, channel, episode and duration. The archive is intact. The updater retries separately from new releases.",
  "refresh-delay": "Video checks are behind schedule. Check the API key, quota and recent runs. Temporary video titles and durations expire automatically.",
  display: "The previous video display file was missing or invalid. The updater rebuilds it during the rotation. Check Actions artifacts if this repeats.",
  deployment: "The previous Pages job failed. Review the deployment and verify the current artifact before retrying.",
  "missing-report": "A previous attempt had no saved summary. Check checkout, validation, cancellation and push results in Actions.",
  source: "A source check failed. Saved evidence remains available. Check provider access, quota and the parser. The next eligible run retries.",
  "source-gap": "Compare the latest numbered episodes on the official source and CueNation. If a newer listing exists, check the export, show mapping and number parser. Otherwise the publisher may have stopped updating. This warning leaves the archive unchanged.",
  ambiguous: "The match is uncertain. Compare the candidate with the official listing and the original slot. No extra plays were added.",
  discrepancy: "The lists disagree. Review the saved source positions and any rejected changes. Specific official credits take priority.",
  "missing-primary": "The primary list was missing at the deadline. Check the official listing. Secondary checks can continue until their own deadline.",
  "missing-list": "The secondary window has closed without a list. Review the recording and sources manually.",
  "missing-evidence": "The expected episode is hidden. Check the show, date and source identity. A reliable secondary match can restore it while eligible.",
  shift: "Repeated scheduled times differ from the weekly rule. Confirm the native clock before changing the schedule.",
  gap: "A scheduled check may have been missed. Inspect the restored dates and expired windows. Review uncovered dates manually.",
  unsafe: "The proposed snapshot could not be saved. Check the validation and push steps before retrying from current main.",
  rule: "The recurring rule changed. Check the effective date and managed interval before resuming recovery.",
};
function issueList(issues) {
  $("attention").textContent = "Open issues · " + issues.length;
  if (!issues.length) $("issues").append(node("p", "No unresolved issues in this report."));
  // A single lagging feed can affect many releases. Put it just after
  // maintenance alerts and before individual credit discrepancies.
  const priority = issue => issue.level === "maintenance" ? 0 :
    issue.code === "source-gap" ? 1 : issue.code === "discrepancy" ? 3 : 2;
  for (const issue of [...issues].sort((a, b) => priority(a) - priority(b))) {
    const description = guidance[issue.code];
    const heading = issue.code === "source-gap"
      ? [issue.level, globalThis.TranceShows?.shows[issue.show]?.name ?? issue.show,
        (issue.behind === "SEC" ? "CueNation" : "Primary source") + " is " + issue.difference + " episodes behind",
        "PRI #" + issue.primaryNumber, "CueNation #" + issue.secondaryNumber]
      : [issue.level, issue.show, issue.episode, issue.operation, issue.code, issue.reason];
    const box = details(heading.filter(Boolean).join(" · "));
    box.firstChild.className = issue.level;
    box.append(node("p", description), node("p", "First seen " + time(issue.first) + " · " +
      issue.count + " occurrence(s) · last seen " + time(issue.last)), download({ issue, description }),
      node("pre", JSON.stringify(issue, null, 2)));
    $("issues").append(box);
  }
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
    const box = details(show.toUpperCase() + " · " + items.length + " operations");
    for (const id of new Set(items.map(item => item.episode))) {
      box.append(details(id || "Source listings", items.filter(item => item.episode === id)));
    }
    cell.append(box);
  }
  return cell;
}
function historyTable(runs) {
  const table = node("table"), head = node("tr");
  for (const title of ["Start · UTC", "Trigger", "Result", "Duration", "Shows", "New / updated",
    "Replays", "Tracks", "Times", "Warnings", "Errors", "Save"]) head.append(node("th", title));
  table.append(head);
  for (const run of [...runs].reverse()) {
    const row = node("tr"), toggle = node("button", time(run.start).slice(0, 19)), content = node("tr");
    toggle.setAttribute("aria-expanded", "false");
    toggle.onclick = () => {
      if (!content.firstChild) content.append(inspect(run));
      content.hidden = !content.hidden;
      toggle.setAttribute("aria-expanded", String(!content.hidden));
    };
    const start = node("td");
    start.append(toggle);
    row.append(start);
    for (const value of [run.trigger, run.status, duration(run.ms), run.shows, run.created + " / " + run.updated,
      run.replays, run.tracks, run.times, run.warnings, run.errors, run.save]) {
      row.append(node("td", value, value === run.status ? run.status : ""));
    }
    content.hidden = true;
    table.append(row, content);
  }
  $("history").append(table);
}
function metric(label, value, style) {
  const box = node("div");
  box.append(node("dt", label), node("dd", value, style));
  $("summary").append(box);
  return box.lastChild;
}
async function load() {
  const data = await get("./data/monitoring.json");
  const run = data.runs.at(-1);
  if (!run) {
    $("remote").textContent = "No published update attempt yet.";
    if (location.hostname.endsWith("github.io")) {
      try {
        const list = await get(api + "workflows/update-data.yml/runs?branch=main&per_page=1");
        const last = list.workflow_runs[0];
        if (last && Number.isSafeInteger(last.id)) {
          $("remote").append(" Latest workflow status · ", link(last.id), " · " + (last.conclusion ?? last.status));
        }
      } catch { $("remote").append(" GitHub status unavailable."); }
    }
    return;
  }
  const overdue = Date.now() > Date.parse(data.next);
  const status = metric("Latest outcome", run.status, run.status);
  const attempt = metric("Last attempt", time(run.start));
  metric("Last successful save or check", time(data.lastSave));
  metric("Next scheduled check", time(data.next), overdue ? "warning" : "");
  metric("Since saved check", age(Date.now() - Date.parse(data.lastSave)));
  metric("Processing time", duration(run.ms));
  metric("Unresolved", data.issues.length);
  metric("Report generated", time(data.generated));
  if (run.refresh) {
    const r = run.refresh;
    metric("YouTube verified this run", r.verified + " of " + r.total);
    metric("Awaiting first verification", r.remaining);
    metric("Oldest check or wait", r.oldestDays + " d");
    metric("Overdue video checks", r.overdue, r.expired ? "maintenance" : r.overdue ? "warning" : "");
  }
  $("remote").textContent = overdue ? "Report overdue. A scheduled run may be delayed or missing. " : "";
  if (overdue) $("remote").className = "warning";
  issueList(data.issues);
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
    if (!same) {
      status.textContent = last.conclusion ?? last.status;
      attempt.textContent = time(last.run_started_at ?? last.created_at);
      status.className = "warning";
      $("remote").append("Latest attempt has no matching published summary. ");
    }
    $("remote").append(link(last.id), " · " + (last.conclusion ?? last.status));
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
    $("remote").append(" GitHub status unavailable. Only the saved report is shown.");
  }
}
load().catch(() => {
  $("remote").className = "failed";
  $("remote").textContent = "Monitoring data unavailable. Check the update and deployment jobs.";
});
