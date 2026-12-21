"use strict";

// The monitor can prepare a batch. Only an authenticated owner dispatch on
// GitHub can publish it. Never put a credential or draft in a URL.
const reviews = (() => {
  const storage = "tbt-review-v1";
  const drafts = new Map(), targets = new Map(), redraw = new Map();
  let ref, dialog;
  const button = (label, click, style) => {
    const control = node("button", label, style);
    control.onclick = click;
    return control;
  };
  const credit = t => t.artist ? t.artist + " – " + t.song : t.title;
  function open(title, subtitle) {
    const heading = node("h2", title);
    heading.id = "dialogTitle";
    const row = node("div", null, "row");
    row.append(node("span", subtitle, "muted"), button("Close", () => dialog.close(), "compact"));
    dialog.replaceChildren(row, heading);
    if (!dialog.open) dialog.showModal();
  }
  function refresh() {
    $("draftbar").hidden = !drafts.size;
    $("draftCount").textContent = drafts.size + (drafts.size === 1 ? " unsaved change" : " unsaved changes");
    const edited = new Set([...drafts.keys()].map(id => targets.get(id)));
    for (const key of new Set(targets.values())) {
      $("issue-" + key)?.classList.toggle("has-draft", edited.has(key));
    }
    try {
      if (drafts.size) sessionStorage.setItem(storage, JSON.stringify({ ref, items: [...drafts] }));
      else sessionStorage.removeItem(storage);
    } catch { /* Drafts still work in this tab without browser storage. */ }
  }
  function update(choice, action, label, fields = {}) {
    if (action) drafts.set(choice, { label, command: { choice, action, ...fields } });
    else drafts.delete(choice);
    ref = [...crypto.getRandomValues(new Uint8Array(16))].map(n => n.toString(16).padStart(2, "0")).join("");
    redraw.get(choice)?.();
    refresh();
  }
  function bind(choice, render) {
    const paint = () => render(drafts.get(choice));
    redraw.set(choice, paint);
    paint();
  }
  function init(data) {
    dialog = $("decision");
    for (const i of data.issues) {
      if (i.choice) targets.set(i.choice, i.key);
      if (i.manualEdition) targets.set(i.manualEdition.choice, i.key);
      for (const row of [...(i.comparison?.groups.flatMap(g => g.pri) ?? []), ...(i.controls ?? [])]) {
        if (row.saved?.choice) targets.set(row.saved.choice, i.key);
      }
    }
    try {
      const previous = JSON.parse(sessionStorage.getItem(storage));
      if (previous && previous.ref === data.lastReview?.ref) {
        $("receipt").hidden = false;
        $("receipt").append("Published your " + data.lastReview.count +
          (data.lastReview.count === 1 ? " change on " : " changes on "), time(data.lastReview.at));
        $("receipt").className = "healthy";
      } else if (previous) {
        ref = previous.ref;
        for (const [id, item] of previous.items) drafts.set(id, item);
      }
    } catch { drafts.clear(); }
    refresh();
    $("save").onclick = save;
  }

  function warning(box, i) {
    if (!i.choice || i.reviewed && !i.checked) return;
    const row = node("div", null, "review-row");
    box.append(row);
    bind(i.choice, draft => {
      row.replaceChildren();
      if (draft) {
        row.append(node("b", "Draft · " + (i.checked ? "Reopen" : "Reviewed"), "warning"),
          button("Undo draft", () => update(i.choice), "compact"));
      } else {
        const label = i.checked ? "Reopen" : i.comparison ? "Mark whole warning reviewed" : "Mark reviewed";
        row.append(button(label, () => update(i.choice, i.checked ? "reopen" : "review",
          subject(i) + " · " + label + " · " + explain(i).title)));
      }
      const note = node("small");
      if (i.checked) note.append("Reviewed ", time(i.checked.at), ". ");
      note.append("Checks continue on schedule. New evidence brings this back. No credits change.");
      row.append(note);
    });
  }

  function editions(box, i) {
    const edition = i.manualEdition;
    if (!edition) return;
    const section = node("div", null, "panel");
    box.append(section);
    bind(edition.choice, draft => {
      section.replaceChildren(node("h3", "CueNation edition"));
      if (edition.at) {
        const saved = node("small", "Chosen ");
        saved.append(time(edition.at), " · ", edition.title);
        section.append(saved);
      }
      if (draft) {
        section.append(node("p", "Draft · " + draft.label, "warning"), button("Undo draft", () => update(edition.choice)));
      } else {
        if (edition.pending) {
          section.append(node("small", "Choose only the matching recording. The updater will check it on the next eligible run."));
          const options = node("div", null, "choices");
          i.listings.forEach((listing, index) => {
            if (listing.title === "(title withheld)") return;
            const pick = button(null, () => update(edition.choice, "edition", subject(i) + " · Use " + listing.title,
              { position: index + 1 }));
            pick.append(node("b", "Use edition " + (index + 1)), node("span", listing.title));
            options.append(pick);
          });
          section.append(options);
        }
        if (edition.at) section.append(button("Remove edition preference", () => update(edition.choice,
          "undo", subject(i) + " · Remove edition preference and retain imported credits"), "compact"));
      }
    });
  }

  function play(box, i, primary, alternatives) {
    const t = primary.saved;
    if (!t?.choice) return;
    const row = node("div", null, "decision");
    box.append(row);
    const name = subject(i) + " · Track #" + t.position;
    function choose() {
      open("Track #" + t.position, subject(i));
      dialog.append(node("p", "Saved · " + credit(t)), node("small",
        "Choose the same play in the other list only if you recognize it. Track order and times stay unchanged."));
      const options = node("div", null, "choices");
      dialog.append(options);
      function add(action, text, fields) {
        update(t.choice, action, name + " · " + text, fields);
        dialog.close();
      }
      function option(label, source, action, fields) {
        if (!source.artist) return;
        const b = button(null, () => add(action, label + " · " + credit(source), fields));
        if (action === "SEC") {
          const taken = i.comparison.groups.flatMap(g => g.pri).map(row => row.saved).find(other => {
            if (!other || other === t) return false;
            const cmd = drafts.get(other.choice)?.command;
            if (cmd && cmd.action !== "keep") return cmd.action === "SEC" && cmd.position === source.position;
            return other.cuePosition === source.position && credit(other) === credit(source);
          });
          if (taken) {
            label += " · Already chosen for #" + taken.position;
            b.disabled = true;
          }
        }
        b.append(node("b", label), node("span", credit(source)));
        options.append(b);
      }
      if (t.changed) option("Keep my choice", t, "keep");
      option("Use primary #" + primary.position, primary, "PRI");
      for (const other of alternatives) option("Use CueNation #" + other.position, other, "SEC", { position: other.position });
      if (t.artist) {
        const edit = details("Edit artist or title");
        const current = drafts.get(t.choice)?.command;
        function field(label, value) {
          const wrap = node("label", label);
          const input = node("input");
          input.maxLength = 200;
          input.value = value;
          wrap.append(input);
          edit.append(wrap);
          return input;
        }
        const artist = field("Artist", current?.artist ?? t.artist);
        const song = field("Track title and version", current?.song ?? t.song);
        const error = node("small", "", "warning");
        error.setAttribute("role", "alert");
        edit.append(node("small", "Only changed fields are locked. Enter public credits only."), error,
          button("Add edit", () => {
            const values = [artist.value.trim(), song.value.trim()];
            if (values.some(v => !/^[\p{L}\p{M}\p{N} .,:+&()#–—'’"!?%/_\[\]*-]+$/u.test(v) ||
                /https?:|www\.|\/\/|^\/|\/\.|token|cookie|secret|authorization|bearer|password|api[ _-]?key|[a-z0-9_-]{26}/i.test(v))) {
              error.textContent = "Enter both credits as plain text without links or private details.";
              return;
            }
            if (values[0] === t.artist && values[1] === t.song) {
              error.textContent = "Change the artist or title first.";
              return;
            }
            add("edit", "Edit · " + values.join(" – "), { artist: values[0], song: values[1] });
          }, "primary"));
        if (current?.action === "edit") edit.open = true;
        dialog.append(edit);
      }
      if (t.via) {
        dialog.append(node("p", "Undo restores the current automatic credit and releases your lock.", "muted"),
          button("Undo saved choice", () => add("undo", "Restore automatic credit")));
      }
      dialog.append(node("small", "Nothing is published until you confirm the batch on GitHub."));
    }
    bind(t.choice, draft => {
      const info = node("div");
      info.append(node("b", "Saved #" + t.position + " · " + credit(t)));
      if (t.via) {
        const via = t.via === "SEC" ? "CueNation #" + t.cuePosition : t.via === "PRI" ? "primary" : "edited";
        const status = node("small", "Manually protected · " + via + " · ", "healthy");
        status.append(time(t.at));
        info.append(status);
        if (t.changed) info.append(node("small", "Source information changed. Your choice is still in place.", "warning"));
      }
      if (draft) {
        info.append(node("small", "Draft · " + draft.label.slice(name.length + 3), "warning"),
          button("Undo draft", () => update(t.choice), "compact"));
      }
      row.replaceChildren(info, button(draft ? "Change draft" : t.via ? "Review choice" : "Choose credit", choose, "choose"));
    });
  }

  function save() {
    open("Review & save", "Unpublished changes");
    let stale = false;
    for (const [choice, item] of drafts) {
      const row = node("div", null, "row batch-item");
      const label = node("span", item.label);
      if (!targets.has(choice)) {
        stale = true;
        label.append(node("small", "The report changed. Remove this draft and check the latest evidence.", "warning"));
      }
      row.append(label, button("Remove", () => {
        update(choice);
        if (drafts.size) save();
        else dialog.close();
      }, "compact"));
      dialog.append(row);
    }
    if (stale) return;
    const changes = [...drafts.values()].map(item => item.command);
    const batch = JSON.stringify({ ref, changes });
    if (changes.length > 100 || new TextEncoder().encode(batch).length > 60000) {
      dialog.append(node("p", "Save up to 100 choices at once. Remove some items before continuing.", "warning"));
      return;
    }
    dialog.append(node("p", "One GitHub confirmation publishes this batch. Everything in it is public."));
    const steps = node("ol");
    for (const step of ["Copy the batch and open GitHub below.", "Choose Run workflow on main, paste into the single field and press Run workflow.",
      "After GitHub finishes, refresh this page to see the published choices."]) steps.append(node("li", step));
    const copy = node("a", "Copy & open GitHub ↗", "primary");
    copy.href = "https://github.com/" + repo + "/actions/workflows/review.yml";
    copy.target = "_blank";
    copy.rel = "noopener noreferrer";
    const status = node("small");
    status.setAttribute("role", "status");
    const fallback = details("Copy manually");
    const field = node("textarea");
    field.value = batch;
    field.readOnly = true;
    field.setAttribute("aria-label", "Choices for GitHub");
    field.onclick = () => field.select();
    fallback.append(field);
    copy.onclick = async () => {
      try {
        await navigator.clipboard.writeText(batch);
        status.textContent = "Copied. Your choices still need confirmation on GitHub.";
      } catch {
        fallback.open = true;
        field.select();
        status.textContent = "Automatic copying unavailable. Copy the selected text and paste it on GitHub.";
      }
    };
    const actions = node("div", null, "actions");
    actions.append(copy, button("Refresh report", () => location.reload()));
    dialog.append(steps, actions, status, fallback);
  }

  return { init, warning, editions, play, credit };
})();
