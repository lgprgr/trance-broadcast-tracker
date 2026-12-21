# Trance Broadcast Tracker · Developer handoff

[Live site](https://lgprgr.github.io/trance-broadcast-tracker/) · [Visitor guide](../README.md) · [Maintenance and sources](../MAINTENANCE.md) · [Stable versions](../CHANGELOG.md) · [Actions](https://github.com/lgprgr/trance-broadcast-tracker/actions)

Start here when joining the project or handing a task to an AI assistant. Share this file at the commit you want reviewed, the expected behavior, a reproducible example and any limits on publishing. For a production issue, include the current `main` commit and workflow run. The stable badge can predate the deployed code and data.

## Get a working copy

Use Git and Node.js 24, matching CI. Python 3 runs the updater's XML reader and can serve local previews. There is no dependency installation, database server, API key or bundler required to run the site.

```sh
git clone https://github.com/lgprgr/trance-broadcast-tracker.git
cd trance-broadcast-tracker
git status -sb
git log -1 --oneline
npm test
node scripts/check-data.mjs
python3 -m http.server 8000 --bind 127.0.0.1
```

Visit [localhost](http://127.0.0.1:8000/) and stop the server with Ctrl+C. Opening the HTML directly can block JSON requests. Use a clean branch for changes. A push to `main` deploys publicly. The twice-daily updater also writes to `main`, so fetch again before publishing. Preserve other contributors’ changes and newer episode imports.

**Public repository.** Keep tokens, credentials, private logs, local paths and personal details out of commits, screenshots and issue reports. Use repository secrets for any future authenticated automation. Never place a secret in browser code or published JSON. Treat remote titles, feeds and descriptions as untrusted data. Keep HTML escaping, channel checks and URL allowlists in place. Share a small sanitized fixture for a parsing bug.

## Follow one broadcast

Read the [agreed v1.0 specification](../MAIN_UPDATE_WORKFLOW.md) and [operating instructions](../MAINTENANCE.md#automated-updates-and-deployment). See the [source verification record](MAIN_UPDATE_VERIFICATION.md) for the tested samples and remaining runner checks. Read the [YouTube retention limits](MAIN_UPDATE_VERIFICATION.md#youtube-data-and-retention) before changing the collector. The alternative publishers were checked for research only.

1. [shows.js](../shows.js) owns weekly clocks, historical dates and host relationships. [schedule.js](../schedule.js) computes UTC instants from local rules. The active list is independent of visitor preferences. TATW and MI are archive-only.
2. [updateData](../scripts/update-data.mjs) delegates to [main-update.mjs](../scripts/main-update.mjs). [occurrences.mjs](../scripts/occurrences.mjs) prepares slots, matches providers and replenishes the queue. The original four schedules are accepted as input. Activation starts the six new series with two slots each. No old feed import occurs.
3. For a broadcast such as Resonation Radio, YouTube supplies the time and stream. The feed can independently supply the audio and tracklist. For a podcast such as Pure Trance Radio, a release can precede or follow its expected date. A date-only slot falls due the following midnight UTC. Publication evidence stays separate. Both paths share [provider retrieval](../scripts/providers.mjs), [parsing](../scripts/parsers.mjs), [reconciliation](../scripts/reconcile.mjs) and expiry checks.
4. When the first accepted list arrives, the occurrence moves from the show's pending queue to the archive with its ID intact. The existing aggregate runs once per changed snapshot. [snapshot-files.mjs](../scripts/snapshot-files.mjs) stages and validates the complete candidate. Only a validated commit is eligible for publication.
5. The static browser reads the schedule, then the archive and matching statistics on version changes. The staged manifest carries an episode digest to detect equal-length mismatches. Browser time advances prepared events independently. The separate operator page reads sanitized history and public Actions status.
6. [Video refresh](../MAINTENANCE.md#youtube-video-refresh) reuses discovery reads, then rotates through stored IDs. Checkpoints stay with the report. Current titles and durations move through the ignored `data/video-display.json` and a two-day artifact. The browser checks the separate digest and expiry, with a fallback to the original records.

## Data contracts and safe corrections

| Invariant | Why it matters |
| --- | --- |
| Legacy key is `show` plus `number ?? date`. New episodes use `id` | Use `originalDate` for regular slot occupancy. Extras have distinct provider-derived IDs. Several shows share dates. GDJB and unnumbered specials use `null`. A display-only `specialNumber` does not advance the series. Dates are broadcast-local `YYYY-MM-DD` strings. |
| Each `tracklist` retains source order | Positions in histories and ID evidence are one-based. Keep repeated plays, placeholders and standard ASOT theme rows. Exclude those themes from statistics. Chapter offsets are seconds within the verified recording. |
| `checkedAt` records a source check | On a no-change run the report and temporary display file can advance. Pages overlays the check time on the staged manifest. A manual data correction should preserve it. |
| `shows.updatedAt` equals `stats.updatedAt` | This value versions the three core files. A recording link correction also requires a new version so open tabs fetch it. Total annual episode counts must match the non-cancelled archive. |

For a reported credit or edition, use [monitor review](../MAINTENANCE.md#reviewing-warnings-and-correcting-tracks). The manual workflow protects individual fields in `manualCredit` or an episode preference in `manualEdition`. Keep the automatic source evidence, review data and list signature together. Test changes with `node --test scripts/reviews.test.mjs` and exercise `saveReviews` on a disposable copy.

For a correction outside the monitor, capture the source URL, show, date, episode and affected positions. Check the relevant [historical notes](../MAINTENANCE.md#trance-around-the-world) and [ID evidence rules](../MAINTENANCE.md#reviewing-ids). Edit the source record, fix the parser if needed, then rebuild derived data. Set `manual: true` on corrected rows or the occurrence for a whole-list lock. The automatic list signature also detects edited rows. Preserve evidence, original slot and the legacy coverage anchor if a date or number changes. Do not run the network updater just to recalculate totals.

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

Statistics include the stored broadcast years plus the snapshot year and next year. The info panel indexes labels, first plays per selected show and streaks once for the active selection. Classic uses the earliest archived play of the exact version across all shows, even disabled shows. Check the affected year before and after. Explain unexpected changes in other years before committing. A fresh clone contains the full saved archive.

## Browser behavior and change map

| Task | Read and preserve |
| --- | --- |
| Timeline and navigation | [timeline.js](../timeline.js) builds the full year axis through at least next year. The logos toggle shows in place. Disabled shows keep their rows with gray logos, lines and dots. Keep arrow keys, Home, End and focus handling. Browser-local New Year selects the new year. |
| Show selection and carousel | All shows start enabled. `timeline.select` locks the last available selection for the viewed year. Years with no available enabled show are dimmed and skipped by keyboard navigation. Changing years preserves show selections. `windowFor` orders finished lanes by last air date, then active lanes by next start. `renderShows` and `renderTracklists` share a bounded two-column window. Rankings include every enabled show available that year. |
| Tracklists | `TranceShows.calendar` groups by Monday and handles multiple entries in a week. `renderTracklists` creates panels lazily and restores expanded episodes on snapshot refresh. Check the 2012 handover and a three-show year after changing layout. |
| Links and settings | `setupStreams` stores independent choices in `streamOptions`. `spotifyMode` stores App or Web. Show selection and ranking filters are in-memory. `upcomingLinks` handles live players and `replayLinks` places recordings and multipart menus on episode rows. See [listening links](../MAINTENANCE.md#listening-links) for `spotifySearch` and `rankingChapters`. Check that each Spotify search includes the full version title in both modes. Album evidence for ID resolution stays separate. |
| Rankings and search | [stats.js](../stats.js) projects counts to enabled shows, filters IDs and optionally merges recognized suffixes. `playRange` caps the preferred minimum of five at the highest available count. Ties use competition ranking. Search runs after ranking and includes variant names. A single remix retains its full title. |
| Incorrect song match | Compare normalized artist and full title, then grouped base title. Keep the raw fallback for symbol-only titles. IDs stay separate by occurrence. Compare `playHistory` with the exact selected versions and show counts. Rebuild statistics if the stored identity changes. |
| Badges and popovers | [track-info.js](../track-info.js) builds version activity and annual standings. Earlier years can contribute streaks. Later years cannot alter closed standings. A numbered gap or missing scheduled GDJB week breaks continuity. The ranking trophy follows the selected remix mode even for a merged row containing a single version. Multi-version headings only qualify for the trophy. See [visitor rules](../README.md) for thresholds and icon priority. |
| Layout and branding | [styles.css](../styles.css) controls show accents, breakpoints, focus and motion. Preserve the centered disabled carousel edge and stable space for media controls. The SVG, PNG icons, preview and marks must be copied by Pages. |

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
| Missing media | Check service preferences, approved host, matching episode and recording duration. | Review the provider result, the selected timing source and the corresponding source position. Only verified YouTube replays support timed links. Existing historical recordings remain available. |
| Push rejected or newer automated commit | Fetch and compare `HEAD` with `origin/main`. | Reapply the intended changes to the latest archive and regenerate totals. Avoid force pushes or copying old snapshots over new episodes. |
| Deploy succeeds but asset is missing | Inspect the public staging list and the deployed URL, including filename case. | Add the file to Pages staging, redeploy and verify over HTTP. A local file can exist without being deployed. |

## Verification and recovery

- Run `npm test` and `node scripts/check-data.mjs`. For a focused check, use `node --test scripts/schedule.test.mjs scripts/holiday.test.mjs` or the relevant `*.test.mjs`. Keep source tests deterministic with fixtures. A live fetch is a separate integration check.
- Check desktop and narrow mobile screens. Open a numbered tracklist, a dated one and a multipart replay. Compare total and per-show histories in both remix modes. Test Spotify App/Web, a timed YouTube link, the two carousel ends and a disabled service. Check year rollover and a holiday special when touching schedule logic.
- [Workflow details and permissions](../MAINTENANCE.md#automated-updates-and-deployment) cover the twice-daily updater and Pages. The updater and owner-only manual review share the writer lock on `main`. Check the separate collection alert and deployment results. [Troubleshooting](../MAINTENANCE.md#troubleshooting) covers failed runs. A documentation-only push to `main` still runs Pages.
- For code regressions, start from current `main` and use `git revert` on the specific change in a repair branch. For data regressions, restore only the affected records, preserve subsequent imports and rebuild the snapshot. Test before publishing.
- For a stable release, follow the [annotated tag procedure](../MAINTENANCE.md#publish-a-stable-version). Keep existing release tags immutable.
