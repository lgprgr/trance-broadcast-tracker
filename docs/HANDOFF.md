# Developer handoff

[Owner preferences](../AGENTS.md) · [Approved workflow](../MAIN_UPDATE_WORKFLOW.md) · [Data and backfills](../MAINTENANCE.md) · [Actions](https://github.com/lgprgr/trance-broadcast-tracker/actions) · [Live site](https://lgprgr.github.io/trance-broadcast-tracker/)

Use Git, Node.js 24 as in CI, Python 3 and `jq`. There is no package install, bundler or separate database. Record the starting commit, affected show and date, expected result and reproduction. Check current behavior before following historical advice.

## Check and preview

Start at the repository root. Check for local edits, fetch the latest bot commits and reconcile them before working. Run the same three checks on the starting tree and final candidate.

```sh
git status -sb
git fetch origin main --tags
git log --oneline --left-right HEAD...origin/main
npm test
node scripts/check-data.mjs
bash scripts/stage-data.sh "$(mktemp -d)"
```

The tests include historical coverage, scheduling, parsers, failed writes, reporting, video refresh and [browser statistics](../MAINTENANCE.md#browser-statistics) in both remix modes. The validator checks the complete show roster, episode records and published digests. Staging compacts each show, adds per-show digests, recorded years and the operator overview, strips internal video checkpoints and validates again. Use a fresh output directory.

**Use a disposable copy for any data writes.** The command below exports the Git index including `.gitignore` and `.github`. Stage only intended edits first if rehearsing changes. Unstaged and untracked files are excluded. The copy has no Git history. Keep the original terminal in the repository.

```sh
work=$(mktemp -d)
git checkout-index --all --prefix="$work/"
mkdir "$work/previous"
cp "$work"/data/episodes_*.json "$work/previous/"
```

For a local preview from either project root, use the same public files as Pages. Serve over HTTP and stop with Ctrl+C.

```sh
site=$(mktemp -d)
bash scripts/stage-data.sh "$site/data" &&
cp -R marks *.js *.html *.css *.png *.svg "$site/" &&
python3 -m http.server 8000 --bind 127.0.0.1 --directory "$site"
```

Check [the tracker](http://127.0.0.1:8000/) and [the monitor](http://127.0.0.1:8000/monitoring.html). A raw checkout lacks staged monitor fields. The stable badge is inserted only by Pages.

For an approved source investigation, start with [read-only samples](MAIN_UPDATE_VERIFICATION.md). Prefer offline fixtures for development. For a real integration rehearsal run the following in the copy. It contacts configured providers and **writes data**. Without a key the YouTube checks fail. Never publish rehearsal output.

```sh
(
  cd "$work" || exit 1
  npm run update-data
  result=$?
  npm test && node scripts/check-data.mjs &&
    bash scripts/stage-data.sh "$(mktemp -d)" previous || exit 1
  exit "$result"
)
```

Inspect proposed changes, provider failures and stable IDs. Repeat with the same inputs to check for duplicates. For intentional manual edits follow [archive validation](../MAINTENANCE.md#validate-an-archive-edit).

## Follow a change

| Area | Start here |
| --- | --- |
| Schedule | [shows.js](../shows.js) defines shows and weekdays. [schedule.js](../schedule.js) handles local times, daylight saving, pending rows and end boundaries. [occurrences.mjs](../scripts/occurrences.mjs) owns slot creation, matching and drift checks. [Review](../scripts/review.mjs) protects specific fields and [ranges](../scripts/ranges.mjs) checks length and count. |
| Sources | [config.mjs](../scripts/config.mjs) defines roles and thresholds. [providers.mjs](../scripts/providers.mjs) uses [bounded requests](../scripts/request.mjs), [parsers](../scripts/parsers.mjs) and [RSS XML](../scripts/rss.py). Treat all inputs as untrusted. |
| Write | [update-data.mjs](../scripts/update-data.mjs) runs [main-update.mjs](../scripts/main-update.mjs). [episode-files.mjs](../scripts/episode-files.mjs) reads one array per registered series. [snapshot-files.mjs](../scripts/snapshot-files.mjs) locks, stages changed files, checks the whole candidate and promotes it with backups. [snapshot.mjs](../scripts/snapshot.mjs) enforces the data contract. |
| Read | [app.js](../app.js) checks the staged manifest every minute in a visible tab and on return. [shows.js](../shows.js) loads enabled series and reuses files with unchanged digests, even after toggling a series off and on. The browser keeps the last complete selection until every requested file passes its digest and ownership checks. Raw checkouts use `updatedAt` without digests and read every file to build the year index locally. `TranceSchedule.calendarShows` indexes unlisted slots in memory. Each tick checks their times. Display metadata refreshes independently. |

## Add a show

1. Agree the name, host, stable lowercase ID, active or closed status, historical range, numbering, source roles, regular day and time zone. Decide how to handle extras, breaks, moved dates and the first live slot. Check representative official samples before enabling a source.
2. Register the show in [shows.js](../shows.js). Place a predecessor directly above its successor with the same `column`. Transitions in the same or consecutive calendar years form a bend. Supply local show and host logos under `marks/`, record their sources and set the six-digit hex `color` in [data/shows.json](../data/shows.json). Give related shows similar shades. Use `weekday(date)` with Sunday zero for known schedules. Tag show-specific footer links with `data-show`. New series default to enabled. Use `debut` for documented history. Leave it unset for a newly activated series with no archive. Use `dateBased` and `firstWeeklyDate` for weekly date-based streaks. Check GDJB-specific assumptions before reusing its logic.
3. **Closed series** need an evidenced `debut` and `finale`. Add a matching roster entry with `id`, `name`, `host`, `color`, both dates and `category: "archive"`. Start with an empty array in the episode file. Bump `updatedAt` and preserve `checkedAt`. Keep closed series out of active sources and the schedule. Use a [separate import](../MAINTENANCE.md#backfill-or-correct-data) for episodes. **Active series** need a broadcast `slot` with IANA zone, local hour, optional minute and duration, or `podcast: true` with `durationMinutes` for date-only releases. Configure `sources[id]`, alias, verified channel or feed, media host and one primary list. Check publisher identities, URL allowlists, parser and replay handling on both server and browser paths.
4. Every series needs its own `data/episodes_<id>.json`, including closed shows. Seed the new active row **in the same candidate**. Validation checks the roster before collection. In the disposable copy after registering the new show, replace `newid` and the sample colour below. This prepares the next two regular slots without a network call. Inspect the first slot before proceeding. Keep existing rows intact.

```sh
node --input-type=module - newid <<'JS'
import { readFileSync, writeFileSync } from "node:fs";
import { sources } from "./scripts/config.mjs";
import { prepare } from "./scripts/occurrences.mjs";
const id = process.argv[2];
const file = "data/shows.json";
const data = JSON.parse(readFileSync(file, "utf8"));
const def = TranceShows.shows[id];
if (!def || def.finale || !sources[id] || data.shows.some(s => s.id === id)) throw Error("Check registration");
const row = { id, name: def.name, host: def.host, color: "#8edef8", cadence: "Weekly" };
const episodes = [];
prepare(row, episodes, new Date());
writeFileSync("data/" + TranceShows.episodeFile(id), JSON.stringify(episodes, null, 2) + "\n", { flag: "wx" });
data.shows.push(row);
data.updatedAt = new Date().toISOString();
writeFileSync(file, JSON.stringify(data, null, 2) + "\n");
JS
node scripts/check-data.mjs
```

5. Update the [source matrix](../MAIN_UPDATE_WORKFLOW.md#sources-and-weekly-schedule), active-count assertions and samples in `main-update.test.mjs` and `update-data.test.mjs`. Add fixtures for activation, identification, invalid responses, late releases, repeated runs and preserved existing shows. Test an empty year, first list, overlap, both replay types, disabled show, episode facts and monitor. An older tab may need a reload for a new registration.

## Website and design

- [index.html](../index.html) owns structure, source links and deferred script order. [styles.css](../styles.css) owns the dark palette, responsive layout, motion and focus. The app applies roster colours to `[data-show]` across the timeline, episodes, histories and rankings. Keep the established hierarchy, compact controls, red live indicator and amber features. Check contrast, touch, keyboard, reduced motion, long credits and narrow screens. Add any new public asset to [Pages staging](../.github/workflows/pages.yml).
- [timeline.js](../timeline.js) handles year navigation. `TranceShows.windowFor` and `calendar` coordinate the cards and Monday-based weekly rows. Preserve the selected shows, arrow limits, disabled years, local New Year and expanded episodes. Test 2001, the 2012 handover and the current year on desktop and phone.
- In [app.js](../app.js), check `setupStreams`, `upcomingLinks`, `replayLinks`, and `renderTracklist`. Verify date-only podcasts, a dual replay, multipart audio, a zero-second link, missing times and Spotify App/Web. Escape external text and restrict URLs. Test [fresh, missing and expired video data](../MAINTENANCE.md#youtube-video-refresh).
- All timeline switches remain reachable. Turning off a show leaves its lines and recorded-year circles grey, including after a reload. Check all five bends, especially Club Life to PRISMATIC across 2025–26. Check the Shows and Links cues and service-specific hints. When a service is unavailable, keep its switch visible, grey and disabled. Check that its saved choice returns when the service becomes available again. The last enabled show stays on. Save only a successfully loaded selection. With ASOT alone, reload and check that only `episodes_asot.json` loads alongside the shared files. Confirm a failed download preserves the last working view and a changed digest fetches only the affected enabled series.
- Browser local storage holds `tbt.preferences` (shows, Hide IDs, Merge remixes and minimum plays), `streamOptions` and `spotifyMode`. Check defaults with missing, malformed and blocked storage. Search resets on reload. Verify the local current year for active selections, 2012 for TATW alone, 2020 for TATW plus MI and 2017 for Electric for Life alone.
- [stats.js](../stats.js) counts the selected year, filters, ranks and links plays to episodes. [track-info.js](../track-info.js) uses enabled history for labels, first plays, streaks and badges. Check the [2012 example](../README.md#find-a-track), show-specific histories, both remix modes and trophies after changing switches. Paging between cards must leave the table unchanged. Check the automatic minimum of up to five, options 1 through 9 and 10+ where available, and two tight columns for multiple shows in merged mode. Set minimum plays to 1, scroll beyond 200 rows and confirm search still finds tracks in later batches.

## Monitoring

The [operator view](https://lgprgr.github.io/trance-broadcast-tracker/monitoring.html) is public, unlinked, read-only and excluded from indexing. Do not add a public navigation link. Use Actions for failures that prevented publication.

1. [monitor.mjs](../scripts/monitor.mjs) records steps, checks, changes, recoveries and 90 days of runs. Use a stable issue key, first/last times, once-per-run counts and explicit resolution on recovery. Limit evidence to allowed fields and reason codes. Test `validateReport` with old reports and invalid values.
2. [stage-report.mjs](../scripts/stage-report.mjs) adds coverage and colours for all shows, limits publisher links and upcoming counts to active series, removes checkpoints and overlays the check time. Preserve the writer’s run ID and attempt. A later writer can confirm an earlier deployment. Keep historical reports readable when changing the config version.
3. [monitoring.html](../monitoring.html) and [monitoring.js](../monitoring.js) present Overview, Runs, Findings and Reference. [monitor-model.js](../monitor-model.js) groups checks and estimates [refresh progress](../MAINTENANCE.md#youtube-video-refresh). Pages must copy and verify both scripts. Keep the browser zone primary, show original clocks in smaller text and preserve date-only podcast days. Runs show 10, 25, 50 or 100 reports per page. Old reports may lack details. Keep tabs, filters, numbered track positions and selections consistent across Open, Verified and Edits. Test delayed runs, recovery, desktop and mobile, local date changes and JSON export.
   **Run workflow** opens GitHub for history or a manual update. **Diagnostics** downloads the latest run and current findings for troubleshooting. It excludes the archive, temporary titles and draft decisions. The live Actions lookup runs on Pages only. Human-facing publisher links in [monitor.mjs](../scripts/monitor.mjs) are independent of collection URLs. Test both when adding an active show. In Reference, Shows and Tracklists include all 17 series. Sources lists the ten active shows. Closed series have no timing checks or pending slots.
4. Monitoring fetches the relevant show files on demand and checks the saved record before offering field choices. The browser prepares a [review batch](../MAINTENANCE.md#verify-or-undo-a-warning). Only a manual dispatch on main can run [apply-review.mjs](../scripts/apply-review.mjs) before normal collection. Pass the optional batch via the step environment, never interpolate it into shell code. Use [decisions.mjs](../scripts/decisions.mjs) for the offered scopes, evidence and record versions. Check current issue, first observation, flag and expected existing state. Allow independent text only for absent title, guest or edition on an unavailable recording. Reject duplicates and stale selections before writing. The approved snapshot becomes the comparison baseline. Only a successful writer publishes.
5. Test a copied batch in the disposable checkout with `REVIEW_BATCH="$(cat /path/to/batch.json)" node scripts/apply-review.mjs`, stage and inspect the result, then test Undo. Check verified counts, retry, recovery, changed recordings and one rejected selection in a mixed batch. Keep raw batches, API keys and temporary display files out of logs and commits. Only the approved fields are public data.

## Troubleshooting

| Symptom | First action |
| --- | --- |
| Stale check or warning | Compare the latest [Actions run](https://github.com/lgprgr/trance-broadcast-tracker/actions), attempt, commit, monitoring export and Pages verification. A report can lag a failed writer. A collection health failure can coexist with a valid deployment. |
| Check changed, archive did not | Normal for an unchanged run. Compare the stored slot, source, release boundary, 15-day deadline and item flags. Use a sanitized fixture for changed markup. Preserve the last good data. |
| Schedule warning | Compare actual and expected times in the show’s zone. Inspect `rule`, `firstSlot` and occupied original dates. Confirm a recurring change with the owner before migrating an anchor. |
| Missing link or incorrect count | Check enabled services, recording identity, time bounds and host allowlists. Check the original positions in the matching show file and the selected year and shows. |
| Blank or mixed site | Check the project-relative path, console, HTTP status, cache, staged asset list, per-show digests and manifest version. Retry in a clean tab against the deployed commit. |
| Interrupted local write | Exclude another writer. Preserve `data/.update-data`. Validate the current set and any complete `before` backup with `node scripts/check-data.mjs DIRECTORY`. Recover core files and matching report together before moving the lock aside. |

## Publish and recover

- [Update episode data](../.github/workflows/update-data.yml) is the only scheduled writer. Manual runs also write to `main`. Leave Review batch blank for ordinary collection. Keep cron, [settings](../scripts/config.mjs) and monitor wording aligned. Only collection receives the restricted `YOUTUBE_API_KEY` Actions secret. The writer needs repository write access. Both workflows read Actions artifacts.
- Run all checks, review `git diff --cached --check` and the staged diff. Fetch again. Preserve newer bot data, reapply scoped edits and validate again. Never force a rejected push. An authorized `main` push deploys. The writer calls [Pages](../.github/workflows/pages.yml) explicitly after saving.
- Pages uses the GitHub Actions source and `github-pages` environment. It checks current `main`, stages assets, uploads and deploys in separate jobs. Confirm **Verify published files** and inspect the changed live paths. If only deployment failed, retry the current artifact or publish the latest validated commit via Pages. A deploy alone never collects episodes.
- For regressions, revert the specific code change on current `main`. Restore only affected data records, preserve later imports and [validate](../MAINTENANCE.md#validate-an-archive-edit). For a requested release follow [stable versioning](../CHANGELOG.md#publish-a-stable-version).
