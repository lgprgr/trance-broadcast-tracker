import { key } from "./occurrences.mjs";
import { windows } from "./config.mjs";
import { digest } from "./parsers.mjs";
import { automaticCredit, signature } from "./reconcile.mjs";
import { creditText, evidenceRef, explainIssues, publicCredit } from "./monitor.mjs";
import { editionEvidence } from "./providers.mjs";

const credit = t => ({ artist: t.artist, title: t.title });
const editable = t => t && creditText(t.artist) && creditText(t.title);
const fields = t => editable(t) ? { artist: t.artist, song: t.title } : {};
const hash = values => digest(JSON.stringify(values));

// The same projection drives Pages and the owner-only writer. The browser
// receives only public fields and references. Rebuild every target from the
// current snapshot before a write, including the original, unabridged text.
export function reviewModel(report, entries, now = new Date()) {
  const targets = new Map(), byId = new Map(entries.map(e => [key(e), e]));
  const raw = new Map(report.issues.map(i => [i.key, i]));
  const issues = explainIssues(report.issues, entries);
  const comparisons = new Map(), editions = new Map();
  for (const i of issues) {
    if (i.code === "discrepancy") comparisons.set(i.episode, i);
    if (i.operation === "cue-secondary" && i.code === "ambiguous") editions.set(i.episode, i);
  }
  // Keep undo available even after the two sources agree or polling ends.
  for (const entry of entries) {
    const episode = key(entry);
    const extra = (operation, at) => issues.push({
      key: ["manual", entry.show, operation, episode].join("/"), code: "manual", operation, episode,
      show: entry.show, date: entry.date, number: entry.number, first: at, last: at, level: "warning",
    });
    const saved = entry.tracklist?.find(t => t.manualCredit);
    if (saved && !comparisons.has(episode)) extra("reconcile", saved.manualCredit.at);
    if (entry.manualEdition && !editions.has(episode)) extra("cue-secondary", entry.manualEdition.at);
  }
  for (const i of issues) {
    const entry = byId.get(i.episode), issue = raw.get(i.key);
    const evidence = issue && evidenceRef(issue, entry);
    const inputs = entry?.trackSources;
    const target = (type, details = {}) => {
      const ref = hash([report.lastReview?.ref, i.key, evidence, issue?.checked, inputs?.applied,
        entry?.manualEdition, type, details.position, details.evidence]);
      targets.set(ref, { type, entry, issue, ...details });
      return ref;
    };
    if (issue?.level === "warning" && issue.show !== "workflow" && issue.reason !== "api-key") {
      i.choice = target("warning", { evidence });
      i.reviewed = !!issue.checked && issue.checked.ref === evidence;
    }
    if (!entry || entry.manual || entry.status === "CANCELLED") continue;
    if (i.operation === "cue-secondary" && (i.code === "ambiguous" || i.code === "manual")) {
      const { manualEdition: edition } = entry;
      const list = i.listings ?? [];
      const pick = list.length && list.every(l => l.ref) && windows(entry, now).secondary &&
        new Set(list.map(l => l.ref)).size === list.length && list.length === i.countCandidates;
      if (edition || pick) {
        const choice = target("edition", { list: pick ? list : [] });
        i.manualEdition = { choice, ...edition, pending: !!pick };
        if (edition && (!issue || edition.evidence === editionEvidence(i.countCandidates, list))) {
          i.reviewed = true;
        }
      }
      continue;
    }
    if (i.operation !== "reconcile" || !inputs?.PRI || entry.tracklist.some(t => t.manual) ||
        inputs.applied !== signature(entry.tracklist)) continue;
    const included = new Set();
    function addPlay(row, alternatives, standalone = false) {
      const position = entry.tracklist.findIndex(t => t.primaryPosition === row.position) + 1;
      const track = entry.tracklist[position - 1], primary = inputs.PRI.tracks[row.position - 1];
      if (!track || !primary) return;
      included.add(position);
      Object.assign(row, fields(primary));
      const sec = alternatives.map(t => inputs.SEC.tracks[t.position - 1]);
      const lock = track.manualCredit;
      const evidence = hash([credit(primary), sec.map(credit)]);
      const saved = { ...publicCredit(track, position), ...fields(track) };
      if (lock) {
        const { via, at, cuePosition } = lock;
        const agrees = standalone && [primary, ...sec].every(t =>
          Object.entries(lock.value).every(([k, value]) => value === t[k]));
        const selected = alternatives.find(t => t.position === cuePosition);
        const unchanged = via === "SEC" && selected && lock.evidence ===
          hash([credit(primary), credit(inputs.SEC.tracks[cuePosition - 1])]);
        Object.assign(saved, { via, at, ...(cuePosition && { cuePosition }),
          changed: !agrees && !unchanged && lock.evidence !== evidence });
      }
      if (lock || editable(track)) {
        saved.choice = target("track", { position, primary, alternatives, evidence, track });
      }
      row.saved = saved;
      return saved;
    }
    if (i.comparison) {
      const c = i.comparison;
      i.pending = i.handled = 0;
      for (const group of c.groups) {
        for (const row of group.sec) Object.assign(row, fields(inputs.SEC.tracks[row.position - 1]));
        for (const row of group.pri) {
          const saved = addPlay(row, group.sec);
          if (saved?.changed) i.changed = true;
          if (saved?.via) i.handled++;
          else i.pending++;
        }
      }
      if (i.handled && !i.pending && !i.changed && !c.truncated && !i.rejected?.length && !i.reason &&
          c.groups.every(g => g.pri.length && g.pri.length === g.sec.length)) i.reviewed = true;
    }
    for (const [index, track] of entry.tracklist.entries()) {
      if (!track.manualCredit || included.has(index + 1)) continue;
      const row = publicCredit(inputs.PRI.tracks[track.primaryPosition - 1], track.primaryPosition);
      const sec = track.secondaryPosition ? [publicCredit(inputs.SEC.tracks[track.secondaryPosition - 1], track.secondaryPosition)] : [];
      const saved = addPlay(row, sec, true);
      (i.controls ??= []).push(row);
      if (saved.changed && !i.checked) i.reviewed = false;
    }
    if (i.code === "manual") i.reviewed = !i.controls?.some(t => t.saved.changed);
  }
  return { issues, targets };
}

function requireValid(ok) {
  if (!ok) throw Error("Invalid or outdated choice");
}
function changeCredit(target, command, at) {
  const { track, primary, alternatives, evidence, entry } = target;
  const { action: via, position, artist, song } = command;
  const original = automaticCredit(track);
  const result = { ...original };
  if (via === "undo") {
    requireValid(track.manualCredit);
    return result;
  }
  let value;
  if (via === "edit") {
    requireValid(editable(track) && creditText(artist) && creditText(song));
    value = { ...track.manualCredit?.value };
    if (artist !== track.artist) value.artist = artist;
    if (song !== track.title) value.title = song;
    requireValid(Object.keys(value).length);
  } else if (via === "keep") {
    requireValid(track.manualCredit);
    return { ...track, manualCredit: { ...track.manualCredit, evidence, at } };
  } else {
    requireValid(via === "PRI" || via === "SEC" && alternatives.some(t => t.position === position));
    const source = via === "PRI" ? primary : entry.trackSources.SEC.tracks[position - 1];
    requireValid(editable(source));
    value = credit(source);
  }
  const base = Object.fromEntries(Object.keys(value).map(k => [k, original[k]]));
  return Object.assign(result, value, { manualCredit: { via, at, base, value,
    evidence: via === "SEC" ? hash([credit(primary), value]) : evidence,
    ...(via === "SEC" && { cuePosition: position }) } });
}

// Only called on an isolated in-memory candidate. A stale or invalid item
// rejects the entire submitted batch before any file is promoted.
export function applyReviews(snapshot, batch, now, review = new Map()) {
  const { episodes, shows, monitoring } = snapshot;
  // In a newly generated report the latest run can share objects with the
  // current issue list. The historical findings must remain as observed.
  monitoring.issues = monitoring.issues.map(i => ({ ...i }));
  const entries = [...episodes, ...shows.shows.flatMap(s => s.occurrences ?? [])];
  const { targets } = reviewModel(monitoring, entries, now);
  const at = now.toISOString(), touched = new Set();
  requireValid(typeof batch?.ref === "string" && /^[a-f0-9]{32}$/.test(batch.ref) &&
    batch.ref !== monitoring.lastReview?.ref && Array.isArray(batch.changes) &&
    batch.changes.length > 0 && batch.changes.length <= 100);
  for (const command of batch.changes) {
    const { choice, action, position } = command;
    const target = targets.get(choice);
    requireValid(target && targets.delete(choice));
    const allowed = ["choice", "action", ...({ edit: ["artist", "song"], SEC: ["position"], edition: ["position"] }[action] ?? [])];
    requireValid(Object.keys(command).every(k => allowed.includes(k)));
    const { entry, issue, type } = target;
    if (type === "warning") {
      if (action === "review" && !issue.checked) issue.checked = { at, ref: target.evidence };
      else if (action === "reopen" && issue.checked) delete issue.checked;
      else requireValid(false);
      continue;
    }
    const id = key(entry);
    if (!review.has(id)) review.set(id, new Set());
    if (type === "edition") {
      if (action === "undo") {
        requireValid(entry.manualEdition);
        delete entry.manualEdition;
      } else {
        const row = target.list[position - 1];
        requireValid(action === "edition" && Number.isInteger(position) && row?.ref && row.title !== "(title withheld)");
        entry.manualEdition = { ref: row.ref, title: row.title, at,
          evidence: editionEvidence(issue.countCandidates, target.list) };
      }
      review.get(id).add("edition");
    } else {
      entry.tracklist[target.position - 1] = changeCredit(target, command, at);
      review.get(id).add(target.position);
      touched.add(entry);
    }
  }
  for (const entry of touched) {
    const used = new Set();
    for (const { manualCredit: choice } of entry.tracklist) {
      if (choice?.via !== "SEC") continue;
      const current = entry.trackSources.SEC?.tracks[choice.cuePosition - 1];
      if (!current || current.artist !== choice.value.artist || current.title !== choice.value.title) continue;
      requireValid(!used.has(choice.cuePosition));
      used.add(choice.cuePosition);
    }
    entry.trackSources.applied = signature(entry.tracklist);
  }
  monitoring.lastReview = { ref: batch.ref, at, count: batch.changes.length };
  return review.size > 0;
}
