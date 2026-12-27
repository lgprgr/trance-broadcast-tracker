# TBT logic review

[Download the blank Excel review workbook](../outputs/tbt-review-69214a5/TBT-logic-review.xlsx?raw=true) and save a personal copy for comments. Start with [Overview](#overview), compare [Examples](#examples) and review [Replay checks](#replay-checks).

For details, see [Workflow](#workflow), [Shows](#shows), [Episodes](#episodes), [Sources](#sources), [Rollout](#rollout) and [Proposed JSON examples](#proposed-json-examples).

**Draft for owner comments.** The current behavior below refers to [revision 69214a5](https://github.com/lgprgr/trance-broadcast-tracker/tree/69214a58c771043497c2a7cec091f732f641fcd1). The proposed schema and replay job have not been implemented. The [approved workflow](../MAIN_UPDATE_WORKFLOW.md) remains in force.

## Overview

How TBT maintains episodes.

| Activity | Current behavior | Proposal for review | Your comments |
| --- | --- | --- | --- |
| 1   Upcoming | Update episode data prepares two regular dates and looks for announcements. shows.js supplies the clock. Each slot lives in data/episodes_&lt;id&gt;.json from creation. | Create a complete blank record once. Fill confirmed details in place. Keep the episode ID even when a broadcast moves. |  |
| 2   Recent | The same workflow checks active shows for 30 days after the broadcast ends or the podcast is released. It also looks for missing scheduled dates. | Keep that window for all content changes. Use the same fields on every record. Keep checking in-window imports and protect human decisions. |  |
| 3   Older replays | The automatic update stops at the cutoff. It does not routinely revisit old links, including YouTube. Closed shows receive no automatic collection. | Run a separate replay check after the update. Check only saved destinations, including those in closed shows. Store availability separately and dim only the affected link. |  |
| What listeners need | The calendar shows what is on next. The episode list gives listening links and credits. Track history and rankings use saved plays. | Prioritize the correct episode, a usable recording and accurate credits. A failed link must never erase a play, a source or an ID resolution. |  |
| Same fields everywhere | 5,512 episodes across 17 shows use 35 different sets of top-level keys. A saved field can be absent even when the episode is complete. | Use one show template and one episode template. Unknown values stay null. Empty lists stay []. Keep the same keys through every stage. |  |
| Where the work runs | update-data.yml collects and saves. pages.yml publishes. A manual review can precede collection. The browser decides what is live. | Keep one scheduled trigger. Add a separately callable check-replays.yml after collection. Publish once after both. Keep historical research owner-triggered. |  |
| Decision 1 | Open Examples to compare the actual next ASOT slot, 1300, 2, TATW 1 and a released podcast. | Approve the exact keys and empty values in Shows and Episodes. Should all providers use the same replay item? |  |
| Decision 2 | A single episode can have multiple working and broken links at the same time. | Review Replay checks. Should one confirmed missing part turn passive immediately? Should an uncertain response keep the previous state? |  |
| Decision 3 | The workflow is live. The proposed template and older replay check have not been deployed. | Review Workflow and Rollout for the order, failure rules and migration checks. Use Sources to check each show's schedule and publisher. |  |

## Workflow

From a scheduled date to a saved episode. Episode fields are relative to data/episodes_&lt;id&gt;.json[]. The proposed third activity is described in Replay checks.

| Step | Current rule | Exact fields and location | Proposed handling | Your comments |
| --- | --- | --- | --- | --- |
| 01  Start | The update runs at 00:00 and 12:00 UTC, or manually. A delayed run uses its real start time. | .github/workflows/update-data.yml on.schedule[].cron and workflow_dispatch. scripts/monitor.mjs run.start. scripts/config.mjs settings.utcHours and minute mirror the schedule. | Keep the one schedule. Derive both jobs’ cutoff from the same run.start. |  |
| 02  Select shows | Only series with configured sources enter collection. A closed show cannot create future slots. | data/shows.json shows[].id and category. shows.js shows[id].finale. scripts/config.mjs sources[id]. | Keep closed shows out of discovery. Include their existing links in stage 3. |  |
| 03  Read schedule | Use the local weekday and daylight-saving rules for broadcasts. A podcast has a UTC release day and no live slot. | shows.js shows[id].weekday(date), slot.zone, slot.hour, slot.minute, podcast and debut. data/shows.json shows[].rule is a saved comparison. | Use one scheduling definition. Keep the existing rule comparison unless schedule changes get another approval step. |  |
| 04  Find gaps | Work back from now by the configured window. Add missing regular dates through two upcoming regular slots. Extras do not count. A cancellation occupies its original day. | schedule.js collectionDays = 30. scripts/config.mjs settings.upcoming = 2. scripts/occurrences.mjs prepare() reads date, originalDate, extra and status. | Use the same window across shows. Never assume a missing regular date proves a broadcast. |  |
| 05  Create | A broadcast starts with id, date, status and expectedStart. A podcast omits expectedStart. No episode number is predicted. | scripts/occurrences.mjs episode() and prepare(). shows.js episodeId(). data/episodes_&lt;id&gt;.json[].id uses the original day, then -2, -3 if needed. | Create the complete Episodes template. Preserve id for life. Leave number and title null until supported. |  |
| 06  Find evidence | Check the configured channel, schedule or feed. Match saved IDs, then number or a named special. An unambiguous nearby regular day can match within three days. | scripts/config.mjs sources[id].details, channel, feed and alias. scripts/occurrences.mjs plan() reads streams.youtube, replays.youtube.videoId, guid, replays.podcast.guid, title, number and date. | Leave conflicting matches pending. Require publisher evidence for extras and cancellations. Keep a moved slot’s original ID. |  |
| 06a  YouTube | Match the configured channel. Read the video ID, scheduled and observed times, title and explicit chapters. A stream need not become the replay. | scripts/providers.mjs videoItem() reads id, snippet.channelId, title and description under snippet, liveStreamingDetails.scheduledStartTime, scheduledEndTime, actualStartTime and actualEndTime. | Use these times only for the matched event. Retain independent titles. Never estimate missing chapter times. |  |
| 06b  Playback | Check public playback, processing status, duration and region limits before accepting a YouTube replay. | videoItem() reads status.privacyStatus, status.uploadStatus, contentDetails.duration, contentDetails.regionRestriction and snippet.publishedAt. | Older checks use the exact saved video ID. A temporary block or an unexpected title alone should not disable the recording. |  |
| 06c  Feed | Check the publisher and item ID. Use the feed day for podcasts. A feed entry can support a broadcast without proving its live start. | scripts/rss.py and scripts/parsers.mjs parseFeed(). Channel title and author. Item title, guid, pubDate, link, duration, enclosure.url, content, description and summary. | Retain the item GUID digest. Confirm direct audio separately from the episode page. Preserve the publisher URL used for the credits. |  |
| 06d  Official pages | ASOT and FSOE use an article matching the number. GDJB looks for a branded schedule and a specific event to confirm the time. | scripts/providers.mjs primary() reads tracklistSource, number, og:title or HTML title. gdjb() reads JSON-LD name, startDate and endDate. | A generic weekly schedule provides a player link only. Do not manufacture a confirmed event. |  |
| 07  Confirm times | A timed stream can confirm a broadcast. A GDJB player link alone cannot. Podcast release can leave status EXPECTED even after publication. | scripts/occurrences.mjs matchItems() sets status, announcedStart, endsAt, actualStart, actualEnd, releasedAt, streams, date and originalDate. | Treat status as schedule information. Use releasedAt for a published podcast. Derive live and pending in the browser. |  |
| 08  While airing | An announced time can change. The browser computes live state without waiting for another collector run. | schedule.js managedCalendar(), reference() and broadcastEnd(). Read announcedStart or expectedStart, endsAt, actualEnd and shows.js normalMinutes(). | Keep checking announcements while live. Start replay and tracklist checks when the episode is due. |  |
| 09  Start the clock | Use actualEnd first. Otherwise use a valid announced endsAt, then announcedStart or expectedStart plus normal length. A dated import can use its regular start. | schedule.js reference() and broadcastEnd(). For podcasts use releasedAt, otherwise midnight UTC following date. scripts/config.mjs windows() handles missing times. | Keep one half-open interval. At exactly 30 elapsed days, end content updates. A late broadcast follows its actual end. |  |
| 10  Recent updates | Every uncancelled in-window episode of an active show is eligible, including earlier imports. Full timing updates still depend on status. An older import can lack it. | scripts/main-update.mjs collect(). scripts/occurrences.mjs matchItems() tests entry.status. scripts/providers.mjs replay() and primary() use the matched recording, feed or article. | Choose by age and evidence, independent of which fields were absent in the old record. Never treat a missing status as a reason to skip supported details. |  |
| 11  Collect replays | YouTube needs a playable match. RSS supplies a media URL and GUID. A new audio URL gets a media check. A repeated URL can reuse the saved match. | scripts/providers.mjs replay(). replays.youtube.videoId, replays.podcast.url, .guid and .durationSeconds. A different YouTube ID clears prior ytStartSeconds. | Keep live and replay identities separate. Review a conflicting replacement. Never carry chapter times to a different recording. |  |
| 12  Collect credits | Each show has one automatic list source. Reject malformed lists. Hold shorter or unsafe replacements. A saved list without a primary source has extra protection. | scripts/config.mjs sources[id].primary and index. scripts/main-update.mjs saveTracklist(). tracklist, tracklistSource, additionalSources, manual and verified. | Keep the publisher order and repeated plays. Escalate genuine conflicts for review. Extra research stays separate. |  |
| 13  Check quality | Warn on unusual length, count, repeated source failures and timing drift. A warning alone does not reject a sound list. | scripts/ranges.mjs trackRange() and extended(). scripts/config.mjs settings.failures, toleranceMinutes, consecutive, misses and sample. data/monitoring.json issues[]. | Keep warnings separate from review flags. Normal ranges are 45–75 minutes and 8–30 tracks, or 105–135 minutes and 15–60 tracks. Specials may exceed upper limits. |  |
| 14  End collection | After one day a regular unconfirmed slot can raise a warning. At expiry, hide unsupported expectations in the calendar. Keep evidenced episodes and flag missing lists. | scripts/main-update.mjs deadlines(). schedule.js unsupported(). data/monitoring.json issues[].code includes unconfirmed, missing-evidence and missing-list. | Stop changing episode content at the boundary. Send saved listening links only to the replay check. A missing link is a research task. |  |
| 15  Manual corrections | An authorized review batch can change acceptance flags or supply a missing title for an unavailable video. Other research and corrections are separate. | update-data.yml inputs.review_batch. scripts/apply-review.mjs. Episode and track manual[], verified[], resolution and additionalSources[]. | Owner-triggered AI work may correct older records with evidence. Preserve confirmed values. Neither age nor a successful replay check grants approval. |  |
| 16  Save and publish | Validate against the approved starting records, then save episode files, the roster version and monitoring. Pages builds the site. Publication does not contact show publishers. | scripts/snapshot.mjs and snapshot-files.mjs, .github/workflows/update-data.yml jobs.update and jobs.deploy, pages.yml, scripts/stage-report.mjs. | Run the separate link check against the saved revision before publishing. Its failure should leave the last usable availability results in place. |  |

## Shows

What defines a show. Each stored show currently has seven keys. The proposed eight keys cover both active and closed shows. The remaining rows are supporting settings.

| Where | Exact key or function | What TBT does today | Proposed value or rule | Your comments |
| --- | --- | --- | --- | --- |
| data/shows.json | updatedAt | Changes with a show setting or episode edit. The browser uses the version when refreshing. | Keep one content version. A replay check alone should not change it. |  |
| shows[] | id | Permanent lowercase ID. Determines the episode filename and joins to shows.js and sources[id]. | Required text. Never change existing IDs. |  |
| shows[] | name | Official series name. Also defined in shows.js shows[id].name for display. | Required text. Check that both copies agree until readers use one source. |  |
| shows[] | host | Presenter. Also in shows.js shows[id].host and used for publisher identity checks. | Required text. |  |
| shows[] | color | Six-digit hex colour for the tracker and monitor. | Required text, including the leading #. |  |
| shows[] | category | broadcast, podcast or archive. Closed shows keep a historical range. | Required. Retain these values. The replay checker can read all three. |  |
| shows[] | debut | First known air date, even if the episode file is empty. Checked against shows.js. | Required calendar date. Never create a slot before this day. |  |
| shows[] | finale | Last day for an ended show. Missing on active shows. No episode-number cap. | Always present. Use null while active or a date for a closed show. |  |
| shows[] | rule | Active shows store a serialized copy of the weekday and slot, or weekday and date-only marker. A mismatch pauses that show. | Always present. Keep the saved rule for active shows and null for closed shows. |  |
| shows.js shows[id] | weekday(date), slot.zone, slot.hour, slot.minute | The actual scheduler reads these. Weekdays may depend on historical dates. Day 0 means Sunday. An omitted minute means zero. | Keep date-dependent rules here. Do not use the saved rule text as a second clock. |  |
| shows.js shows[id] | podcast, durationMinutes, slot.durationMinutes, slot.provisional, provisional | Date-only release, normal runtime and provisional schedule information. normalMinutes() falls back to 120. | Use these for scheduling and warnings, never as evidence of actual airtime. |  |
| shows.js shows[id] | debut, finale, column, dateBased, firstWeeklyDate | Timeline range, successor grouping and date-based streaks. firstWeeklyDate supports GDJB statistics. | Preserve historical timeline and streak logic separately from the rolling collection window. |  |
| shows.js shows[id] | name, host, shortName, logo, artistLogo | Browser names and files under marks/. This information is outside individual episodes. | Keep display options at show level. |  |
| scripts/config.mjs | sources[id].channel, alias, feed, media, index, primary | Official channel ID, title matching pattern, feed, media host, article index and designated list type. Only applicable options are present. | Keep provider-specific settings separate from show and episode facts. See Sources. |  |
| scripts/config.mjs | sources[id].details, streams, replays and gdjbPlayer | Builds the live, details and replay provider roles from the registered show and sources. GDJB has a fixed player URL. | Reuse these roles for discovery. The archive checker needs only a saved target. |  |
| schedule.js and scripts/config.mjs | collectionDays, settings.collectionDays, settings.upcoming | The single shared value is 30 days. The scheduler also maintains two upcoming regular dates. | Change collectionDays in schedule.js once. Both collection and replay selection should import the same value. |  |

## Episodes

One episode template for every show. Paths start at data/episodes_&lt;id&gt;.json[]. Each proposed key stays present. UTC instants use ISO 8601. An empty list means no saved entries.

| Exact key | Current meaning or source | Proposed type or default | Proposed handling | Your comments |
| --- | --- | --- | --- | --- |
| id | Stable identifier from shows.js episodeId(). The show and original day form the base. Same-day extras get a suffix. | Required text | Create once. No separate show key on disk. The filename supplies show in memory. |  |
| date | Scheduled day, then confirmed local broadcast day or UTC release day. | Required YYYY-MM-DD | Update only with credible evidence. Determines the episode year. |  |
| originalDate | Old scheduled day when the date moves. The writer currently deletes it if the episode returns. | Date or null | Reset to null on return. Preserve id either way. |  |
| number | Publisher episode number used for matching, display and continuity checks. | Positive integer or null | Leave unknown until sourced. Never predict by counting weeks. |  |
| specialNumber | Display identifier for an exceptional historical number, such as TATW 349.5. | Text or null | Preserve its source type and spelling. Keep separate from normal sequence arithmetic. |  |
| title | One full episode name with guests or edition. Articles and feeds can supply it. A generated fallback uses the show ID plus number or date. | Text or null | Prefer a matched official title. Use a fallback for display only if no permanent title is known. Preserve independent saved titles. |  |
| special | Publisher wording, a special event, or an assisted decision. Affects range checks. | Boolean or null | Initial null means unassessed. True means special. A longer recording alone cannot prove it. |  |
| extra | An additional event outside the regular schedule. Affects slot matching and range checks. | Boolean | False for a regular scheduled slot, true for a confirmed extra. Preserve the current regular-slot interpretation of absence. |  |
| status | EXPECTED, CONFIRMED or CANCELLED. Some imports omit this. CONFIRMED can indicate a timed event, even before it airs. | Enum or null | Start scheduled slots as EXPECTED. Keep null for undocumented historical status. Use releasedAt to identify a podcast release. |  |
| hidden | Optional saved visibility override. The browser can also exclude unsupported expired slots without saving a flag. | Boolean | Default false. Never write a change just because the window expired. |  |
| expectedStart | Original calculated broadcast start, including time zone conversion. Missing for podcasts. | UTC instant or null | Fill for broadcast slots. Never replace with a delay. |  |
| announcedStart | Official event start. The writer can use actualStart if no announcement exists. | UTC instant or null | Keep separate from expectedStart and observed start. |  |
| endsAt | Announced end. A revised start can invalidate it. | UTC instant or null | Clear to null when superseded. Never assume it is the actual end. |  |
| actualStart | Observed start from a matched live event. | UTC instant or null | Use with actualEnd to calculate unusual airtime. |  |
| actualEnd | Observed finish. Has priority for the collection cutoff. | UTC instant or null | Never copy a replay runtime into this field. |  |
| releasedAt | RSS publication instant of a podcast. Its UTC day determines the release date. | UTC instant or null | Use the feed time even if a YouTube recording appears earlier. |  |
| guid | Digest of the matched RSS item identity. Some broadcasts also have a feed. | Text or null | Retain for future matching. Keep the audio item’s GUID separately when it identifies the replay. |  |
| streams | Calendar links are stored in an optional object. | Fixed object | Always include both child keys. No stream for a date-only podcast. |  |
| streams.youtube | Matched live event video ID. A replay may have a different ID. | Video ID or null | Use for the calendar only. Do not infer a playable replay. |  |
| streams.gdjb | Live player URL added after the branded schedule page passes its checks. | URL or null | Keep the exact validated URL. Its presence does not prove airtime. |  |
| replays | Provider object today. YouTube, podcast and SoundCloud are individual objects. Other providers use ordered arrays. | Ordered list, initially [] | One uniform item per link or part. See Replay checks for the five item fields and old paths. |  |
| tracklistSource | URL of the designated list. May be missing on imports or assisted lists. | URL or null | Keep the primary citation separate. Do not assume this is a playable link. |  |
| additionalSources | Other evidence for the episode, tracks, date or missing sets. | URL list, initially [] | Keep evidence even if a replay stops working. Combine with track resolution links for display. |  |
| tracklist | Ordered array of credits when available. An absent list currently drives pending state. | Ordered list, initially [] | Use tracklist.length to decide whether a list exists. Keep repeated plays, position and order. |  |
| manual | Names of manually edited scopes protected from automation. | Scope list, initially [] | Keep human edits independent of verification. |  |
| verified | Accepted fields or scoped deviations. Current scope names include episode, tracklist, date, youtube and mixcloud. | Scope list, initially [] | Preserve all existing strings. A scope for a provider must protect its new replay items. Never infer approval. |  |
| tracklist[].artist | Artist credit from the designated publisher or assisted review. | Required for each actual row | Preserve confirmed spelling. Use ID for a genuinely unidentified credit. |  |
| tracklist[].title | Track name including mix or version. Used with artist by stats.js trackKey(). | Required for each actual row | Keep distinct versions. Never add placeholder rows to an empty episode. |  |
| tracklist[].feature | Track feature from recognized publisher text. See scripts/credits.mjs and scripts/gdjb.mjs. | Text or null | Store the feature name only when supported. |  |
| tracklist[].section | Heading on the first credit of a mix or set. | Text or null | Keep the set name on the first track, not on each credit. |  |
| tracklist[].sectionEnd | True on the last credit of the section. | Boolean | Default false. Retain the end even if the host resumes afterwards. |  |
| tracklist[].ytStartSeconds | Explicit YouTube offset for the matching saved recording. Zero is valid. | Whole seconds or null | Use null for missing. Clear when changing recording. No archive availability check may edit it. |  |
| tracklist[].resolution | Evidence for an ID correction. Its presence protects artist and title. | Object or null | Keep null until a resolution exists. Preserve every original and citation. |  |
| tracklist[].resolution.original.artist | Original artist text before the correction. | Text when resolved | Preserve exactly, including ID. |  |
| tracklist[].resolution.original.title | Original track title before the correction. | Text when resolved | Preserve exactly. |  |
| tracklist[].resolution.sources | Evidence supporting the resolved identity. | URL list when resolved | Retain at least one source. Never substitute the replay check time. |  |
| tracklist[].resolution.checkedAt | When the resolution was researched. | UTC instant when resolved | Keep the original research time. |  |
| tracklist[].manual | Manually edited credit fields. | Scope list, initially [] | Preserve each named edit where its position still matches. |  |
| tracklist[].verified | Accepted credit fields such as artist, title, feature or section. | Scope list, initially [] | Keep previously reviewed fields. Empty means nothing was approved. |  |

## Examples

How actual episode files differ. ASOT, TATW and PRISMATIC use their own episode files. Absent means the key is missing. Links and arrays are summarized. The next ASOT number is unknown.

| Key | Next ASOT | ASOT 1309 | ASOT 1300 | ASOT 2 | TATW 1 | PRISMATIC 51 | Your comments |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Saved keys | 4 | 16 | 11 | 10 | 7 | 10 |  |
| id | asot-2026-12-31 | asot-2026-12-24 | asot-2026-10-22 | asot-2001-06-08 | tatw-2004-01-13 | prismatic-2026-12-25 |  |
| date | 2026-12-31 | 2026-12-24 | 2026-10-22 | 2001-06-08 | 2004-01-13 | 2026-12-25 |  |
| originalDate | Absent | Absent | Absent | Absent | Absent | Absent |  |
| number | Absent | 1309 | 1300 | 2 | 1 | 51 |  |
| specialNumber | Absent | Absent | Absent | Absent | Absent | Absent |  |
| title | Absent | ASOT 1309 · Top 50 of 2026 | ASOT 1300 · : Amsterdam Dance Event Marathon | ASOT 2 | TATW 1 | Episode 051 |  |
| special | Absent | true | true | Absent | Absent | Absent |  |
| extra | Absent | Absent | Absent | Absent | Absent | Absent |  |
| status | EXPECTED | CONFIRMED | Absent | Absent | Absent | EXPECTED |  |
| hidden | Absent | Absent | Absent | Absent | Absent | Absent |  |
| expectedStart | UTC 2026-12-31<br>19:00:00 | UTC 2026-12-24<br>19:00:00 | Absent | Absent | Absent | Absent |  |
| announcedStart | Absent | UTC 2026-12-24<br>17:00:00 | Absent | Absent | Absent | Absent |  |
| endsAt | Absent | Absent | Absent | Absent | Absent | Absent |  |
| actualStart | Absent | UTC 2026-12-24<br>16:59:54 | Absent | Absent | Absent | Absent |  |
| actualEnd | Absent | UTC 2026-12-24<br>21:03:08 | Absent | Absent | Absent | Absent |  |
| releasedAt | Absent | Absent | Absent | Absent | Absent | UTC 2026-12-25<br>15:00:00 |  |
| guid | Absent | Absent | Absent | Absent | Absent | 950c240f5878fe5b81fe1cfa |  |
| streams | Absent | Phbnp1Z82No | Absent | Absent | Absent | Absent |  |
| replays | Absent | youtube (1)<br>mixcloud (1) | youtube (1) | mixcloud (2) | archiveAudio (1) | youtube (1)<br>podcast (1) |  |
| tracklistSource | Absent | Absent | www.astateoftrance.com | www.astateoftrance.com | Absent | www.youtube.com |  |
| additionalSources | Absent | 17 links | 1 links | 3 links | 2 links | Absent |  |
| tracklist | Absent | 51 tracks | 33 tracks | 18 tracks | 20 tracks | 21 tracks |  |
| manual | Absent | mixcloud, tracklist, title | special | mixcloud | Absent | Absent |  |
| verified | Absent | mixcloud, number, date, streams, actualStart, actualEnd, special | number, date, special | number, date, mixcloud | Absent | Absent |  |

## Replay checks

How to protect a saved recording. Replay fields are relative to data/episodes_&lt;id&gt;.json[]. The proposed check is read-only for episodes and writes its results separately.

| Target or decision | Today | Proposed rule | Exact proposed storage | Your comments |
| --- | --- | --- | --- | --- |
| Older recordings | The main writer stops at the cutoff. There is no ongoing all-provider check for older episodes. | Include every saved replay outside the collection window and all closed shows. Never search for a replacement or edit a credit. | New .github/workflows/check-replays.yml reads data/episodes_&lt;id&gt;.json[].replays[]. |  |
| Replay identity | Five provider formats, single links and multipart arrays coexist. | Use one object per playable target or part, in display order. Keep only the ID for YouTube and the saved URL elsewhere. | Every replays[] item has provider, target, part, durationSeconds and guid. The last three default to null. |  |
| YouTube | 1,646 saved replays. replays.youtube.videoId and optional durationSeconds. Temporary checks can also use streams.youtube. | Check the same public playable ID. A different title alone is insufficient evidence of replacement. Flag a proven mismatch for human review. | provider = youtube. target = videoId. Keep existing durationSeconds only. Never use the live ID as a fallback. |  |
| Podcast audio | 7 files. replays.podcast.url, guid and durationSeconds. The current update can reuse an unchanged URL. | Check that the same URL still serves audio with a bounded request. If independently available, compare the item GUID. Redirects alone do not prove replacement. | provider = podcast. target = url. Retain guid and durationSeconds. Do not save a redirected or signed URL. |  |
| Mixcloud | 2,562 items, including parts. replays.mixcloud[].url, part and optional durationSeconds. | Check each saved page for the same recording and playback evidence. A generic page or blocked request is inconclusive. | provider = mixcloud. target = url. Keep part and durationSeconds. |  |
| Archive audio | 468 items. replays.archiveAudio[].url, part and optional durationSeconds. | Check each file for audio. An HTML error page with HTTP 200 cannot establish playback. A working file alone cannot prove identical sound. | provider = archiveAudio. target = url. Preserve order, part and durationSeconds. |  |
| SoundCloud | 212 pages. replays.soundcloud.url. app.js replayLinks() currently shows these for FSOE. | Use the saved recording page and supported public playback evidence. Leave uncertain responses for review. | provider = soundcloud. target = url. No extra identifier required. |  |
| GDJB exception | 618 episodes link to Podbean through tracklistSource or additionalSources[] when direct audio and status are absent. | Preserve the citation. Carry the existing button into a separate replay item so it gets checked. Never turn arbitrary source links into replays. | Proposed provider = podcastPage. target = the existing GDJB Podbean episode URL. This is a page, not an audio file. |  |
| Result location | data/monitoring.json videoChecks[] stores [ID digest, first seen, attempted, successful] times in milliseconds for YouTube. No equivalent for every saved source. | Store one result for each distinct provider and target. Reuse a result if several episodes cite the same recording. A changed target starts unchecked. | New data/replay_checks.json checks[linkKey]. Derive linkKey from the exact pair [provider, target]. Never use array position or part name. |  |
| Last attempt | No durable episode-level field answers this across services. | Record the UTC time of each actual attempt. Leave a never-checked link without a result. An unsuccessful attempt is not proof of availability. | checks[linkKey].checkedAt is an ISO UTC instant. The episode file stays unchanged. |  |
| Result | Currently only specific repeated YouTube problems can suppress a link on the site. | Keep the latest conclusive state. Use available, unavailable or mismatch. A missing result or null means unknown. No extra Boolean is needed. | checks[linkKey].state. Unknown links remain usable. Unavailable and mismatch make only that link passive. |  |
| Uncertain response | A timeout, rate limit, regional block or sign-in page can look like a broken link. | Update checkedAt and retain the previous state. If none exists, keep null. Record the error in the check run. Retry without changing saved IDs. | check-replays.yml job summary records the inconclusive reason. checkedAt shows an attempt, never a successful verification date. |  |
| Confirmed loss | scripts/stage-report.mjs adds a videoId to unavailableVideos[] after three missing or visibility failures at the default settings.failures threshold. The browser suppresses the link and its timestamp links. | Require explicit removal or proven mismatch. Retry ambiguous failures. Keep the old target visible but disabled, including dependent chapter jumps. | app.js replayLinks(), recordings() and chapter handling would read checks[linkKey].state. Never disable another provider or part. |  |
| Recovery | The current YouTube cycle can recover a link only while it is eligible for refresh. | Recheck passive links. When the same target returns, set available and re-enable it. A changed target requires an owner-assisted correction. | Change only checks[linkKey].state and checkedAt. Never change manual[], verified[] or resolution. |  |
| Example decision | ASOT 2 has two Mixcloud parts. One episode-level result would conceal which part failed. | If part 1 works and part 2 was removed, leave part 1 clickable. Keep part 2 in its original position with a passive button. | Two distinct targets, two linkKey values and two results. No change to the episode or tracklist. |  |
| Frequency and cost | The archive contains 4,895 explicit replay items before deduplication and the GDJB fallback. These counts include recent episodes. | Call the checker after each saved update. Check unseen links first, then the oldest attempts. Use bounded requests per host. Agree a full-cycle target before setting a budget. | Proposed check-replays.yml input budgetByProvider. This is separate from schedule.js collectionDays and the provider’s own request limits. |  |

## Sources

Schedule and publisher by show. shows.js shows[id] supplies the schedule. scripts/config.mjs sources[id] supplies details, streams, replays, primary, channel, index and feed.

| Show ID and name | Schedule or run dates | Automatic roles | Channel ID, index or feed | Rows | Your comments |
| --- | --- | --- | --- | --- | --- |
| asot<br>A State of Trance | Thu 20:00 Europe/Amsterdam<br>120 min | Details  youtube<br>Live  youtube<br>Replay  youtube<br>List  article | channel UCu5jfQcpRLm9xhmlSd5S8xw<br>https://www.astateoftrance.com/category/episodes/ | 1327 |  |
| tatw<br>Trance Around the World | 2004-01-13 to 2012-11-10 | No automatic collection | Existing citations and recordings only | 452 |  |
| abgt<br>Group Therapy | Fri 19:00 Europe/London<br>120 min | Details  youtube<br>Live  youtube<br>Replay  youtube<br>List  youtube | channel UCVE-ybBDg3UHSUylEVdPAsw | 744 |  |
| fsoe<br>Future Sound of Egypt | Wed 22:00 Europe/Amsterdam<br>120 min (provisional) | Details  youtube<br>Live  youtube<br>Replay  youtube<br>List  article | channel UCNVeD_tHABqF-fvbe20ZsPA<br>https://futuresoundofegypt.com/blogs/blog/tagged/fsoe | 1002 |  |
| gdjb<br>Global DJ Broadcast | Thu 12:00 America/New_York<br>120 min | Details  gdjb<br>Live  gdjb<br>Replay  rss<br>List  rss | https://feed.podbean.com/gdjb/feed.xml | 1311 |  |
| mi<br>Magic Island · Music for Balearic People | 2008-05-02 to 2020-12-25 | No automatic collection | Existing citations and recordings only | 659 |  |
| vonyc<br>VONYC Sessions | Sun 20:00 Europe/Berlin<br>120 min | Details  youtube<br>Live  youtube<br>Replay  youtube<br>List  youtube | channel UCodQo76JWa75exuuEpucVeA | 2 |  |
| cc<br>Corsten’s Countdown | 2007-07-04 to 2020-11-25 | No automatic collection | Existing citations and recordings only | 0 |  |
| resonation<br>Resonation Radio | Wed 20:00 Europe/Amsterdam<br>60 min | Details  youtube<br>Live  youtube<br>Replay  youtube, rss<br>List  rss | channel UCjNKLcXS79kibFItBzaOf8A<br>https://corstenscountdown.radiopush.net/podcast.xml | 3 |  |
| cl<br>Club Life | 2007-04-06 to 2025-12-31 | No automatic collection | Existing citations and recordings only | 0 |  |
| prismatic<br>PRISMATIC | Fri UTC release day<br>60 min | Details  rss<br>Live  none<br>Replay  youtube, rss<br>List  youtube | channel UCPk3RMMXAfLhMJPFpQhye9g<br>https://feeds.acast.com/public/shows/593eded1acfa040562f3480b | 3 |  |
| si<br>Solaris International | 2008-07-17 to 2015-08-28 | No automatic collection | Existing citations and recordings only | 0 |  |
| ptr<br>Pure Trance Radio | Thu UTC release day<br>120 min (provisional) | Details  rss<br>Live  none<br>Replay  youtube, rss<br>List  rss | channel UCd38kQ8vm-KWq3GFkjQ1VXA<br>https://feed.podbean.com/richve/feed.xml | 3 |  |
| gep<br>The Gareth Emery Podcast | 2006-03-16 to 2014-11-10 | No automatic collection | Existing citations and recordings only | 0 |  |
| efl<br>Electric for Life | 2014-11-22 to 2017-03-14 | No automatic collection | Existing citations and recordings only | 0 |  |
| perfecto<br>Planet Perfecto | Thu UTC release day<br>60 min | Details  rss<br>Live  none<br>Replay  youtube, rss<br>List  rss | channel UC3J9EIm0n-NU1RBPlsWIT7g<br>https://rss.libsyn.com/shows/18681/destinations/13439.xml | 3 |  |
| sunsets<br>Sun:Sets | Fri UTC release day<br>60 min | Details  rss<br>Live  none<br>Replay  rss<br>List  rss | https://portal-api.thisisdistorted.com/xml/chicane-presents-sun-sets | 3 |  |

## Rollout

What must change before a migration. Current behavior and proposed acceptance tests. Both publication and manual corrections remain separate from the three collection activities.

| Area | Current files and fields | Proposed change or acceptance test | Your comments |
| --- | --- | --- | --- |
| Owner approval | .github/workflows/update-data.yml inputs.review_batch supplies the selected changes. scripts/apply-review.mjs checks record identity before collection. | Keep a separate approved baseline for historical edits. The scheduled checker must never mark a recording or track verified. |  |
| Show records | data/shows.json shows[]. Each active show omits finale. Each closed show omits rule. | Populate the missing key with null on all 17 shows. Validate the complete key set and compare existing dates, names and colours. |  |
| Episode records | data/episodes_&lt;id&gt;.json contains one array per show. Empty archives have []. scripts/episode-files.mjs supplies show in memory. | Convert every record in one disposable copy. Keep all IDs, dates, citations and approvals. Leave empty files empty. Compare every converted value with the original. |  |
| Missing values | scripts/snapshot.mjs tests field presence. Many real records lack status, originalDate, streams, replays, tracklist, manual or verified. | Use null for unknown scalars, [] for collections and a fixed streams object. Keep false and zero distinct from unknown. Use exactly the same constructor for all writers. |  |
| Empty arrays | app.js, schedule.js, stats.js, scripts/main-update.mjs and scripts/stage-report.mjs often test whether tracklist or replays exists. | Test list lengths and real targets. An empty list must never count as a published list, a playable episode, a year dot or evidence that a broadcast occurred. |  |
| Protected edits | scripts/review.mjs detailLocked(), preserveTracks() and checkProtection() read manual[], verified[] and tracklist[].resolution. | Make empty scope lists valid. Preserve all accepted fields and provider scopes. Compare the exact pre-migration IDs, order, sections, resolutions and timestamps. |  |
| Matching | scripts/occurrences.mjs and scripts/providers.mjs read streams.youtube, replays.youtube.videoId and replays.podcast.guid. Some details depend on status. | Update matching and identity checks for replays[].provider, target and guid. Test shifted dates, cancellations, same-day extras and a published podcast without a live clock. |  |
| Browser display | app.js episodeButton() and shows.js unusualDuration() use actualStart and actualEnd. Airtime more than 15 minutes from normal appears below the track count. | Keep this independent of durationSeconds. Test zero-second chapter links, partial recordings, provider order and long titles on desktop and phone. |  |
| Timeline and rankings | timeline.js reads debut, finale, column and recorded years. stats.js annual(), trackKey() and firstPlays() use date, artist, title and enabled shows. | Compare year dots, play counts, first plays, streaks and both remix modes before and after. Broken links must never remove a saved play. |  |
| Listener settings | app.js uses localStorage tbt.preferences for shows, hideIds, mergeRemixes and minPlays. streamOptions controls services. spotifyMode chooses app or web. | Keep listener choices local. A disabled service and a confirmed unavailable recording have different causes. |  |
| Monitoring | data/monitoring.json stores lastSave, runs[], issues[], videoChecks[] and videoDigest. scripts/stage-report.mjs adds limits, series, window, reviewed and edits for Pages. | Use the new replay results for availability. Keep permanent review flags independent. Distinguish unresolved failures from unknown playback. |  |
| Temporary YouTube data | data/video-display.json contains id, title, optional durationSeconds and expires. Git excludes it. scripts/config.mjs settings.refreshBatch, refreshDays and refreshExpiryDays are 50, 21 and 28. | Keep temporary titles and lengths separate. The older replay checker should retain no API descriptions, audio or replacement titles. Check provider terms before enabling each check. |  |
| Check time | data/monitoring.json lastSave supplies the published shows.json checkedAt. The automatic video check time is separate. A saved check can contain provider failures. | Use checks[linkKey].checkedAt for each individual target. Never show lastSave as proof that all older recordings were checked. |  |
| Published data | scripts/stage-report.mjs derives shows.json checkedAt, episodeDigests, shows[].years and optional videoDigest and unavailableVideos. app.js refreshes the manifest every minute in a visible tab. | Publish replay_checks.json separately and include its digest in the staged manifest. Refresh availability independently of updatedAt. Keep the last good results on an error. |  |
| Job order | update-data.yml jobs.update saves approved changes. jobs.deploy calls pages.yml when published. jobs.collection-health reports degraded collection. | Use one schedule. Add a job with needs: update to call check-replays.yml via workflow_call. Read the saved main revision and publish once after both jobs. Keep pages.yml as deployment only. |  |
| Separate writes | The writer validates against the approved episode snapshot, then commits shows.json, episode files and monitoring. A main push can deploy Pages. | Only the new job may write replay_checks.json. Serialize writes and reject a stale revision. Do not overwrite newer bot or owner edits. Allow safe retry of the replay job alone. |  |
| Failure handling | scripts/snapshot-files.mjs checks the complete candidate before promotion. A failed source does not justify erasing data. | On an invalid main snapshot, stop. On a replay outage, publish valid main data with previous link results and report the check failure. If no results exist, show unknown links as usable. |  |
| Prove the migration | Current baseline has 17 series, 5,512 records and 5,489 lists. Five closed archives are still empty. Tests cover the timer, publisher matching, recovery and statistics. | Run conversion twice. Require identical output the second time, the same saved evidence and no duplicates. Test the exact cutoff with 7, 30 and 60 days. |  |
| Release and recovery | The current checks are npm test, node scripts/check-data.mjs and bash scripts/stage-data.sh with a fresh output directory. | Ship readers, writers, migrated files and tests together only after review. Verify the published site. Keep the prior commit and preserve newer saves if recovery is necessary. |  |

## Proposed JSON examples

One active show and the next ASOT episode, with every proposed field present. The date and time come from the saved slot. No number has been inferred.

~~~json
{
  "id": "asot",
  "name": "A State of Trance",
  "host": "Armin van Buuren",
  "rule": "[4,{\"zone\":\"Europe/Amsterdam\",\"hour\":20}]",
  "category": "broadcast",
  "color": "#63d9ff",
  "debut": "2001-05-18",
  "finale": null
}
~~~

~~~json
{
  "id": "asot-2026-12-31",
  "date": "2026-12-31",
  "originalDate": null,
  "number": null,
  "specialNumber": null,
  "title": null,
  "special": null,
  "extra": false,
  "status": "EXPECTED",
  "hidden": false,
  "expectedStart": "2026-12-31T19:00:00.000Z",
  "announcedStart": null,
  "endsAt": null,
  "actualStart": null,
  "actualEnd": null,
  "releasedAt": null,
  "guid": null,
  "streams": {
    "youtube": null,
    "gdjb": null
  },
  "replays": [],
  "tracklistSource": null,
  "additionalSources": [],
  "tracklist": [],
  "manual": [],
  "verified": []
}
~~~

An example replay item for the first part of ASOT 2. Every source uses the same five keys.

~~~json
{
  "provider": "mixcloud",
  "target": "https://www.mixcloud.com/ArminvanBuuren/a-state-of-trance-episode-2-part-1-armin-van-buuren/",
  "part": "Part 1",
  "durationSeconds": 3680,
  "guid": null
}
~~~

An example track from ASOT 2. The resolution object stays null unless supporting evidence exists.

~~~json
{
  "artist": "Cyclone",
  "title": "Salobre (Nickelson Remix)",
  "feature": null,
  "section": null,
  "sectionEnd": false,
  "ytStartSeconds": null,
  "resolution": null,
  "manual": [],
  "verified": [
    "artist",
    "title"
  ]
}
~~~

The replay checker would write only to its own file. The example below illustrates a hypothetical result, with a placeholder key and time.

~~~json
{
  "checks": {
    "<linkKey>": {
      "checkedAt": "<UTC attempt time>",
      "state": "available"
    }
  }
}
~~~
