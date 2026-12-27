# Data maintenance and source notes

[Current publishers](MAIN_UPDATE_WORKFLOW.md#sources-and-weekly-schedule) · [Source checks](docs/MAIN_UPDATE_VERIFICATION.md) · [Development and troubleshooting](docs/HANDOFF.md) · [Release history](CHANGELOG.md)

The repository is the database. A fresh clone contains the archive, schedule and monitoring history. Temporary display metadata is optional. Historical research is separate from the [twice-daily writer](MAIN_UPDATE_WORKFLOW.md).

## Where the data lives

| File under `data/` | Authority |
| --- | --- |
| `shows.json` | All 17 shows with ID, name, host, category and hex `color`. Active shows keep their rules, `firstSlot`, `activatedAt` and legacy `coverage`. Closed shows carry `debut` and `finale` without scheduled slots. Electric for Life also has `finalNumber: 120`. |
| `episodes_<id>.json` | One array per [registered show](shows.js), including a plain `[]` for archives awaiting a backfill. Keep each slot, replay, credit, timestamp and flag on the same record throughout its life. |
| `monitoring.json` | Writer-owned runs, issues, video checkpoints and display digest. Never manufacture a successful check or clear a warning by hand. |

Use the stable lowercase show ID in each filename. For example, all ASOT records belong in [episodes_asot.json](data/episodes_asot.json). The [file helpers](scripts/episode-files.mjs) combine the arrays in registry order for cross-show checks. A missing or unregistered file, a combined archive or a row belonging to another show blocks publication.

Pages derives `episodeDigests` and each show’s `years` from the episode files. Leave both out of the editable roster. A year enters the index once, with the first uncancelled saved tracklist. Upcoming slots, pending lists and empty files contribute no circles. The index keeps disabled shows visible without loading their episodes.

## Review status

Use the same two states for all episodes. **Unverified** is the default. **Verified** means a person or an authorized agent explicitly listed the item in `verified`. Automatic checks never grant it. Do not infer verification from age, a source, a successful API check, a legacy correction or a `resolution`. Retire old `review` objects and blanket manual locks. Keep evidence and every prior correction.

`manual` records which values a person or agent corrected. It is independent of verification. Both protect only the named values. Skip verified items on future backfills. Preserve manual values, check any still unverified and ask before overriding them. Leave unresolved work unverified and report it to the owner.

| Where | Example | Meaning |
| --- | --- | --- |
| Episode | `"verified": ["guest", "date"]` | Only those details are accepted. The start time may still update. |
| Episode | `"verified": ["episode"]` | All episode details and replays are accepted. Credits and times are separate. |
| Episode | `"verified": ["tracklist", "timestamps"]` | All ordered credits and all times. Use either scope alone for a partial review. |
| Track | `"manual": ["artist"], "verified": ["artist", "startSeconds"]` | Corrected and confirmed artist plus one confirmed timestamp. Other credits remain open. |
| Episode | `"verified": ["youtube-short:…"]` | Only the specified short recording is accepted. Use the exact flag from Monitoring. |

Use each field once. Omit empty arrays. [Allowed fields and protections](scripts/review.mjs) include individual track `artist`, `title`, `label`, `guest`, `feature`, `section` and `startSeconds`. Whole-list credit and timing approvals are independent. For an assisted ID match, keep the original credit, citations and check date under `resolution`. List the edited fields under `manual`. Add `verified` for fields explicitly accepted by the owner or authorized agent. Older documented ID resolutions retain their credit and appear in Edits without gaining verification. When the official list changes, retain protected values only at their supported positions. Hold the list and warn if the match, order or timing is unsafe. Keep the 15-day collection limit and the historical source boundary. Neither implies verification.

### Verify or undo a warning

In [Findings](https://lgprgr.github.io/trance-broadcast-tracker/monitoring.html#findings), choose **Open**, **Verified** or **Edits**, then **Review**. Compare the evidence and publisher first. Select only what you checked.

| Choice | Effect |
| --- | --- |
| Verify this deviation | Accepts only that recording and direction or list source and count in the episode’s `verified`. The same observation remains under Verified with dates and count. Checks continue. A normal result closes it. A different exception needs its own decision. |
| Mark this finding checked | Records the decision on the current issue in `monitoring.json`. Changed evidence, a recurrence after recovery or escalation reopens it. Maintenance failures require recovery. |
| Review saved fields | Protects the selected values on an episode or track in its show file. Expand a credit to verify one field. This leaves the warning itself open unless you accept it separately. |
| Edits | Shows corrections and original ID evidence. Select verified fields here too. Expected differences are logged quietly. Unsafe matches still warn. |
| Undo | Removes the selected acceptance. A manual change and its evidence remain. |
| Save missing episode details | Only for a missing, private or unplayable YouTube video. Fill blank title, guest or edition from independent evidence. These become public `manual` fields. Leave unknowns blank. This does not restore a recording or suppress an alert. |

Select across pages, choose **Copy changes**, then open [Update episode data](https://github.com/lgprgr/trance-broadcast-tracker/actions/workflows/update-data.yml). Choose **Run workflow** on `main`, paste into **Review batch** and confirm once. The page cannot write. Selections survive tab changes within Monitoring until you clear or reload. Only repository writers can submit. A stale or invalid selection rejects the entire batch. Refresh after deployment.

An authorized agent can apply the batch in a disposable copy or use the exact deviation flag from the staged report for the matching episode and [validate the edit](#validate-an-archive-edit). Keep every unrelated flag. Never rewrite run history. Use the assisted backfill procedure for corrections.

## Backfill or correct data

1. Agree the show, dates, missing fields and allowed evidence. Start from current `main` in a [disposable copy](docs/HANDOFF.md#check-and-preview). Record the baseline commit. Work in small show/year batches. Keep research downloads and scratch files outside Git.
2. Compare the publisher’s index with all entries in the show’s file. Include hidden slots, alternate parts, cancellations and skipped weeks. The query below lists existing work. A missing episode requires an independent coverage check. Review [known exceptions](#archive-notes) before assuming a gap.
3. Match by `id` for managed entries and by `show` plus `number ?? date` for legacy entries. Check the provider identity as well. Preserve the original local air date or podcast release day, even when uploaded later. A moved broadcast keeps its `originalDate` and ID. Use `number: null` for dated specials and GDJB. Keep `specialNumber` for display only.
4. Fill gaps first. Compare sources manually when authorized. Check title, edition, guest boundaries, artist, version and label. Preserve order, genuine repeats, partial IDs, features and previous citations. Document conflicts separately. Keep unresolved credits as `ID`. A resolved ID retains `resolution.original` with artist and title, `resolution.sources` and ISO `resolution.checkedAt`.
5. Save historical evidence in `sources`. Reserve `tracklistSource` for the designated official list. Preserve existing evidence. For an approved manual list on a managed slot without an official list, retain citations and protect the reviewed tracklist. Update that same record in place, remove any pending-only `hidden` flag and check the two future slots. Never duplicate it.
6. [Validate the edit](#validate-an-archive-edit). Compare changed keys, credited positions, replay IDs and unresolved counts against the baseline. Repeat the import in the copy and require no duplicate or unrelated changes. Update [coverage tests](scripts/archive.test.mjs) from verified evidence. Keep accepted changes and their tests together. Report reviewed ranges, exceptions and the next unreviewed item so work can resume.

For example, find work for ASOT in 2026. Each result lists only the unverified scopes. Within each scope, skip individual verified fields and preserve manual edits.

```sh
jq -c --arg show asot --arg year 2026 '
  .[]
  | select(.show == $show and ((.date // .originalDate // "") | startswith($year)))
  | . as $e | ["episode","tracklist","timestamps"]
  | map(. as $scope | select((($e.verified // []) | index($scope)) == null))
  | select(length > 0)
  | {key: ($e.id // $e.number // $e.date), date: $e.date, archived: ($e.tracklist != null), check: .}
' data/episodes_asot.json
```

### Count open fields across shows

Run this read-only check from the repository root. Replace `asot` with a show ID. It counts populated reviewable fields on uncancelled records with a saved list. A whole episode approval covers details, a tracklist approval covers credits, and a timestamps approval covers start times. A map or recording object counts once. A manual change alone stays open. Do not count a whole scope again on top of the fields it covers.

```sh
node --input-type=module - asot <<'JS'
import { readFileSync } from "node:fs";
import { details } from "./scripts/review.mjs";
import { creditFields } from "./scripts/decisions.mjs";
const show = process.argv[2];
const rows = JSON.parse(readFileSync("data/episodes_" + show + ".json"));
const fields = {};
let lists = 0, episodes = 0, tracks = 0, total = 0;
function count(entry, item, keys, prefix) {
  let open = 0;
  for (const key of keys) {
    const scope = item === entry ? "episode" : key === "startSeconds" ? "timestamps" : "tracklist";
    if (item[key] == null || item[key] === "" || entry.verified?.includes(scope) ||
        item.verified?.includes(key)) continue;
    const name = prefix + key;
    fields[name] = (fields[name] ?? 0) + 1;
    open++;
  }
  return open;
}
for (const entry of rows) {
  if (!entry.tracklist || entry.status === "CANCELLED") continue;
  lists++;
  let open = count(entry, entry, details, "episode.");
  for (const track of entry.tracklist) {
    const n = count(entry, track, creditFields, "track.");
    if (n) tracks++;
    open += n;
  }
  if (open) episodes++;
  total += open;
}
console.log({ show, lists, episodes, tracks, total, fields });
JS
```

Report missing episodes, absent lists, blank credits, missing replays and untimed plays separately. An ID in a saved artist or title is already an open field. A missing timestamp has no saved value to verify. Count zero seconds as a real time. A field count measures remaining review work, not errors. Monitoring groups several fields into one row and can show an edit in both Edits and Verified.

### Compare editions and credits

- Match the broadcast by date, publisher, edition and stable recording ID. Check renamed posts, reused numbers and separately dated parts. Distinguish a radio broadcast from a longer event stream, a rebroadcast, a preview or a guest set. A reliable secondary listing can support an authorized correction without becoming a scheduled source.
- Compare ordered tracks around each gap. Check the preceding and following credits, handovers and repeats. A count match can hide a missing opener and a duplicated track. Keep countdowns in air order. Confirm a guest boundary separately from the guest’s name. Keep the host’s outro outside a guest set.
- Check alternate spellings, initials, diacritics, featured artists and remix names against publisher and release credits. Keep aliases and distinct versions when the evidence supports them. A known artist does not identify an unknown mix. Preserve the original credit and sources on ID resolutions.
- Check the timeline of the linked recording. Re-uploads and shortened editions can shift every chapter. Never copy offsets from a different cut or interpolate a gap. For multipart replays, the optional `mixcloudDurations` map uses the exact keys of `mixcloud` and positive whole seconds per upload. Review links and lengths separately. Partial recordings cannot establish the broadcast length.
- Before transferring changes, match each previous play to its new position, including shifts after insertions. Check existing citations, resolutions, times and protected fields survived. Review the first open item and representative corrections in the desktop and phone previews. Recount open fields after the repeat import.

### Listening links and credits

- Check [validation](scripts/snapshot.mjs), [recording tests](scripts/recordings.test.mjs) and the browser’s `replayLinks`, `renderTracklist` and `hasChapter`. Examples include ASOT 1308 for an article, ABGT 708 for explicit seconds and GDJB 2026-12-17 for podcast metadata.
- A YouTube replay uses `broadcast.videoId`. Check the official channel, edition, length and any split parts. A `podcast` stores the approved enclosure URL, hashed GUID and duration. `mixcloud` and `archiveAudio` map part labels to verified URLs. Keep live players separate. Never store Spotify search URLs.
- Store supplied `startSeconds` as increasing, nonnegative whole seconds. Zero is valid. Preserve gaps. Check the matching recording and duration. Never transfer offsets across editions or estimate missing times. Historical credits can be useful without a replay.
- Reuse [credit parsers](scripts/credits.mjs), [GDJB sections](scripts/gdjb.mjs) and [feed parsers](scripts/parsers.mjs) for candidate extraction. [matchMixcloud](scripts/recordings.mjs) mutates a working array of ASOT/ABGT candidates. Inspect every match. Unnumbered Group Therapy specials require independent evidence.

### ASOT review through December 24, 2026

The review from the [pilot](https://www.mixesdb.com/w/2001-05-18_-_Armin_van_Buuren_-_A_State_Of_Trance_0000) through 1309 covered 1,325 broadcasts including the 15 separately dated continuations. Start from the fields still open in the JSON. The first disputed credit is Moogwai’s “The Labyrinth” at pilot position 12. The cue and archive listings disagree on the part. Episode 1 still has open version credits at positions 9 and 12.

Check the ASOT article and corresponding official recording first. Compare the dated sources in each entry, including CueNation and MiroPPB, for omitted sets, later identifications and guest boundaries. Keep the radio running order. Do not transfer cue times between edits. Verify `startSeconds` against chapters for the exact video ID. Leave times open when the chapter list runs past the recording, the recording is unavailable or a mix cannot be aligned.

- [550](https://www.astateoftrance.com/episode-550/) includes studio takeovers. The London event sets alone do not cover the saved radio sequence. The [secondary listing](https://miroppb.com/ASOT/550) remains in sources. The replay is open.
- [1205](https://www.astateoftrance.com/listen-now-asot-1205/) is the 2024 Year Mix. The publisher labelled its [Mixcloud upload](https://www.mixcloud.com/ArminvanBuuren/a-state-of-trance-episode-1206-year-mix-2024-armin-van-buuren/) 1206. Keep the separate regular upload with 1206.
- [1240](https://www.astateoftrance.com/listen-now-a-state-of-joris-voorn/) continues into Joris Voorn’s set. For [1262](https://www.astateoftrance.com/listen-now-asot-1262/), CueNation and the [video chapters](https://www.youtube.com/watch?v=LrLdMMrDjQU) place “Needed U” before “Diskotek” and list “Plural” once. The published extra “5 Steve Allen” row is a duplicate.
- 1309 uses the [CueNation countdown](https://cuenation.com/?page=tracklist&folder=asot&filename=Armin+van+Buuren+-+A+State+of+Trance+1309.cue) and [dated archive](https://miroppb.com/ASOT/1309) while the official article is missing. Keep the closing Christmas track. Only one listing includes three personal top fives, so their status as separate plays remains open. Preserve the managed slot and compare any later official list before replacing the assisted order.

## Validate an archive edit

After an approved archive or schedule edit, including a replay-only correction, update `shows.json` in the disposable copy. Keep `checkedAt` unchanged because a manual edit does not check publishers. Run the checks there and again after transferring just the reviewed files.

```sh
node --input-type=module <<'JS'
import { readFileSync, writeFileSync } from "node:fs";
const file = "data/shows.json";
const manifest = JSON.parse(readFileSync(file, "utf8"));
manifest.updatedAt = new Date().toISOString();
writeFileSync(file, JSON.stringify(manifest, null, 2) + "\n");
JS
npm test
node scripts/check-data.mjs
bash scripts/stage-data.sh "$(mktemp -d)"
```

For unattended collection only, pass the directory of previous show files as the second staging argument. This enforces historical and field protections. Use the approved state after any review batch as the baseline.

## Browser statistics

The browser calculates [annual rankings](README.md#find-a-track) for the selected year from the enabled episode files. Correct the relevant episode file and [validate the edit](#validate-an-archive-edit). Both workflows test the browser rules and validate the archive before publication. Pages includes per-show checksums.

- [TranceStats.annual](stats.js) counts tracklists by stored year for enabled shows. Exclude cancellations, pending slots and standard ASOT themes. Count repeats, IDs and named Year Mix pieces. Keep theme positions intact for timestamps. FSOE station intros and outros are removed during parsing.
- Match the exact normalized artist and title, preserving symbol-only titles. An ID belongs to its original episode and one-based position. Check that per-show counts sum to each row and histories reconcile in both remix modes. Search and minimum plays only limit the displayed rows.
- Use the full enabled history for first appearances, labels, streaks and [badges](README.md#what-the-badges-mean), even for series that ended before the selected year. A correction to an earlier year can change later debuts. Moving the two visible cards leaves the selection unchanged.

## Archive notes

These are historical sources and exceptions. They do not authorize scheduled fallback collection. See [detailed import notes and original links](https://github.com/lgprgr/trance-broadcast-tracker/blob/c5bf3e3ad857e40cfd5f38ca06bc10f4d378d7cc/MAINTENANCE.md#trance-around-the-world) for individual broadcasts, artwork and past import counts. Check current data and [annual fixtures](scripts/archive.test.mjs) before changing coverage.

| Series | Preserve |
| --- | --- |
| ASOT | Pilot on May 18, 2001. Episodes 1–16 aired Fridays, then Thursdays with breaks. Use `earlyAsotDate`, `asotUrl` and the confirmed air date. Posts can reuse slugs. Multiweek later parts are dated separately. Episode 400 is one continuous broadcast. Keep countdown air order and exclude unrelated festival sets. |
| TATW and ABGT | TATW 1–450 plus 169.5 and 349.5. On November 10, 2012 the guests belong to TATW 450 and the closing set to ABGT 001. Retain both shows, their shared host column and distinct plays. Match multipart TATW audio by part. Preserve Saturday concerts and same-week specials. |
| GDJB | Early coverage is partial. Historical weeks start Mondays before March 2005, then Thursdays. Missing lists on 2005-10-27, 2008-12-25 and 2017-12-21 are unconfirmed gaps. Preserve the weekly coverage anchor 2025-01-02. Check guest numbering and exclude duplicate compilations. |
| FSOE | Monthly, then weekly in 2008, Wednesdays from 500. Keep anniversary sets for 300, 350 and 400 separately dated. Check custom article slugs and guest tracks. Preserve earlier CueNation citations. |
| Magic Island | Closed. Keep the breaks on 2009-09-25 and 2010-01-01, both parts of 200 on separate dates and the second part unnumbered. Check both hours and show names for Roger Shah uploads. |
| New archives | `cc`, `cl`, `si`, `gep` and `efl` start empty. Preserve the [documented transitions, dates and artwork credits](docs/MAIN_UPDATE_VERIFICATION.md#timeline-and-artwork). Electric for Life ends at 120. Exclude the later festival uploads. |
| Later additions | Every series has a documented [premiere](docs/MAIN_UPDATE_VERIFICATION.md#timeline-and-artwork) in [shows.js](shows.js), even before backfill. Preserve the original automation boundary when importing earlier episodes. |

## YouTube video refresh

For permanent archive review, use the [open field count](#count-open-fields-across-shows). For video availability, use the latest saved writer report. Each recording has one checkpoint even if its episode has several links. A successful check advances the checkpoint without granting any archive flags. A reviewed recording still rotates. Changing review flags cannot clear a failed check.

**Last run** counts successful checks from discovery and dedicated requests together. Rechecking the same video does not advance first-pass coverage. Monitoring estimates the remaining scheduled runs from the archive budget after retry slots. It shows the oldest and newest successful check times and the earliest target across all videos. Delayed runs, retries and new arrivals can change the estimate. Once every recording has passed, the panel estimates a rolling cycle. There is no reset.

[Video maintenance](scripts/video-refresh.mjs) reuses discovery results and rotates through known IDs independently of the 15-day list window. The normal budget starts at 50 more IDs per run and scales with inventory. Newest unchecked entries go first, then oldest successes. Overdue entries get priority and retries have separate capacity. A failed check preserves the archive and never advances the success time. A valid but unusual runtime counts as a successful API check with a separate range warning. Repeated missing or private results hide the public YouTube and timestamp links after three observations. Keep the ID for retries. Recovery restores the links. A network error alone never removes a link.

The regular 50-ID budget includes retries, normally up to ten reserved slots while new work remains. Discovery can add more checks. **Remaining** includes both never-attempted IDs and retries with no prior success. Group persistent failures by reason before checking individual episodes. See [refresh diagnostics](docs/MAIN_UPDATE_VERIFICATION.md#diagnose-a-video-refresh-failure).

Publisher articles, feed names, independent guest and edition credits, dates, saved tracklists and timestamps survive video loss. YouTube-only display titles, guest names, editions and runtime may expire. Confirm missing labels independently using the review batch or backfill. The runtime refreshes automatically if the video returns. Never copy the API display file into permanent history.

- Checkpoints in `monitoring.json` store the recording digest and first-seen, attempted and successful times. Pages strips these. The [restore action](.github/actions/restore-video-display/action.yml) uses the exact writer run and attempt, a two-day artifact and a matching digest.
- Refreshed titles, guest labels and durations stay in ignored `data/video-display.json`. Treat artifacts and staged files as public. Target 21 days. Drop display entries after 28 days. Missing or invalid files fall back to the saved archive. A stalled deployment can leave old JSON reachable even after the browser hides it. Check the writer, artifact and Pages separately.
- Retain the [source and retention cautions](docs/MAIN_UPDATE_VERIFICATION.md#youtube-data-and-retention). Rehearse with fresh, missing and expired display data. Check the digest, visible fallback and absence of temporary values from Git.
