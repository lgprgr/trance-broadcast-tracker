# <img src="logo.svg" alt="TBT" width="38" align="center"> Trance Broadcast Tracker

[Open the tracker](https://lgprgr.github.io/trance-broadcast-tracker/) · [Shows and sources](MAIN_UPDATE_WORKFLOW.md#sources-and-weekly-schedule) · [Maintenance](MAINTENANCE.md) · [Releases](CHANGELOG.md)

Find the next trance radio show, revisit an episode and discover where a song was played. This independent fan project brings together a local-time calendar, tracklists and listening links.

## Find an episode

1. **Choose a year.** The timeline opens on your browser’s current year. Select a year or use the arrow keys, Home, End and Enter. On a phone, swipe the timeline. Dots mark years with saved episodes.
2. **Choose shows.** Select a logo to include or exclude a show. The calendar and tracklists display up to two shows at once. Use the side arrows to browse.
3. **Listen.** Current-year cards show the next live broadcast or expected podcast date. Live status follows the schedule and can differ from actual airtime. Podcast dates follow the publisher’s UTC release day. Older years show the lineup.
4. **Open an episode.** Rows line up by week. Replay icons open recordings or a choice of parts. A YouTube time jumps to the track when available. Spotify searches the complete artist and version. Use its menu to switch between App and Web. Stream settings persist when browser storage is available.

Six broadcasts and four podcasts are active. The archive begins with the 2001 A State of Trance pilot and includes two completed series, Trance Around the World and Magic Island. Some early sets are partial. First appearances and counts reflect [saved coverage](MAINTENANCE.md#archive-notes).

## Find a track

Open an episode and select **ⓘ** beside a track for labels, first plays and a Discogs search. For example, open ABGT 708 in 2026 and select a timestamp to hear that track in the replay.

Annual rankings, the ranking search and trophy badges are on hold. Tracklists, replays and the other episode badges continue to update.

### What the badges mean

| Highlight | Meaning |
| --- | --- |
| New | First recorded song, remix, version or appearance on that show. Earlier years matter. |
| Amber label | A published feature or guest segment for that play. |
| Flame | At least three consecutive episodes on one show, or consecutive scheduled weeks for GDJB. |
| Classic | Five full years since the first recorded play of the exact version across all shows. |
| Comeback | A return after at least twelve consecutive missed episodes. |

## When the data changes

GitHub checks all active shows at **00:00 and 12:00 UTC**. Runs can be delayed. **Last broadcast check** records the latest published check. **TBT data updated** changes when the schedule or archive changes. The first visit loads the shows together for the timeline and cross-show history. Visible tabs check every minute and on return, reusing unchanged show files. The footer’s Stable link identifies a tagged release.

Your browser uses its clock to show upcoming and live broadcasts and move ended shows to the episode list between updates. Podcasts with only a release day keep that date across time zones.

Each show uses [one official tracklist](MAIN_UPDATE_WORKFLOW.md). Missing credits can stay pending while other episodes arrive. Collection continues for 15 days. Later corrections are reviewed separately. Unavailable timestamps stay blank.

## Run locally

Serve the project folder with `python3 -m http.server 8000 --bind 127.0.0.1` and open [the local tracker](http://127.0.0.1:8000/). No install or key is needed to browse.

For changes, begin with [AGENTS.md](AGENTS.md) and the [developer handoff](docs/HANDOFF.md).
