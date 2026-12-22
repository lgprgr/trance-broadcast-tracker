# <img src="logo.svg" alt="TBT" width="38" align="center"> Trance Broadcast Tracker

[Open the tracker](https://lgprgr.github.io/trance-broadcast-tracker/) · [Shows and sources](MAIN_UPDATE_WORKFLOW.md#sources-and-weekly-schedule) · [Maintenance](MAINTENANCE.md) · [Releases](CHANGELOG.md)

Find the next trance radio show, revisit an episode and discover where a song was played. This independent fan project brings together a local-time calendar, tracklists, listening links and annual rankings.

## Find an episode

1. **Choose a year.** The timeline opens on your browser’s current year. Select a year or use the arrow keys, Home, End and Enter. On a phone, swipe the timeline. Dots mark years with saved episodes.
2. **Choose shows.** Select a logo to include or exclude a show. The calendar and tracklists display up to two shows at once. Use the side arrows to browse. Rankings include every enabled show available that year.
3. **Listen.** Current-year cards show the next live broadcast or expected podcast date. Live status follows the schedule and can differ from actual airtime. Podcast dates follow the publisher’s UTC release day. Older years show the lineup.
4. **Open an episode.** Rows line up by week. Replay icons open recordings or a choice of parts. A YouTube time jumps to the track when available. Spotify searches the complete artist and version. Use its menu to switch between App and Web. Stream settings persist when browser storage is available.

Six broadcasts and four podcasts are active. The archive begins with the 2001 A State of Trance pilot and includes two completed series, Trance Around the World and Magic Island. Some early sets are partial. First appearances and counts reflect [saved coverage](MAINTENANCE.md#archive-notes).

## Find a track

Try **2026 → Fiji → Plays**. Select a total or a show count to find dates, positions and timed links. Use **ⓘ** for labels, history and Discogs search.

- Each play counts, including repeats. Standard ASOT themes are excluded. **Merge remixes** groups matching artists and base titles. Switch it off for individual versions. Tied entries share a rank. Search preserves the ranks.
- **Minimum plays** starts at five or the highest available count if lower. To find unknown credits, turn off **Hide IDs**, choose **All** and search for `ID`. Each unidentified play stays separate.
- A timed ranking link opens the latest matching play with a timestamp in the selected year and shows. Multiple versions have individual links.

### What the badges mean

| Highlight | Meaning |
| --- | --- |
| New | First recorded song, remix, version or appearance on that show. Earlier years matter. |
| Amber label | A published feature or guest segment for that play. |
| Flame | At least three consecutive episodes on one show, or consecutive scheduled weeks for GDJB. Annual rows highlight an active run. |
| Trophy | A top-three rank with at least three plays. Episode badges consider exact and grouped standings. Annual badges follow the selected mode. |
| Classic | Five full years since the first recorded play of the exact version across all shows. |
| Comeback | A return after at least twelve consecutive missed episodes. |

## When the data changes

GitHub checks all active shows at **00:00 and 12:00 UTC**. Runs can be delayed. **Last broadcast check** records the latest published check. **TBT data updated** changes when the schedule, archive or statistics change. Visible tabs check for updates every minute and on return. The footer’s Stable link identifies a tagged release.

Your browser uses its clock to show upcoming and live broadcasts and move ended shows to the episode list between updates. Podcasts with only a release day keep that date across time zones.

Each show uses [one official tracklist](MAIN_UPDATE_WORKFLOW.md). Missing credits can stay pending while other episodes arrive. Collection continues for 15 days. Later corrections are reviewed separately. Unavailable timestamps stay blank.

## Run locally

Serve the project folder with `python3 -m http.server 8000 --bind 127.0.0.1` and open [the local tracker](http://127.0.0.1:8000/). No install or key is needed to browse.

For changes, begin with [AGENTS.md](AGENTS.md) and the [developer handoff](docs/HANDOFF.md).
