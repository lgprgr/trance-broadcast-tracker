# Trance Broadcast Tracker · Developer handoff

[Live site](https://lgprgr.github.io/trance-broadcast-tracker/) · [Visitor guide](../README.md) · [Maintenance and sources](../MAINTENANCE.md) · [Stable versions](../CHANGELOG.md) · [Actions](https://github.com/lgprgr/trance-broadcast-tracker/actions)

Start here when joining the project or handing a task to an AI assistant. Share this file at the commit you want reviewed, the expected behavior, a reproducible example and any limits on publishing. For a production issue, include the current `main` commit and workflow run. The stable badge can predate the deployed code and data.

## Get a working copy

Use Git and Node.js 24, matching CI. Python 3 is convenient for a local HTTP server. There is no dependency installation, database server, API key or bundler required to run the site.

```sh
git clone https://github.com/lgprgr/trance-broadcast-tracker.git
cd trance-broadcast-tracker
git status -sb
git log -1 --oneline
npm test
node scripts/check-data.mjs
python3 -m http.server 8000 --bind 127.0.0.1
```

Visit [localhost](http://127.0.0.1:8000/) and stop the server with Ctrl+C. Opening the HTML directly can block JSON requests. Use a clean branch for changes. A push to `main` deploys publicly. The scheduled jobs also write to `main`, so fetch again before publishing. Preserve other contributors’ changes and newer episode imports.

**Public repository.** Keep tokens, credentials, private logs, local paths and personal details out of commits, screenshots and issue reports. Use repository secrets for any future authenticated automation. Never place a secret in browser code or published JSON. Treat remote titles, feeds and descriptions as untrusted data. Keep HTML escaping, channel checks and URL allowlists in place. Share a small sanitized fixture for a parsing bug.

## Follow one broadcast

1. [shows.js](../shows.js) registers every series. [data/shows.json](../data/shows.json) holds only active schedules. [schedule.js](../schedule.js) computes source-local slots and converts instants for visitors. Detroit time controls the collection job, independently of the shows.
2. [updateData](../scripts/update-data.mjs) checks announcements, rechecks recent credits and collects finished episodes through `episodeSources`. It then checks recording durations and chapters, [Mixcloud](../scripts/recordings.mjs) and unresolved credits. Inspect the run summary for partial failures even if the job succeeded.
3. [data/episodes.json](../data/episodes.json) is the durable archive. On a content change, `aggregateStats` rebuilds [data/stats.json](../data/stats.json). The job validates before committing. The [Pages workflow](../.github/workflows/pages.yml) validates the compact public copy again. A separate job enriches [release information](../scripts/update-track-info.mjs). See [track information](../MAINTENANCE.md#track-information) for the separate recent and archive queues, timing and cursor recovery. Run `node scripts/check-data.mjs` to rebuild and compare statistics, check every identified episode credit and both annual remix modes with all shows enabled, and report release coverage. This checks internal consistency. Source accuracy still depends on the publisher’s credits.
4. [index.html](../index.html) loads deferred scripts in dependency order. Shared modules expose globals to [app.js](../app.js) and are also imported by Node tests. `sync` polls the schedule and fetches the matching archive and statistics when their version changes. `renderYear` updates the selected view. `tick` maintains the clock independently of imports.

| Show | Regular source-local slot | Collection and identity |
| --- | --- | --- |
| ASOT | Thursday 20:00 Amsterdam | Official episode article, verified YouTube announcements and recordings. Numbered sequence with dated exceptions such as the pilot. |
| ABGT | Friday 19:00 London | Official feed and YouTube recordings. Numbered shows and separately retried specials. A seasonal title can refer to a different year from its air date. |
| GDJB | Thursday 12:00 New York | [Podbean importer](../scripts/gdjb.mjs). Thursday date identifies a broadcast. A later week can arrive first. The first gap remains due. |
| TATW | Historical, ended November 2012 | Saved archive only. Shares the Above & Beyond column with ABGT. Preserve separate statistics and avoid counting the Bangalore closing set twice. |

A verified announcement can override the regular time. Each active weekly show has a `slot` in `shows.js`. The default duration is two hours. See [adding a show](../MAINTENANCE.md#adding-a-show) for collector contracts, date-based sequences and the required checks. A missing tracklist after airtime remains pending. The browser can project the next weekly slot without inventing episode numbers. See [announcement and holiday rules](../MAINTENANCE.md#broadcast-status) and [GDJB source exceptions](../MAINTENANCE.md#show-identities-and-assets).

## Data contracts and safe corrections

| Invariant | Why it matters |
| --- | --- |
| Episode key is `show` plus `number ?? date` | Several shows share dates. GDJB and unnumbered specials use `null`. A display-only `specialNumber` does not advance the series. Dates are broadcast-local `YYYY-MM-DD` strings. |
| Each `tracklist` retains source order | Positions in histories and ID evidence are one-based. Keep repeated plays, placeholders and standard ASOT theme rows. Exclude those themes from statistics. Chapter offsets are seconds within the verified recording. |
| `checkedAt` records a source check | A successful no-change check may update only this field. A manual data correction should preserve it. |
| `shows.updatedAt` equals `stats.updatedAt` | This value versions the three core files. A recording link correction also requires a new version so open tabs fetch it. Total annual episode counts must equal the archive length. |
| `track-info.json` loads separately | Missing metadata can suppress release facts without blocking the main page. Use a verified release URL and date. Do not infer release dates from air dates. |

For a correction, capture the source URL, show, date, episode and affected positions. Check the relevant [historical notes](../MAINTENANCE.md#trance-around-the-world) and [ID evidence rules](../MAINTENANCE.md#reviewing-ids). Edit the source record, fix the parser if needed, then rebuild derived data. Keep schedule pointers consistent if a date or number changes. Do not run the network updater just to recalculate totals.

Run this **write operation** in a separate working copy after editing the archive. It regenerates statistics and advances the shared version. It leaves the check time alone.

```sh
node --input-type=module <<'JS'
import { readFileSync, writeFileSync } from "node:fs";
import { aggregateStats } from "./scripts/update-data.mjs";
const read = name => JSON.parse(readFileSync("data/" + name + ".json", "utf8"));
const shows = read("shows");
shows.updatedAt = new Date().toISOString();
const stats = aggregateStats(read("episodes"), shows.updatedAt);
for (const [name, value] of Object.entries({ shows, stats })) {
  writeFileSync("data/" + name + ".json", JSON.stringify(value, null, 2) + "\n");
}
JS
node scripts/check-data.mjs
npm test
git diff --stat
```

Statistics include the stored broadcast years plus the snapshot year and next year. The info panel indexes labels, first plays per selected show and streaks once for the active selection. Validate new release sources against `TranceInfo.validReleases` before publication. Check the affected year before and after. Explain unexpected changes in other years before committing. A fresh clone contains the archive. Historical utilities replace selected ranges and cannot reconstruct today's archive from scratch.

## Browser behavior and change map

| Task | Read and preserve |
| --- | --- |
| Timeline and navigation | [timeline.js](../timeline.js) builds the full year axis through at least next year. The show filters remove lanes without changing the axis. Logo jumps respect `archiveFrom`. Keep arrow keys, Home, End and focus handling. Browser-local New Year selects the new year. |
| Show selection and carousel | `renderShowSwitches` starts all shows enabled and keeps one enabled globally. A year can have no matching shows. `windowFor` orders finished lanes by last air date, then active lanes by next start. `renderShows` and `renderTracklists` share a bounded two-column window. Rankings include every enabled show available that year. |
| Tracklists | `TranceShows.calendar` groups by Monday and handles multiple entries in a week. `renderTracklists` creates panels lazily and restores expanded episodes on snapshot refresh. Check the 2012 handover and a three-show year after changing layout. |
| Links and settings | `setupStreams` stores independent choices in `streamOptions`. `spotifyMode` stores App or Web. Show selection and ranking filters are in-memory. `upcomingLinks` handles live players and `replayLinks` places recordings and multipart menus on episode rows. DI.FM schedules are in the footer. See [listening links](../MAINTENANCE.md#listening-links) for `spotifySearch` and `rankingChapters`. Check that each Spotify search includes the full version title in both modes. Album evidence for ID resolution stays separate. |
| Rankings and search | [stats.js](../stats.js) projects counts to enabled shows, filters IDs and optionally merges recognized suffixes. `playRange` caps the preferred minimum of five at the highest available count. Ties use competition ranking. Search runs after ranking and includes variant names. A single remix retains its full title. |
| Incorrect song match | Compare normalized artist and full title, then grouped base title. Keep the raw fallback for symbol-only titles. IDs stay separate by occurrence. Compare `playHistory` with the exact selected versions and show counts. Rebuild statistics if the stored identity changes. |
| Badges and popovers | [track-info.js](../track-info.js) builds version activity and annual standings. Earlier years can contribute streaks. Later years cannot alter closed standings. A numbered gap or missing GDJB Thursday breaks continuity. The ranking trophy follows the selected remix mode even for a merged row containing a single version. Multi-version headings only qualify for the trophy. See [visitor rules](../README.md) for thresholds and icon priority. |
| Layout and branding | [styles.css](../styles.css) controls show accents, breakpoints, focus and motion. Preserve the centered disabled carousel edge and stable space for media controls. The SVG, PNG icons, preview and marks must be copied by Pages. Update the guide screenshot when its example changes. |

## Diagnose before changing code

Start with the smallest layer that reproduces the issue. Record the selected year, active shows, visible pair, filter settings, browser time zone and viewport. Include the air date, source link, expected and actual result. Check an uncached tab to distinguish saved preferences from data issues.

```sh
git fetch origin main --tags
git log -5 --oneline origin/main
git tag --merged origin/main --sort=-version:refname
gh run list --branch main --limit 10
```

The last command uses an authenticated GitHub CLI. The [Actions page](https://github.com/lgprgr/trance-broadcast-tracker/actions) shows the same runs. Inspect each job’s summary and warnings. A failed deploy and a failed import need different remedies.

| Symptom | First check | Next action |
| --- | --- | --- |
| Blank page or stale year | Browser console and Network panel. Verify the project path and JSON responses, including status and content type. | Compare `updatedAt` and episode totals, reload after deployment, then validate a local checkout of the deployed revision. |
| Source check ran but data is old | Compare `checkedAt` with `updatedAt`. Inspect the first missing slot, scheduled end and official publication. | For changed markup add a small parser fixture. Preserve the last valid episode and retry. For an expired GDJB feed gap consult the podcast archive. |
| Statistics disagree | Match year, selected shows, remix mode, minimum, ID visibility and query. Count exact source positions. | Run the snapshot check. A passing stored aggregate with incorrect visible results points to filtering, grouping or rendering. |
| Missing media | Check service preferences, approved host, matching episode and recording duration. | Inspect the provider separately. DI.FM links are schedules. A Mixcloud outage should preserve older links. Check `chaptersChecked` and the official description. Recent recordings can receive later chapters for 14 days. |
| Push rejected or newer automated commit | Fetch and compare `HEAD` with `origin/main`. | Reapply the intended changes to the latest archive and regenerate totals. Avoid force pushes or copying old snapshots over new episodes. |
| Deploy succeeds but asset is missing | Inspect the public staging list and the deployed URL, including filename case. | Add the file to Pages staging, redeploy and verify over HTTP. A local file can exist without being deployed. |

## Verification and recovery

- Run `npm test` and `node scripts/check-data.mjs`. For a focused check, use `node --test scripts/schedule.test.mjs scripts/holiday.test.mjs` or the relevant `*.test.mjs`. Keep source tests deterministic with fixtures. A live fetch is a separate integration check.
- Check desktop and narrow mobile screens. Open a numbered tracklist, a dated one and a multipart replay. Compare total and per-show histories in both remix modes. Test Spotify App/Web, a timed YouTube link, the two carousel ends and a disabled service. Check year rollover and a holiday special when touching schedule logic.
- [Workflow details and permissions](../MAINTENANCE.md#automated-updates-and-deployment) cover the daily importer, follow-up metadata job and Pages. [Troubleshooting](../MAINTENANCE.md#troubleshooting) covers failed runs. A documentation-only push to `main` still runs Pages.
- For code regressions, start from current `main` and use `git revert` on the specific change in a repair branch. For data regressions, restore only the affected records, preserve subsequent imports and rebuild the snapshot. Test before publishing. Historical rollback examples describe the original imports and can conflict with subsequent edits.
- For a stable release, follow the [annotated tag procedure](../MAINTENANCE.md#publish-a-stable-version). To compare against this handoff’s baseline in isolation, use `git worktree add --detach ../tbt-baseline 20261218`. Keep existing release tags immutable.
