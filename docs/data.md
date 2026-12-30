# Data and assisted review

[Task guide](../AGENTS.md) · [Fields](#episodes) · [Review scopes](#review-scopes) · [Backfill](#backfill-or-correct-data) · [Repeat review](#repeat-a-review) · [Validation](#validate-an-archive-edit)

## Who writes what

| File | Owner and purpose |
| --- | --- |
| [data/shows.json](../data/shows.json) | Shared roster and settings. `updatedAt` records the last schedule or archive change. |
| `data/episodes_<id>.json` | One array per registered show. The [collector](collection.md) maintains upcoming and recent records. Only owner-triggered assisted review can change older ones. |
| [data/monitoring.json](../data/monitoring.json) | Main writer’s `lastSave`, run history, open findings, video checkpoints and display digest. |
| [data/replay_checks.json](../data/replay_checks.json) | [Replay checker](collection.md#replay-checks) only. Per-target results, retries and the archive display reference. |
| `data/video-display.json` and `data/archive-display.json` | Temporary, digest-checked presentation data from the respective jobs. Never commit either file. |

[Staging](../scripts/stage-report.mjs) builds a fresh public copy. It adds `checkedAt` from `monitoring.lastSave`, `episodeDigests`, `shows[].years`, `unavailableTargets` and an optional `videoDigest` to the manifest. It publishes one filtered display file and [monitoring summaries](operations.md#monitoring). Leave these derived fields out of the source roster. The browser derives [rankings and first plays](site.md#rankings-and-badges) from enabled episode files.

## Show settings

`data/shows.json` contains `updatedAt`, `settings` and `shows[]`. Change schedule and provider facts here. [shows.js](../shows.js) reads this roster in Node and the browser. [config.mjs](../scripts/config.mjs) adds matching patterns, run times and video refresh limits.

| Field in `settings` | Meaning |
| --- | --- |
| `upcoming`, `collectionDays` | Number of future regular slots and days of automatic maintenance. Currently 2 and 30. |
| `toleranceMinutes` | 15 minutes of tolerance for normal timing and duration. |
| `consecutive`, `misses`, `sample` | Schedule warning after 3 consecutive misses or 5 of the last 10 completed regular slots. |
| `failures`, `historyDays` | Escalate repeated source errors after 3 runs. Keep 90 days of run history. |
| `replayBudgets` | Targets per archive run by provider. [Budgets and retry rules](collection.md#replay-checks). |

| Field in `shows[]` | Use and maintenance |
| --- | --- |
| `id`, `name`, `shortName`, `host` | Permanent file key, full name, optional compact name and host. |
| `color`, `logo`, `artistLogo`, `column` | Site colour, files under `marks/` and shared timeline position for related shows. |
| `category`, `debut`, `finale` | `broadcast`, `podcast` or `archive`. First date for all shows. Last date for closed shows only. Boundaries are inclusive, without episode-number cutoffs. |
| `dateBased`, `firstWeeklyDate` | Use dates instead of episode numbers and anchor weekly streak comparisons where applicable. |
| `durationMinutes` | Normal programme length. Independent of a particular recording. |
| `schedule.weekday`, `schedule.earlierWeekdays[]` | Weekly day, Sunday 0. Earlier rules use `before` and `weekday`. |
| `schedule.zone`, `hour`, `minute`, `provisional` | Local broadcast time and whether the schedule still needs confirmation. Date-only podcasts have no broadcast clock. |
| `sources.details`, `primary`, `streams[]`, `replays[]` | Which official source provides timing or identity, the single tracklist, live links and recordings. |
| `sources.channel`, `feed`, `media`, `page`, `index`, `player` | YouTube channel ID, RSS URL, media host, publisher page, article index and live player URL. Unused values are `null`. |
| `features[]`, `featureAliases` | Publisher feature names and spelling variants. Maintain with the show parser and a sample. |

## Episodes

Every show file is an array. Use [episode, credit and recording](../scripts/model.mjs) for imports and [splitEpisodes](../scripts/episode-files.mjs) to serialize. The browser and scripts add `show` only in memory. Every episode has the same keys. Unknown scalars are `null`, empty collections are `[]`, and an empty approval map is `{}`. A real zero or `false` keeps its meaning.

| Episode field | What fills it and what uses it |
| --- | --- |
| `id` | Created once from the show and original date, such as `asot-2026-12-31`. Later same-day entries receive `-2`, `-3` and so on. Never renumber after a move. |
| `date`, `originalDate` | Local air day or UTC release day, initially scheduled. On a move preserve the original day and update `date`. A return to the original day clears `originalDate`. |
| `number` | Optional positive integer from publisher evidence, unique within a show except for cancellations. Leave date-based shows unnumbered. Keep unusual numbering such as TATW 169.5 in the title. |
| `title` | Complete episode name, including guests or edition. Prefer an independent official page or feed. A video title can fill the display temporarily. The fallback uses the show code and number or date. |
| `special`, `extra` | Publisher-marked edition or confirmed extra outside the ordinary schedule. Relax upper range warnings, never infer a special from length alone. |
| `status` | `EXPECTED` for a planned slot, `CONFIRMED` for an announcement, `RELEASED` for evidence of broadcast or release, `UNCONFIRMED` after the expected end without evidence, `CANCELLED` for an explicit cancellation. Only the browser computes live status. |
| `expectedStart` | Original weekly broadcast start in UTC. Kept for comparing schedule shifts. |
| `announcedStart`, `announcedEnd` | Announced UTC clock, including rescheduling and extended slots. |
| `actualStart`, `actualEnd` | Observed UTC clock. Together these can show an unusual programme length below the track count. |
| `releasedAt`, `guid` | Podcast publication timestamp and stable digest of feed identity. Feed-backed broadcasts can also use `guid`. |
| `streams[]` | Each `provider` and `target` identifies a live player on the calendar. |
| `replays[]` | Each `provider`, `target`, `part` and `durationSeconds` describes one replay or part. YouTube targets are video IDs, other targets are URLs. Keep parts unique per provider. YouTube uses one unlabelled replay. A known runtime belongs to that recording. |
| `tracklistSource[]` | One list of distinct source URLs. Collection adds the official list actually used. Backfill adds supporting lists and keeps earlier URLs. The episode also displays distinct URLs cited in resolutions. |
| `tracklist[]` | Saved play order. Empty means the list is still missing. Rankings use released lists from enabled shows. |
| `verified`, `resolutions[]` | Reviewed scopes and assisted edits. See [review scopes](#review-scopes). |

| Field in `tracklist[]` | What fills it and what uses it |
| --- | --- |
| `artist`, `title` | Publisher credit, including version or remix. Keep genuine unknowns as `ID`. Used for rankings and search. |
| `feature` | Optional award or recurring feature on this play. |
| `sectionStart`, `sectionEnd` | Name on the first track and `true` on the last, inclusive. A single track can have both. Sections must close and cannot overlap. |
| `ytStartSeconds` | Explicit seconds from the matching YouTube replay. Zero is valid. Known offsets strictly increase and stay below any known runtime. Only [automatic collection](collection.md#youtube-refresh) supplies them. Never verify them. |
| `verified`, `resolutions[]` | Same format as on episodes, scoped to this play. A resolution has `fields`, `original`, `sources` and `checkedAt`. |

Validate against [snapshot.mjs](../scripts/snapshot.mjs). A feed identity or YouTube ID can belong to only one episode. Its stream and replay may share that ID. Follow the [provider allowlists](../scripts/snapshot.mjs) for targets. The browser only links HTTPS citations.

## Review scopes

**A field is verified only when its key or a covering scope exists in `verified`.** Write the actual UTC review day as `YYYY-MM-DD`. A pre-migration approval with unknown date has the explicit value `null`. Use `Object.hasOwn` or [verified](../scripts/review.mjs) for each applicable key. A missing key means open. Empty data can be deliberately verified, such as a confirmed absence of a feature. A successful update, a resolution, an old date or a working recording never grants approval.

| Where | Example | Exactly what is covered |
| --- | --- | --- |
| Episode | `"verified": {"title":"2026-12-28"}` | Only the whole title, including guest and edition where supported. |
| Episode | `"verified": {"episode":"2026-12-28"}` | All details including streams, replays and citations. Track credits stay separate. Use only after a complete detail review. |
| Episode | `"verified": {"youtube":"2026-12-28"}` | The saved YouTube replay identity and any permanent runtime. Other providers stay open. `replays` covers all providers. |
| Episode | `"verified": {"tracklist.feature":"2026-12-28"}` | All features on this ordered list including genuine blanks. A new feature alias alone never reopens it. |
| Episode | `"verified": {"tracklist":"2026-12-28"}` | The complete order and all credit fields, including sections, features and accepted unknowns. |
| Track | `"verified": {"artist":null,"title":"2026-12-28"}` | The named values on this play. The earlier artist approval has no recorded date. |

[Allowed scopes](../scripts/review.mjs) include each detail, replay provider, and `artist`, `title`, `feature`, `sectionStart` and `sectionEnd` on a track. Each credit field can also be approved across the complete list with the `tracklist.` prefix. Never verify `ytStartSeconds`. Whole-list and column approvals depend on the order and membership. Recheck those scopes if an authorized correction changes either. A replacement recording requires a new provider review.

### Record a correction

**Resolutions protect corrections even while they are open.** Use [detailLocked and creditLocked](../scripts/review.mjs) to test protection. They account for both approvals and assisted work. Use `verified` to count approvals.

Append one entry to `resolutions[]` on the object being corrected. Keep the previous value for each edited field, evidence URLs and the UTC check time. Use the smallest applicable scope. For a recording correction, keep the provider’s old array as `original.youtube` or the corresponding provider. Preserve earlier decisions. A correction can have a resolution without verification. An unchanged verified value needs no fabricated correction.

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

Older assisted edits without surviving before-values use `original: null`, `sources: []` and `checkedAt: null`. Do not invent evidence or use that shortcut for new work.

### Accept or reopen a warning

Monitoring only reports findings. For a range warning, compare the exact edition, direction, recording or list and episode. [verification(issue)](../scripts/ranges.mjs) returns the specific `operation-reason:ref` key shown in the finding. Save that key with the review day on the episode only when the deviation is genuine. A different recording, list count or direction requires a new check. This does not approve the entire episode.

For other conflicts, fix or approve the relevant fields with evidence. If the publisher changes, the next sound check can close its issue. After expiry, use the owner-assisted process to resolve the underlying record. Keep historical run reports intact. Do not alter replay results, delete evidence or approve a whole list just to silence an alert. Reopening an approval means removing the specific key with owner agreement, checking any wider scopes and retaining the correction history.

## Backfill or correct data

A backfill is a separate owner-triggered review, correction or import. Work from the requested scope and [archive decisions](sources.md#archive-decisions). Do not run the collector to correct history.

1. **Set the scope.** Record the starting commit, show, dates and fields. Use a [disposable copy](operations.md#rehearse-data-writes). Check episode, provider, list, column and track approvals. Skip verified values. Preserve manual work and resolutions, including open ones. Ask before overriding them.
2. **Check coverage.** Compare the publisher’s index and saved dates independently. Include gaps, breaks, unconfirmed slots, cancellations, extras, multipart and unnumbered editions. A missing record cannot appear in a field count. Preserve the original ID when restoring a slot.
3. **Match the edition.** Begin with the [configured publishers](sources.md#weekly-schedule-and-publishers) and the official recording listing. Check number, full title, actual date in the show’s zone or UTC release day, times, part labels, recording IDs and lengths. Distinguish a broadcast from a festival stream, repeat, preview or guest set. Preserve existing links and part lengths. Partial recordings cannot establish broadcast length.
4. **Check credits in context.** Compare order, neighbours, repeats, countdown order, spelling, aliases, featured artists and remix names. A known artist can still have an unknown mix. Keep unresolved credits as `ID`. Check both section boundaries and leave the host’s return outside the guest set. Check `features` and `featureAliases` before changing open rows.
5. **Record evidence.** Use reliable dated sources for gaps or contradictions, including CueNation for authorized ID work. Keep official and supporting list URLs together in `tracklistSource` without duplicates. Cite field evidence in resolutions. Approve only supported scopes. Leave disputes open and explain them. Keep this research separate from scheduled source selection.
6. **Reconcile and repeat.** Match each previous play to its new position after any insertion. Check citations, approvals, resolutions, offsets and parts. Preserve zero. Never infer, copy between recordings or manually review chapter times. Repeat the import with the same inputs and check for duplicates or unintended changes.
7. **Validate and report.** [Check the candidate](#validate-an-archive-edit) and representative episodes on desktop and phone. Compare counts before and after, list unresolved items and name the next open field. Transfer and [publish](operations.md#publish-and-recover) only the intended files.

### Permanent YouTube facts

Confirm the same edition using a dated official episode page, publisher feed or credible independent archive. A mirror of the API response adds no independent evidence. Cross-check title, recording ID and any permanent runtime. Never infer video duration from the weekly slot. Approve `title` and `youtube` separately if appropriate. If the source establishes only the title, leave the replay scope open. See [how approval changes refresh](collection.md#youtube-refresh).

### Working with existing helpers

Use [credit parsers](../scripts/credits.mjs), [GDJB sections](../scripts/gdjb.mjs) and [feed parsers](../scripts/parsers.mjs) for candidate extraction. [matchMixcloud](../scripts/recordings.mjs) mutates a working array of ASOT or ABGT candidates. Inspect each match. An upload date alone cannot identify an unnumbered special. Never store a generated Spotify search on a credit.

### Repeat a review

Use this request after the first full review of a show. Set the cutoff and choose a small research budget. A candidate is one suspected issue, including all occurrences of the same possible spelling or version split.

> Review [shows] through [inclusive date or episode]. Start with the saved archive decisions and the current files. Check new and open episodes against the official lists and recording metadata. For earlier history, scan locally across shows and years and research at most [10] promising issues with new evidence. Prioritize missing or duplicate broadcasts and plays, uncertain versions, repeated IDs with clues, and spelling differences that split statistics. Preserve verified scopes and prior corrections. Report conflicts in protected fields with their exact episode and position for my decision. Save well-supported corrections with sources and original values, verify supported fields, and leave genuine disputes open. Run the archive checks. Report changed counts, remaining evidence needed and where to resume.

If the owner wants an earlier approval revisited, name the show, date or number, positions and fields. For example, “Recheck the artist on plays 12 and 18 of [episode] and allow updates to the supporting citations. Retain the approval if the evidence holds.” Reassess covering scopes and preserve the edit history. A read-only comparison can include protected plays from other shows.

1. **Narrow the work locally.** Use the [show checkpoints](sources.md#archive-decisions), [open field counts](#count-open-fields), recent changes and monitoring. Compare the calendar with the publisher index to catch absent records. Check title, edition, actual date, recording and runtime independently of list coverage. Inspect gaps in numbering, repeated blocks, changes in length and guest handovers against the running order.
2. **Find splits before looking online.** Compare [the ranking keys](site.md#rankings-and-badges) with and without remix merging. Group candidates by a shared artist, distinctive title or remixer. Look for swapped fields, shortened names and alternate spellings. Prioritize repeated variants across shows and IDs with a known title, artist or neighbouring plays. A bare ID without new dated evidence can wait.
3. **Confirm each play.** Fetch each relevant publisher page once. Compare nearby tracks on both sides, accounting for guest numbering. Use the artist or label catalogue for the spelling and exact version. A release alone cannot establish a play. Check an added “The”, a missing remixer or a short mix name individually. Keep distinct edits, dubs and reconstructions separate. Never apply a fuzzy match or the most frequent spelling automatically.
4. **Check the result and stop.** Compare affected annual totals, per-show histories and first plays in both remix modes. A spelling change can regroup plays without changing their total. Record only durable exceptions and the evidence that could resolve them. Skip exhausted disputes until that evidence changes.

### Count open fields

Run from the repository root. This read-only example counts **artist and title fields** on released lists, including protected corrections still awaiting confirmation. It also identifies releases without lists. Count missing dates and inapplicable fields separately. Change the field array for feature or section reviews.

```sh
node --input-type=module <<'JS'
import { roster } from "./shows.js";
import { readEpisodes } from "./scripts/episode-files.mjs";
import { verified } from "./scripts/review.mjs";
const groups = Map.groupBy(readEpisodes("data"), e => e.show);
console.log("show released missingLists openFields");
for (const { id } of roster.shows) {
  const released = (groups.get(id) ?? []).filter(e => e.status === "RELEASED");
  let open = 0;
  for (const e of released) {
    if (verified(e, "tracklist")) continue;
    for (const t of e.tracklist) for (const k of ["artist", "title"])
      if (!verified(e, "tracklist." + k) && !verified(t, k)) open++;
  }
  console.log(id, released.length, released.filter(e => !e.tracklist.length).length, open);
}
JS
```

## Validate an archive edit

After an approved archive or schedule edit, including a replay-only correction, advance `updatedAt` in the [disposable copy](operations.md#rehearse-data-writes). Use the same shell where you set `work`. Leave both monitoring and replay results untouched.

```sh
(
  cd "${work:?create the disposable copy first}" || exit 1
  set -e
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
)
```

Transfer just the reviewed files and rerun the [three checks](operations.md#check-the-starting-copy-and-the-candidate) in the repository. For unattended collection only, pass the previous show files directory as the second staging argument. This enforces historical and field protections against the last approved archive.
