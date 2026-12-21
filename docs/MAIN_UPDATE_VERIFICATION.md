# Main update verification

December 21, 2026 · [Current rules](../MAIN_UPDATE_WORKFLOW.md) · [Full v1 verification record](https://github.com/lgprgr/trance-broadcast-tracker/blob/f406170abb1d9ea0e045eca04275bfdcf2115c91/docs/MAIN_UPDATE_VERIFICATION.md)

## Simplified collection

One publisher supplies each ordered list and all its times. The former secondary provider was CueNation for all ten shows. It has no scheduled role. Historical citations remain intact.

- Restored 21 affected lists from the [pre-automation snapshot](https://github.com/lgprgr/trance-broadcast-tracker/tree/5f3b9fef09ae359d1d73a2607385ca0ff8846217/data). Removed 474 added offsets from existing rows, one additional timed outro and three automated identifications. All 5,483 original lists now match that snapshot. Both newer GDJB audio links and the video checkpoints were preserved. Seven recent lists with matching official evidence keep the publisher URL.
- Recalculated annual statistics and checked the public data. The 2026 snapshot contains 203 episodes and 6,044 counted plays. Older imports remain unclassified until someone checks them.
- A controlled ten-show run exercised official identities, both article readers, all six feeds, supplied and missing times, direct replay links and a repeated run. Each show contributed its own list once. Separate fixtures exercise shifts, skipped weeks, specials, conflicting titles, locked fields, interrupted writes and the 15-day cutoff.
- Chrome at 1366 px and WebKit at 390 px exercised the ten shows, historical navigation, rankings, timed and untimed lists, local and UTC monitoring times, synthetic warnings and a diagnostic export. Local checks used Node 26 and Python 3. CI uses Node 24.

## First production check

[Run 50927421539](https://github.com/lgprgr/trance-broadcast-tracker/actions/runs/50927421539) on December 21 checked all ten shows with 29 network requests and zero retries. It confirmed ASOT 1308, ABGT 707 and 708, the December 10 and 17 GDJB lists, and FSOE 992 and 993. All seven lists matched the saved archive. The run saved a new report and temporary video file. All ten published file checks passed.

Of 1,643 known videos, 273 had a successful check so far. The run reused 40 discovery results and requested 50 further IDs. It verified 89 and retained the earlier warning for FSOE 920. The API returned that record, but the earlier check did not distinguish visibility, title, duration and publication date failures. Subsequent checks report these reasons separately. The recording and credits were preserved.

## Official source checks

The article, player and RSS checks below were repeated on December 21 using [the sample reader](../scripts/verify-sources.mjs). The YouTube examples are from the earlier [hosted API check](https://github.com/lgprgr/trance-broadcast-tracker/actions/runs/50702645332) and source verification. These are samples. Later episodes can have different coverage.

| Show | Finding |
| --- | --- |
| ASOT | [Armin 1308](https://www.youtube.com/watch?v=HA_sR3u2B9U) and [official article](https://www.astateoftrance.com/listen-now-asot-1308/). 35 article rows, 0 times. Article number checked. |
| ABGT | [Above & Beyond 708](https://www.youtube.com/watch?v=qS0ARlCX60g). Public description sample parsed 26 timed rows including six guest entries. Both saved Best Of announcements retained in rehearsal. |
| FSOE | [Aly & Fila 993](https://www.youtube.com/watch?v=k1YLJHMAzEY) and [custom Year in Review article](https://futuresoundofegypt.com/blogs/blog/future-sound-of-egypt-993-with-aly-fila-year-in-review-part-2). 26 rows, 0 times. Wednesday 22:00 Europe/Amsterdam remains provisional. |
| GDJB | [Official player](https://www.markusschulz.com/gdjb.html) and weekly Thursday noon Eastern panel found. No episode-specific upcoming schedule observed in static HTML. Audio and credits verified below. |
| VONYC Sessions | [Paul van Dyk 1049](https://www.youtube.com/watch?v=-DlNk84IXBE) and [channel](https://www.youtube.com/channel/UCodQo76JWa75exuuEpucVeA). Premiere evidence on the public listing. Sample description had no usable list. No shortened podcast used. |
| Resonation Radio | [Ferry Corsten 300](https://www.youtube.com/watch?v=jX-vqHVvk84) is a milestone example. Only YouTube supplies live details. Feed provides a second replay and the timed primary list. |
| PRISMATIC | [Tiësto 050](https://www.youtube.com/watch?v=sF5usf4neMs). Public description sample parsed 22 timed entries. The feed supplies release information and audio. |
| Pure Trance Radio | [Solarstone 497](https://www.youtube.com/watch?v=YsS0rDexKw8). Three consecutive podcast items were Thursday releases, with weeks skipped. Keep Thursday provisional. |
| Planet Perfecto | [Paul Oakenfold 823](https://www.youtube.com/watch?v=TNyDGU7UJ_Y). Official channel example only. Feed numbering conflict below. |
| Sun:Sets | [Chicane listing](https://podcasts.apple.com/us/podcast/chicane-presents-sun-sets/id745185047) leads to publisher audio and notes. Dedications are kept out of the adjacent song credit. No YouTube role. |

## Mandatory RSS report

Local macOS, Node.js 26.0.0 and Python 3. The [read-only check](../scripts/verify-sources.mjs) uses the updater's request, XML, notes and bounded enclosure readers. Each URL below returned HTTP 200 with valid XML and the expected show and author. Each sample comprised **three consecutive available items** with distinct GUIDs, parseable publication instants and episode identities. The updater retains a stable digest of each GUID. Directory and publisher listings agreed with the sampled notes, including their limitations. No list shown in the comparison listings was missing from its raw feed. For Sun:Sets the listed HTTP endpoint also worked over HTTPS, which is stored.

**Replay PASS** means anonymous byte-range access returned HTTP 206 with an MP3 or M4A signature, full-sized object and full-episode duration metadata. All 18 passed, approximately 54–298 MB per object. This verifies access at the time of the test. The hosted sample repeated all 18 checks with HTTP 206 and the track counts below. Listening end to end, future redirects and regional availability remain unverified. **Timing PASS** includes inspecting for optional offsets and finding none. Counts and durations follow the sample order. Held rows were excluded from publication.

| Publisher feed | Episodes and 2026 release dates | Replay and durations in seconds | Tracklist rows | Timing | Follow-up |
|---|---|---|---|---|---|
| [GDJB · Podbean](https://feed.podbean.com/gdjb/feed.xml) | Year in Review parts 2 and 1, Stereo Montreal · Dec 17, 10, 3 | PASS · 7254 / 7225 / 7402 | PASS · 40 / 40 / 26 | PASS · 0 / 0 / 0 | Recheck segment boundaries when the notes format changes. |
| [Resonation Radio · RadioPush](https://corstenscountdown.radiopush.net/podcast.xml) | 316 / 315 / 314 · Dec 16, 9, 2 | PASS · 3397 / 3575 / 3582 | PASS · 14 / 14 / 14 | PASS · 14 / 14 / 14 | These describe podcast audio. Use the supplied seconds unchanged for verified YouTube replays, including zero. Check a live pairing after activation. |
| [PRISMATIC · Acast](https://feeds.acast.com/public/shows/593eded1acfa040562f3480b) | 050 / 049 / 048 · Dec 18, 11, 4 | PASS · 3599 / 3606 / 3601 | N/A · descriptive notes | N/A | Keep YouTube for the list. Check for dropped items after longer outages. |
| [Pure Trance Radio · Podbean](https://feed.podbean.com/richve/feed.xml) | 497 / 496 / 495 · Dec 10, Nov 19, Nov 5 | PASS · 7066 / 6029 / 6928 | PARTIAL · 22 / 20 / held | PASS · 0 / 0 / 0 | 495 had 20 apparent rows without a confirming number in the notes. Preserve audio and hold the list until corroborated. |
| [Planet Perfecto · Libsyn](https://rss.libsyn.com/shows/18681/destinations/13439.xml) | 842 / 841 / 840 · Dec 17, 10, 3 | PASS · 3481 / 3481 / 3481 | PARTIAL · held / 15 / 14 | PASS · 0 / 0 / 0 | Title and audio indicate 842. The playlist heading says 841. Hold its 14 apparent rows until corrected. |
| [Sun:Sets · This Is Distorted](https://portal-api.thisisdistorted.com/xml/chicane-presents-sun-sets) | 621 / 620 / 619 · Dec 18, 11, 4 | PASS · 3528 / 3590 / 3583 | PASS · 11 / 12 / 14 | PASS · 0 / 0 / 0 | Confirm continued runner access and the current enclosure host. |

The podcast listings used for cross-checks include [Resonation Radio](https://podcasts.apple.com/us/podcast/id361221823), [PRISMATIC](https://podcasts.apple.com/us/podcast/id251507798), [Pure Trance Radio](https://podcasts.apple.com/us/podcast/id270338166) and [Perfecto](https://podcasts.apple.com/us/podcast/id307580286). Directory pages are outside the scheduled collection path. The production writer read **all six** feeds, parsed 24 entries each except for the five-entry PRISMATIC feed, and confirmed two recent GDJB enclosures. For the five newly activated feed-based shows, full production pairing awaits eligible releases. No new show's historical sample belongs in the production archive.

## YouTube data and retention

The writer [checks known videos](../MAINTENANCE.md#youtube-video-refresh) separately from episode collection. Rechecked titles and durations stay outside Git. Static hosting, long outages and permanent source evidence still warrant attention.

### Remaining limits

The [YouTube developer policies](https://developers.google.com/youtube/terms/developer-policies) III.E.4.d call for refreshing or deleting public API data within 30 calendar days. The [additional analytics rules](https://developers.google.com/youtube/terms/derived-metrics-policy) keep that rule for titles and descriptions. A 21-day refresh target, 28-day display cutoff and two-day [artifact retention](https://docs.github.com/en/actions/how-tos/writing-workflows/choosing-what-your-workflow-does/storing-and-sharing-data-from-a-workflow) provide a margin during normal operation. Artifact retention does not unpublish an old Pages deployment. The browser hides expired rows, but a static JSON URL can remain reachable if the writer or deployment stops.

Stored IDs, scheduling decisions, source references, track credits and timestamps can still be informed by the API. Public Git history and the 90-day monitoring report can preserve evidence after a current file changes. Sections III.E.2 and III.E.4.h restrict aggregation and derived data. [YouTube's examples](https://developers.google.com/youtube/terms/developer-policies-guide) do not expressly address radio plays extracted from video descriptions and reconciled with CueNation. This implementation makes no blanket compliance claim. Review those uses, the terms and privacy requirements and [attribution](https://developers.google.com/youtube/terms/branding-guidelines) when evaluating permitted use. Preserve the independent archive.

## Official alternatives checked on December 20

Research samples only. The checks used public artist pages, publisher feeds and documented public metadata. They establish the fields available in those samples. Playback, reuse rights and reliability on GitHub-hosted runners were not established.

| Show | Finding and practical consequence |
|---|---|
| ASOT | The articles for [1307](https://www.astateoftrance.com/listen-now-asot-1307/) and [1308](https://www.astateoftrance.com/listen-now-asot-1308/) each included a numbered video embed. These links could help identify replays after an independent slot match. The embed alone cannot prove current availability, duration or an upcoming premiere. |
| Group Therapy | [Anjunabeats](https://anjunabeats.com/us/radio-shows) lists listening platforms. The linked [SoundCloud playlist](https://soundcloud.com/aboveandbeyond/sets/above-beyond-group-therapy) showed 487 first in the sample. [Apple Music 708](https://music.apple.com/us/album/group-therapy-708-dj-mix/6848946117) listed 26 songs and 1 h 55 min. The [public lookup](https://itunes.apple.com/lookup?id=6848946117&entity=song&limit=40) returned an album record with no song rows. [Mixcloud 708](https://www.mixcloud.com/aboveandbeyond/group-therapy-708-with-above-beyond-and-dan-stone/) ran 2 h. A song count cannot verify guest credits or start times. |
| FSOE | [Article 993](https://futuresoundofegypt.com/blogs/blog/future-sound-of-egypt-993-with-aly-fila-year-in-review-part-2) links to a [live chooser](https://fsoe.lnk.to/FSOERadioLive) with generic channel destinations. The first [artist feed](https://feeds.soundcloud.com/users/soundcloud:users:9910169/sounds.rss) item was an unrelated 2025 live set. Neither established the specific broadcast or replay. |
| VONYC Sessions | [Paul van Dyk](https://www.paulvandyk.com/vonyc-sessions/) featured the video seen for 1049 under a generic heading without an episode number or broadcast date. [Mixcloud 1049](https://www.mixcloud.com/paulvandyk/paul-van-dyks-vonyc-sessions-episode-1049/) carried a Sunday creation timestamp, 2 h duration and an exclusive flag. Creation time cannot confirm airtime. The shortened podcast was excluded. |
| PRISMATIC | [Acast 049](https://shows.acast.com/clublife-by-tiesto/episodes/episode-049) and the sampled RSS entries supplied identity and audio without credits. [Mixcloud 049](https://www.mixcloud.com/Tiesto/prismatic-by-ti%C3%ABsto-049/) ran 1:00:06. No complete publisher tracklist was verified. |
| Resonation, Pure Trance Radio and Planet Perfecto | Their existing audio and primary feed roles can continue. [Ferry Corsten’s radio page](https://www.ferrycorsten.com/radio/) loads a video player dynamically. [PTR 497](https://puretrance.com/radio/solarstone-presents-pure-trance-radio-episode-497/) embedded a playlist. [Paul Oakenfold](https://pauloakenfold.com/) linked a channel. The three latest sampled items per feed lacked direct watch or embed links. |
| GDJB and Sun:Sets | Neither requires the YouTube API. The assigned providers stay in place. |

The [documented public Mixcloud API](https://www.mixcloud.com/developers/) returned HTTP 200 for [ABGT 708](https://api.mixcloud.com/aboveandbeyond/group-therapy-708-with-above-beyond-and-dan-stone/), [VONYC 1049](https://api.mixcloud.com/paulvandyk/paul-van-dyks-vonyc-sessions-episode-1049/) and [PRISMATIC 049](https://api.mixcloud.com/Tiesto/prismatic-by-ti%C3%ABsto-049/). All three returned empty track sections and no ordered credits in their descriptions. No login, audio download or subscriber-only access was used. None is a verified replacement for a primary list.
