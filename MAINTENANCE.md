# Maintaining Trance Calendar

[Visitor guide](README.md) · [Stable versions](CHANGELOG.md) · [Workflow runs](https://github.com/lgprgr/trance-calendar/actions)

The site serves static files from GitHub Pages. The updater collects episode data from the official sources. The browser reads published JSON, calculates the local schedule and applies the selected filters.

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

Run this read-only check after importing data or changing an aggregation rule. It verifies the shared version and compares the saved statistics with a fresh calculation.

```sh
node --input-type=module <<'JS'
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { aggregateStats } from "./scripts/update-data.mjs";

const load = name => JSON.parse(readFileSync("data/" + name + ".json", "utf8"));
const shows = load("shows");
const episodes = load("episodes");
const stats = load("stats");
assert.equal(shows.updatedAt, stats.updatedAt);
assert.deepEqual(stats, aggregateStats(episodes, shows.updatedAt));
console.log("Verified", episodes.length, "saved episodes");
JS
```

## Files and responsibilities

| File | Role |
| --- | --- |
| [index.html](index.html), [styles.css](styles.css) | Page structure, controls, responsive layout and footer placeholder. |
| [schedule.js](schedule.js) | Shared weekly slots, local dates, countdown, confirmation expiry and pending episodes. |
| [app.js](app.js) | Local times, year selection, pending episodes, data refresh, tracklists, media links and play histories. |
| [stats.js](stats.js) | Normalization, show selection, remix grouping, filters, first appearances, play matching and Spotify searches. |
| [scripts/update-data.mjs](scripts/update-data.mjs) | Official source checks, parsing, schedule advancement, recording metadata and statistics generation. |
| [data/shows.json](data/shows.json) | Latest saved and next expected numbered episodes, optional announcements, `checkedAt` and `updatedAt`. |
| [data/episodes.json](data/episodes.json) | Saved tracklists, dates, optional broadcast metadata and per-track `startSeconds`. Unnumbered specials use a null episode number. |
| [data/stats.json](data/stats.json) | Generated annual counts by normalized artist and full title, including per-show totals. The browser applies remix grouping later. |

Keep the normalization in `stats.js` and `scripts/update-data.mjs` consistent. A mismatch can make the number of entries in an expanded play history differ from its displayed count. Aggregation changes require regenerating the statistics. A routine check with no new data skips that work.

## Automated updates and deployment

1. [Update episode data](.github/workflows/update-data.yml) runs at `0 18 * * *` in `America/Detroit` or by manual dispatch on `main`. It tests the code, runs the updater and commits changed JSON to `main`. The job needs repository contents write access. If the schedule changes, update `dailyCheck()` in `app.js` and the [README](README.md) too.
2. For each show the updater checks numbered episodes in sequence through the current UTC date. It stops that show at the first missing or inconsistent result. A source failure can leave a pending episode while the other show advances. An inconsistent sequence of episode numbers fails the run.
3. ASOT uses its official episode article. ABGT uses Above & Beyond’s YouTube feed and falls back to an official channel video. The updater checks the Armin van Buuren, ASOT and Above & Beyond stream listings for announcements and missing video links. The daily job requires no Spotify credentials.
4. Up to ten eligible recording records are checked per run. The updater verifies the channel and video ID and skips live or upcoming streams. It matches full credits in YouTube descriptions, ignores invalid times and requires matching counts for repeated tracks. `chaptersChecked` means the description was processed, even if no tracks matched.
5. The same updater reviews unresolved plays, even when no episode was added. A correction advances `updatedAt` and rebuilds the statistics.
6. [Deploy Trance Calendar](.github/workflows/pages.yml) runs on a push to `main` or by manual dispatch on `main`. The update workflow also calls it after pushing data. Unchanged status checks skip deployment. It checks out the current branch tip, stages the public files, inserts the footer version and deploys to GitHub Pages. The Pages source is **GitHub Actions**. Add new public assets to the staging step.
7. A visible tab polls `shows.json` every minute and on returning to the tab. A new `updatedAt` triggers a download of episodes and statistics. The browser checks the statistics version and episode count before replacing the snapshot. Background fetch failures leave the previous snapshot visible.

### Broadcast status

The same scheduled workflow runs `npm run update-data -- --broadcasts-only` on Thursdays and Fridays at minutes 02, 12, 22, 32, 42 and 52 from 17 through 23 UTC. Extra checks at 00:32, 06:32, 12:32 and 15:32 UTC pick up announcements. These runs update only `shows.json`. They leave the full import times, tracklists and statistics alone. Manual dispatch and the daily 6 PM Detroit run always do a full update.

The updater verifies the official channel, title and video ID and rechecks a known watch URL if it disappears from the listing. YouTube’s live flag and end timestamp override the usual duration. A live or waiting observation expires after 30 minutes. If no end is known, use the later of that expiry and two hours from the announced or projected start. An official start replaces the nearest weekly slot. A confirmed end remains in `lastBroadcast` while its tracklist is pending. An old missing tracklist does not justify inventing additional episode numbers.

The browser updates the countdown from its clock and checks the published schedule every minute. GitHub scheduling delays, YouTube availability and special broadcasts outside the monitoring window can delay or prevent a live indication. Exercise the timing scenarios with `node --test scripts/schedule.test.mjs`.

### Reviewing IDs

[scripts/id-resolution.mjs](scripts/id-resolution.mjs) checks gaps of one or two IDs between unique, matching artist and title pairs in the same order and at the same spacing. It preserves known credits, requires a named remix for an unknown remix and rejects conflicting aligned names. It never uses comments or audio recognition.

- Check the ASOT episode article and verified channel descriptions. YouTube chapter times must agree with any saved times in the gap and its two neighbours.
- ASOT album evidence alone needs agreement between the article’s Spotify embed and Apple Music. ABGT Apple Music credits require each duration to match the saved YouTube chapter interval within six seconds.
- [Pinned albums](scripts/official-albums.json) and Apple catalog discoveries must match the official artist, episode, DJ mix and release date within two days. Up to six unpinned episodes per run get catalog searches on a rotating basis.
- Keep the original credit, evidence URLs and check time under `track.resolution` in `data/episodes.json`. Corrections leave the review queue. Unresolved rows in `data/stats.json` have an `occurrence` keyed by show, date, episode and position.

Recent episodes are eligible daily through age 28 days. Older ones rotate by episode number modulo seven against the UTC day number. Three workers take new episodes for up to four minutes. Check the run summary for errors or deferred work. Failures leave those credits unchanged for a future check. To attempt every eligible episode locally, run `npm run update-data -- --review-all-ids` in a disposable checkout. This runs the full updater with a ten-minute ID budget and the same catalog search cap.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Last check advanced, data unchanged | Read the update run summary. The next episode may be in the future or awaiting an official tracklist. |
| Last check did not advance | Check both workflows. A successful check still needs a successful deployment. A deployment alone does not check sources. |
| A show stays pending | Compare its `nextEpisode` number and date with the official source and review run warnings. Skipped numbers, unusual article URLs and changed source formats can block later episodes for that show. |
| A video has no track timestamps | Check the official description, track credits and runtime. The ID review does not replace existing chapter lists. For a corrected description, clear that episode’s `broadcast.chaptersChecked` and old track `startSeconds` values in a disposable copy, run the updater and review the result before publishing. |
| The page reports an update in progress | Reload after deployment. If it persists, verify all three data files came from the same snapshot using the check above. |
| The stable badge is missing or old | Verify the dated tag is pushed, its commit is reachable from `main` and a deployment completed after it was pushed. Local previews omit the badge. |

## Historical utilities

These scripts use `curl` and rewrite the saved files. Run them only in a disposable copy for a specific maintenance task. Neither is part of the daily workflow.

- [`npm run backfill-2026`](scripts/backfill-2026.mjs) imports fixed historical ranges, ASOT 1258–1306 and ABGT 659–706, plus the January 2 special *Best of 2025 Part 2*. The special counts toward 2026 and does not advance the numbered schedule. The script replaces matching tracklists and can discard timestamps or recording metadata. It is not a full rebuild of today’s archive.
- [`npm run enrich-spotify`](scripts/enrich-spotify.mjs) updates legacy `spotifyUrl` fields. It can use `SPOTIFY_CLIENT_ID` and `SPOTIFY_CLIENT_SECRET` for optional lookups. The current interface builds searches from artist and title and ignores these stored URLs. This command is unnecessary for normal use.

## Publish a stable version

1. Run the tests and snapshot check. Preview the calendar on desktop and mobile. Check a tracklist, both Spotify modes, the YouTube timestamps and the merged and unmerged play histories.
2. Add a summary to [CHANGELOG.md](CHANGELOG.md). Use `YYYYMMDD` for the first stable tag of the day and `YYYYMMDD.2`, `YYYYMMDD.3` and so on for subsequent releases. Preserve existing tags.
3. Commit the release changes on `main`. Check `git status -sb` and `git log -1 --oneline`, then use the following commands for the first release of the day. For a later release, set `version` to the full suffixed tag instead.

```sh
version=$(date +%Y%m%d)
git tag -a "$version" -m "Trance Calendar $version (stable)"
git push --atomic origin main "refs/tags/$version"
```

4. Verify the [deployment](https://github.com/lgprgr/trance-calendar/actions/workflows/pages.yml) and open the footer link on the [live site](https://lgprgr.github.io/trance-calendar/). A tag-only push does not trigger deployment. In that case, run **Deploy Trance Calendar** on `main` or wait for the next successful update.

The badge uses the highest version-sorted date tag reachable from `main`. It identifies the latest stable release even when later changes have been deployed. The private npm package version and the data timestamps are independent of this badge.
