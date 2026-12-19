# Stable versions

[Live tracker](https://lgprgr.github.io/trance-broadcast-tracker/) · [Developer handoff](docs/HANDOFF.md) · [Release procedure](MAINTENANCE.md#publish-a-stable-version)

This history covers dated software tags. Routine episode imports and check times are recorded in the data files and Git history.

## [20261218.2](https://github.com/lgprgr/trance-broadcast-tracker/tree/20261218.2) · December 18, 2026

- Clarified the broadcast check and data update times. Aligned show and streaming switches in equal-width columns and kept Spotify’s destination control separate.
- Preserved enabled shows across year changes. Unavailable years are dimmed, and keyboard navigation skips them. A single show spans the full width. Historical cards show names and logos, with separate TATW and ABGT cards in 2012.
- Added a final-day countdown and live highlights. The daily updater looks 15 days ahead and limits follow-up credit and timestamp checks to 14 days.
- Separated live links, episode replays and timestamped songs. Spotify always searches for the full credit. Discogs search is available in the track panel.
- Added first-play history, archive-based Classics and flames across complete streaks. Annual trophies follow the current remix mode. Track panels and badges use the local archive without a separate catalog workflow.
- Verified 2,620 episodes through ABGT 708. The daily updater and Pages deployment validate episode panels and annual rankings before publication.

## [20261218](https://github.com/lgprgr/trance-broadcast-tracker/tree/20261218) · December 18, 2026

- Renamed the project **Trance Broadcast Tracker (TBT)**. Update bookmarks to [the new site](https://lgprgr.github.io/trance-broadcast-tracker/). The old Pages address no longer serves the tracker.
- Extended the archive back to the ASOT pilot in 2001 and added Above & Beyond’s TATW and ABGT history plus GDJB from January 2025. This tag contains 2,619 broadcasts and 70,621 counted plays.
- Added a responsive year timeline, show filters, bounded paired navigation and historical calendar cards. Annual rankings include every enabled show in the selected year.
- Added independent listening preferences, live destinations, podcast replays, multipart recordings and daily Mixcloud checks. Improved single-remix credits, play histories and minimum-play filtering.
- Added GDJB podcast imports, queued announcements and separate ABGT holiday handling. Pages validates the compact archive before publishing.
- Added a [maintainer handoff](docs/HANDOFF.md) with data contracts, correction steps and troubleshooting.

| Show | Broadcasts at this tag | Most recent saved broadcast |
| --- | ---: | --- |
| ASOT | 1,324 | 1308 · December 17, 2026 |
| TATW | 452 | 450 · November 10, 2012 |
| ABGT | 740 | 707 · December 11, 2026 |
| GDJB | 103 | December 17, 2026 |

[Compare with 20261216.3](https://github.com/lgprgr/trance-broadcast-tracker/compare/20261216.3...20261218)

## [20261216.3](https://github.com/lgprgr/trance-broadcast-tracker/tree/20261216.3) · December 16, 2026

- Added the 2024 and 2025 archives with 209 broadcasts, annual rankings, play histories and links to available recording timestamps.
- Limited Upcoming episodes to the current year in the browser’s time zone. Other years open directly on Episode tracklists. The panel moves to the new year at local midnight on January 1.
- Excluded the standard ASOT intro and outro from annual statistics and streaks across all years. Their tracklist positions and timestamp links are preserved. Named Year Mix pieces still count.

[Compare with 20261216.2](https://github.com/lgprgr/trance-broadcast-tracker/compare/20261216.2...20261216.3)

## [20261216.2](https://github.com/lgprgr/trance-broadcast-tracker/tree/20261216.2) · December 16, 2026

- Shortened remix labels in annual statistics. Track information and Spotify searches still use the full title for each version.
- Kept each remix’s controls and play count together when its name wraps. On small screens, each version gets its own line.

[Compare with 20261216](https://github.com/lgprgr/trance-broadcast-tracker/compare/20261216...20261216.2)

## [20261216](https://github.com/lgprgr/trance-broadcast-tracker/tree/20261216) · December 16, 2026

- Added track information popovers with record labels, verified release links, play history highlights and separate rankings for individual versions and combined remixes.
- Added compact badges for official ASOT and ABGT features, including Service for Dreamers, First Play and guest mixes. Moved record labels into the popover to make room.
- Added streak, Top 3 and Classic icons to episode tracklists. Open episodes stay expanded and refresh their rankings when new data arrives.
- Added up to three highlights under each annual rank for active streaks, release timing and comebacks without increasing row height.
- Automated release lookups from official label catalogs after successful episode updates. The calendar remains available when a catalog cannot be reached.
- Added snapshot checks and separated the Pages upload and deployment jobs to make publishing more reliable.

[Compare with 20261213](https://github.com/lgprgr/trance-broadcast-tracker/compare/20261213...20261216)

## [20261213](https://github.com/lgprgr/trance-broadcast-tracker/tree/20261213) · December 13, 2026

- Redesigned the [upcoming episode cards](docs/upcoming-episodes.png) with announcement status, a 24-hour countdown, local Today highlights and a red LIVE indicator.
- The browser uses the announced schedule or the regular two-hour slot to move finished episodes into the tracklist section. The daily update remains scheduled for 6 PM Detroit time.
- Added recurring ID reviews against official sources. The initial review resolved 15 plays and restored 22 missing ASOT entries.
- Kept unresolved plays separate in statistics and linked each one to its own episode and track position.

[Compare with 20261212.2](https://github.com/lgprgr/trance-broadcast-tracker/compare/20261212.2...20261213)

## [20261212.2](https://github.com/lgprgr/trance-broadcast-tracker/tree/20261212.2) · December 12, 2026

- Added expandable play histories for total and per-show counts, including remix names and track positions.
- Added first-play badges across the saved archive and links to matched YouTube chapter times.
- Made Spotify search consistent across tracklists, statistics and histories. Added synchronized switches, an App/Web picker and distinct service icons.
- Simplified regular episode dates, refined the search field and kept ranking columns aligned through four digits.
- Added the stable version link to the deployed footer.

[Compare with 20261212](https://github.com/lgprgr/trance-broadcast-tracker/compare/20261212...20261212.2)

## [20261212](https://github.com/lgprgr/trance-broadcast-tracker/tree/20261212) · December 12, 2026

- Scheduled daily checks for 6 PM Detroit time and separated the last check from the last data change.
- Added background checks in visible tabs and automatic year selection at local New Year.
- Updated the logo, header and statistics controls. Added runtime labels for extended recordings.

[Compare with 20261211](https://github.com/lgprgr/trance-broadcast-tracker/compare/20261211...20261212)

## [20261211](https://github.com/lgprgr/trance-broadcast-tracker/tree/20261211) · December 11, 2026

- Established the dated release baseline with official tracklists, weekly episode alignment, pending episodes and annual statistics.
- Included local broadcast times, verified episode titles, YouTube links and daily and manual data checks.
