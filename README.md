# <img src="logo.svg" alt="TBT" width="38" align="center"> Trance Broadcast Tracker

[Open the tracker](https://lgprgr.github.io/trance-broadcast-tracker/) · [Shows and sources](MAIN_UPDATE_WORKFLOW.md#sources-and-weekly-schedule) · [Maintenance](MAINTENANCE.md) · [Releases](CHANGELOG.md)

Find the next trance radio show, revisit an episode and discover where a song was played. This independent fan project brings together a local-time calendar, tracklists and listening links.

## Find an episode

1. **Choose a year.** The timeline opens on your current year. If you only follow completed shows, it opens on their latest year. Select a year or use the arrow keys, Home, End and Enter. On a phone, swipe the timeline. Shows run from oldest to newest. A bend connects each successor to its predecessor, and the pair keeps the original show’s place. Lines cover the full run, including years awaiting backfill. Circles mark years with at least one saved tracklist.
2. **Choose shows.** All shows start on. Use the logos under **Shows** beside the timeline to choose which shows count everywhere, including first plays and badges. Disabled shows keep their lines and circles in grey. Keep at least one on. The side arrows move between pairs of shows without changing what counts.
3. **Listen.** Each day lists broadcasts in local time, then podcasts. Beside **Upcoming**, an open circle means the usual weekly time and a filled grey circle means the broadcaster confirmed the time. Broadcast cards show **Starts in HH:MM** in the show colour for the last 24 hours and turn red for the final hour. **LIVE** follows scheduled airtime and can differ from actual airtime. **Podcast** cards highlight the expected UTC release day without a countdown. Years without upcoming episodes follow the timeline order.
4. **Open an episode.** Rows line up by week. Replay icons open recordings or a choice of parts. When confirmed airtime is more than 15 minutes above or below the usual slot, the episode shows its approximate length below the track count. Partial replays do not set that length. A YouTube time jumps to the track when available. Spotify searches the complete artist and version. Use its menu to switch between App and Web. Use **Links** to choose which listening links appear. Hover or focus a service to see what it opens. Unavailable services stay grey and remember your choice.

The footer groups sources for your enabled shows by broadcast or podcast, replay and tracklist. Show colours identify the links. Shared archives, search tools and credits use neutral text. Open an episode to see its individual sources.

This browser remembers your shows, ranking filters, stream switches and Spotify choice in local storage. There’s no account or settings cookie. If storage is blocked, changes last for the open page. Search text and the year you browse are temporary.

Six broadcasts and four podcasts are active. The timeline also shows seven completed series. Trance Around the World and Magic Island have tracklists. Corsten’s Countdown, Club Life, Solaris International, The Gareth Emery Podcast and Electric for Life are listed ahead of their historical imports. The earliest saved show is the 2001 A State of Trance pilot. Some early sets are partial. First appearances and counts reflect [saved coverage](MAINTENANCE.md#archive-notes).

## Find a track

Open an episode and select **ⓘ** beside a track for first plays and a Discogs search. For example, open ABGT 708 in 2026 and select a timestamp to hear that track in the replay.

**Annual track rankings** count the selected year across all enabled shows. Use Spotify beside a version to search for it. Select a total to see each episode, track position and available YouTube timestamp, or a show’s count for just that series. With remixes combined, “Alchemy” by Above & Beyond feat. Zoe Johnston has 3 plays on ASOT in 2012. Turn on ABGT for 10, then TATW for 15.

Search by artist, title or version. Longer tables load as you scroll. Search always covers the full filtered year. **Merge remixes** groups versions by artist and base title. **Hide IDs** removes unidentified plays, which otherwise appear separately. **Minimum plays** starts at five or the highest available count if lower. Choose 1 for all plays. The menu stops at 10+, which includes every track with at least ten plays. In merged mode, show counts sit in two columns. Search and minimum plays keep the original ranks. Ties share a place and skip the next place.

### What the badges mean

| Highlight | Meaning |
| --- | --- |
| New | First recorded song, remix, version or appearance on that show. Earlier years of enabled shows count, including completed series. |
| Amber label | A published feature or the start of a guest section. |
| Flame | At least three consecutive episodes on one show, or consecutive scheduled weeks for GDJB. |
| Trophy | Top three with at least three plays. The table follows the remix setting. Episodes consider both standings and show a flame first during a streak. |
| Classic | Five full years since the first recorded play of the exact version across enabled shows. |
| Comeback | A return after at least twelve consecutive missed episodes. |

## When the data changes

GitHub checks all active shows at **00:00 and 12:00 UTC**. Runs can be delayed. **Last broadcast check** records the latest published check. **TBT data updated** changes when the schedule or archive changes. The tracker loads episode files for the enabled shows and calculates rankings from those tracklists. Visible tabs check every minute and on return, reusing unchanged show files. The footer’s Stable link identifies a tagged release.

Your browser uses its clock to show upcoming and live broadcasts and move ended shows to the episode list between updates. Podcasts with only a release day keep that date across time zones.

Each active show uses [one official tracklist](MAIN_UPDATE_WORKFLOW.md). Missing credits can stay pending while other episodes arrive. Collection continues for 30 days after broadcast or release. Once a released episode and its list are approved, the YouTube checker tests replay availability only. Saved chapter times stay in place. After that, the archive checker keeps testing saved replay links. A confirmed unavailable recording or part turns grey. Its episode, credits and play counts stay visible. The link returns when the recording works again. Historical corrections are reviewed separately.

See [how the tracker works](docs/TBT_LOGIC_REVIEW.md) for the fields and maintenance rules.

## Run locally

Serve the project folder with `python3 -m http.server 8000 --bind 127.0.0.1` and open [the local tracker](http://127.0.0.1:8000/). No install or key is needed to browse.

For changes, begin with [AGENTS.md](AGENTS.md) and the [developer handoff](docs/HANDOFF.md).
