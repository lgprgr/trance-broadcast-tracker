# <img src="logo.svg" alt="TBT" width="38" align="center"> Trance Broadcast Tracker

[Open the tracker](https://lgprgr.github.io/trance-broadcast-tracker/) · [Shows and sources](docs/sources.md) · [Work on TBT](#work-on-tbt) · [Stable versions](https://github.com/lgprgr/trance-broadcast-tracker/tags)

Find the next trance radio show, revisit an episode or discover how often a particular mix was played. TBT is an independent fan project covering six active broadcasts, four podcasts and seven completed series.

## Find an episode

1. **Choose a year.** The timeline opens on your current year, or the latest year of your selection if you only follow completed shows. Select a year with the mouse or use the arrow keys, Home, End and Enter. On a phone, swipe the timeline. Lines span each show’s run. Bends connect successors to their predecessors. Circles mark years with saved tracklists.
2. **Choose shows.** All shows start on. Use the logos under **Shows** to change which shows count throughout the tracker. Keep at least one on. Disabled shows keep their lines and circles in grey. The side arrows move between pairs of shows without changing the rankings.
3. **Check the calendar.** Each day lists broadcasts in your time zone, then podcasts. An open circle beside **Upcoming** means the usual weekly time. A filled circle means the broadcaster confirmed it. **Starts in HH:MM** appears in the final 24 hours and turns red in the last hour. **LIVE** follows the broadcast clock and can differ from actual airtime. **Podcast** cards highlight their UTC release day. Years without upcoming episodes follow the timeline order.
4. **Listen.** Episode rows line up by week. Replay icons open recordings or a choice of parts. A length below the track count means actual airtime differed from the usual slot by more than 15 minutes. A YouTube time jumps to that track. For example, try Group Therapy 708 in 2026.
5. **Choose links.** Hover or focus a service to see what it opens. Use **Links** to show or hide services and the Spotify menu to choose App or Web. Unavailable services stay grey and remember your choice. Open a tracklist for its sources. The footer groups sources for enabled shows by broadcast or podcast, replay and tracklist.

Your browser remembers shows, ranking filters, listening links and Spotify choice in local storage. There’s no account or settings cookie. If storage is blocked, choices last for the open page. Search text and the year you browse are temporary.

## Find a track

**Annual track rankings** count the selected year across all enabled shows. Artist and title must match after [normalization](docs/site.md#rankings-and-badges). For example, “Café” matches “Cafe”, while “feat.” and “featuring” count separately. Search by artist, title or version. The table loads more rows as you scroll. Search covers the full filtered year. Use Spotify beside a version to search for the full credit. Select **ⓘ** for play details and a Discogs search.

- Select a total for every play, episode, track position and available YouTube time. Select a show’s count for just that series.
- **Merge remixes** groups versions by artist and base title. Try “Alchemy” by Above & Beyond feat. Zoe Johnston in 2012 with remixes combined. ASOT alone has 3 plays. Add ABGT for 10, then TATW for 15.
- **Hide IDs** removes unidentified plays. Otherwise each appears separately.
- **Minimum plays** starts at five or the highest available count if lower. Choose 1 for all plays. The menu stops at 10+, which includes everything with at least ten plays. Search and minimum plays preserve ranks. Ties share a place and skip the next place.

### What the badges mean

| Highlight | Meaning |
| --- | --- |
| New | First recorded song, remix, version or appearance on that show across the enabled history. |
| Amber label | A published feature or the first track in a guest section. |
| Flame | At least three consecutive episodes on a show, or consecutive scheduled weeks for GDJB. |
| Trophy | Top three with at least three plays. Rankings follow the remix setting. Episodes consider both standings and show the flame first during a streak. |
| Classic | Five full years since the first recorded play of that exact version across enabled shows. |
| Comeback | A return after at least twelve consecutive missed episodes. |

Coverage starts with the 2001 A State of Trance pilot. Some early sets are partial. Of the completed series, Trance Around the World and Magic Island have tracklists. Five others have timeline entries awaiting imports. First plays and counts reflect [what’s in the archive](docs/sources.md#archive-decisions).

## When the data changes

GitHub checks active shows at **00:00 and 12:00 UTC**. Runs can be delayed. **Last broadcast check** shows the start of the latest published check. **TBT data updated** changes when the schedule or archive changes. Visible tabs check for changes every minute and on return. Your browser moves ended broadcasts into the episode list between updates.

Each active show has [one official tracklist source](docs/sources.md#weekly-schedule-and-publishers). Missing credits can stay pending. Collection runs for 30 days after broadcast or release. Once the title and YouTube replay are approved, routine availability checks leave saved chapter times in place. Tracklists are reviewed separately. Older replay links are checked in rotation. A confirmed unavailable recording or part turns grey until it recovers. Credits and play counts remain visible.

## Work on TBT

Start with [AGENTS.md](AGENTS.md) for the owner’s decisions and task guide. Browsing needs no install or API key.

| Guide | What it covers |
| --- | --- |
| [Operations](docs/operations.md) | Local preview, tests, monitoring, publishing and recovery |
| [Site](docs/site.md) | Design, navigation, listening links, rankings and browser checks |
| [Sources](docs/sources.md) | Weekly schedule, publisher roles, archive decisions and artwork |
| [Collection](docs/collection.md) | Updates, replay checks, video refresh and adding a show |
| [Data](docs/data.md) | JSON fields, verification, corrections and backfills |
