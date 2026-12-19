# Maintaining Trance Broadcast Tracker

[Developer handoff](docs/HANDOFF.md) · [Visitor guide](README.md) · [Stable versions](CHANGELOG.md) · [Workflow runs](https://github.com/lgprgr/trance-broadcast-tracker/actions)

New to the project? Start with the [data flow and repair walkthrough](docs/HANDOFF.md#follow-one-broadcast). The site serves static files from GitHub Pages. The updater collects episode data from the official sources. The browser reads published JSON, calculates the local schedule and applies the selected filters.

## Local checks

Use Node.js 24 to match the update workflow. The scripts use Node built-ins and have no package dependencies. Run these commands from the repository root.

```sh
npm test
```

For a live source check, start with a clean working tree or a disposable copy. This command writes local data files and requires network access. It does not commit or publish anything.

```sh
npm run update-data
git diff --stat -- data
git diff -- data/shows.json
```

Inspect new episode numbers, dates, track counts and video IDs before publishing. If nothing changed, expect only `checkedAt` to advance. For a local preview, follow [Run locally](README.md#run-locally).

### Check the saved snapshot

Run this read-only check after importing data or changing an aggregation rule. It checks tracklists, episode identities, the latest and next episodes, and the shared version. It also compares the saved statistics with a fresh calculation. The workflows run the same check before committing data and on the files staged for Pages.

```sh
node scripts/check-data.mjs
```

## Files and responsibilities

| File | Role |
| --- | --- |
| [index.html](index.html), [styles.css](styles.css) | Page structure, controls, responsive layout and footer placeholder. |
| [schedule.js](schedule.js) | Shared weekly slots, local dates, countdown, confirmation expiry and pending episodes. |
| [app.js](app.js) | Local times, year selection, pending episodes, data refresh, tracklists, media links and play histories. |
| [stats.js](stats.js) | Normalization, show selection, remix grouping, filters, first appearances, play matching and track playback matching. |
| [timeline.js](timeline.js) | Year range, show lines and keyboard navigation. |
| [shows.js](shows.js) | Show identities, date ranges, host columns and the weekly handover. |
| [track-info.js](track-info.js) | Archive facts, Classic anniversaries and both annual rankings. |
| [scripts/update-data.mjs](scripts/update-data.mjs) | Official source checks, parsing, schedule advancement, recording metadata and statistics generation. |
| [scripts/credits.mjs](scripts/credits.mjs) | Compare recent tracklists, preserve known credits and record ID resolutions. |
| [scripts/stage-data.sh](scripts/stage-data.sh) | Compact the three JSON files with `jq` and run the snapshot checks for both workflows. |
| [scripts/recordings.mjs](scripts/recordings.mjs) | Daily public Mixcloud matching for ASOT and ABGT. |
| [scripts/gdjb.mjs](scripts/gdjb.mjs) | GDJB podcast import, missing weeks and follow-up ID checks. |
| [data/shows.json](data/shows.json) | Latest saved and next expected episodes, optional announcements, `checkedAt` and `updatedAt`. |
| [data/episodes.json](data/episodes.json) | Saved tracklists, dates, optional broadcast metadata and per-track `startSeconds`. GDJB and unnumbered specials use a null episode number. |
| [data/stats.json](data/stats.json) | Generated annual counts by normalized artist and full title, including per-show totals. The browser applies remix grouping later. |

The updater and browser share `TranceStats.trackKey` in `stats.js`. Aggregation changes require regenerating the statistics. A routine check with no new data leaves the saved statistics untouched.

`TranceStats.isAsotTheme` identifies the standard ASOT intro and outro in every year. Skip those entries when counting plays and calculating rankings, debuts and streaks. Keep them in `episodes.json` so timestamps, ID positions and track numbers still match the broadcast. The annual play total equals the sum of the ranked and unranked song plays, including IDs.

## Automated updates and deployment

1. [Update episode data](.github/workflows/update-data.yml) runs at `0 18 * * *` in `America/Detroit` or by manual dispatch on `main`. It runs `npm test` before and after collection. Before committing, it validates the compact Pages data and compares it with the starting archive. Removed or moved episodes, shorter lists and changes to known artists or titles at saved positions block the push. The job needs repository contents write access. If the schedule changes, update this guide and the [README](README.md). The header shows `checkedAt` as **Last broadcast check** and `updatedAt` as **TBT data updated** in the visitor’s time zone.
2. For ASOT, FSOE and ABGT the updater checks numbered episodes in sequence after their source-local slots finish. An off-day announcement replaces its nearest weekly slot without permanently changing the weekday. GDJB follows the [date-based podcast rules](#show-identities-and-assets). TATW and MI are closed archives. A missing numbered episode stops that numbered sequence while other shows can advance. An inconsistent sequence of episode numbers fails the run.
3. ASOT uses its official episode article. ABGT uses Above & Beyond’s YouTube feed. When a feed entry is missing, the updater tries the verified announcement or saved video, then searches the official channel. The updater checks the Armin van Buuren, ASOT, Aly & Fila and Above & Beyond stream listings for announcements and missing video links. Official prefixes are stored as `feature` or `guest` on each play. They never change the artist, title, statistics key or chapter matching. The daily job requires no Spotify credentials.
4. Check recent lists and missing recording details for up to 14 days. Preserve existing timestamps. Stop chapter lookups once all tracks have timestamps and the recording has a duration. Missing entries can be filled only when the full credit and occurrence count match. Completed lists can still be read for credit changes.
5. Review recent IDs as described below. A YouTube rate limit pauses watch requests for the run. Independent sources can still advance.
6. [Deploy Trance Broadcast Tracker](.github/workflows/pages.yml) runs on a push to `main` or by manual dispatch on `main`. The updater calls it directly because a push with `GITHUB_TOKEN` does not trigger another push workflow. The build checks out the current tip of `main`, runs the tests, compacts the public JSON with `jq -c`, verifies the staged data, inserts the footer version and uploads a uniquely named artifact for that attempt. A separate deploy job publishes that artifact. The Pages source is **GitHub Actions**. Add new public assets to the staging step.
7. A visible tab polls `shows.json` every minute and on returning to the tab. A new `updatedAt` triggers a download of episodes and statistics. The browser checks the statistics version and episode count before replacing the snapshot. Background fetch failures leave the previous snapshot visible.

### Track information

Track panels use local plays and labels. Classic compares the earliest exact version across every archived show with the episode date or last selected annual play. Require five full years. Discogs is an outbound search only. Run `node scripts/check-data.mjs` to verify panel and badge consistency.

### Broadcast status

Scheduled and manually dispatched runs check ASOT, FSOE and ABGT for verified YouTube announcements up to 15 days ahead. Each of these shows keeps its first active or upcoming broadcast in `announcement`, followed by `laterAnnouncements` in chronological order. After airtime, `pendingBroadcasts` retains verified numbered episodes and recognized ABGT specials until the credits arrive. A failed listing or video request preserves saved broadcasts.

The updater recognizes ABGT Best Of parts, Year Mix, named specials and Journey broadcasts. It verifies the recording ID, channel and title and reads the tracklist from the completed recording. It can also recover a missed special from the channel’s recent streams within 15 days of airtime. The London broadcast date determines the annual statistics, even if the title names a different year or the upload was published earlier. Each special has a null episode number. A special occupying a weekly slot advances the next check by one week while preserving the expected episode number. Missing special credits are retried independently of the numbered sequence.

An explicit scheduled end or positive upcoming video length can supply `endsAt`. Otherwise the browser and importer use the registered duration, which defaults to two hours. Keep the announcement through its scheduled end even if the video disappears during the show.

The browser clock handles the 24-hour highlight, final-hour countdown, LIVE badge and rollover without an extra workflow or stream request. The minute refresh still checks for published calendar changes. Exercise timing and holiday scenarios with `node --test scripts/schedule.test.mjs scripts/holiday.test.mjs`.

### When a list stays pending

ASOT and ABGT use the verified broadcast start in the show's time zone, then the matching announcement or regular slot. FSOE uses the same rule for both official articles and cue sheets. An early YouTube publication does not move a broadcast into the previous year. For a stale feed date or conflicting video ID, check the official player. If it is still live, the next run retries.

New ASOT and ABGT imports, including ABGT specials, wait for at least ten song credits and one identified song. This is a conservative check for fragments of the usual two-hour shows. Review genuinely short editions manually. For ASOT check the article list, explicit numbering and hour restarts. For ABGT check for repeated or decreasing timestamps and untimed guest lists. Keep genuine repeats at distinct positions. Run `node --test scripts/collection.test.mjs scripts/holiday.test.mjs scripts/fsoe.test.mjs` after changes.

### Reviewing IDs

For ASOT use the episode article. For ABGT use the verified YouTube description via the feed or video. Require a matching length, known surrounding credits, matching existing partial credits and unchanged known tracks. For GDJB require the same podcast URL and allow one known neighbour at the first or last position. Adjacent IDs remain unresolved. The updater fills only explicit `ID` fields, preserves annotations and records the original credit, source and check time in `resolution`. A conflicting known credit holds the list for review. A longer list can add credits only after a matching prefix. After 14 days, corrections require manual review.

### Workflow dependencies and recovery

| Workflow | Trigger and write scope | Operational checks |
| --- | --- | --- |
| `update-data.yml` | Scheduled or manually dispatched on `main`. Contents write for the three core JSON files. | 15-minute job. Check source warnings, review counts, snapshot validation and the commit step. A check-only commit is expected. |
| `pages.yml` | Push to `main`, manual dispatch or a reusable call from the updater after a push. | Five-minute build and 12-minute deployment. Build needs contents read. Deployment uses Pages write, OIDC identity token write and the `github-pages` environment. |

The updater uses the `tracker-data-` concurrency group for their ref. Pages serializes deployments separately. A developer push can still race a data writer. If a push fails, inspect the latest commit and rerun the affected workflow from current `main`. A failed build can leave newer JSON on GitHub than the public site. Check the build checkout and deployment before manually editing any data.

For a fresh deployment, configure GitHub Pages to use GitHub Actions and allow the two update jobs to push to `main` under the repository’s branch rules. No personal token is required by the current workflows. Keep the public project path, repository homepage, sharing image URL and documentation links consistent. The build uses `GITHUB_REPOSITORY` for the stable link. Only staged files reach Pages.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Last check advanced, data unchanged | Read the update run summary. The next episode may be in the future or awaiting an official tracklist. |
| Last check did not advance | Check the episode updater and its Pages jobs. A successful check still needs a successful deployment. A deployment alone does not check sources. |
| Data reached `main` but Pages failed | If only the deploy job failed and the artifact is current and unexpired, use **Re-run failed jobs**. Otherwise run **Deploy Trance Broadcast Tracker** on `main` to publish the latest commit without fetching episodes again. Separate jobs reduce the risk of [GitHub listing a new artifact too late](https://github.com/actions/deploy-pages/issues/451). |
| A show stays pending | Compare its `nextEpisode` number and date with the official source and review run warnings. Skipped numbers, unusual article URLs and changed source formats can block later episodes for that show. |
| A video has no track timestamps | Check the official description, full credits and runtime. After 14 days or for a published correction, edit verified times manually and validate the snapshot. |
| The page reports an update in progress | Reload after deployment. If it persists, verify all three data files came from the same snapshot using the check above. |
| The stable badge is missing or old | Verify the dated tag is pushed, its commit is reachable from `main` and a deployment completed after it was pushed. Local previews omit the badge. |

For a layer-by-layer diagnosis and the exact local rebuild command, see [the handoff](docs/HANDOFF.md#data-contracts-and-safe-corrections). Before using an old rollback example, inspect the original diff and test in a disposable branch. Whole-file restores from a historical commit can discard later shows, recordings and corrections.

## Trance Around the World

The archive contains 452 broadcasts with 9,846 track entries. Episodes 001–450 run from January 13, 2004 to November 10, 2012. The two additional broadcasts are [169.5](https://cuenation.com/?page=cues&folder=tatw) on June 26, 2007 and 349.5 on December 10, 2010. They use a null `number` and a `specialNumber` for display. They contribute plays and leave numbered streaks intact.

- Compare the per-episode [Freezenet tables](https://www.freezenet.ca/wiki/index.php?title=Trance_Around_The_World), [MixesDB index](https://www.mixesdb.com/w/Category:Trance_Around_The_World) and [CueNation listings](https://cuenation.com/?page=cues&folder=tatw). Preserve guest set order, features and version names. Source times can refer to different recordings. Use broadcast dates for live recordings aired later, including 106, 169.5 and 248. Several early weeks had no episode. The regular show moved from Tuesday to Friday with 170.
- The structured tracklists supply the base credits, including [episode 75](https://www.freezenet.ca/wiki/index.php?title=Trance_Around_the_World_075). The other lists supply additional versions, exact label matches and identified plays. Cue timings and MixesDB include three short guest tracks in 322 that Freezenet lists separately. The archive excludes radio jingles and fan recreations. Unknown artists, tracks and mixes retain ID markers. Older archives can disagree about spelling, remixes and guest boundaries.
- [Episode 450](https://www.freezenet.ca/wiki/index.php?title=Trance_Around_the_World_450) includes the two warm-ups and four guest mixes. The closing Above & Beyond performance already appears as ABGT 001. Both belong to the same Saturday. Keep the separate dates for recording and broadcast in mind when comparing lists.
- The [Above & Beyond Mixcloud profile](https://www.mixcloud.com/aboveandbeyond/) has 54 verified full shows from 395 through 449, excluding 400. The `mixcloud` field uses `Full episode` for these and individual performer names for sets from 350 and 400. No fan uploads or unverified YouTube chapters are used. The existing release lookup includes TATW. Automated episode discovery and ID reviews use only the ongoing shows.
- Rebuild the affected annual totals with `aggregateStats` whenever correcting an episode. Update the shared snapshot timestamp and run `npm test` and `node scripts/check-data.mjs`. Use the archive commit below to roll back the whole import. If later scheduled updates have changed the same files, retain those broadcasts and regenerate the statistics after resolving conflicts.

```sh
archive=$(git log -1 --format=%H --grep='^Add the Trance Around the World archive and show identities$')
git revert --no-edit "$archive" && npm test && node scripts/check-data.mjs
```

### Listening links

Keep live players on upcoming cards and episode recordings on episode rows. Archived cards open tracklists. Keep tracklist source credits separate from playback. The ranking view builds `rankingChapters` from the current year and enabled shows. The newest valid chapter for each version wins. IDs match only their own episode position. A heading shared by several versions has no playback action. Compare the timestamp against **Plays** before publishing.

The daily episode updater checks for missing replay links from the last 14 days using the latest 100 public uploads on each of the [Armin van Buuren](https://api.mixcloud.com/ArminvanBuuren/cloudcasts/?limit=100) and [Above & Beyond](https://api.mixcloud.com/aboveandbeyond/cloudcasts/?limit=100) Mixcloud profiles. For a historical backfill, follow each catalog’s paging.next URLs, collect all pages and call matchMixcloud once per show. Use the official episode numbers because historical uploads can share a publication date. Preserve separate broadcast dates for multiweek ASOT specials. Existing links survive source failures. Ambiguous recordings require manual review.

The independent [TATW podcast feed](https://cdn.trancearoundtheworld.co.uk/podcasts/tatw/feed.xml) supplies 468 audio enclosures for 450 numbered shows. Match the number and part in each title to the enclosure filename and store the published URL in archiveAudio. Keep the guest sets already on Mixcloud. The archive host rate-limits batch requests. Check the feed instead of downloading the media. GDJB’s player is separate from its Podbean replay. Keep the source directory in `index.html` current when adding a provider, including historical tracklist and artwork credits.

### Adding a show

1. Register the show, date range, host column, weekday, marks and accent. Decide whether the archive begins after the actual debut. Check the timeline jump, footer, shared column behavior and show filters.
2. For an active weekly series, add `slot` in `shows.js` with an IANA `zone`, local `hour` and optional `minute` and `durationMinutes` (default 120). Add the active record in `data/shows.json`. Register `episodeSources[id]` in `scripts/update-data.mjs`. Implement `fetchNumber(next, slot, request)` for numbered imports or `collect(show, episodes, now, request, summary)` for an independent feed. A missing source fails validation. Implement source-specific announcement discovery, title matching, rechecks and official recording links where supported. The current YouTube and ID evidence rules are specific to ASOT and ABGT. Avoid enabling them on the basis of a channel ID alone.
3. For another weekly date-based show set `dateBased: true` and `firstWeeklyDate` to its first archived broadcast date (YYYY-MM-DD). This anchors gap checks, streaks and comebacks. Keep `archiveFrom` consistent with coverage. Define explicit rules for specials, missed weeks and same-day collisions. For an ended show, keep it out of the active schedule.
4. Add verified source links, service preferences and media patterns where appropriate. Check `upcomingLinks`, `replayLinks`, `renderTracklist` and the CSS visibility rules. Add regression tests for overlapping years, numbering, missing credits, replay URLs and annual totals. Follow [Adding an earlier year](#adding-an-earlier-year) for the archive import.

### Magic Island · Music for Balearic People

MI is closed. Keep it out of data/shows.json, the collector registry and all recurring requests. Use [CueNation](https://cuenation.com/?page=cues&folder=magicisland) for one recording per broadcast and [MixesDB](https://www.mixesdb.com/w/Category:Magic_Island) to check air dates and match labels by artist and title. Exclude hourly station intros. The Friday run skips September 25, 2009 and January 1, 2010. Episode 122 belongs to September 10, 2010. Episodes 555 and 556 belong to January 2019. The [first part of 200](https://www.mixesdb.com/w/2012-03-09_-_Roger_Shah_-_Music_For_Balearic_People_200_%28Special_Edition%2C_Pt.1%29) carries the number. The [second part](https://www.mixesdb.com/w/2012-03-16_-_Roger_Shah_-_Music_For_Balearic_People_200_%28Special_Edition%2C_Pt.2%29) has a null number and its own air date.

Replay links come from [Roger Shah](https://www.mixcloud.com/rogershah/) and the [Magic Island archive](https://www.mixcloud.com/rogershahpresentsmagicisland-m/). Check both show title and episode number because the latter account includes unrelated series. Verify both hours before adding split recordings. The palm and host lettering are tracker-specific SVGs.

### Future Sound of Egypt

FSOE airs Wednesdays at 22:00 Europe/Berlin for two hours. Match the numbered [Aly & Fila streams](https://www.youtube.com/@alyandfila/streams) by channel, number and date. The upload time can differ from the air date, as for episodes 944 and 947. Keep Wednesday as the regular anchor. A verified upcoming event overrides its slot. Replays have no inferred song offsets.

After airtime, `fetchFsoe` reads the [official index](https://futuresoundofegypt.com/blogs/blog/tagged/fsoe) for custom slugs and tries the standard article URL when unlisted. Check the canonical number, remove station intros and outros and separate Wonder of the Week from labels. If no usable article exists the importer tries the numbered [CueNation sheet](https://cuenation.com/?page=cues&folder=fsoe). Malformed credits stop that episode for review. The usual 14-day official recheck and daily workflow apply. Run `node --test scripts/fsoe.test.mjs` when editing the source parser.

The 2006–2025 backfill uses one [CueNation](https://cuenation.com/?page=cues&folder=fsoe) edition per numbered broadcast, favoring the most identified credits. Episode [475](https://futuresoundofegypt.com/blogs/blog/fsoe475) uses the official countdown. The show initially aired monthly, moved to weekly in 2008, then switched to Wednesdays at 500. Sequence by number. Six separately dated anniversary events for 300, 350 and 400 have partial sets with null numbers. Never add a second copy of a set from a different recording.

Match labels by artist and title including remix against Freezenet, FSOE articles and the Aly & Fila SoundCloud feed. Only link SoundCloud episodes from the artist feed. Check candidate videos from TranceAttack and Freezenet with YouTube metadata for the correct number and official artist channel. Cue offsets are recording-specific and must not be copied to videos. Review the annual fixtures after correcting historical credits.

The 2026 import uses CueNation for 947, 968, 986 and 988. For 970 the sheet includes Jamie Hughes – Sunrise, missing from the official sequence. Keep both sources and the matching article labels. The rose pyramid is a tracker-specific mark. The [artist wordmark](https://alyandfila.com/wp-content/uploads/2025/03/logo-white.png) comes from Aly & Fila.

### Show identities and assets

Historical GDJB uses one entry per broadcast date with a null number. Prefer dated [official descriptions](https://gdjb.podbean.com/) over upload dates. For earlier years and missing lists compare [CueNation](https://cuenation.com/?page=cues&folder=gdjb) and [MixesDB](https://www.mixesdb.com/w/Category:Global_DJ_Broadcast). Choose a single edition or combine complementary parts in hour order. Keep source URLs. Exclude commercials, bonus compilations and duplicate sets. Conflicting listings were counted once on 2003-03-20, 2003-04-07, 2003-06-09 and 2004-12-20. Revisit these dates if stronger evidence appears.

The earliest dated credits use CueNation’s March 26, 2002 WMC listing. Before March 2005 treat lists as partial and Mondays as regular for streaks. Off-day specials count toward rankings only for their own plays and cannot extend a streak. From March 24, 2005 through 2024 Thursday coverage has gaps on 2005-10-27, 2008-12-25 and 2017-12-21. These are missing credits, not confirmed cancellations. Keep the automatic retry baseline at January 2, 2025. After verified historical corrections regenerate statistics and review the annual fixtures in scripts/archive.test.mjs.

Modern GDJB uses the Thursday broadcast date in America/New_York. The initial import covers 103 weeks starting January 2, 2025, with 1,659 plays in 2025 and 1,618 through December 17, 2026. Older descriptions came from the [podcast archive](https://gdjb.podbean.com/). Exclude the [Afterdark compilation](https://gdjb.podbean.com/e/afterdark2025/) because its two halves are already present. The [cover](https://pbcdn1.podbean.com/imglogo/image-logo/753195/GDJB-WEEKLY-COVER-ART_cmaqfm.jpg) and [artist mark](https://www.markusschulz.com/logo.png) are stored locally.

The daily updater reads the [official feed](https://feed.podbean.com/gdjb/feed.xml). Wednesday through Saturday publications map to that Thursday, including the early Christmas 2025 upload. Imports wait for the scheduled end. A missing or malformed list leaves the first gap due for retry while later weeks can still load. Check workflow warnings for skipped entries. If a gap ages out of the rolling feed, recover its description from Podbean and use `gdjbEpisode` with the broadcast date, episode URL, title and description. Only matching lists can resolve previously unknown tracks automatically. Run the snapshot check after repairs.

`TranceShows.windowFor` orders enabled shows and returns at most two show IDs. The first visible pair starts at the first upcoming show when possible. Shows without an upcoming episode precede it in last-air-date order. Clamp the start index to the first or last complete pair. If navigation is possible in only one direction, keep the other arrow visible and disabled. Hide both when all shows fit. Outside the current year cards show only names and logos. One show fills the width. Two reserve the same side space as three or more. The browser skips the turn animation when the visitor prefers reduced motion. Calendar cards and weekly rows consume the same selection. Statistics consume all enabled IDs.

Register each show in [shows.js](shows.js) with its first air date, optional final date, usual weekday, host column and local marks. The shared host column links successors on the timeline only. The year’s shows remain separate in the statistics. Only active shows belong in `data/shows.json` and need a scheduler and official collection logic. Define a distinct accent in [styles.css](styles.css) and bind it to `[data-show]`. Headings, buttons, episodes, popovers and play histories inherit that color. For additional series, light coral (#FF9FA8) and soft gold (#F2D275) are starting points to test against the dark surface. Preserve the common meanings of the red live indicator, Spotify green, award icons and amber feature tags.

The local marks identify their respective shows and artists. The [ASOT emblem](https://www.astateoftrance.com/wp-content/themes/asot/media/images/logo.png) and [Armin wordmark](https://www.astateoftrance.com/wp-content/uploads/2025/02/NEW-LOGO-AVB-OCT-2015-PNGwhite.png) come from ASOT. The [Above & Beyond wordmark](https://www.biggerthanallofus.com/logo.svg) accompanies the historical [TATW](https://www.freezenet.ca/wiki/index.php?title=File:Trance_Around_The_World_show_logo.jpg) and [Group Therapy Radio](https://www.freezenet.ca/wiki/index.php?title=File:Group_Therapy.jpg) badges archived by Freezenet. The Pages build copies `marks/` with the scripts.

## 2001–2009 archives

The import adds 439 ASOT broadcasts and 10,712 tracklist entries. There are 437 numbered episodes, the [May 18, 2001 pilot](https://www.mixesdb.com/w/2001-05-18_-_Armin_van_Buuren_-_A_State_Of_Trance_0000) and the second week of ASOT 300. Both dated specials use a null episode number. Standard show intros in 252 and 300 stay in the tracklists and are excluded from the 10,710 statistical plays.

| Year | ASOT | Broadcasts | Track entries |
| --- | --- | ---: | ---: |
| 2001 | Pilot and 001–028 | 29 | 598 |
| 2002 | 029–078 | 50 | 1,016 |
| 2003 | 079–129 | 51 | 1,110 |
| 2004 | 130–181 | 52 | 1,142 |
| 2005 | 182–229 | 48 | 1,169 |
| 2006 | 230–281 | 52 | 1,215 |
| 2007 | 282–332 | 52 | 1,183 |
| 2008 | 333–384 | 52 | 1,264 |
| 2009 | 385–437 | 53 | 2,015 |

### Early ASOT sources and dates

- Check the [official episode pages](https://www.astateoftrance.com/episode-001/), [MiroPPB tracklists](https://miroppb.com/ASOT/1) and [MixesDB broadcast index](https://www.mixesdb.com/w/Category%3AA_State_Of_Trance_%28Show%29) together. Each entry links to its sources. Some archives list extra sets or omit credits. These years use Spotify searches. No matching full official YouTube broadcasts were verified at import.
- The first 16 numbered episodes aired on Fridays. [Episode 017](https://miroppb.com/ASOT/17) moved to Thursday. Keep the weekly run dates in `earlyAsotDate` aligned with the archive tests. The [2004 Year Mix](https://www.astateoftrance.com/episode-182-yearmix-2004/) aired January 6, 2005. Episode 183 followed on February 10.
- [023](https://www.astateoftrance.com/episode-023/) is the Golden set in Stoke-on-Trent. [024](https://www.astateoftrance.com/episode-024/) is the Passion set in Coalville. Use the Golden credits for 023 even if a mirror duplicates 024. The sets following 137 and 169 belong to other programming. The [359 guest sets](https://www.mixesdb.com/w/2008-07-03_-_VA_%40_Amnesia_-_A_State_Of_Trance_359) are part of that extended show.
- Use the linked archives for [223](https://miroppb.com/ASOT/223), [282](https://miroppb.com/ASOT/282) and [366](https://miroppb.com/ASOT/366), which lack matching official posts. Episode 282 is a rebroadcast of 274. The official [409 page](https://www.astateoftrance.com/episode-408-2/) uses a second 408 slug.
- [ASOT 300](https://www.astateoftrance.com/episode-300/) and [part two](https://www.astateoftrance.com/episode-300-part-2/) aired on May 10 and May 17, 2007. [ASOT 400](https://www.astateoftrance.com/episode-400/) is one continuous [72-hour broadcast](https://www.astateoftrance.com/asot-400/) starting April 16, 2009. Its scheduled replays count as plays within that episode.

### Roll back the 2001–2009 import

Use a clean branch. If later data refreshes conflict, abort the revert and reconcile the new data separately.

```sh
archive=$(git log -1 --format=%H --grep='^Complete the ASOT archive from the 2001 pilot through 2009$')
git revert --no-edit "$archive" && npm test && node scripts/check-data.mjs
```

## 2010–2015 archives

The import adds 478 broadcasts and 13,061 tracklist entries. The first [ASOT episode of 2010](https://www.astateoftrance.com/episode-438/) aired on January 7, 2010. Group Therapy starts with [the Bangalore broadcast](https://www.youtube.com/watch?v=i3qOUycE9QE) on November 10, 2012. Earlier Above & Beyond broadcasts appear under TATW. The 2010–2015 figures below describe the original ASOT and ABGT import.

| Year | ASOT | ABGT | Broadcasts | Track entries | Official YouTube recordings | Timestamp links |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| 2010 | 438–489 | — | 52 | 1,177 | 0 | 0 |
| 2011 | 490–541 | — | 52 | 1,247 | 0 | 0 |
| 2012 | 542–593 | 001–008 | 60 | 1,566 | 2 | 1 |
| 2013 | 594–645 | 009–059 | 104 | 2,893 | 24 | 0 |
| 2014 | 646–695 | 060–110 | 104 | 3,002 | 21 | 25 |
| 2015 | 696–746 | 111–162 | 106 | 3,176 | 26 | 27 |

### Early broadcasts and source checks

- Use broadcast dates. A site publication date can fall a day later, and some Group Therapy recordings were uploaded years after airing. The [MixesDB index](https://www.mixesdb.com/w/Category:Group_Therapy_Radio_\(Show\)) and [CueNation](https://cuenation.com/?page=cues&folder=abgt) help check dates, missing credits and guest sets. Use the main Above & Beyond performance on concert dates.
- The guest specials on October 18, 2013 and October 10, 2014 precede [ABGT 050](https://www.youtube.com/watch?v=j1ODunl7Amc) and [100](https://www.youtube.com/watch?v=10utJGbQQLs). Both concerts moved to Saturday. ABGT 149 aired on September 25, 2015 and [150](https://www.youtube.com/watch?v=DDQWoe8AoUs) followed the next day. [Best of 2015](https://www.youtube.com/watch?v=ZPwnbry5iwk) aired on December 25.
- [ASOT 650](https://www.astateoftrance.com/episode-650-live-from-moscow/) and [700](https://www.astateoftrance.com/episode-700-part-one-for-the-fans-by-the-fans/) each cover three Thursdays. Parts two and three use dated entries. Keep the weekly radio lists separate from festival side events, warmups and satellite bonus hours. The [450](https://miroppb.com/ASOT/450), [489](https://miroppb.com/ASOT/489) and [526](https://miroppb.com/ASOT/526) lists illustrate the different sections.
- Early ASOT posts use varied addresses. Preserve the official article URL in `sources` for subsequent ID checks. Countdowns follow air order, which can run in reverse of the [published ranking](https://www.astateoftrance.com/episode-488/). Treat “Unknown Artist” and “Unknown Title” as IDs and keep any known part of the credit.
- At import, 405 broadcasts had tracklists without verified full official videos. The source links inside each tracklist document where the credits came from. Use Spotify searches for identified songs. Only add timestamp links for verified positions in the linked recording.

### Roll back the 2010–2015 import

Start from a clean branch. If later refreshes conflict, abort the revert and reconcile the newer data separately.

```sh
archive=$(git log -1 --format=%H --grep='^Add the 2010 through 2015 ASOT and Group Therapy archives$')
git revert --no-edit "$archive" && npm test && node scripts/check-data.mjs
```

## 2016–2019 archives

The import adds 418 broadcasts and 12,250 tracklist entries. The year picker, histories, first appearances, streaks and annual statistics use the same archive as newer seasons.

| Year | ASOT | ABGT | Broadcasts | Track entries | Official YouTube recordings | Timestamp links |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| 2016 | 747–796 | 163–212 | 105 | 3,088 | 90 | 27 |
| 2017 | 797–846 | 213–263 | 105 | 2,978 | 104 | 174 |
| 2018 | 847–896 | 264–311 | 104 | 3,145 | 101 | 1,780 |
| 2019 | 897–946 | 312–361 | 104 | 3,039 | 104 | 2,676 |

### Broadcast dates and credits

- ASOT 750, 800, 850 and 900 each span three Thursdays. The first part carries the number. Parts two and three use dated entries. The first three parts are documented on the official [750](https://www.astateoftrance.com/episode-750/), [750 part two](https://www.astateoftrance.com/asot-750-part-two/) and [750 part three](https://www.astateoftrance.com/episode-750-part-three/) pages.
- The [Wembley performance](https://www.mixesdb.com/w/2015-11-13_-_Above_%26_Beyond_%40_Wembley_Arena%2C_London_%28Group_Therapy_Radio%2C_2016-01-01%29) aired on January 1, 2016. [ABGT 163](https://tranceattack.net/group-therapy-163/) aired January 8 even though the video appeared later. The [second Best of 2016](https://www.youtube.com/watch?v=wmbk0Uhbbf0) is filed under December 30, 2016.
- [ABGT 200](https://www.youtube.com/watch?v=cS6Hi2Avoww) and [300](https://www.youtube.com/watch?v=Oi0sVRZ_49c) moved to Saturday. [ABGT 249](https://tranceattack.net/group-therapy-249/) and [250](https://www.youtube.com/watch?v=CMXiCR2gQw0) aired on consecutive days in September 2017. The archive also includes both Journey to ABGT300 broadcasts, the [2019 Summer Special](https://www.youtube.com/watch?v=S91yZ_K7w8U) and [Journey to ABGT350](https://www.youtube.com/watch?v=IqAi_EjrWwQ).
- The 2017 and 2018 Year Mix credits combine the [846](https://miroppb.com/ASOT/846) and [896](https://miroppb.com/ASOT/896) lists with the corresponding [2017](https://music.apple.com/us/album/a-state-of-trance-year-mix-2017/1317127985) and [2018](https://music.apple.com/us/album/a-state-of-trance-year-mix-2018-dj-mix/1444951885) editions. [845](https://miroppb.com/ASOT/845) includes a prior-year recap and a closing track. [945](https://www.astateoftrance.com/asot945-top-50-countdown/) counts only the broadcast top 50 in countdown order.
- Use the timed list once for ABGT 269. [ASOT 873](https://www.astateoftrance.com/a-state-of-trance-episode-872-2/) uses the second 872 slug and the video adds Estiva’s guest set. End ASOT 931 at Rapid Eye, before the unrelated repeated numbering on the article.

At import, 19 broadcasts had tracklists without verified full official videos. These use the ASOT pages for 747–756 including all three parts of 750, MixesDB for Wembley, and TranceAttack for ABGT [164](https://tranceattack.net/group-therapy-164/), [168](https://tranceattack.net/group-therapy-168/), [249](https://tranceattack.net/group-therapy-249/), [301](https://tranceattack.net/group-therapy-301/), [302](https://tranceattack.net/group-therapy-302/) and [303](https://tranceattack.net/group-therapy-303/). Links appear inside the tracklist. Many earlier descriptions have numbered credits without times. Add timestamps only when the matching recording supplies them.

### Roll back the 2016–2019 import

Start from a clean branch. If later data refreshes conflict, abort the revert and reconcile the newer snapshots separately.

```sh
archive=$(git log -1 --format=%H --grep='^Add the 2016 through 2019 ASOT and Group Therapy archives$')
git revert --no-edit "$archive" && npm test && node scripts/check-data.mjs
```

## Earlier archives

The 2020–2023 import adds 419 broadcasts with 12,555 tracklist entries. The dates below refer to broadcasts. Video publication dates can be later. Every episode links to its official recording. There are 11,612 chapter links at import. Credits without a usable time remain visible.

| Year | ASOT range | ABGT range | Notes |
| --- | --- | --- | --- |
| 2020 | 947–997 | 362–413 | ASOT 950 spans three weeks. [Part 1](https://www.astateoftrance.com/a-state-of-trance-950-pt-1/) carries the number. [Part 2](https://www.astateoftrance.com/asot950-pt-2/) and [Part 3](https://www.astateoftrance.com/asot950-pt-3/) are dated specials. ABGT 400 [aired September 26](https://www.youtube.com/watch?v=IRyR2ZvQIXE). |
| 2021 | 998–1049 | 414–465 | [ABGT 450](https://www.youtube.com/watch?v=oUq9Io3hXKc) on September 4 shares a week with 449. Two December specials followed 465. |
| 2022 | 1050–1101 | 466–509 | Eight Friday specials include the two Weekenders, both Journey episodes and both year-end shows. [ABGT 500](https://www.youtube.com/watch?v=JEqySVgNkIA) aired Saturday, October 15. |
| 2023 | 1102–1153 | 510–559 | ABGT 550 was a regular Friday show. The two Best of 2023 specials aired December 22 and 29. |

### Sources and exceptions

- Use official ASOT articles and channel chapters together. Some early descriptions put timestamps after the credit. Ignore duplicate chapters, invalid times and timestamps beyond the video duration. Preserve the published radio sequence when there are no individual video chapters.
- [ASOT 992](https://www.youtube.com/watch?v=UlMe3xXqvck) uses the recording and [supplementary credits](https://miroppb.com/ASOT/992). The original page shows 1100. [ASOT 1098](https://www.youtube.com/watch?v=A-wArtkftDI) uses the recording because the article repeats 1099. [ASOT 988](https://www.astateoftrance.com/asot988/) lists the same guest set twice. Count it once.
- The [ASOT 1000 poll](https://www.astateoftrance.com/asot1000/) covers a much longer countdown. Only the [final 50](https://www.mixesdb.com/w/2021-01-21_-_Armin_van_Buuren_-_A_State_Of_Trance_1000_%28ASOT_Top_1000_-_Final_50%29) belong to the saved broadcast. [ASOT 1049](https://miroppb.com/ASOT/1049) uses the [2021 Year Mix](https://music.apple.com/us/album/a-state-of-trance-year-mix-2021-dj-mix-mixed-by/1596328374). ADE streams can contain additional performances outside the published radio list.
- [ABGT 488](https://www.youtube.com/watch?v=k92eE50dexE) has no list in its video description. The [radio list](https://tranceattack.net/group-therapy-488/) and [official mix](https://music.apple.com/us/album/group-therapy-488-dj-mix/1631680980) supply the credits. [ABGT 506](https://www.youtube.com/watch?v=u1yw6JYnwsw) lists 28 additional Grafix tracks without individual times. Do not transfer album timings to video links.

### Adding an earlier year

1. Work on a branch based on the latest `main`. Preserve existing episodes, announcements and the schedule. Check official video IDs, channels, broadcast dates, track credits, labels, guest sets and per-track timestamps. Use the broadcast date and a null number for extra parts or unnumbered specials.
2. Add the year’s expected episode ranges and any moved dates or specials in [archive.test.mjs](scripts/archive.test.mjs). Check unusual WordPress addresses in `asotUrl`. Pin only verified official editions. The timeline starts at the earliest debut of a show in the episode archive and extends through at least the next local calendar year. Each yearly dot indicates saved broadcasts. Consecutive rows sharing a host column connect when the finale and debut dates match.
3. Check unidentified plays. Rebuild `data/stats.json` with `aggregateStats` and the same new `updatedAt` saved in `data/shows.json`. Preserve `checkedAt` unless the scheduled source check actually ran. Verify that existing annual totals have not changed.
4. Run `npm test` and `node scripts/check-data.mjs`. Check desktop and mobile year navigation, both remix modes, histories and links. Commit the archive and its tests together so it can be reverted independently.

### Roll back the 2020–2023 import

The picker has a [separate commit](https://github.com/lgprgr/trance-broadcast-tracker/commit/a336453). To keep it and remove the four added years, test the following in a clean checkout of the updated branch.

```sh
archive=$(git log -1 --format=%H --grep='^Add the 2020 through 2023 ASOT and Group Therapy archives$')
git revert --no-edit "$archive" && npm test && node scripts/check-data.mjs
```

If later automated updates conflict, run `git revert --abort` and reconcile the data in a separate branch. Publish the checked revert with `git push origin main`.

## 2024 archive

ASOT 1154–1205 aired on Thursdays. Group Therapy 560–609 includes [ABGT 600](https://www.youtube.com/watch?v=886D7uuD4sY), recorded on Saturday, October 19 in Mexico City. The video was posted eight days later. Keep the Friday [Journey to ABGT600, Part 2](https://www.youtube.com/watch?v=EyWp8crDWZo) and the Saturday concert in the same week. The other specials are [Part 1](https://www.youtube.com/watch?v=kriGrLbfo4s) on October 11 and [Best of 2024, Part 1](https://www.youtube.com/watch?v=SEiQg1mJvJM) on December 27.

- The import used ASOT’s episode pages and verified recording descriptions. [ASOT 1163](https://www.youtube.com/watch?v=1hsRmyOxtz0) uses the channel’s chapters. [ASOT 1195](https://www.astateoftrance.com/listen-now-asot-1195/) covers the radio tracklist within the ten-hour ADE stream. Its set times do not identify individual tracks.
- [ABGT 580](https://www.youtube.com/watch?v=zooKP2mzJcc) repeats the same chapter list twice. Count it once. ABGT 599 uses the [official DJ mix](https://music.apple.com/us/album/group-therapy-599-dj-mix/1772044223). No full YouTube recording was verified for that episode. ABGT 600 uses the [published set list](https://watchthedj.com/djvideos/above-beyond--live-at-group-therapy-600-x-hipdromo-de-las-amricas-mexico-city-abgt600-2024) for the main concert. Only chapters from verified official videos supply YouTube time links.
- Some ASOT articles append a named credit to an ID. The original credit and article link are stored in `resolution` when the replacement is clear. Ambiguous entries stay in the ID review queue.

### Roll back 2024

The 2024 import is separate from the [current-year display change](https://github.com/lgprgr/trance-broadcast-tracker/commit/bd9c570). The steps below apply to the [original import](https://github.com/lgprgr/trance-broadcast-tracker/commit/eb68f37). Later changes, including the statistics correction in 20261216.3, touch the same files. Test the revert in a separate checkout before publishing.

```sh
archive=$(git log -1 --format=%H --grep='^Add the 2024 ASOT and Group Therapy archive$')
git revert --no-edit "$archive" && npm test && node scripts/check-data.mjs
```

If later data changes conflict, use `git revert --abort` to keep those changes intact. After a successful rollback and checks, `git push origin main` redeploys the site.

## 2025 archive

The saved snapshot includes ASOT 1206–1257 and ABGT 610–658. Group Therapy also aired [Best of 2024, Part 2](https://www.youtube.com/watch?v=G9LBMm3u344), [Anjuna25](https://www.youtube.com/watch?v=bqmcdmNU2wI) and [Best of 2025, Part 1](https://www.youtube.com/watch?v=KyygJwUyktc). Specials use their dates as identifiers. The year selector reads the generated statistics automatically.

The initial import matched each broadcast to the official recording. ASOT used the numbered articles, the official [Year Mix list](https://www.astateoftrance.com/a-state-of-trance-year-mix-2025-tracklist/) and video chapters, including [1239](https://www.youtube.com/watch?v=jTrDP9XX1pQ) and [1240](https://www.youtube.com/watch?v=kNOzAUDEDsE). The Top 50 countdown follows broadcast order. Group Therapy used the channel’s chapter lists. Three broadcasts needed additional sources.

| Episode | Tracklist coverage |
| --- | --- |
| ASOT 1248 | The [ADE recording](https://www.youtube.com/watch?v=K68WmN_vseQ) lists DJ sets. The October 23 radio portion uses the [DJ mix](https://music.apple.com/us/album/asot-1248-a-state-of-trance-episode-1248-dj-mix-ade-special/1848401946) and [radio log](https://cuenation.com/?filename=Armin+van+Buuren+-+A+State+of+Trance+1248.cue&folder=asot&page=tracklist). Festival sets outside the radio programme are excluded. |
| ABGT 622 | [DJ mix](https://music.apple.com/us/album/group-therapy-622-dj-mix/1806670221) and [MixesDB](https://www.mixesdb.com/w/2025-04-04_-_Above_%26_Beyond%2C_Signum_-_Group_Therapy_Radio_%28ABGT_622%29), including Signum’s guest set. |
| ABGT 656 | [DJ mix](https://music.apple.com/us/album/group-therapy-656-dj-mix/1858660537) and [MixesDB](https://www.mixesdb.com/w/2025-12-05_-_Above_%26_Beyond%2C_Kasablanca_-_Group_Therapy_Radio_%28ABGT_656%29), including Kasablanca’s guest set. |

These editions differ from the videos. Never transfer their elapsed times to YouTube. The archive tests check weekly coverage, specials, recording identities and chapter order. Run `npm test` and `node scripts/check-data.mjs` after corrections. ID reviews and label lookups include older years automatically.

### Roll back 2025

The original import is one commit immediately after [20261216.2](https://github.com/lgprgr/trance-broadcast-tracker/tree/20261216.2). The following procedure applies to that original snapshot. Later integrations including 2024 share the same data files, so revert those changes first if restoring the original release.

```sh
archive=$(git log --diff-filter=A -1 --format=%H -- scripts/archive.test.mjs)
git revert --no-edit "$archive" && npm test && node scripts/check-data.mjs
```

After both checks pass, run `git push origin main` to redeploy. If later data updates conflict, abort with `git revert --abort` and preserve those updates when preparing a selective rollback.

## Historical utilities

These scripts use `curl` and rewrite the saved files. Run them only in a disposable copy for a specific maintenance task. Neither is part of the daily workflow.

- [`npm run backfill-2026`](scripts/backfill-2026.mjs) imports fixed historical ranges, ASOT 1258–1306 and ABGT 659–706, plus the January 2 special *Best of 2025 Part 2*. The special counts toward 2026 and does not advance the numbered schedule. The script replaces matching tracklists and can discard timestamps or recording metadata. It is not a full rebuild of today’s archive.
- Spotify searches are generated in the browser by `TranceStats.spotifySearch`. Store artist and full version title only. The snapshot validator rejects stored Spotify URLs on tracks. Keep the album credits used as evidence for ID resolution separate from listening links.

## Publish a stable version

1. Run the tests and snapshot check. Preview the tracker on desktop and mobile. Check a tracklist, both Spotify modes, the YouTube timestamps and the merged and unmerged play histories.
2. Add a summary to [CHANGELOG.md](CHANGELOG.md). Use `YYYYMMDD` for the first stable tag of the day and `YYYYMMDD.2`, `YYYYMMDD.3` and so on for subsequent releases. Preserve existing tags.
3. Fetch `origin/main` and the tags. Check `git ls-remote --tags origin "refs/tags/$(date +%Y%m%d)*"` for collisions. Reconcile any newer automated commits and repeat the checks if the snapshot changed. Commit the release changes on `main`. Check `git status -sb` and `git log -1 --oneline`, then use the following commands for the first release of the day. For a later release, set `version` to the full suffixed tag instead.

```sh
version=$(date +%Y%m%d)
git tag -a "$version" -m "Trance Broadcast Tracker $version (stable)"
git push --atomic origin main "refs/tags/$version"
```

4. Verify the remote tag object with `git ls-remote --tags origin "refs/tags/$version*"`. The peeled `^{}` entry must match the release commit. Verify the [deployment](https://github.com/lgprgr/trance-broadcast-tracker/actions/workflows/pages.yml) and open the footer link on the [live site](https://lgprgr.github.io/trance-broadcast-tracker/). A tag-only push does not trigger deployment. In that case, run **Deploy Trance Broadcast Tracker** on `main` or wait for the next successful update.

The badge uses the highest version-sorted date tag reachable from `main`. It identifies the latest stable release even when later changes have been deployed. The private npm package version and the data timestamps are independent of this badge.
