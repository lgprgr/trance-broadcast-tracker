# Data maintenance and source notes

[Current publishers](MAIN_UPDATE_WORKFLOW.md#sources-and-weekly-schedule) · [Source checks](docs/MAIN_UPDATE_VERIFICATION.md) · [Development and troubleshooting](docs/HANDOFF.md) · [Release history](CHANGELOG.md)

The repository is the database. A fresh clone contains the archive, schedule, frozen rankings and monitoring history. Temporary display metadata is optional. Historical research is separate from the [twice-daily writer](MAIN_UPDATE_WORKFLOW.md).

## Where the data lives

| File under `data/` | Authority |
| --- | --- |
| `shows.json` | Active shows, rules, category, `firstSlot`, `activatedAt` and legacy `coverage` boundaries. Contains no episode records. |
| `episodes_<id>.json` | One array per [registered show](shows.js), including `episodes_tatw.json` and `episodes_mi.json`. Keep each slot, replay, credit, timestamp and flag on the same record throughout its life. |
| `stats.json` | Frozen snapshot. Keep it in Git only. [Generation is paused](#rebuild-statistics). |
| `monitoring.json` | Writer-owned runs, issues, video checkpoints and display digest. Never manufacture a successful check or clear a warning by hand. |

Use the stable lowercase show ID in each filename. For example, all ASOT records belong in [episodes_asot.json](data/episodes_asot.json). The [file helpers](scripts/episode-files.mjs) combine the arrays in registry order for cross-show checks. A missing or unregistered file, a combined archive or a row belonging to another show blocks publication.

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

### Listening links and credits

- Check [validation](scripts/snapshot.mjs), [recording tests](scripts/recordings.test.mjs) and the browser’s `replayLinks`, `renderTracklist` and `hasChapter`. Examples include ASOT 1308 for an article, ABGT 708 for explicit seconds and GDJB 2026-12-17 for podcast metadata.
- A YouTube replay uses `broadcast.videoId`. Check the official channel, edition, length and any split parts. A `podcast` stores the approved enclosure URL, hashed GUID and duration. `mixcloud` and `archiveAudio` map part labels to verified URLs. Keep live players separate. Never store Spotify search URLs.
- Store supplied `startSeconds` as increasing, nonnegative whole seconds. Zero is valid. Preserve gaps. Check the matching recording and duration. Never transfer offsets across editions or estimate missing times. Historical credits can be useful without a replay.
- Reuse [credit parsers](scripts/credits.mjs), [GDJB sections](scripts/gdjb.mjs) and [feed parsers](scripts/parsers.mjs) for candidate extraction. [matchMixcloud](scripts/recordings.mjs) mutates a working array of ASOT/ABGT candidates. Inspect every match. Unnumbered Group Therapy specials require independent evidence.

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

## Rebuild statistics

**Paused.** Leave `data/stats.json` unchanged during backfills, review, collection and deployment. It can be older than the archive. Pages omits it. The tracker hides annual rankings and trophies. Episode labels, first plays and streaks still come from tracklists. Tests exercise ranking rules in memory and the offline command on disposable fixtures.

Keep the [offline generator](scripts/rebuild-stats.mjs) for a future approved rebuild. In a disposable copy, `node scripts/rebuild-stats.mjs data` reads every show file, validates the archive and writes only `stats.json` and `shows.json` with a shared new `updatedAt`. It preserves `checkedAt`. Rebuilding alone does not resume publication. Before resuming, agree the design, restore validation against current episodes, connect the writer, Pages and browser, and retest the following rules.

- [aggregateStats](scripts/credits.mjs) counts non-cancelled episodes by stored year, plus empty rows for the snapshot year and following year if needed. Count repeats and IDs. Preserve standard ASOT themes in place but exclude them from play counts. FSOE station intros/outros are removed during parsing. Named Year Mix pieces count.
- [stats.js](stats.js) shares exact artist/title identity, including the symbol-only title fallback. An ID belongs to its original episode and one-based position. Verify that per-show counts sum to each row, that annual plays equal counted positions and that other years stay unchanged. An older debut can change later badges.
- The retained ranking code applies show filters, optional remix grouping, minimum plays and search. Test exact and grouped histories, ties, labels and [badge rules](README.md#what-the-badges-mean). Trophies need a top-three rank and at least three plays. A change to presentation alone needs no archive rewrite.

## Archive notes

These are historical sources and exceptions. They do not authorize scheduled fallback collection. See [detailed import notes and original links](https://github.com/lgprgr/trance-broadcast-tracker/blob/c5bf3e3ad857e40cfd5f38ca06bc10f4d378d7cc/MAINTENANCE.md#trance-around-the-world) for individual broadcasts, artwork and past import counts. Check current data and [annual fixtures](scripts/archive.test.mjs) before changing coverage.

| Series | Preserve |
| --- | --- |
| ASOT | Pilot on May 18, 2001. Episodes 1–16 aired Fridays, then Thursdays with breaks. Use `earlyAsotDate`, `asotUrl` and the confirmed air date. Posts can reuse slugs. Multiweek later parts are dated separately. Episode 400 is one continuous broadcast. Keep countdown air order and exclude unrelated festival sets. |
| TATW and ABGT | TATW 1–450 plus 169.5 and 349.5. On November 10, 2012 the guests belong to TATW 450 and the closing set to ABGT 001. Retain both shows, their shared host column and distinct plays. Match multipart TATW audio by part. Preserve Saturday concerts and same-week specials. |
| GDJB | Early coverage is partial. Historical weeks start Mondays before March 2005, then Thursdays. Missing lists on 2005-10-27, 2008-12-25 and 2017-12-21 are unconfirmed gaps. Preserve the weekly coverage anchor 2025-01-02. Check guest numbering and exclude duplicate compilations. |
| FSOE | Monthly, then weekly in 2008, Wednesdays from 500. Keep anniversary sets for 300, 350 and 400 separately dated. Check custom article slugs and guest tracks. Preserve earlier CueNation citations. |
| Magic Island | Closed. Keep the breaks on 2009-09-25 and 2010-01-01, both parts of 200 on separate dates and the second part unnumbered. Check both hours and show names for Roger Shah uploads. |
| Later additions | Use the [publisher notes](docs/MAIN_UPDATE_VERIFICATION.md) for the six series activated without historical imports. Before adding earlier dates, set an evidenced historical `debut` in [shows.js](shows.js) so activation does not hide them. Preserve the original automation boundary. |

## YouTube video refresh

**Last run** counts successful checks from discovery and dedicated requests together. Rechecking the same video does not advance first-pass coverage. Monitoring estimates the remaining scheduled runs from the archive budget after retry slots. It shows the oldest and newest successful check times and the earliest target across all videos. Delayed runs, retries and new arrivals can change the estimate. Once every recording has passed, the panel estimates a rolling cycle. There is no reset.

[Video maintenance](scripts/video-refresh.mjs) reuses discovery results and rotates through known IDs independently of the 15-day list window. The normal budget starts at 50 more IDs per run and scales with inventory. Newest unchecked entries go first, then oldest successes. Overdue entries get priority and retries have separate capacity. A failed check preserves the archive and never advances the success time. A valid but unusual runtime counts as a successful API check with a separate range warning. Repeated missing or private results hide the public YouTube and timestamp links after three observations. Keep the ID for retries. Recovery restores the links. A network error alone never removes a link.

Publisher articles, feed names, independent guest and edition credits, dates, saved tracklists and timestamps survive video loss. YouTube-only display titles, guest names, editions and runtime may expire. Confirm missing labels independently using the review batch or backfill. The runtime refreshes automatically if the video returns. Never copy the API display file into permanent history.

- Checkpoints in `monitoring.json` store the recording digest and first-seen, attempted and successful times. Pages strips these. The [restore action](.github/actions/restore-video-display/action.yml) uses the exact writer run and attempt, a two-day artifact and a matching digest.
- Refreshed titles, guest labels and durations stay in ignored `data/video-display.json`. Treat artifacts and staged files as public. Target 21 days. Drop display entries after 28 days. Missing or invalid files fall back to the saved archive. A stalled deployment can leave old JSON reachable even after the browser hides it. Check the writer, artifact and Pages separately.
- Retain the [source and retention cautions](docs/MAIN_UPDATE_VERIFICATION.md#youtube-data-and-retention). Rehearse with fresh, missing and expired display data. Check the digest, visible fallback and absence of temporary values from Git.
