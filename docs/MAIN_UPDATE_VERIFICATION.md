# Source checks

[Approved roles](../MAIN_UPDATE_WORKFLOW.md#sources-and-weekly-schedule) · [Detailed December 21 evidence](https://github.com/lgprgr/trance-broadcast-tracker/blob/c5bf3e3ad857e40cfd5f38ca06bc10f4d378d7cc/docs/MAIN_UPDATE_VERIFICATION.md) · [Actions history](https://github.com/lgprgr/trance-broadcast-tracker/actions)

## Recheck a source

Use [verify-sources.mjs](../scripts/verify-sources.mjs) for read-only samples. It makes real requests. Review sanitized counts, failure codes and identities alongside the episode. A successful sample establishes only what that response contained. Do not commit raw output or current video labels.

```sh
node scripts/verify-sources.mjs asot fsoe gdjb
node scripts/verify-sources.mjs resonation prismatic ptr perfecto sunsets
```

For an authorized environment with a restricted YouTube key already supplied, use `node scripts/verify-sources.mjs --youtube abgt`. Never paste the key into a command, commit, fixture or report. Test parser changes offline against a minimal valid response and a failure followed by recovery.

## What the December 2026 checks established

The [first simplified run](https://github.com/lgprgr/trance-broadcast-tracker/actions/runs/50927421539) checked all ten shows and reconfirmed seven existing lists. All six feed samples passed bounded audio checks across three items each. Feed access alone cannot confirm a matching video edition. For current warnings use the published report and Actions.

| Source | Example to keep in mind |
| --- | --- |
| ASOT and FSOE | Articles 1308 and 993 had 35 and 26 credits without times. Check the number, including custom slugs. A stream link cannot establish individual track times. |
| ABGT and PRISMATIC | Descriptions for 708 and 050 had 26 and 22 timed rows. Keep guest sections. PRISMATIC’s Acast feed supplied identity and audio only. |
| VONYC | The 1049 description lacked a usable list. A shortened podcast and a generic player could not establish the full credits. Leave the list pending. |
| GDJB | The weekly player lacked event-specific times. Check the Podbean post and guest boundaries separately. |
| Resonation | Feed 316 supplied 14 timed tracks. Check the paired replay including time zero. Never shift offsets by guesswork. |
| Pure Trance Radio | Release weeks can be skipped. Episode 495 lacked a confirming number in its notes. |
| Planet Perfecto | Episode 842’s notes identified 841. Preserve the matching audio and hold conflicting credits. |
| Sun:Sets | Separate dedications from credits and retain the publisher’s HTTPS enclosure. |

The [earlier alternative-source research](https://github.com/lgprgr/trance-broadcast-tracker/blob/c5bf3e3ad857e40cfd5f38ca06bc10f4d378d7cc/docs/MAIN_UPDATE_VERIFICATION.md#official-alternatives-checked-on-december-20) did not establish a general replacement. No alternate publisher is enabled. The [pre-merge archive](https://github.com/lgprgr/trance-broadcast-tracker/tree/5f3b9fef09ae359d1d73a2607385ca0ff8846217/data) is the reference for the 21 restored lists. Historic backfills and replay links were preserved.

## YouTube data and retention

Keep [video refresh and expiry](../MAINTENANCE.md#youtube-video-refresh) separate from review flags. A successful API check verifies a recording at that moment. It cannot verify the song credits.

Before changing collection, attribution or storage, review the [developer policies](https://developers.google.com/youtube/terms/developer-policies), [derived metrics guidance](https://developers.google.com/youtube/terms/derived-metrics-policy) and [branding requirements](https://developers.google.com/youtube/terms/branding-guidelines). Account for permanent Git history, public artifacts, archived evidence and the last static deployment during outages. Browser expiry alone cannot remove a published file. Do not assume automatic compliance.

## Diagnose a video refresh failure

Start with the latest saved writer run and the open `video-refresh` findings. Compare the show, recording reference, reason, observation count and first occurrence with the time of the archive edit. The same issue can appear on several runs. Count distinct recording references. A title failure that predates a backfill cannot have been caused by that edit.

| Finding | Check first |
| --- | --- |
| `title` | Reproduce with a sanitized fixture through [videoItem](../scripts/providers.mjs) and the [refresh tests](../scripts/video-refresh.test.mjs). A missing or withheld title fails even when the recording exists. ASOT examples include bracketed channel mentions and a channel name containing spaces. Preserve edition text, reject contact details, URLs and secrets, and keep the general public title filter intact. |
| `identity` or `conflict` | Check the video ID, channel, episode number and whether the upload is a clip, another part or another edition. Do not relabel a broadcast just to match an upload. |
| `missing`, `visibility` or `unavailable` | Check availability and playability. Preserve the original ID for recovery. Confirm missing public details independently. |
| `length`, `publication` or `layout` | Check the supplied duration, publication time and response shape. Keep source failures separate from per-video rejections. |
| A short or long recording | Check the edition and runtime. A range warning can coexist with a passing refresh. Accept only the exact evidenced deviation through [review](../MAINTENANCE.md#verify-or-undo-a-warning). |

For a released recording with approved title and replay, test [availability only](../MAINTENANCE.md#youtube-video-refresh) inside and outside the collection window. A title approval retires a stale title warning for the matching replay ID. It cannot clear a playback failure. Verify that no old temporary display replaces the approved data.

The full refresh reads [publisher chapter lines](https://support.google.com/youtube/answer/9884579?hl=en) in the video description. Keep descriptions out of logs, Git and display files. An absent list or an unmatched track leaves that offset alone. Neither requires a review decision. An offset outside a shortened video is dropped.

After a parser correction, test normal and unsafe inputs. The main writer retries within the [collection window](../schedule.js). The archive checker takes over saved replay IDs at the same boundary. Independently verify permanent metadata in an [owner-triggered review](../MAINTENANCE.md#youtube-video-refresh). Confirm a later successful checkpoint and closure of the matching issue. Never edit the checkpoint, suppress a maintenance failure or grant a blanket archive approval to clear the queue. Test with sanitized fixtures and keep temporary titles out of Git and logs.

## Archive replay evidence

Test a single saved target using its documented or public metadata endpoint. Keep response bodies outside the project. [Checker tests](../scripts/check-replays.test.mjs) cover paging, retry, expiry, per-part failures and recovery. See [budgets](../MAIN_UPDATE_WORKFLOW.md#replay-checks).

- Compare the Mixcloud item key and positive length. For SoundCloud, read the track URL from the oEmbed player’s query string. Decoding the entire iframe fails on percentage widths. Test a track and a playlist. A valid player response cannot prove full playback in every region.
- Compare Podbean episode pages by canonical URL and player marker. Use HEAD for direct audio. An inaccessible host or missing audio headers is inconclusive.
- For YouTube use [videos.list](https://developers.google.com/youtube/v3/docs/videos/list) on saved IDs. An invalid or incomplete response shape must never disable a batch. Keep API key access in the two collection jobs. Confirm ID-only versus full metadata handling with sanitized fixtures.
- Compare a failed link with the stored provider, part and target before proposing an assisted correction. A temporary outage leaves the previous state. Confirm later recovery against the same target. Do not grant permanent approval to clear a retry.

## Timeline and artwork

These references establish the displayed ranges and identify the artwork. They are separate from the approved collection sources. Preserve the active shows’ original automation boundaries. A line can extend before the first stored tracklist.

The three standalone series below began before automated collection. Use the first numbered show as the timeline start.

- [Paul van Dyk](https://www.paulvandyk.com/vonyc-sessions-900-join-the-celebration/) dates VONYC Sessions to August 2006. [Episode 1](https://www.mixesdb.com/w/2006-08-31_-_Paul_van_Dyk_-_Vonyc_Sessions_1) aired on August 31.
- [Paul Oakenfold’s Planet Perfecto Radio 1](https://www.mixcloud.com/pauloakenfold/planet-perfecto-radio-1/) is [dated November 11, 2010](https://www.mixesdb.com/w/2010-11-11_-_Paul_Oakenfold_-_Planet_Perfecto_1). The preview is separate.
- Chicane’s [Sun:Sets Vol 1](https://podcasts.apple.com/ie/podcast/chicane-sunsets-vol-1/id745185047?i=1000341440803) was published on November 13, 2013.

| Host | Evidence for the transition |
| --- | --- |
| Ferry Corsten | [Corsten’s Countdown](https://www.mixesdb.com/w/Category%3ACorsten%27s_Countdown) began on July 4, 2007 and ended with [700 on November 25, 2020](https://www.youtube.com/watch?v=bgXtciSUQ48). [Resonation Radio 001](https://www.mixesdb.com/w/2020-12-02_-_Ferry_Corsten_-_Resonation_Radio_001) followed on December 2. |
| Tiësto | [Club Life](https://en.wikipedia.org/wiki/Ti%C3%ABsto%27s_Club_Life) began on April 6, 2007. Acast lists [978 on December 31, 2025](https://shows.acast.com/clublife-by-tiesto/episodes/episode-978) and [PRISMATIC 001 on January 9, 2026](https://shows.acast.com/clublife-by-tiesto/episodes/episode-001). Connect these lines at the year boundary. |
| Solarstone | Use [Solaris International 117 on July 17, 2008](https://www.mixesdb.com/w/2008-07-17_-_Solarstone%2C_Toltec_-_Solaris_International_117) as the earliest evidenced entry under that name. Earlier [Deepblue numbering](https://cuenation.com/?filename=Solarstone+-+Deepblue+Radio+Show+115+%282008-07-03%29+%28including+The+Thrillseekers+Guestmix%29+%28On+ETN.fm%29.cue&folder=solaris&page=tracklist) stays separate. The [publisher announced the transition](https://puretrance.com/news/farewell-solaris-international-welcome-pure-trance-radio/). Use podcast dates for [466 on August 28, 2015](https://www.listennotes.com/podcasts/solarstone-presents-solaris-international-m9dyiavRjTE/) and [Pure Trance Radio 001 on September 4](https://podcasts.apple.com/gb/podcast/pure-trance-radio-podcast-001/id270338166?i=1000369474867). |
| Gareth Emery | The Gareth Emery Podcast runs from [001 on March 16, 2006](https://www.mixesdb.com/w/2006-03-16_-_Gareth_Emery_-_The_Gareth_Emery_Podcast_001) to [310 on November 10, 2014](https://podcasts.apple.com/us/podcast/gareth-emery-podcast/id1458693386). Electric for Life [launched November 22, 2014](https://www.dancefoundation.com/portfolio/electric-for-life/) and ends at [120 on March 14, 2017](https://www.mixesdb.com/w/2017-03-14_-_Gareth_Emery_-_Electric_For_Life_%28EFL120%29). The [end announcement](https://www.dancemusicnw.com/gareth-emery-electric-for-life-podcast-abrupt-end/) and owner decision exclude later festival sets in the [podcast listing](https://podcasts.apple.com/us/podcast/gareth-emery-electric-for-life/id133975014). |

Local covers for the new archives come from [Freezenet for Corsten’s Countdown](https://www.freezenet.ca/wiki/index.php?title=File%3ACorstens_Countdown.jpg), [Tiësto’s Club Life image on Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Club_life.jpg), [Solarstone’s episode 466 on Mixcloud](https://www.mixcloud.com/solarstone/solaris-international-episode-466/) and the two Gareth Emery podcast listings above.

Active show covers come from Apple Podcasts for [VONYC Sessions](https://podcasts.apple.com/us/podcast/paul-van-dyks-vonyc-sessions-podcast/id351975870), [Resonation Radio](https://podcasts.apple.com/us/podcast/resonation-radio-by-ferry-corsten/id361221823), [PRISMATIC](https://podcasts.apple.com/us/podcast/prismatic/id251507798), [Pure Trance Radio](https://podcasts.apple.com/gb/podcast/pure-trance-radio-podcast-with-solarstone/id270338166), [Planet Perfecto](https://podcasts.apple.com/us/podcast/perfecto-podcast-featuring-paul-oakenfold/id307580286) and [Sun:Sets](https://podcasts.apple.com/us/podcast/chicane-presents-sun-sets/id745185047).

Host marks come from [Ferry Corsten](https://www.ferrycorsten.com/), [Tiësto](https://www.tiesto.com/), [Solarstone](https://solarstone.co.uk/), [Gareth Emery](https://garethemery.com/), [Paul van Dyk](https://www.paulvandyk.com/), [Paul Oakenfold](https://pauloakenfold.com/) and [Chicane](https://chicanemusic.com/).
