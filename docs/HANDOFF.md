# Developer handoff

[TBT logic and fields](TBT_LOGIC_REVIEW.md) lists the current workflow, JSON fields and ownership.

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
  node scripts/check-replays.mjs || exit 1
  npm test && node scripts/check-data.mjs &&
    bash scripts/stage-data.sh "$(mktemp -d)" previous || exit 1
  exit "$result"
)
```

Inspect proposed changes, provider failures and stable IDs. Repeat with the same inputs to check for duplicates. For intentional manual edits follow [archive validation](../MAINTENANCE.md#validate-an-archive-edit).

## Follow a change

| Area | Start here |
| --- | --- |
| Schedule | [shows.json](../data/shows.json) defines shows and weekdays. [schedule.js](../schedule.js) handles local times, daylight saving, pending rows and end boundaries. [occurrences.mjs](../scripts/occurrences.mjs) owns slot creation, matching and drift checks. [Review](../scripts/review.mjs) protects specific fields and [ranges](../scripts/ranges.mjs) checks length and count. |
| Sources | [config.mjs](../scripts/config.mjs) reads the roster and adds publisher matching rules. [providers.mjs](../scripts/providers.mjs) uses [bounded requests](../scripts/request.mjs), [parsers](../scripts/parsers.mjs) and [RSS XML](../scripts/rss.py). Treat all inputs as untrusted. |
| Write | [update-data.mjs](../scripts/update-data.mjs) runs [main-update.mjs](../scripts/main-update.mjs). [episode-files.mjs](../scripts/episode-files.mjs) reads one array per registered series. [snapshot-files.mjs](../scripts/snapshot-files.mjs) locks, stages changed files, checks the whole candidate and promotes it with backups. [snapshot.mjs](../scripts/snapshot.mjs) enforces the data contract. |
| Read | [app.js](../app.js) checks the staged manifest every minute in a visible tab and on return. [shows.js](../shows.js) loads enabled series and reuses files with unchanged digests, even after toggling a series off and on. The browser keeps the last complete selection until every requested file passes its digest and ownership checks. Raw checkouts use `updatedAt` without digests and read every file to build the year index locally. `TranceSchedule.calendarShows` indexes unlisted slots in memory. Each tick checks their times. Display metadata refreshes independently. |

## Add a show

1. Agree the stable lowercase ID, name, host, dates, active or closed status, schedule, numbering and sources. Inspect official samples and the [field reference](TBT_LOGIC_REVIEW.md). Register the complete show in `data/shows.json` and supply local logos in `marks/`. Use the predecessor’s `column` for a handover. Use an evidenced `debut` for every series.
2. Start `data/episodes_<id>.json` with `[]`. Closed series use `category: "archive"` and a confirmed `finale`. Leave their schedule and provider fields empty using the standard keys. A subsequent [historical import](../MAINTENANCE.md#backfill-or-correct-data) is separate.
3. For an active show set `finale: null`, the weekly `schedule`, `durationMinutes` and official `sources`. A podcast needs its feed and day. A broadcast also needs an IANA zone, local hour and minute. Add its alias in [config.mjs](../scripts/config.mjs). Verify provider and media allowlists, feature names, parser and listening controls. Tag footer links with `data-show`.
4. In a disposable copy, use [prepare](../scripts/occurrences.mjs) for the new show, then [splitEpisodes](../scripts/episode-files.mjs) to save that show’s records and advance `updatedAt`. Use the last saved run for validation. Never invent episode numbers, releases or approvals. The next writer checks all open dates.
5. Update the [source matrix](../MAIN_UPDATE_WORKFLOW.md#sources-and-weekly-schedule), active-count assertions and parser fixtures. Check the first list, empty years, shared timeline, disabled show, late release, replay failure and recovery, repeated run and existing records. Reload older browser tabs for a registration change.

## Website and design

Confirm visual changes with the owner before going beyond the request. Reuse the existing [layout](../index.html), [styles](../styles.css) and [controls](../app.js) across the page.

- Keep the dark palette, compact controls, red live indicator and amber features. Use the show’s `color` from `shows.json` everywhere. Related shows use similar shades. Use round show icons at every size and preserve the proportions of the artist logos.
- Keep the **Shows** and **Links** cues subtle and aligned with their switches. All shows start on. Leave disabled shows’ lines and circles grey, and unavailable services grey and visible. Preserve saved choices and keep at least one show on.
- Use the same delayed hint for hover and keyboard focus. Show icons use **show · host**. Listening links use **service · action · show or track · details**. Omit empty fields. Keep the same wording and order for the same action, including in rankings and play histories.
- The [timeline](../timeline.js) orders groups by their earliest `debut`, oldest first. Keep successors immediately below their predecessors. Lines follow documented runs. Only saved tracklists earn circles. Year navigation and the card arrows preserve the switches. Paging between cards leaves rankings unchanged.
- Sort calendar cards by displayed date, then by broadcast time, then date-only podcasts. With no upcoming episodes, use [the timeline order](../shows.js) for both cards and tracklist columns. Group successors before filtering by year and switches.
- Keep **Upcoming** grey with an open circle for weekly slots and a filled circle for confirmed times. Show **HH:MM** for the final 24 hours, rounding up to the next minute. Use the show colour until the last hour, then steady red. Replace the timer with **LIVE** at airtime and pulse only when motion is allowed. Highlight **Podcast** cards on their UTC release day without a timer or live state.

### Check the page

- Check desktop and phone layouts, contrast, keyboard, touch, reduced motion and long credits. Test 2001, all five handovers including 2025–26, a year before the first saved episode, disabled years, arrow limits, local New Year and expanded episodes. Include new public assets in [Pages](../.github/workflows/pages.yml).
- In Safari or WebKit, inspect the actual sloping edges of both previews after a turn, including with the pointer still over the button. A computed rotation alone can miss a flat preview. Keep perspective and rotation on the same element. Check hover, pointer exit, rapid turns, keyboard focus and touch.
- Verify date-only podcasts, dual replays, multipart audio, a zero-second link, missing times, Spotify App/Web and [video freshness](../MAINTENANCE.md#youtube-video-refresh). Escape external text and restrict URLs.
- Check `tbt.preferences`, `streamOptions` and `spotifyMode` with missing, malformed or blocked storage. Search resets on reload. Active selections open the current year. TATW alone opens 2012, TATW plus MI opens 2020 and Electric for Life alone opens 2017. Check that a grey service recovers its saved choice.
- With ASOT alone, reload and confirm only its episode file loads while all recorded-year circles remain. Save only successful selections. Check that failed downloads preserve the view and only changed, enabled files reload.
- Check the [2012 rankings example](../README.md#find-a-track), both remix modes, show histories and [badges](../track-info.js) after changing switches. Check the automatic minimum up to five, options through 10+ where available and two compact columns in merged mode. Select 1, scroll past 200 rows and search for a later track.
- In both remix modes, keep Spotify search beside identified versions. Check that live links use streams and saved links use replays. Test shorter and longer episodes against both one-hour and two-hour slots. Only actual airtime drives the episode duration. Check it sits below the track count and long titles wrap clear of both. Test the compact part menu with keyboard and touch. Show YouTube timestamps only in expanded play histories and episode tracklists. Verify the same recording and time through both the total and the show count.

## Monitoring

The [operator view](https://lgprgr.github.io/trance-broadcast-tracker/monitoring.html) is public, unlinked, read-only and excluded from indexing. Do not add a public navigation link. Use Actions for failures that prevented publication.

1. [monitor.mjs](../scripts/monitor.mjs) records steps, checks, changes, recoveries and 90 days of runs. Use a stable issue key, first/last times, once-per-run counts and explicit resolution on recovery. Limit evidence to allowed fields and reason codes. Test `validateReport` with old reports and invalid values.
2. [stage-report.mjs](../scripts/stage-report.mjs) adds coverage and colours for all shows, limits publisher links and upcoming counts to active series, removes checkpoints and derives the published check time from `monitoring.json` → `lastSave`. Preserve the writer’s run ID and attempt. A later writer can confirm an earlier deployment. Keep historical reports readable when changing the config version.
3. [monitoring.html](../monitoring.html) and [monitoring.js](../monitoring.js) display recent runs, searchable findings, per-show counts and archive replay progress. Bars count unique targets with a definite result. A retry can coexist with a previous result. Check the per-service last-run count, passive links, retries and overdue videos. Before the first real check the bars start empty.
4. Search by episode ID, provider or reason. Use [assisted review](../MAINTENANCE.md#review-status) for corrections and evidence. The dashboard never submits edits. Test filtering, zero results, unavailable parts, recovery, and a stale or missing report on desktop and phone.
5. [Check replay links](../.github/workflows/check-replays.yml) runs after the main save. It can commit only `data/replay_checks.json`. Confirm the producing revision, attempt and digest when diagnosing an artifact. [Staging](../scripts/stage-report.mjs) derives the public availability list and progress figures. It excludes checkpoint maps. If a failure prevents saving, inspect the replay job in Actions. Avoid retrying a stale saved revision against a newer branch.

## Troubleshooting

| Symptom | First action |
| --- | --- |
| Stale check or warning | Compare the latest [Actions run](https://github.com/lgprgr/trance-broadcast-tracker/actions), attempt, commit, published report and Pages verification. A report can lag a failed writer. A collection health failure can coexist with a valid deployment. |
| Check changed, archive did not | Normal for an unchanged run. Compare the stored slot, source, release boundary, [collection window](../schedule.js) and item flags. Use a sanitized fixture for changed markup. Preserve the last good data. |
| Repeated YouTube failures | Group by recording and [reason](MAIN_UPDATE_VERIFICATION.md#diagnose-a-video-refresh-failure). Compare the first report with the archive change. A refresh checkpoint and a permanent review flag answer different questions. |
| Archive review backlog | [Count populated fields](../MAINTENANCE.md#count-open-fields-across-shows), list missing material separately and inspect [edition and credit differences](../MAINTENANCE.md#compare-editions-and-credits). |
| Schedule warning | Compare actual and expected times in the show’s zone. Inspect `schedule` and occupied original dates. Confirm a recurring change with the owner before updating the schedule. |
| Missing link or incorrect count | Check enabled services, recording identity, time bounds and host allowlists. Check the original positions in the matching show file and the selected year and shows. |
| Blank or mixed site | Check the project-relative path, console, HTTP status, cache, staged asset list, per-show digests and manifest version. Retry in a clean tab against the deployed commit. |
| Interrupted local write | Exclude another writer. Preserve `data/.update-data`. Validate the current set and any complete `before` backup with `node scripts/check-data.mjs DIRECTORY`. Recover core files and matching report together before moving the lock aside. |

## Publish and recover

- [Update episode data](../.github/workflows/update-data.yml) is the only scheduled writer. Manual runs also write to `main`. Keep cron, [settings](../scripts/config.mjs) and monitor wording aligned. Only the collector and the called replay checker receive the restricted `YOUTUBE_API_KEY` Actions secret. The writer needs repository write access. Pages reads both display artifacts without the API key.
- Run all checks, review `git diff --cached --check` and the staged diff. Fetch again. Preserve newer bot data, reapply scoped edits and validate again. Never force a rejected push. Publish agreed work to `main` by default unless the owner requests otherwise. The writer calls [Pages](../.github/workflows/pages.yml) explicitly after saving.
- Pages uses the GitHub Actions source and `github-pages` environment. It checks current `main`, stages assets, uploads and deploys in separate jobs. Confirm **Verify published files** and inspect the changed live paths. If only deployment failed, retry the current artifact or publish the latest validated commit via Pages. A deploy alone never collects episodes.
- For regressions, revert the specific code change on current `main`. Restore only affected data records, preserve later imports and [validate](../MAINTENANCE.md#validate-an-archive-edit). For a requested release follow [stable versioning](../CHANGELOG.md#publish-a-stable-version).
