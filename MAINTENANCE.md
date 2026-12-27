# Data maintenance and source notes

[Current publishers](MAIN_UPDATE_WORKFLOW.md#sources-and-weekly-schedule) · [Source checks](docs/MAIN_UPDATE_VERIFICATION.md) · [Development and troubleshooting](docs/HANDOFF.md) · [Release history](CHANGELOG.md)

The repository is the database. A fresh clone contains the archive, schedule and monitoring history. Temporary display metadata is optional. Historical research is separate from the [twice-daily writer](MAIN_UPDATE_WORKFLOW.md).

## Where the data lives

| File under `data/` | Authority |
| --- | --- |
| `shows.json` | The [show settings](#show-settings) for all 17 series and the archive version. |
| `episodes_<id>.json` | One array per [registered show](shows.js), including a plain `[]` for archives awaiting a backfill. Keep each slot, replay, credit, timestamp and flag on the same record throughout its life. |
| `monitoring.json` | Writer-owned runs, issues, video checkpoints and display digest. Never manufacture a successful check or clear a warning by hand. |

Use the stable lowercase show ID in each filename. For example, all ASOT records belong in [episodes_asot.json](data/episodes_asot.json). The [file helpers](scripts/episode-files.mjs) combine the arrays in registry order for cross-show checks. A missing or unregistered file, a combined archive or a row belonging to another show blocks publication.

Pages derives `episodeDigests` and each show’s `years` from the episode files. Leave both out of the editable roster. A year enters the index once, with the first uncancelled saved tracklist. Upcoming slots, pending lists and empty files contribute no circles. The index keeps disabled shows visible without loading their episodes.

### Show settings

| Field in `shows.json` | How it is maintained |
| --- | --- |
| `updatedAt` | Change once when a show setting or any episode changes. The browser and monitor use it to identify the data version. A check with no changes leaves it alone. |
| `shows[].id`, `name`, `host`, `color`, `category` | Register the permanent file ID, official name, presenter, hex colour and type (broadcast, podcast or archive). |
| `debut`, `finale` | First air date for every show. Add the last date only for a closed series. Match [shows.js](shows.js), even with no stored episodes. Electric for Life also has a fixed limit of 120 there to reject later numbers with plausible dates. |
| `rule` | Snapshot of the regular weekday and local clock or date-only release. The writer pauses the show if the schedule in `shows.js` changes unexpectedly. All current schedules advance seven days. |
| `activatedAt` | When collection began. Exclude older unmatched releases while allowing specials before the first regular slot. |
| `firstSlot` | First regular date managed by the scheduler. Start here to rebuild missing weeks after an outage. Count moved episodes by their original dates. The 15-day limit applies separately to publisher checks. |
| `coverage.date`, `coverage.number` | Last historical list before automation for ASOT, ABGT, FSOE and GDJB. Preserve this checkpoint through backfills. ASOT must still include 1308 on 2026-12-17, even as newer lists arrive. GDJB checks consecutive weeks by date alone. |

Pages adds `checkedAt` from `monitoring.json` → `lastSave`. A manual edit cannot advance that clock. Live links belong to episodes under `streams`. A successful GDJB page check can supply a link without confirming a broadcast time.

### Shared episode format

All shows use the same optional fields. Readers supply `show` from the filename in memory. Writers omit it. A broadcast, a podcast and a closed archive can all use the same minimum record.

```json
{
  "id": "asot-2001-06-01",
  "date": "2001-06-01",
  "number": 1,
  "title": "ASOT 1"
}
```

This is an excerpt. A completed list also needs credits and citations where known. A scheduled slot can start with only its ID, date, status and expected clock.

The writer runs twice daily and prepares two regular slots per active show. It checks for replays and the designated list for 15 days after airing or release. Archived shows use the same format and receive no scheduled imports. Historical corrections are separate. See [the publisher for each show](MAIN_UPDATE_WORKFLOW.md#sources-and-weekly-schedule).

| Episode field | Where it comes from and what happens to it |
| --- | --- |
| `id` | `TranceShows.episodeId` assigns show and original day. Same-day additions get `-2`, `-3` and so on. The ID never changes. |
| `date`, `originalDate` | Start with the scheduled day. Update to the confirmed local air day or UTC podcast day. Keep the original only while different. The displayed day determines the archive year. |
| `number`, `specialNumber` | The publisher number helps match releases and check gaps. Omit if unknown. A historical identifier like TATW 349.5 is display-only. |
| `title` | Save one full name from a matched page, feed or reviewed source. Fall back to the series and number or day. A current YouTube title can replace a generic fallback on screen. |
| `special`, `extra` | Publisher wording, some unnumbered editions or a historical review can identify a special. Extra episodes sit outside the regular schedule. Both skip regular schedule comparisons and relax upper length and track-count warnings. |
| `status`, `hidden` | Managed slots start as `EXPECTED`. A confirmed event clock gives `CONFIRMED`. Explicit cancellations give `CANCELLED`. Hide unsupported regular slots after 15 days. |
| `expectedStart`, `announcedStart`, `endsAt` | Original weekly clock, publisher start and optional announced end. The actual start can supply a missing announced start. |
| `actualStart`, `actualEnd` | The official stream supplies observed times. Only this pair determines unusual airtime below the track count. |
| `releasedAt`, `guid` | A podcast feed supplies the UTC release instant. The hashed RSS item ID also identifies feed items for broadcasts. A released podcast can retain `EXPECTED`. |
| `streams.youtube`, `streams.gdjb` | Live video ID or confirmed GDJB player URL for the calendar. The replay may differ. |
| `replays.youtube` | Store the playable `videoId` and any historical `durationSeconds`. Newly fetched titles and durations expire outside Git. |
| `replays.podcast` | Validate the feed audio URL and store `url`, hashed `guid` and `durationSeconds`. The GUID associates this file with the feed item. |
| `replays.mixcloud[]`, `replays.archiveAudio[]`, `replays.soundcloud` | Reviewed archive links. Each ordered part stores `part`, `url` and optional `durationSeconds`. SoundCloud stores only `url`. |
| `tracklist`, `tracklistSource` | Keep the ordered credits and designated publisher URL. Hold shorter lists and unsafe replacements. Preserve repeats and reviewed fields. |
| `additionalSources[]` | Store extra episode evidence, such as a missing set or date. Combine with the official URL and track resolution links on screen, removing duplicates. |

| Track field | Where it comes from and what happens to it |
| --- | --- |
| `artist`, `title` | Publisher credits, including remix or version. Keep unknowns as ID. These names determine which plays count together. |
| `feature` | A designation for one play. Some shows need [known prefixes](scripts/credits.mjs). Others provide [structured text](scripts/gdjb.mjs). Missing values alone cannot establish review coverage. |
| `section`, `sectionEnd` | Publisher headings or reviewed boundaries. Name the first track of a set and mark the last with `sectionEnd: true`. Both can occur on one track. Leave uncertain boundaries unset. |
| `ytStartSeconds` | Explicit YouTube offset, including zero. The recording refresh updates unambiguous matches. Never estimate or manually verify times. |
| `resolution` | Keep the prior ID under `original.artist` and `original.title`, supporting `sources[]` and the review time `checkedAt`. Protect the corrected credit. |
| `manual[]`, `verified[]` | Used on tracks and episodes. Protect edited and accepted fields independently. See [review status](#review-status) and the [coverage backlog](MAIN_UPDATE_WORKFLOW.md#decisions-for-later). |

## Review status

Use the same two states for all episodes. **Unverified** is the default. **Verified** means a person or an authorized agent explicitly listed the item in `verified`. Automatic checks never grant it. Do not infer verification from age, a source, a successful API check, a legacy correction or a `resolution`. Retire old `review` objects and blanket manual locks. Keep evidence and every prior correction.

`manual` records which values a person or agent corrected. It is independent of verification. Both protect only the named values. Skip verified items on future backfills. Preserve manual values, check any still unverified and ask before overriding them. Leave unresolved work unverified and report it to the owner.

| Where | Example | Meaning |
| --- | --- | --- |
| Episode | `"verified": ["title", "date"]` | Only those details are accepted. The start time may still update. |
| Episode | `"verified": ["episode"]` | All episode details and replays are accepted. Credits remain separate. |
| Episode | `"verified": ["tracklist"]` | All ordered credits, including features and sections. |
| Track | `"manual": ["artist"], "verified": ["artist"]` | Corrected and confirmed artist. Other credits remain open. |
| Episode | `"verified": ["youtube-short:…"]` | Only the specified short recording is accepted. Use the exact flag from Monitoring. |

When merging reviewed details into a full title, carry verification only if it covers the full result. Retain edit protection on partial approvals. For example, a confirmed guest cannot establish an unrelated venue in the replay title.

Use each field once. Omit empty arrays. [Allowed fields and protections](scripts/review.mjs) include individual track `artist`, `title`, `feature`, `section` and `sectionEnd`. Replay scopes use provider names under `replays`. YouTube times are outside review. For an assisted ID match, keep the original credit, citations and check date under `resolution`. List the edited fields under `manual`. Add `verified` for fields explicitly accepted by the owner or authorized agent. Older documented ID resolutions retain their credit and appear in Edits without gaining verification. When the official list changes, retain protected values only at their supported positions. Hold the list and warn if the match or order is unsafe. Keep the 15-day collection limit and the historical source boundary. Neither implies verification.

### Verify or undo a warning

In [Findings](https://lgprgr.github.io/trance-broadcast-tracker/monitoring.html#findings), choose **Open**, **Verified** or **Edits**, then **Review**. Compare the evidence and publisher first. Select only what you checked.

| Choice | Effect |
| --- | --- |
| Verify this deviation | Accepts only that recording and direction or list source and count in the episode’s `verified`. The same observation remains under Verified with dates and count. Checks continue. A normal result closes it. A different exception needs its own decision. |
| Mark this finding checked | Records the decision on the current issue in `monitoring.json`. Changed evidence, a recurrence after recovery or escalation reopens it. Maintenance failures require recovery. |
| Review saved fields | Protects the selected values on an episode or track in its show file. Expand a credit to verify one field. This leaves the warning itself open unless you accept it separately. |
| Edits | Shows corrections and original ID evidence. Select verified fields here too. Expected differences are logged quietly. Unsafe matches still warn. |
| Undo | Removes the selected acceptance. A manual change and its evidence remain. |
| Save missing episode details | Only for a missing, private or unplayable YouTube video. Fill a missing or generated title from independent evidence. It becomes a public `manual` field. Leave unknowns blank. This does not restore a recording or suppress an alert. |

Select across pages, choose **Copy changes**, then open [Update episode data](https://github.com/lgprgr/trance-broadcast-tracker/actions/workflows/update-data.yml). Choose **Run workflow** on `main`, paste into **Review batch** and confirm once. The page cannot write. Selections survive tab changes within Monitoring until you clear or reload. Only repository writers can submit. A stale or invalid selection rejects the entire batch. Refresh after deployment.

An authorized agent can apply the batch in a disposable copy or use the exact deviation flag from the staged report for the matching episode and [validate the edit](#validate-an-archive-edit). Keep every unrelated flag. Never rewrite run history. Use the assisted backfill procedure for corrections.

## Backfill or correct data

1. Agree the show, dates, missing fields and allowed evidence. Start from current `main` in a [disposable copy](docs/HANDOFF.md#check-and-preview). Record the baseline commit. Work in small show/year batches. Keep research downloads and scratch files outside Git.
2. Compare the publisher’s index with all entries in the show’s file. Include hidden slots, alternate parts, cancellations and skipped weeks. The query below lists existing work. A missing episode requires an independent coverage check. Review [known exceptions](#archive-notes) before assuming a gap.
3. Match by immutable `id` and check the provider identity. Keep the local air date or UTC release day even when uploaded later. Use the [shared episode format](#shared-episode-format). Keep `specialNumber` for display only.
4. Fill gaps first. Compare sources manually when authorized. Check title, edition, guest boundaries, artist and version. Preserve order, genuine repeats, partial IDs, features and previous citations. Document conflicts separately. Keep unresolved credits as `ID`. A resolved ID retains `resolution.original` with artist and title, `resolution.sources` and ISO `resolution.checkedAt`.
5. Save episode citations in `additionalSources` and identification evidence under `resolution.sources`. Reserve `tracklistSource` for the designated official list. Preserve existing evidence. For an approved manual list on a managed slot without an official list, retain citations and protect the reviewed tracklist. Update that same record in place, remove any pending-only `hidden` flag and check the two future slots. Never duplicate it.
6. [Validate the edit](#validate-an-archive-edit). Compare changed keys, credited positions, replay IDs and unresolved counts against the baseline. Repeat the import in the copy and require no duplicate or unrelated changes. Update [coverage tests](scripts/archive.test.mjs) from verified evidence. Keep accepted changes and their tests together. Report reviewed ranges, exceptions and the next unreviewed item so work can resume.

For example, find work for ASOT in 2026. Each result lists only the unverified scopes. Within each scope, skip individual verified fields and preserve manual edits.

```sh
jq -c --arg year 2026 '
  .[]
  | select(.date | startswith($year))
  | . as $e | ["episode","tracklist"]
  | map(. as $scope | select((($e.verified // []) | index($scope)) == null))
  | select(length > 0)
  | {key: $e.id, date: $e.date, archived: ($e.tracklist != null), check: .}
' data/episodes_asot.json
```

### Count open fields across shows

Run this read-only check from the repository root. Replace `asot` with a show ID. It counts populated reviewable fields on uncancelled records with a saved list. A whole episode approval covers details, and a tracklist approval covers credits. YouTube times are excluded. A map or recording object counts once. A manual change alone stays open. Do not count a whole scope again on top of the fields it covers.

```sh
node --input-type=module - asot <<'JS'
import { readFileSync } from "node:fs";
import { details, detail } from "./scripts/review.mjs";
import { creditFields } from "./scripts/decisions.mjs";
const show = process.argv[2];
const rows = JSON.parse(readFileSync("data/episodes_" + show + ".json"));
const fields = {};
let lists = 0, episodes = 0, tracks = 0, total = 0;
const reviewedLists = Object.fromEntries(creditFields.map(field => [field, 0]));
function count(entry, item, keys, prefix) {
  let open = 0;
  for (const key of keys) {
    const scope = item === entry ? "episode" : "tracklist";
    if (detail(item, key) == null || detail(item, key) === "" || entry.verified?.includes(scope) ||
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
  for (const field of creditFields) {
    if (entry.verified?.includes("tracklist") || entry.tracklist.every(t => t.verified?.includes(field)))
      reviewedLists[field]++;
  }
  let open = count(entry, entry, details, "episode.");
  for (const track of entry.tracklist) {
    const n = count(entry, track, creditFields, "track.");
    if (n) tracks++;
    open += n;
  }
  if (open) episodes++;
  total += open;
}
console.log({ show, lists, episodes, tracks, total, fields, reviewedLists });
JS
```

`reviewedLists` counts lists with explicit coverage of each credit field, including rows where it was intentionally absent. Run the same query per series before planning a feature review. A nonzero count of accepted features alone cannot establish coverage of the rest of the list.

Report missing episodes, absent lists, blank credits, and missing replays separately. An ID in a saved artist or title is already an open field. The field count measures remaining review work. YouTube times stay outside this count. Monitoring groups several fields into one row and can show an edit in both Edits and Verified.

### Compare editions and credits

- Match the broadcast by date, publisher, edition and stable recording ID. Check renamed posts, reused numbers and separately dated parts. Distinguish a radio broadcast from a longer event stream, a rebroadcast, a preview or a guest set. A reliable secondary listing can support an authorized correction without becoming a scheduled source.
- Compare ordered tracks around each gap. Check the preceding and following credits, handovers and repeats. A count match can hide a missing opener and a duplicated track. Keep countdowns in air order. Confirm a guest boundary separately from the guest’s name. Keep the host’s outro outside a guest set.
- Check alternate spellings, initials, diacritics, featured artists and remix names against publisher and release credits. Keep aliases and distinct versions when the evidence supports them. A known artist does not identify an unknown mix. Preserve the original credit and sources on ID resolutions.
- Preserve replay links and part lengths together. Partial recordings cannot establish the broadcast length. Never transfer chapter offsets between recordings.
- Before transferring changes, match each previous play to its new position, including shifts after insertions. Check existing citations, resolutions and protected fields survived. Review the first open item and representative corrections in the desktop and phone previews. Recount open fields after the repeat import.

### Listening links and credits

- Check [validation](scripts/snapshot.mjs), [recording tests](scripts/recordings.test.mjs) and the browser’s `replayLinks`, `renderTracklist` and `hasChapter`. Examples include ASOT 1308 for an article, ABGT 708 for explicit seconds and GDJB 2026-12-17 for podcast metadata.
- `replays.youtube` stores `videoId` and an optional historical `durationSeconds`. `replays.podcast` stores `url`, a hashed `guid` and `durationSeconds`. `replays.soundcloud` stores `url`. `replays.mixcloud` and `replays.archiveAudio` are arrays such as `[{"part":"Part 1","url":"https://example.org/one","durationSeconds":2862}]`. Use approved provider URLs. Never store Spotify search URLs.
- Only YouTube descriptions supply `ytStartSeconds`. Zero is valid. The normal refresh reads explicit offsets on the matching playable video. It updates unambiguous credits without changing the list. Absent or ambiguous descriptions leave usable times alone. Replacement videos lose old offsets. Skip all manual and assisted timestamp review.
- Reuse [credit parsers](scripts/credits.mjs), [GDJB sections](scripts/gdjb.mjs) and [feed parsers](scripts/parsers.mjs) for candidate extraction. [matchMixcloud](scripts/recordings.mjs) mutates a working array of ASOT/ABGT candidates. Inspect every match. Unnumbered Group Therapy specials require independent evidence.

### ASOT review through December 24, 2026

The review from the [pilot](https://www.mixesdb.com/w/2001-05-18_-_Armin_van_Buuren_-_A_State_Of_Trance_0000) through 1309 covered 1,325 broadcasts including the 15 separately dated continuations. Start from the fields still open in the JSON. The first disputed credit is Moogwai’s “The Labyrinth” at pilot position 12. The cue and archive listings disagree on the part. Episode 1 still has open version credits at positions 9 and 12.

Check the ASOT article and corresponding official recording first. Compare the dated sources in each entry, including CueNation and MiroPPB, for omitted sets, later identifications and guest boundaries. Keep the radio running order. Leave chapter updates to the YouTube refresh.

- [550](https://www.astateoftrance.com/episode-550/) includes studio takeovers. The London event sets alone do not cover the saved radio sequence. The [secondary listing](https://miroppb.com/ASOT/550) remains in sources. The replay is open.
- [1205](https://www.astateoftrance.com/listen-now-asot-1205/) is the 2024 Year Mix. The publisher labelled its [Mixcloud upload](https://www.mixcloud.com/ArminvanBuuren/a-state-of-trance-episode-1206-year-mix-2024-armin-van-buuren/) 1206. Keep the separate regular upload with 1206.
- [1240](https://www.astateoftrance.com/listen-now-a-state-of-joris-voorn/) continues into Joris Voorn’s set. For [1262](https://www.astateoftrance.com/listen-now-asot-1262/), CueNation and the [video chapters](https://www.youtube.com/watch?v=LrLdMMrDjQU) place “Needed U” before “Diskotek” and list “Plural” once. The published extra “5 Steve Allen” row is a duplicate.
- 1309 uses the [CueNation countdown](https://cuenation.com/?page=tracklist&folder=asot&filename=Armin+van+Buuren+-+A+State+of+Trance+1309.cue) and [dated archive](https://miroppb.com/ASOT/1309) while the official article is missing. Keep the closing Christmas track. Only one listing includes three personal top fives, so their status as separate plays remains open. Preserve the managed slot and compare any later official list before replacing the assisted order.

## Validate an archive edit

After an approved archive or schedule edit, including a replay-only correction, update `shows.json` in the disposable copy. Leave the monitoring report untouched. Run the checks there and again after transferring just the reviewed files.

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
- Use the full enabled history for first appearances, streaks and [badges](README.md#what-the-badges-mean), even for series that ended before the selected year. A correction to an earlier year can change later debuts. Moving the two visible cards leaves the selection unchanged.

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

Independent titles, dates, saved tracklists and timestamps survive video loss. YouTube-only display titles and runtime may expire. Confirm missing titles independently using the review batch or backfill. The runtime refreshes automatically if the video returns. Never copy the API display file into permanent history.

- Checkpoints in `monitoring.json` store the recording digest and first-seen, attempted and successful times. Pages strips these. The [restore action](.github/actions/restore-video-display/action.yml) uses the exact writer run and attempt, a two-day artifact and a matching digest.
- Refreshed titles and durations stay in ignored `data/video-display.json`. Treat artifacts and staged files as public. Target 21 days. Drop display entries after 28 days. Missing or invalid files fall back to the saved archive. A stalled deployment can leave old JSON reachable even after the browser hides it. Check the writer, artifact and Pages separately.
- Retain the [source and retention cautions](docs/MAIN_UPDATE_VERIFICATION.md#youtube-data-and-retention). Rehearse with fresh, missing and expired display data. Check the digest, visible fallback and absence of temporary values from Git.
