# Stable versions

[Live tracker](https://lgprgr.github.io/trance-broadcast-tracker/) · [Changes since the latest dated tag](https://github.com/lgprgr/trance-broadcast-tracker/compare/20261218.2...main) · [Full historical notes](https://github.com/lgprgr/trance-broadcast-tracker/blob/c5bf3e3ad857e40cfd5f38ca06bc10f4d378d7cc/CHANGELOG.md)

## On main since 20261218.2

- Matched archive cards and tracklist columns to timeline order. Fixed flat carousel previews in WebKit. Added a filled confirmation dot, a 24-hour countdown, a red final hour and a podcast release-day highlight.
- Ordered timeline groups by first premiere, fixed calendar previews staying flat after a press or lost focus, and kept YouTube timestamps in expanded play histories and episode tracklists only.
- Placed podcasts after the day’s broadcasts and simplified calendar labels to Upcoming, LIVE and Podcast.
- Extended the timeline to the premieres of VONYC Sessions in 2006, Planet Perfecto in 2010 and Sun:Sets in 2013. Standardized circular show artwork and listening hints across the tracker.
- Registered all 17 shows in one roster with shared colours and local artwork. Added five closed series without importing episodes. Monitoring shows coverage for all series and checks publishers for the ten active shows.
- Kept grey circles on disabled lines, connected related shows, labelled the show and listening switches and clarified each service. Merged rankings show compact two-column play counts and a minimum-plays menu ending at 10+.
- Split the archive into per-show episode files. The tracker reuses unchanged files on refresh and Monitoring requests individual shows for review.

- The browser calculates annual rankings, play histories and trophies directly from the enabled episode files. Timeline switches now control the whole tracker. This browser remembers show, ranking and listening preferences. Archive-only selections reopen on their latest year. Disabled shows keep their grey timeline lines and unavailable streaming services stay visible in grey.

- Organized monitoring into Overview, Runs, Findings and Reference with local times, per-show checks, recording refresh estimates and readable publisher links.

- Unified upcoming, live, pending and archived states on the same episode record with browser-time transitions. Split monitoring into paginated views, separated assisted edits from verification, and added scoped batch decisions and missing-detail recovery.

- Expanded to ten active series, added historical GDJB, FSOE and Magic Island coverage, and introduced twice-daily collection with one official list per show.
- Restored the 21 affected tracklists, separated temporary video labels from the archive and simplified monitoring. See the [current rules](MAIN_UPDATE_WORKFLOW.md) and [verification record](docs/MAIN_UPDATE_VERIFICATION.md).
- Consolidated maintenance instructions. Retired the unused Mixcloud catalog fetch. Kept the reviewed archive and manual matching helper.
- Added 15-minute clock and recording tolerances, track-count warnings, item-level verification and manual protection. Monitoring can prepare several Verify and Undo decisions for one GitHub submission.

## Tagged releases

These are historical milestones. The footer shows the latest reachable dated tag. Git history records individual imports and deployments.

| Tag | Main change |
| --- | --- |
| [20261218.2](https://github.com/lgprgr/trance-broadcast-tracker/tree/20261218.2) | Local check times, show selection, countdown, listening controls and archive-based badges |
| [20261218](https://github.com/lgprgr/trance-broadcast-tracker/tree/20261218) | Trance Broadcast Tracker name, historical timeline, TATW, GDJB and paired navigation |
| [20261216.3](https://github.com/lgprgr/trance-broadcast-tracker/tree/20261216.3) | 2024–25 archives, New Year handling and standard ASOT theme exclusion |
| [20261216.2](https://github.com/lgprgr/trance-broadcast-tracker/tree/20261216.2) | Compact remix labels and mobile layout |
| [20261216](https://github.com/lgprgr/trance-broadcast-tracker/tree/20261216) | Track information, feature labels and ranking highlights |
| [20261213](https://github.com/lgprgr/trance-broadcast-tracker/tree/20261213) | Broadcast cards, local countdown and separate ID histories |
| [20261212.2](https://github.com/lgprgr/trance-broadcast-tracker/tree/20261212.2) | Play histories, chapter links, Spotify destinations and stable badge |
| [20261212](https://github.com/lgprgr/trance-broadcast-tracker/tree/20261212) | Scheduled checks, background refresh and separate data change time |
| [20261211](https://github.com/lgprgr/trance-broadcast-tracker/tree/20261211) | Dated release baseline |

## Publish a stable version

Only tag an agreed release. Follow the [checks and publishing procedure](docs/HANDOFF.md#publish-and-recover), update this log and its comparison link, commit on current `main` and fetch tags. Choose an unused date as `YYYYMMDD`, then `.2`, `.3` and so on. Keep tags immutable.

```sh
git fetch origin main --tags
git ls-remote --tags origin "refs/tags/$(date +%Y%m%d)*"
```

After checking for collisions, set `version` to the chosen tag. Run from the release commit on `main`.

```sh
git tag -a "${version:?set the release tag}" -m "Trance Broadcast Tracker $version (stable)" &&
git push --atomic origin main "refs/tags/$version" &&
git ls-remote --tags origin "refs/tags/$version*"
```

Compare the peeled tag with the release commit and verify the live footer after Pages succeeds. A tag by itself does not trigger deployment. The npm package version is independent.
