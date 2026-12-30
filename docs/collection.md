# Collection and replay checks

[Task guide](../AGENTS.md) · [Publisher matrix](sources.md#weekly-schedule-and-publishers) · [Data contract](data.md) · [Operations](operations.md)

## One schedule and two writers

[Update episode data](../.github/workflows/update-data.yml) runs on `main` at 00:00 and 12:00 UTC. Manual dispatch follows the same path and writes to production. Keep cron, [config.mjs](../scripts/config.mjs) and the monitor’s wording aligned. Use [a disposable copy](operations.md#rehearse-data-writes) for rehearsals.

| Phase | What can change |
| --- | --- |
| Before the end or release | Prepare regular slots and match official details, announcements and live streams. |
| From the end or release until 30 days have elapsed | Revisit eligible records including completed lists. Update open fields, replays and explicit YouTube offsets. Record findings. |
| At exactly 30 days and later, or for a closed series | Rotate through stored replay targets. Check availability and refresh eligible temporary display data. Leave **every episode field** unchanged. |
| Owner-triggered assisted review | [Backfill or correct specific fields](data.md#backfill-or-correct-data) separately. Only this process grants verification. |

The two jobs share `settings.collectionDays` in [shows.json](../data/shows.json) and [windows](../scripts/config.mjs). They exclude cancellations. An interval is 30 × 24 hours. The checker uses the saved update’s `lastSave` as its cutoff, even if it starts later.

- **Broadcasts** use [reference](../schedule.js). Start with `announcedStart`, then `actualStart`, `expectedStart` or the regular local slot. Use `actualEnd` if available, otherwise an announced end after the start and within 24 hours, otherwise start plus `durationMinutes`. Use the show’s IANA zone for daylight saving.
- **Podcasts** use `releasedAt`, otherwise midnight UTC after `date`. A release day has no live clock.
- **Closed series** have no scheduled collection. Their saved replays remain eligible for the checker. Older dates can still inform matching and schedule comparisons.

## Update episode data

[The CLI](../scripts/update-data.mjs) runs [mainUpdate](../scripts/main-update.mjs). See [update tests](../scripts/main-update.test.mjs) and [CLI and recovery tests](../scripts/update-data.test.mjs).

1. **Prepare slots.** [prepare](../scripts/occurrences.mjs) fills missing regular dates inside the window and maintains `settings.upcoming` slots per active show, currently two. Count regular slots whose end or release is still ahead. An extra does not occupy a weekly slot. Use `originalDate ?? date` to avoid duplicating a moved slot. Repeat preparation after matching.
2. **Match evidence.** Prefer a saved provider identity, episode number or unambiguous date and edition. Hold competing candidates. Distinguish an extra from a special at the regular time. Only explicit publisher evidence cancels a slot. [Status](data.md#episodes) records evidence. The browser computes live state.
3. **Collect replays and lists.** Use the [configured roles](sources.md#weekly-schedule-and-publishers). Accept playable, matching recordings. Each list has one publisher. A feed can establish release and audio without confirming credits. Never promote a historical citation to a fallback publisher. A released episode can have an empty list.
4. **Apply updates.** Prefer the latest valid official information in open fields. Preserve known values on missing or failed sources. Protect [verified scopes and assisted corrections](data.md#review-scopes), recording identities, citations and section boundaries. Hold shorter lists, ambiguous realignments, repeated blocks, duplicate identities and broken sections. Record conflicts with the affected fields or positions. Refresh eligible videos.
5. **Validate and save.** [snapshot-files.mjs](../scripts/snapshot-files.mjs) locks the write, validates the full candidate against the previous set and keeps backups during promotion. Save the report even on unchanged runs. The workflow tests and stages the candidate against the previous files before pushing only `shows.json`, episode files and `monitoring.json` from `data/`. A rejected snapshot stops publication.
6. **Check and publish.** After a successful push, call [Check replay links](../.github/workflows/check-replays.yml) on that exact revision. It can commit only `data/replay_checks.json`. Both jobs use normal pushes. A newer commit blocks a stale write. [Pages](../.github/workflows/pages.yml) publishes current `main` after both jobs, including when the checker alone fails. A degraded run can publish valid data and still fail the final health job.

### Warnings

- Compare actual start and end against the original clock, using announced values when necessary. Allow up to 15 minutes per boundary. Compare podcasts by release day. Warn after three consecutive mismatches or five in the last ten completed regular slots. Count each episode once. Missing observations break the streak. Exclude specials, extras and cancellations. Never adjust a weekly rule automatically.
- [Recording and list ranges](../scripts/ranges.mjs) apply to active collection. Resonation, PRISMATIC, Planet Perfecto and Sun:Sets expect 60 minutes (45–75) and 8–30 tracks. The other active series, including Pure Trance Radio, expect 120 minutes (105–135) and 15–60 tracks. Exclude ASOT station themes. For publisher-marked specials (including marathons and Top countdowns), extras and extended announced slots, waive both upper limits. Keep the lower warnings. An unusually long file alone cannot prove a special.
- Accept structurally sound official lists outside the range. Keep warnings separate from malformed, truncated, duplicated or conflicting evidence. Check each recording independently. A range warning alone never fails collection.
- Report a missing release after a one-day grace period. At expiry, distinguish missing evidence from a missing tracklist on an evidenced release. Keep the saved record. Escalate repeated source failures after `settings.failures` runs. A GDJB feed item can establish a broadcast without proving its clock.

Use [monitoring](operations.md#monitoring) to locate the issue and [accept a deviation](data.md#accept-or-reopen-a-warning) only for the exact observation. A successful check never approves a credit.

## Replay checks

[Inventory and selection](../scripts/check-replays.mjs) use one key per distinct `[provider, target]`. Separate part URLs have independent results. Check saved replay targets only. Never fetch recordings, follow tracklist citations, search for substitutes or edit episode files in this job.

| `settings.replayBudgets` key | Starting targets per run | Evidence |
| --- | ---: | --- |
| `youtube` | 100 | Batched ID lookup, up to 50 at once. Refresh eligible metadata and check access. |
| `mixcloud` | 50 | Public item key and positive audio length. |
| `soundcloud` | 10 | Public oEmbed response with a track player. |
| `podcastPage` | 20 | Podbean episode canonical URL and player marker. |
| `archiveAudio` | 15 | HEAD response with audio content type and no explicit zero length. |
| `podcast` | 10 | HEAD on the publisher audio URL. |

Check the oldest attempt first within each queue, breaking ties by episode date and key. Reserve about one fifth for retries and passive links when both queues have work. Increase the share for a backlog and reuse spare capacity. YouTube can grow beyond its starting budget to meet the 21-day target. Other services run concurrently with one paced request at a time per service. Pause a service on throttling, blocked access or repeated failures.

- `checks[key].checkedAt` is the last attempt. `state` is `available`, `unavailable`, `mismatch` or `null`. A direct 404 or 410, a missing or private video, or a demonstrated mismatch can disable a link after one check. Keep the target for recovery.
- A timeout, throttling, blocked request or inconclusive metadata adds `retry[key]` and retains the prior state. Unknown links stay usable. A definite result clears the retry. A successful recovery restores the link.
- For SoundCloud read the track URL parameter from the player URL. Decoding the entire iframe breaks percentage widths. Reject playlists as proof of a track. Missing media headers are inconclusive. A player response cannot establish complete audio, credits or playback in every region. See the [checker tests](../scripts/check-replays.test.mjs).

## YouTube refresh

[Review scopes](../scripts/review.mjs) determine the request for a released replay. **Title and replay approval are independent of tracklist approval.**

| Approval in `verified` | What the YouTube refresh does |
| --- | --- |
| `episode`, or `title` plus either `youtube` or `replays` | Look up the saved YouTube `replays[].target` only. Request `id`, `status.privacyStatus`, `status.uploadStatus` and `contentDetails.regionRestriction`. Skip title, length, times, description, chapters and separate past streams. Discard any old temporary display for that ID. |
| Only some details approved | The full lookup can still supply the open fields. Omit protected title and duration from display updates. A resolution alone protects the correction but does not authorize the reduced request. |
| Open | Match the saved YouTube replay or recent stream ID and publisher channel. Read the title for identity, edition and number, publication and live state, announced and actual times, duration, access and description. Title and duration are temporary. Explicit matching chapter lines can update recent `tracklist[].ytStartSeconds` or temporary historical offsets. |

Discovery can still request a description for an open list when YouTube is its official publisher. A reduced availability check cannot alter chapter times. A title approval can retire only a matching stale title finding. A playback failure needs its own result.

[Recent refresh](../scripts/video-refresh.mjs) reuses discovery results and starts with 50 additional IDs. [Archive refresh](../scripts/check-replays.mjs) uses its own budget. Both aim for 21 days. Temporary rows expire at 28 days. Check overdue work before day 30. The current writer tracks a digest, first sighting, last attempt and last success per recording under `monitoring.videoChecks`. The archive job records attempts and retries separately.

- **Chapters.** Use only [explicit lines](https://support.google.com/youtube/answer/9884579?hl=en) from the matching video. During refresh, match unique known credits, preserve zero and reject changes that cross neighbouring times. A missing description or ambiguous match leaves usable times alone. Recent refresh drops offsets beyond a shortened recording. Historical changes are temporary and bound to the same recording, position and credit. Never transfer times to a replacement.
- **Display files.** Keep temporary API titles, durations and descriptions out of Git and logs. Descriptions stay out of display files too. Each display file travels in a two-day Actions artifact identified by run, attempt and digest. [Staging](../scripts/stage-report.mjs) removes expired and protected data before publishing a single temporary file. The browser expires it even in an open tab and falls back to saved values. Use [independent evidence](data.md#permanent-youtube-facts) for permanent facts.

Before changing collection, attribution or storage, review the [developer policies](https://developers.google.com/youtube/terms/developer-policies), [derived metrics guidance](https://developers.google.com/youtube/terms/derived-metrics-policy) and [branding requirements](https://developers.google.com/youtube/terms/branding-guidelines). Account for permanent Git history, public artifacts, archived evidence and the last static deployment during outages. Browser expiry alone cannot remove a published file. Do not assume automatic compliance.

### Diagnose video failures

Compare `video-refresh` findings by episode, recording reference, reason and first occurrence. Count distinct IDs separately from repeated reports. Check the first occurrence against any archive edit.

| Finding | Check first |
| --- | --- |
| `title` | Reproduce with a sanitized fixture through [videoItem](../scripts/providers.mjs) and the [refresh tests](../scripts/video-refresh.test.mjs). A missing or withheld title fails even when the recording exists. ASOT examples include bracketed channel mentions and a channel name containing spaces. Preserve edition text, reject contact details, URLs and secrets, and keep the general public title filter intact. |
| `identity` or `conflict` | Check the video ID, channel, episode number and whether the upload is a clip, another part or another edition. Do not relabel a broadcast just to match an upload. |
| `missing`, `visibility` or `unavailable` | Check availability and playability. Preserve the original ID for recovery. Confirm missing public details independently. |
| `length`, `publication` or `layout` | Check the supplied duration, publication time and response shape. Keep source failures separate from per-video rejections. |
| A short or long recording | Check the edition and runtime. A range warning can coexist with a passing refresh. Accept only the exact evidenced deviation through [review](data.md#accept-or-reopen-a-warning). |

Test recovery with sanitized fixtures for [recent videos](../scripts/video-refresh.test.mjs) and [archive replays](../scripts/check-replays.test.mjs). Include the boundary, approved title and replay, open list, stale display data, missing IDs and malformed batches. A malformed response must never disable the batch. Confirm a later success and closure for that recording. Never edit checkpoints to clear the queue.

## Check a source

Check the provider’s original documentation and current official samples for the proposed change. [verify-sources.mjs](../scripts/verify-sources.mjs) makes real requests without writing the archive. Keep output outside the repo. Check counts, codes and identities against the correct edition. One sample proves only what that response contained.

```sh
node scripts/verify-sources.mjs asot fsoe gdjb
node scripts/verify-sources.mjs resonation prismatic ptr perfecto sunsets
```

For authorized YouTube sampling with a restricted key already supplied, use `node scripts/verify-sources.mjs --youtube abgt`. It can print current titles. Never paste the key into a command, fixture or report. See [videos.list](https://developers.google.com/youtube/v3/docs/videos/list).

Follow [bounded requests](../scripts/request.mjs) → [providers](../scripts/providers.mjs) → [parsers](../scripts/parsers.mjs) and [RSS XML](../scripts/rss.py). Treat all inputs as untrusted. Test minimal valid and malformed examples, provider failure alongside a healthy show, recovery and an identical second run. Check the [publisher-specific pitfalls](sources.md#when-sources-disagree).

For a GDJB `rss-primary` parser alert, run `parseFeed` and `rssTracks` on the matching Podbean item in the disposable copy. One malformed credit can hold back the whole list while the replay succeeds. For example, the [2026 Christmas show](https://gdjb.podbean.com/e/classicsshowcase2027/) uses an equals sign on “Saltwater”. Keep exceptions in [the GDJB parser](../scripts/gdjb.mjs) specific to the confirmed error. Test the corrected spelling, unrelated malformed input and recovery with the original feed.

## Add a show

1. Agree the permanent lowercase ID, name, host, first date, status, numbering, schedule and sources. Inspect official samples and the [show fields](data.md#show-settings). Use the standard roster shape, local marks and a distinct colour. Use the predecessor’s `column` for a handover.
2. Start `data/episodes_<id>.json` with `[]`. Every show needs an evidenced `debut`. Closed series use `category: "archive"` and a confirmed `finale`. Leave unused fields empty and keep historical weekday rules where relevant. Backfill separately.
3. For an active show set `finale: null`, weekly day, normal length and official roles. Podcasts need a feed. Broadcasts need a zone, local hour and minute. Add the alias in [config.mjs](../scripts/config.mjs). Check media and target allowlists, parser, feature names, controls and [footer sources](site.md#listening-and-sources).
4. In a [disposable copy](operations.md#rehearse-data-writes), run `prepare` for the new active show using the last saved run as the validation reference. Save its array with [splitEpisodes](../scripts/episode-files.mjs). [Advance the manifest and validate](data.md#validate-an-archive-edit). Never invent episode numbers, releases or approvals.
5. Update the publisher matrix, roster assertions and parser fixtures. Test empty years, timeline placement, disabled shows, the first list, a late release, replay recovery and a repeated run. Confirm existing records are intact. Reload older browser tabs after registration changes.
