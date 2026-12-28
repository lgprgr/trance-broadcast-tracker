# Stable versions

[Live tracker](https://lgprgr.github.io/trance-broadcast-tracker/) · [Changes since the latest dated tag](https://github.com/lgprgr/trance-broadcast-tracker/compare/20261226...main) · [Full historical notes](https://github.com/lgprgr/trance-broadcast-tracker/blob/c5bf3e3ad857e40cfd5f38ca06bc10f4d378d7cc/CHANGELOG.md)

## Since the last stable release

- Unified the show roster and all episode, recording and credit records. Preserved historical sources and corrections. Added dated review scopes and carried over the owner’s ASOT approvals.
- Kept recent collection and historical playback checks on one schedule. Added per-provider progress and searchable issues to read-only monitoring. Recordings can recover without changing saved credits.
- Added the [field reference](docs/TBT_LOGIC_REVIEW.md) and [assisted review procedure](MAINTENANCE.md#review-status).

## [20261226](https://github.com/lgprgr/trance-broadcast-tracker/tree/20261226) · December 26, 2026

[Compare with 20261218.2](https://github.com/lgprgr/trance-broadcast-tracker/compare/20261218.2...20261226)

- Registered 17 shows, including ten active series and seven archives. Added historical GDJB, FSOE and Magic Island coverage. Five closed shows await separate imports. The release contains 5,512 episode records, including 5,488 with tracklists.
- Ordered the timeline and archive cards by original premiere, keeping successor shows together. Lines cover each documented run. Circles mark saved tracklists and stay visible in grey when a show is off.
- Made show switches apply across the tracker. The browser remembers show, ranking and listening preferences. Archive-only selections reopen on their latest year. Standardized circular show artwork, colours and listening hints.
- Placed date-only podcasts after broadcasts and highlighted their UTC release day. Broadcast cards show confirmed times with a filled dot, count down for 24 hours and turn red in the final hour. Fixed flat carousel previews in WebKit.
- Split storage by show and kept each episode in one record from scheduling through publication. The browser reuses unchanged files and calculates rankings, play histories and badges from enabled shows. Merged counts use two columns. The minimum plays menu stops at 10+. YouTube timestamps stay in episode tracklists and expanded histories.
- Started twice-daily collection with one official tracklist source per active show. Restored 21 affected tracklists, separated temporary video labels from the archive and retired the unused Mixcloud catalogue fetch. See the [workflow](MAIN_UPDATE_WORKFLOW.md) and [verification record](docs/MAIN_UPDATE_VERIFICATION.md).
- Organized monitoring around local check times, findings, recording refresh progress and source references. Added 15-minute timing tolerances, track-count warnings, item-level verification, protection for manual edits and batched GitHub review.

## Tagged releases

These are historical milestones. The footer shows the latest reachable dated tag. Git history records individual imports and deployments.

| Tag | Main change |
| --- | --- |
| [20261226](https://github.com/lgprgr/trance-broadcast-tracker/tree/20261226) | 17 shows, per-show archives, saved selections, browser rankings, calendar updates and twice-daily collection |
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
