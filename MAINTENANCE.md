# Data maintenance and source notes

[Field reference](docs/TBT_LOGIC_REVIEW.md) · [Workflow](MAIN_UPDATE_WORKFLOW.md) · [Handoff](docs/HANDOFF.md) · [Source checks](docs/MAIN_UPDATE_VERIFICATION.md)

## Where the data lives

| File | Owner |
| --- | --- |
| [data/shows.json](data/shows.json) | Roster, clocks, provider roles, features, window and budgets. The updater advances `updatedAt` after archive changes. |
| `data/episodes_<id>.json` | One ordered archive per show for all dates. Update manages upcoming and recent records. Owner-triggered reviews can correct approved scopes at any age. |
| `data/monitoring.json` | Main update’s last save, run history, open issues and current video checkpoints. |
| `data/replay_checks.json` | Archive check times, per-target states, retry reasons and temporary display artifact reference. Never put corrections here. |
| `data/video-display.json`, `data/archive-display.json` | Ignored, expiring presentation data. Keep out of Git and diagnostic logs. |

### Show settings

Edit [the roster](data/shows.json) for a changed schedule, official endpoint, normal length, feature list or collection budget. Confirm the source and date of a real change. Keep citations on old episodes. See [adding a show](docs/HANDOFF.md#add-a-show) and the [source matrix](MAIN_UPDATE_WORKFLOW.md#sources-and-weekly-schedule).

### Shared episode format

Use [episode, credit and recording](scripts/model.mjs) for all imports. [splitEpisodes](scripts/episode-files.mjs) removes the in-memory show identifier on save. Keep every key, including unknown values, on each record. IDs are permanent. Do not generate numbers by sequence or replace the original ID after a date change. See the [episode table](docs/TBT_LOGIC_REVIEW.md#episodes) for timing, status and replay fields.

## Review status

**A field is verified only when its key or a covering scope exists in `verified`.** Write the actual UTC review day as `YYYY-MM-DD`. A pre-migration approval with unknown date has the explicit value `null`. Use `Object.hasOwn` or [verified](scripts/review.mjs). A missing key means open. Empty data can be deliberately verified, e.g. a confirmed absence of a feature. A successful update, a resolution, an old date or a working recording never grants approval.

| Where | Example | Exactly what is covered |
| --- | --- | --- |
| Episode | `"verified": {"title":"2026-12-28"}` | Only the whole title, including guest and edition where supported. |
| Episode | `"verified": {"episode":"2026-12-28"}` | All details including streams, replays and citations. Track credits stay separate. Use only after a complete detail review. |
| Episode | `"verified": {"youtube":"2026-12-28"}` | The saved YouTube replay identity and any permanent runtime. Other providers stay open. `replays` covers all providers. |
| Episode | `"verified": {"tracklist.feature":"2026-12-28"}` | All features on this ordered list including genuine blanks. A new feature alias alone never reopens it. |
| Episode | `"verified": {"tracklist":"2026-12-28"}` | The complete order and all credit fields, including sections, features and accepted unknowns. |
| Track | `"verified": {"artist":null,"title":"2026-12-28"}` | The named values on this play. The earlier artist approval has no recorded date. |

[Allowed scopes](scripts/review.mjs) include each detail, replay provider, and `artist`, `title`, `feature`, `sectionStart` and `sectionEnd` on a track. Each credit field can also be approved across the complete list with the `tracklist.` prefix. Never verify `ytStartSeconds`. Whole-list and column approvals depend on the order and membership. Recheck those scopes if an authorized correction changes either. A replacement recording requires a new provider review.

**Resolutions protect corrections even while they are open.** Append one entry to `resolutions[]` on the object being corrected. Keep the previous value for each edited field, evidence URLs and the UTC check time. Use the smallest applicable scope. For a recording correction, keep the provider’s old array as `original.youtube` or the corresponding provider. Preserve earlier decisions. A correction can have a resolution without verification. An unchanged verified value needs no fabricated correction.

Example for a corrected track, showing only the review keys. Substitute actual evidence and dates.

```json
{
  "verified": { "artist": "2026-12-28" },
  "resolutions": [{
    "fields": ["artist"],
    "original": { "artist": "ID" },
    "sources": ["https://example.org/edition/track-7"],
    "checkedAt": "2026-12-28T03:00:00.000Z"
  }]
}
```

Older assisted edits without surviving before-values use `original: null`, `sources: []` and `checkedAt: null`. Do not invent evidence or use that shortcut for new work. During migration, all documented ID resolutions were preserved. The owner accepted the remaining prior ASOT corrections following the detailed review, adding 31 episode and 192 track approvals. No other show received new approvals.

### Verify or undo a warning

Monitoring only reports findings. For a range warning, compare the exact edition, direction, recording or list and episode. [verification(issue)](scripts/ranges.mjs) returns the specific `operation-reason:ref` key shown in the finding. Save that key with the review day on the episode only when the deviation is genuine. A different recording, list count or direction requires a new check. This does not approve the entire episode.

For other conflicts, fix or approve the relevant fields with evidence. If the publisher changes, the next sound check can close its issue. After expiry, use the owner-assisted process to resolve the underlying record. Keep historical run reports intact. Do not alter replay results, delete evidence or approve a whole list just to silence an alert. Reopening an approval means removing the specific key with owner agreement, checking any wider scopes and retaining the correction history.

## Backfill or correct data

1. **Set the scope.** Confirm show, dates and fields from the owner’s request. Record the baseline commit and work in a [disposable copy](docs/HANDOFF.md#check-and-preview). Save research outside Git. Start from the monitoring finding or the next unreviewed field. Skip every verified scope. Preserve assisted changes, including open ones, and ask before overriding them.
2. **Check coverage independently.** Compare the publisher’s index and saved dates. Include unconfirmed slots, breaks, cancellations, extras, multipart editions and unnumbered specials. A missing record cannot appear in an open-field count. Use the same saved ID for a restored episode. Check the original show time zone or UTC release day.
3. **Start with configured official sources.** Check the episode page or feed and the actual official recording listing. Then use other reliable, dated sources for gaps or contradictions, including CueNation for authorized ID work. Do not add backfill sources to the scheduled collector. Keep the official URL and supporting list URLs together in `tracklistSource` without duplicates. Cite field-specific evidence in resolutions. The browser combines both sets.
4. **Compare like editions.** Check number, title, actual date, timing, part labels, recording identity and length. Confirm the full title independently before making YouTube-only display text permanent. For historical YouTube, follow the [independent verification procedure](#youtube-video-refresh). Keep podcast feeds, event streams, unofficial copies and partial recordings distinct.
5. **Check actual plays.** Compare order, neighbours, repeated tracks, remix credits, features and section boundaries. Use the official release artist and version where justified. Never fill a plausible guest or mix by assumption. Keep unresolved credits as `ID`. Verify only what is final or has reached the owner’s accepted evidence threshold. Leave a genuine dispute open and report why.
6. **Record decisions.** Append resolutions for corrections, including an ID’s old artist and title when both changed. Add dated approvals only to supported scopes. For new feature names, check the show’s `features` and `featureAliases`, then review only open lists and open rows. Preserve zero offsets and align every old play after an insertion. A guest section ends on its last track before the host returns.
7. **Validate and report.** Repeat the import in the copy. Require no duplicate, unintended change or lost citation, evidence, part, verified field or saved play. Check representative records in desktop and mobile previews. [Validate](#validate-an-archive-edit), compare before and after counts, list unresolved items and identify the next open field. Publish only the intended files.

### Count open fields across shows

This example counts open **artist and title values** on released episodes for each show, including protected corrections that still await confirmation. Change the field list for features or sections. To count details, skip `episode` and each individually verified key, including `replays` for provider scopes. Report unfilled and inapplicable fields separately. Distinguish field counts from episodes and missing dates.

```sh
node --input-type=module <<'JS'
import { readEpisodes } from "./scripts/episode-files.mjs";
import { verified } from "./scripts/review.mjs";
const groups = Map.groupBy(readEpisodes("data"), e => e.show);
for (const [show, entries] of groups) {
  let count = 0;
  for (const e of entries) {
    if (e.status !== "RELEASED" || verified(e, "tracklist")) continue;
    for (const t of e.tracklist) for (const k of ["artist", "title"])
      if (!verified(e, "tracklist." + k) && !verified(t, k)) count++;
  }
  console.log(show, count);
}
JS
```

### Compare editions and credits

- Match the broadcast by date, publisher, edition and stable recording ID. Check renamed posts, reused numbers and separately dated parts. Distinguish a radio broadcast from a longer event stream, a rebroadcast, a preview or a guest set. A reliable secondary listing can support an authorized correction without becoming a scheduled source.
- Compare ordered tracks around each gap. Check the preceding and following credits, handovers and repeats. A count match can hide a missing opener and a duplicated track. Keep countdowns in air order. Confirm a guest boundary separately from the guest’s name. Keep the host’s outro outside a guest set.
- Check alternate spellings, initials, diacritics, featured artists and remix names against publisher and release credits. Keep aliases and distinct versions when the evidence supports them. A known artist does not identify an unknown mix. Preserve the original credit and sources on ID resolutions.
- Preserve replay links and part lengths together. Partial recordings cannot establish the broadcast length. Never transfer chapter offsets between recordings.
- Before transferring changes, match each previous play to its new position, including shifts after insertions. Check existing citations, resolutions and protected fields survived. Review the first open item and representative corrections in the desktop and phone previews. Recount open fields after the repeat import.

### Listening links and credits

- Check [validation](scripts/snapshot.mjs), [recording tests](scripts/recordings.test.mjs) and the browser’s `replayLinks`, `renderTracklist` and `hasChapter`. Examples include ASOT 1308 for an article, ABGT 708 for explicit seconds and GDJB 2026-12-17 for podcast metadata.
- Only YouTube descriptions supply `ytStartSeconds`. Zero is valid. The normal refresh reads explicit offsets on the matching playable video. It updates unambiguous credits without changing the list. Absent or ambiguous descriptions leave usable times alone. Replacement videos lose old offsets. Skip all manual and assisted timestamp review.
- Reuse [credit parsers](scripts/credits.mjs), [GDJB sections](scripts/gdjb.mjs) and [feed parsers](scripts/parsers.mjs) for candidate extraction. [matchMixcloud](scripts/recordings.mjs) mutates a working array of ASOT/ABGT candidates. Inspect every match. Unnumbered Group Therapy specials require independent evidence.

### ASOT review through December 24, 2026

The review from the [pilot](https://www.mixesdb.com/w/2001-05-18_-_Armin_van_Buuren_-_A_State_Of_Trance_0000) through 1309 covered 1,325 broadcasts including the 15 separately dated continuations. On 2026-12-28 the owner accepted the episode details and complete tracklists of all 1,325 released broadcasts through ASOT 1309, including the pilot and every continuation. Resume routine review with the next release. Earlier uncertainties, including the part of Moogwai’s “The Labyrinth” at pilot position 12 and versions at episode 1 positions 9 and 12, were accepted as saved.

Check the ASOT article and corresponding official recording first. Compare the dated sources in each entry, including CueNation and MiroPPB, for omitted sets, later identifications and guest boundaries. Keep the radio running order. Leave existing chapter times alone on reviewed recordings.

- [550](https://www.astateoftrance.com/episode-550/) includes studio takeovers. The London event sets alone do not cover the saved radio sequence. The [secondary listing](https://miroppb.com/ASOT/550) remains in sources. The owner accepted the saved replay information.
- [1205](https://www.astateoftrance.com/listen-now-asot-1205/) is the 2024 Year Mix. The publisher labelled its [Mixcloud upload](https://www.mixcloud.com/ArminvanBuuren/a-state-of-trance-episode-1206-year-mix-2024-armin-van-buuren/) 1206. Keep the separate regular upload with 1206.
- [1240](https://www.astateoftrance.com/listen-now-a-state-of-joris-voorn/) continues into Joris Voorn’s set. For [1262](https://www.astateoftrance.com/listen-now-asot-1262/), CueNation and the [video chapters](https://www.youtube.com/watch?v=LrLdMMrDjQU) place “Needed U” before “Diskotek” and list “Plural” once. The published extra “5 Steve Allen” row is a duplicate.
- 1309 uses the [CueNation countdown](https://cuenation.com/?page=tracklist&folder=asot&filename=Armin+van+Buuren+-+A+State+of+Trance+1309.cue) and [dated archive](https://miroppb.com/ASOT/1309) while the official article is missing. Keep the closing Christmas track. Only one listing includes three personal top fives. The owner accepted the saved order. Revisit those plays only if new evidence warrants an assisted correction.

### ASOT source counts

Snapshot through ASOT 1309 on 2026-12-28. The [archive](data/episodes_asot.json) contains 1,325 released broadcasts and 38,695 track entries. Sources overlap. Count each episode, track position or URL once per domain. “Episodes” combines list and track citations. “Lists” counts episodes with that domain in `tracklistSource[]`. “Tracks” counts positions with that domain in `tracklist[].resolutions[].sources[]`. There are no additional episode resolution URLs here. A citation does not identify which source supplied each artist, date or title.

| Citation domain | Episodes | Lists | Tracks | Unique URLs |
| --- | ---: | ---: | ---: | ---: |
| astateoftrance.com | 1313 | 1313 | 46 | 1314 |
| miroppb.com | 1274 | 1221 | 109 | 1273 |
| cuenation.com | 373 | 317 | 114 | 375 |
| mixesdb.com | 27 | 24 | 4 | 27 |
| music.apple.com | 18 | 9 | 11 | 18 |
| youtube.com | 17 | 2 | 32 | 17 |
| open.spotify.com | 13 | 0 | 20 | 13 |
| beatport.com | 4 | 3 | 1 | 4 |
| armadamusic.com | 2 | 1 | 1 | 1 |
| trancehq.live | 2 | 2 | 0 | 3 |
| technomood.org | 1 | 0 | 1 | 1 |
| arminvanbuuren.com | 1 | 0 | 1 | 1 |
| tracklist.us | 1 | 1 | 0 | 1 |
| chartsurfer.de | 1 | 1 | 0 | 1 |
| mvc.be | 1 | 1 | 0 | 1 |
| dancerecordstore.com | 1 | 1 | 0 | 1 |
| monsterrobot.party | 1 | 1 | 0 | 1 |
| edmidentity.com | 1 | 1 | 0 | 1 |
| arminvanbuuren.bandcamp.com | 1 | 1 | 0 | 1 |

Count playback separately from citations. In `replays[]`, Mixcloud has 1,538 targets across 1,312 episodes, including individual parts. YouTube has 561 video IDs across 561 episodes. Four `streams[]` entries reuse their episode’s YouTube replay ID. Of all episodes, 549 have both providers and only 550 has no saved replay. There are 11,192 non-null `tracklist[].ytStartSeconds` values across 372 episodes.

### Recording length decisions

A special edition and a complete recording are separate decisions. ASOT 1170 was already special. Its long recording was accepted. The official [FSOE 706](https://soundcloud.com/alyandfila/future-sound-of-egypt-706-with-aly-fila-live-from-trancemission-summer-magic-moscow), [718](https://soundcloud.com/alyandfila/future-sound-of-egypt-718-with-aly-fila-flashback-to-transmission-prague-2017) and [721](https://soundcloud.com/alyandfila/future-sound-of-egypt-721-with-aly-fila-live-from-transmission-prague) sets match the short YouTube runtimes within ten seconds. [FSOE 800](https://futuresoundofegypt.com/blogs/blog/future-sound-of-egypt-800-with-aly-fila-paul-denton-ciaran-mcauley-takeover) is a takeover by two DJs. Its [saved video](https://www.youtube.com/watch?v=PXSOM2wv5aU) covers Paul Denton only. Keep that short recording warning open.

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

For unattended collection only, pass the directory of previous show files as the second staging argument. This enforces historical and field protections. Use the last approved saved archive as the baseline.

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
| GDJB | Early coverage is partial. Historical weeks start Mondays before March 2005, then Thursdays. Missing lists on 2005-10-27, 2008-12-25 and 2017-12-21 are unconfirmed gaps. Weekly streak statistics start on 2025-01-02. Check guest numbering and exclude duplicate compilations. |
| FSOE | Monthly, then weekly in 2008, Wednesdays from 500. Keep anniversary sets for 300, 350 and 400 separately dated. Check custom article slugs and guest tracks. Preserve earlier CueNation citations. |
| Magic Island | Closed. Keep the breaks on 2009-09-25 and 2010-01-01, both parts of 200 on separate dates and the second part unnumbered. Check both hours and show names for Roger Shah uploads. |
| New archives | `cc`, `cl`, `si`, `gep` and `efl` start empty. Preserve the [documented transitions, dates and artwork credits](docs/MAIN_UPDATE_VERIFICATION.md#timeline-and-artwork). Electric for Life ends at 120. Exclude the later festival uploads. |
| Later additions | Every series has a documented [premiere](docs/MAIN_UPDATE_VERIFICATION.md#timeline-and-artwork) in [shows.json](data/shows.json), even before backfill. Preserve the original slot IDs when importing earlier episodes. |

## YouTube video refresh

**Three separate decisions** apply to a saved video.

1. **Availability.** Keep checking every saved replay ID, including approved recordings. A missing or private recording can become passive while the ID and independent facts remain intact. A later recovery restores it.
2. **Temporary metadata.** [Current checks](scripts/video-refresh.mjs) reuse discovery responses and start with 50 additional IDs. [Archive checks](scripts/check-replays.mjs) rotate historical replay IDs in batches of at most 50 with a starting budget of 100. Aim for 21 days and expire temporary values at 28 days. An access failure or an absent display file cannot grant verification. Investigate retries and overdue counts before 30 days.
3. **Independent evidence.** In an owner-triggered historical review, find a dated official episode page, publisher feed or credible independent archive for the same edition. A mirror of the API response is insufficient. Cross-check the full title, exact target and any saved duration against the recording. A programme’s scheduled two hours cannot establish the video’s length. Record an independently established fact in its permanent field and cite the evidence. Approve `title` and the `youtube` provider separately. If the source only proves a title, leave the replay scope open. A current link check alone proves neither. Keep disputed values open and preserve existing corrections.

Both checkers use the same rules for released episodes.

| Approval in `verified` | What the YouTube refresh does |
| --- | --- |
| `episode`, or `title` plus either `youtube` or `replays` | Look up the saved YouTube `replays[].target` only. Request `id`, `status.privacyStatus`, `status.uploadStatus` and `contentDetails.regionRestriction`. Skip title, length, times, description, chapters and separate past streams. Discard any old temporary display for that ID. |
| Only some details approved | The full lookup can still supply the open fields. Omit protected title and duration from display updates. A resolution alone protects the correction but does not authorize the reduced request. |
| Open | Match the saved YouTube replay or recent stream ID and publisher channel. Read the title for identity, edition and number, publication and live state, announced and actual times, duration, access and description. Title and duration are temporary. Explicit matching chapter lines can update recent `tracklist[].ytStartSeconds` or temporary historical offsets. |

Refresh never rewrites the episode date, title or track credits. Discovery separately searches for upcoming or open episodes. It excludes reviewed released IDs from detail requests unless YouTube itself must supply an open tracklist. If a target changes, recheck identity. Never approve, infer or transfer chapter times between recordings.

The current writer stores digests and first-seen, attempted and successful times under `monitoring.videoChecks`. The archive job records each attempt and any outstanding retry separately. The two display files are bound to the producing run and attempt by digest. They travel as two-day Actions artifacts. Staging drops expired rows, rechecks protected fields and binds historical offsets to the same position and credit before publishing a single temporary display file. The browser falls back to saved independent data. A stalled deployment, expired artifact or provider outage can prevent refresh. Check [retention cautions and diagnostics](docs/MAIN_UPDATE_VERIFICATION.md#youtube-data-and-retention). Never commit temporary API titles, descriptions, runtimes or display files.
