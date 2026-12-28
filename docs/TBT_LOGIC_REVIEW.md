# TBT logic and fields

Use this as the current reference. The review workbook captures the design discussion. The live definitions are in [shows.json](../data/shows.json), the [record constructors](../scripts/model.mjs) and [validation](../scripts/snapshot.mjs).

## Three activities, one schedule

| When | What happens | Where the result goes |
| --- | --- | --- |
| Before airtime | Update episode data prepares two regular slots per active show, recovers missing recent dates and looks for official announcements. | `data/episodes_<id>.json` from the first day. |
| Until 30 days after the end or release | The same update revisits every eligible slot, including slots that already have lists. It accepts sound official updates, skips protected values and reports conflicts. | Same record and ID. `data/monitoring.json` records the run and open issues. |
| From exactly 30 days, and for closed archives | Check replay links rotates through stored recordings and parts. It checks availability and refreshes only open YouTube metadata. | `data/replay_checks.json` and expiring display files. Historical episode files stay unchanged. |

Both collection steps run in order at 00:00 and 12:00 UTC or on an owner dispatch. Pages publishes once after them. A failed checker leaves the last saved link results usable. A manual or AI-assisted [backfill](../MAINTENANCE.md#backfill-or-correct-data) is a separate, owner-triggered edit.

The broadcast clock uses `actualEnd`, then a usable `announcedEnd`, otherwise the start plus `durationMinutes`. Start preference is `announcedStart`, `actualStart`, `expectedStart`, then the local slot. A podcast uses `releasedAt` or the end of `date` in UTC. Changing `settings.collectionDays` changes both jobs’ boundary. A 30-day interval means 30 × 24 hours.

## Show settings

`data/shows.json` contains `updatedAt`, `settings` and `shows[]`. The updater advances `updatedAt` for saved archive changes. The last run time is `data/monitoring.json.lastSave`. Pages adds `checkedAt` from it when building the site.

| Field in `settings` | Meaning |
| --- | --- |
| `upcoming`, `collectionDays` | Number of future regular slots and days of automatic maintenance. Currently 2 and 30. |
| `toleranceMinutes` | 15 minutes of tolerance for normal timing and duration. |
| `consecutive`, `misses`, `sample` | Schedule warning after 3 consecutive misses or 5 of the last 10 completed regular slots. |
| `failures`, `historyDays` | Escalate repeated source errors after 3 runs. Keep 90 days of run history. |
| `replayBudgets` | Targets per archive run by provider. [Budgets and retry rules](../MAIN_UPDATE_WORKFLOW.md#replay-checks). |

| Field in `shows[]` | Use and maintenance |
| --- | --- |
| `id`, `name`, `shortName`, `host` | Permanent file key, full name, optional compact name and host. |
| `color`, `logo`, `artistLogo`, `column` | Site colour, files under `marks/` and shared timeline position for related shows. |
| `category`, `debut`, `finale` | `broadcast`, `podcast` or `archive`. First date for all shows. Last date for closed shows only. No episode-number cutoff. |
| `dateBased`, `firstWeeklyDate` | Date-based ordering and start of weekly streak comparisons where applicable. |
| `durationMinutes` | Normal programme length. Independent of a particular recording. |
| `schedule.weekday`, `schedule.earlierWeekdays[]` | Weekly day, Sunday 0. Earlier rules use `before` and `weekday`. |
| `schedule.zone`, `hour`, `minute`, `provisional` | Local broadcast time and whether the schedule still needs confirmation. Date-only podcasts have no broadcast clock. |
| `sources.details`, `primary`, `streams[]`, `replays[]` | Which official source provides timing or identity, the single tracklist, live links and recordings. |
| `sources.channel`, `feed`, `media`, `page`, `index`, `player` | YouTube channel ID, RSS URL, media host, publisher page, article index and live player URL. Unused values are `null`. |
| `features[]`, `featureAliases` | Publisher feature names and spelling variants. Maintain with the show parser and a sample. |

## Episodes

Every show file is an array. The file supplies the show ID. The browser and scripts add `show` only in memory. Every episode has the same keys. Unknown scalars are `null`, empty collections are `[]`, and no approvals is `{}`. A real zero or `false` keeps its meaning.

| Episode field | What fills it and what uses it |
| --- | --- |
| `id` | Created once from the show and original date, e.g. `asot-2026-12-31`. Later same-day entries receive `-2`, `-3` and so on. Never renumber after a move. |
| `date`, `originalDate` | Local air day or UTC release day. Initially scheduled. On a move preserve the original day and update `date`. A return to the original day clears `originalDate`. |
| `number` | Optional positive integer from publisher evidence. Used for matching and display. Keep unusual numbering such as TATW 169.5 in the title. |
| `title` | Complete episode name, including guests or edition. Prefer an independent official page or feed. A video title can fill the display temporarily. The fallback uses the show code and number or date. |
| `special`, `extra` | Publisher-marked edition or confirmed extra outside the ordinary schedule. Relax upper range warnings, never infer a special from length alone. |
| `status` | `EXPECTED` for a planned slot, `CONFIRMED` for an announcement, `RELEASED` for evidence of broadcast or release, `UNCONFIRMED` after the expected end without evidence, `CANCELLED` for an explicit cancellation. Only the browser computes live status. |
| `expectedStart` | Original weekly broadcast start in UTC. Kept for comparing schedule shifts. |
| `announcedStart`, `announcedEnd` | Announced UTC clock, including rescheduling and extended slots. |
| `actualStart`, `actualEnd` | Observed UTC clock. Together these can show an unusual programme length below the track count. |
| `releasedAt`, `guid` | Podcast publication timestamp and stable digest of feed identity. Feed-backed broadcasts can also use `guid`. |
| `streams[]` | Each `provider` and `target` identifies a live player on the calendar. |
| `replays[]` | Each `provider`, `target`, `part` and `durationSeconds` describes one replay or part. YouTube targets are video IDs, other targets are URLs. A known runtime belongs to that recording. |
| `tracklistSource[]` | One list of distinct source URLs. Collection adds the official list actually used. Backfill adds supporting lists and keeps earlier URLs. The episode also displays distinct URLs cited in resolutions. |
| `tracklist[]` | Saved play order. Empty means the list is still missing. Rankings use released lists from enabled shows. |
| `verified`, `resolutions[]` | Reviewed scopes and assisted edits. See [review status](../MAINTENANCE.md#review-status). |

| Field in `tracklist[]` | What fills it and what uses it |
| --- | --- |
| `artist`, `title` | Publisher credit, including version or remix. Keep genuine unknowns as `ID`. Used for rankings and search. |
| `feature` | Optional award or recurring feature on this play. |
| `sectionStart`, `sectionEnd` | Name on first track and `true` on last track, inclusive. A one-track section has both. |
| `ytStartSeconds` | Explicit seconds from the matching video. Zero is valid. Automatic only, excluded from verification. Saved times stay unchanged when the [YouTube check](../MAINTENANCE.md#youtube-video-refresh) switches to availability only. |
| `verified`, `resolutions[]` | Same format as on episodes, scoped to this play. A resolution has `fields`, `original`, `sources` and `checkedAt`. |

## What listeners and the owner see

- The staged manifest adds `episodeDigests`, `shows[].years`, `unavailableTargets` and optional `videoDigest`. The browser reuses unchanged files and checks for changes every minute while visible. Temporary display data expires even in an open tab.
- Replay results are keyed by provider and target. `checks[key].checkedAt` records the last attempt. `state` is `available`, `unavailable`, `mismatch` or `null`. A failed request adds `retry[key]` and retains the previous state. Only a definite removal or mismatch disables a link. A later success restores it.
- Monitoring shows `issues[]`, recent `runs[]` and staged `playback.providers[]` and `playback.issues[]`. The bars count distinct targets with a definite result. The time of a run does not imply all links were checked.
- Browser preferences stay local. The [visitor guide](../README.md) explains shows, rankings, listening links and badges.
