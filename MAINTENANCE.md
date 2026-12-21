# Maintaining Trance Broadcast Tracker

[Developer handoff](docs/HANDOFF.md) · [Visitor guide](README.md) · [Stable versions](CHANGELOG.md) · [Workflow runs](https://github.com/lgprgr/trance-broadcast-tracker/actions)

New to the project? Start with the [data flow and repair walkthrough](docs/HANDOFF.md#follow-one-broadcast). The site serves static files from GitHub Pages. The updater collects episode data from the official sources. The browser reads published JSON, calculates the local schedule and applies the selected filters.

## Local checks

Use Node.js 24 to match the update workflow. Use Python 3 for the standard-library XML reader. There are no npm or pip packages to install. Run these commands from the repository root. Staging the compact Pages files also requires `jq`.

```sh
npm test
```

For small read-only samples run `node scripts/verify-sources.mjs`. Append show IDs to narrow the checks. For an authenticated read-only check run `node scripts/verify-sources.mjs --youtube` separately with a restricted Data API key in the environment. See the [verification record](docs/MAIN_UPDATE_VERIFICATION.md) for sample results and known conflicts. Avoid putting credentials in command lines or terminal logs.

For a full integration rehearsal use an isolated working copy with no publication credentials. This example tests the current files including uncommitted code. The updater writes **only inside the copy**. A nonzero collection result can accompany a valid snapshot when providers failed.

```sh
work=$(mktemp -d)
cp -R scripts data .github .gitignore marks *.js *.html *.css *.png *.svg package.json "$work/"
cp data/episodes.json "$work/previous.json"
(
  cd "$work" || exit 1
  npm run update-data
  npm test && node scripts/check-data.mjs && bash scripts/stage-data.sh public/data previous.json
)
```

Compare the copy against the original before considering publication. Inspect new IDs, dates, extensions to the queue, track provenance and provider evidence. Repeat in the same copy to check stability. A no-change check advances `data/monitoring.json` and the temporary display file. The three core files stay unchanged. For a local preview follow [Run locally](README.md#run-locally).

The writer verifies its starting files, creates an exclusive `data/.update-data` directory, checks the proposed snapshot against the starting archive, rechecks the originals for concurrent edits, then promotes changed core files and finally the report. Replacement errors trigger rollback. For an interrupted **local** write, first exclude another writer. Preserve the work directory. Check the saved snapshot and any complete `before` backup with `node scripts/check-data.mjs DIRECTORY`. Restore all original core files and the corresponding report together if necessary. Verify the recovered state before moving the work directory aside. Actions uses a fresh checkout and one non-forced push, so an unsuccessful push cannot partially publish the snapshot.

### Check the saved snapshot

Run this read-only check after importing data or changing an aggregation rule. It checks tracklists, consecutive legacy numbers, managed slot identities, source positions, weekly schedule anchors, announcements, replay metadata and the shared version. It also compares the saved statistics with a fresh calculation. Moved broadcasts can have a different weekday from the regular anchor. Dated specials and separate parts do not consume episode numbers. The workflows run the same check before committing data and on the files staged for Pages.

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
| [scripts/update-data.mjs](scripts/update-data.mjs) | CLI, existing articles and credits, legacy import helpers and statistics generation. |
| [scripts/main-update.mjs](scripts/main-update.mjs), [scripts/occurrences.mjs](scripts/occurrences.mjs) | Run sequence, managed slots, discovery, matching, eligibility, deadlines and recovery. |
| [scripts/config.mjs](scripts/config.mjs), [scripts/providers.mjs](scripts/providers.mjs) | Thresholds, approved sources and roles, channel IDs, hosts, shared provider requests. |
| [scripts/request.mjs](scripts/request.mjs), [scripts/parsers.mjs](scripts/parsers.mjs), [scripts/rss.py](scripts/rss.py) | Request cache, bounded network access, XML, notes, articles and cue sheets. |
| [scripts/reconcile.mjs](scripts/reconcile.mjs) | Source positions, track selection, timing and credit protection. |
| [scripts/video-refresh.mjs](scripts/video-refresh.mjs), [scripts/video-display.mjs](scripts/video-display.mjs) | Known video rotation and temporary public labels. |
| [scripts/monitor.mjs](scripts/monitor.mjs), [scripts/stage-report.mjs](scripts/stage-report.mjs), [monitoring.js](monitoring.js) | Public diagnostics, pruning, publication and owner view. |
| [review.js](review.js), [scripts/reviews.mjs](scripts/reviews.mjs), [scripts/save-reviews.mjs](scripts/save-reviews.mjs) | Drafts, available choices, evidence checks and manual saves. |
| [scripts/credits.mjs](scripts/credits.mjs) | Compare recent tracklists, preserve known credits and record ID resolutions. |
| [scripts/snapshot.mjs](scripts/snapshot.mjs) | Shared archive, schedule, evidence and statistics checks. |
| [scripts/snapshot-files.mjs](scripts/snapshot-files.mjs) | Stage updates, preserve the starting files and recover from failed replacements. |
| [scripts/stage-data.sh](scripts/stage-data.sh) | Compact the three JSON files with `jq` and run snapshot checks before publication. |
| [scripts/recordings.mjs](scripts/recordings.mjs) | Legacy recording matching for existing archive work. |
| [scripts/gdjb.mjs](scripts/gdjb.mjs) | GDJB podcast import, missing weeks and follow-up ID checks. |
| [data/shows.json](data/shows.json) | Active schedules, activation boundaries, pending occurrences, legacy coverage anchors, `checkedAt` and `updatedAt`. |
| [data/episodes.json](data/episodes.json) | Saved tracklists, dates, optional broadcast metadata and per-track `startSeconds`. GDJB and unnumbered specials use a null episode number. |
| [data/stats.json](data/stats.json) | Generated annual counts by normalized artist and full title, including per-show totals. The browser applies remix grouping later. |

The updater and browser share `TranceStats.trackKey` in `stats.js`. Aggregation changes require regenerating the statistics. A routine check with no new data leaves the saved statistics untouched.

`TranceStats.isAsotTheme` identifies the standard ASOT intro and outro in every year. Skip those entries when counting plays and calculating rankings, debuts and streaks. Keep them in `episodes.json` so timestamps, ID positions and track numbers still match the broadcast. The annual play total equals the sum of the ranked and unranked song plays, including IDs.

## Automated updates and deployment

1. [Update episode data](.github/workflows/update-data.yml) runs at 05:17 and 17:17 UTC. To run manually use **Actions → Update episode data → Run workflow → main**. Both paths take the same non-cancelling concurrency lock. Keep cron and `scripts/config.mjs` hours and minute together. GitHub can delay, drop or disable schedules. See [scheduled events](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule).
2. See the [YouTube data limits](docs/MAIN_UPDATE_VERIFICATION.md#youtube-data-and-retention). A missing key triggers provider failures in the current updater. For the approved refresh design, configure `YOUTUBE_API_KEY` as an Actions secret restricted to YouTube Data API v3. Only collection receives this secret. Store no key in Git, browser code or URLs. Enable Actions, allow the update job to push to main, use the GitHub Actions Pages source and allow unattended deployment through the `github-pages` environment. No external scheduler is needed.
3. The writer tests before and after collection, stages compact JSON and checks the candidate against the original archive. Its single commit contains the report and any changed core files. An out-of-date push fails. Never force it. Rerun from the latest main. A separate health job can signal collection problems after valid changes deploy.
4. [Deploy Trance Broadcast Tracker](.github/workflows/pages.yml) is reusable and also accepts main pushes and manual dispatch. Both writers call it explicitly because of [GitHub token trigger rules](https://docs.github.com/en/actions/concepts/security/github_token). It tests current main, stages public assets, checks the compact data, inserts the stable footer, uploads a uniquely named artifact and deploys in a separate job. The final job compares eight live files against the staged SHA-256 checksums with bounded retries. A mismatch leaves publication unverified. Inspect the deployed commit and CDN state.
5. Visible tabs check the manifest every minute and on return. Its staged `checkedAt` includes report-only checks. A new `updatedAt` triggers a fresh archive and statistics download. Version, count and staged archive digest checks protect against stale combinations. A failed refresh keeps the previous snapshot.

### YouTube video refresh

The owner approved a rolling metadata refresh inside the twice-daily run. The [configured roles](scripts/config.mjs) are unchanged. [Video refresh](scripts/video-refresh.mjs) runs after discovery and reconciliation. It checks known official video IDs separately from the 15-day replay and PRI windows and the 65-day CueNation window. It never imports old episodes, changes credits, adjusts timestamps, recalculates rankings or selects a new source.

- Reuse each video response already obtained for the current schedule. For the rest, start with unchecked videos in descending air date order. Then rotate by oldest successful verification, using the newest episode first for ties. Prioritize work that has reached the 21-day target. An inserted or reordered row cannot reset the pass.
- `refreshBatch` defaults to 50 known IDs per run, one [videos.list](https://developers.google.com/youtube/v3/docs/videos/list) request. Increase the budget automatically when the inventory exceeds 42 normal runs of capacity. Split calls at 50 IDs. Allow one extra batch for overdue work. Reserve part of the normal budget for individual retries. A rejected item never counts as refreshed.
- The writer saves compact checkpoints in the current monitoring file. Each row holds a recording digest, first seen time, last attempt and last successful verification in UTC milliseconds. Only the current checkpoint set is kept. Pages strips these rows before publication. The Git repository is public.
- The monitor shows verified counts, recordings still awaiting a first check, oldest age and overdue count. A missing, private, mismatched, truncated or wrong-channel response leaves the archive untouched. Repeated failures escalate. A 21-day delay warns and 28 days requires maintenance. Inspect the channel, visibility, quota and last successful writer run before intervening. Recovery clears the warning.

#### Temporary display file

Keep `data/video-display.json` out of Git. The writer puts only sanitized current labels, guest or edition extracted from the label, playable durations, IDs and expiry times in this ignored file. New video labels and durations never replace curated archive fields. The [restore action](.github/actions/restore-video-display/action.yml) selects the exact writer attempt referenced in the checked-out report. The writer uploads a new [Actions artifact](https://docs.github.com/en/actions/how-tos/writing-workflows/choosing-what-your-workflow-does/storing-and-sharing-data-from-a-workflow) for two days. Both jobs need `actions: read`. A digest ties the temporary file to the report. The public manifest separately verifies the staged copy.

Treat the artifact and Pages file as public. Discard rows 28 days after their own successful verification, leaving two days for artifact retention. A broken restore, expired file or invalid digest causes a fallback to saved labels and episode identifiers. The next passes rebuild the file. Open tabs check for changed display data independently of the archive version and hide expired labels. A static Pages deployment can still serve an old file if publication stops. Check the [remaining retention limits](docs/MAIN_UPDATE_VERIFICATION.md#youtube-data-and-retention) when changing the workflow.

### Track information

Track panels use local plays and labels. Classic compares the earliest exact version across every archived show with the episode date or last selected annual play. Require five full years. Discogs is an outbound search only. Run `node scripts/check-data.mjs` to verify panel and badge consistency.

### Broadcast status

Use the [source table and timing rules](MAIN_UPDATE_WORKFLOW.md#4-show-configuration-and-approved-sources). Change weekly definitions in `shows.js` and thresholds, source identifiers and URL restrictions in `scripts/config.mjs`. Increase the configuration version when rules change. For a changed recurring rule, establish the cutover and preserve occupied original slots before resuming collection. A mismatched rule pauses automatic reconstruction for that show.

On first use the old cursor and verified announcements become managed slots. The legacy `latestEpisode` is a coverage anchor. Six new shows start at the current eligible slot or the next one. `firstSlot`, `activatedAt`, the saved rule and all occupied original dates bound subsequent recovery. Each original weekly date owns one regular ID, even after cancellation or rescheduling. Keep extras and their independent IDs. Ambiguous specials wait for reliable evidence. The scheduler fills holes, including expired ones, without extending retrieval deadlines. Only the active shows are collected.

Each run prepares two regular slots, checks official broadcast details and live options, then replay providers, official lists (PRI), CueNation (SEC), statistics and validation. The browser advances the saved schedule between runs. A podcast has a date and no live clock. A generic GDJB player confirms no specific broadcast. Three distinct regular scheduled shifts prompt review. Never infer a cancellation from a missing listing.

### When a list stays pending

Keep pending and hidden records in `shows[].occurrences`. The first accepted list moves the same ID to `episodes.json`. Use the actual end, confirmed end or scheduled duration for broadcasts and the actual release or following midnight UTC for podcasts. Elapsed days 0–14 allow all checks. At day 15 report missing PRI and hide only unsupported slots. SEC continues until day 65 and can restore hidden slots. At day 65 keep the data, flag missing lists and escalate unsupported slots. Cancelled slots remain occupied and excluded. No after-deadline retry or archive import is automatic.

### Reviewing IDs

Use `trackSources.PRI` and `trackSources.SEC` with one-based source positions to trace the combined list. Keep repeated plays. Known official versions win over conflicts. A securely surrounded ID can be identified by SEC. Check discrepancies and held fragments against the approved episode source. Mark manual corrections as described in [the handoff](docs/HANDOFF.md#data-contracts-and-safe-corrections). Existing legacy positions keep stricter protections.

Timing is selected for the entire episode. Any PRI times win, including zero and partial lists. Otherwise use supplied CueNation times. Never align, interpolate or adjust them. A YouTube replay can receive those times directly. Podcast audio always opens the full recording.

### Reviewing warnings and correcting tracks

Open the [update monitor](https://lgprgr.github.io/trance-broadcast-tracker/monitoring.html) and start in **Needs review**. Search by show, episode or title. The owner approved a single GitHub confirmation for a batch of decisions and protection for manually selected fields. This extends the original read-only report. The automated workflow remains unattended.

| What you want | What to do |
| --- | --- |
| I checked this and it looks fine | **Mark reviewed** moves this warning to **Reviewed** when published. **Reopen** reverses it. Identical checks stay quiet. A different cause, listing, gap or severity brings it back. A successful recovery closes the warning. Critical failures remain visible. |
| One track has two names | Under the saved play, choose **Choose credit**. Confirm the primary name, pick the exact CueNation play, or edit the artist or title. A source choice protects both fields. An edit protects the changed fields and retains earlier locks. Only select a different source position if you recognize the same play. |
| Only some tracks are settled | Leave the rest alone. The episode stays open. Equal-length sections move to Reviewed once all plays are handled. Extra rows, held lists and incomplete comparisons still need a separate check. **Mark whole warning reviewed** accepts the current situation without locking any more credits. |
| The sources changed | Compare the new evidence with the saved choice. **Review choice** lets you keep it, replace it or undo it. Undo returns to the current automatic credit. Old manual edits made directly in the archive retain their previous protection. |
| Multiple CueNation editions match | Choose a recording only when its date and edition match. The next eligible check uses that exact listing. A missing edition never falls back to another one. Removing a preference restores normal matching, which can reuse a previously imported listing. Existing imports remain. |

**Save once.** Click **Review & save**, remove any unwanted drafts, then **Copy & open GitHub**. In [Save monitor choices](https://github.com/lgprgr/trance-broadcast-tracker/actions/workflows/review.yml) select **Run workflow** on `main`, paste in the single field and run it. Use **Copy manually** if the browser blocks the clipboard. Leave the monitor tab open. Refresh it after successful publication to see the receipt and saved choices. Drafts use this tab’s session storage when available. Closing it can discard unsent changes. All submitted text is public. Never enter credentials.

If GitHub rejects a batch, refresh the report and remove or redo outdated drafts. An invalid choice prevents the entire batch from being committed. A successful push followed by a failed deployment needs a Pages retry. Check the commit before resubmitting. The monitor's run history counts all warnings found during collection, including those you reviewed. The tabs show current review work.

The [manual workflow](.github/workflows/review.yml) requires the repository owner on main, shares the collection lock and reads input from GitHub's event file. It reconstructs valid choices against current evidence, tests both snapshots, validates preserved fields and publishes one commit. Reviewing a warning changes only the report. Credit or edition changes advance the data version and rebuild statistics using the usual rules. No review refreshes YouTube, changes `checkedAt`, advances the collection history or extends a check window.

`manualCredit` on a play stores the locked values, underlying automatic fields, source or edit, selection time, evidence digest and any selected CueNation position. The primary and secondary input lists remain independent. The collector compares automatic credits and reapplies the selected fields only on the same play. An uncertain move or repeated play holds the proposed update for inspection. `manualEdition` records the selected listing on the episode or pending slot. These choices outlive the 90-day report history. The current warning's `checked` field records its review time and evidence digest. `lastReview` identifies the latest published batch. Git retains earlier decisions and undo history.

### Workflow dependencies and recovery

Open the standalone operator page at the project URL followed by `monitoring.html`. It is public and unlinked. The compact `data/monitoring.json` holds up to 90 days of run details plus unresolved issues. Pruning affects the current file only. Keep secrets, raw provider output, signed URLs and exception text out of diagnostics and exports. Check the latest attempt and successful save separately. Expand a run, show, episode or issue and download only the sanitized diagnostics.

The dashboard uses browser time with an optional UTC display. Episode dates stay in the show's calendar. First seen is when the tracker raised the issue, which can be later than the actual problem. Last seen and the count describe the runs that flagged it. The saved report can be older than the latest attempt. Check the GitHub result above the cards. Video coverage counts distinct IDs with at least one successful metadata check. The last run can recheck IDs already counted.

Search by episode, artist or track and filter by issue type. The link inside an issue opens that item while it remains unresolved. Episode matches can list up to six competing CueNation editions. A protected change shows the first position that stopped the update. A difference is one unmatched section between reliably aligned credits, potentially several tracks on either side. Compare each source's original positions, without assuming one-to-one correspondence. The primary column can reflect saved archive credits. Open the source listings to check current publisher data.

At Pages staging, `reviewModel` and `explainIssues` rebuild sections from saved lists using the matching logic in `combine`. The display limits are 40 sections with 80 credits per side per section. Only the current issues get this comparison and fixed directory links. The diagnostic export omits links. Technical data remains in UTC. To preview the complete monitoring view locally, use the staged data directory and serve it alongside `monitoring.html`, `monitoring.js`, `review.js` and `shows.js`. A separate evidence check of ASOT 1300, 1304 and 1307 added sanitized details marked with `reviewedAt` to the initial open issues. A follow-up confirmed both ASOT 1300 listings and attached their reference digests. These checks left original run records, counts and timestamps unchanged.

For numbered shows, `source-gap` compares the highest published episode number in the assigned primary listing with the highest number in the CueNation folder. A difference of at least `settings.episodeGapWarning` (default 3) in either direction opens one warning per show. The heading identifies the trailing source and both numbers. This comparison measures listings, so a held playlist can still count as a published episode. Check the visible listings first. If a newer number is visible, inspect the feed or export, folder mapping and number extraction. Otherwise the source may have stopped publishing.

The comparison starts on activation. It reads the two indexes once per run, sharing responses with normal collection. It skips unnumbered editions, known extras, cancellations, upcoming items and date-based GDJB. A failed or unattempted comparison preserves the last warning. A successful comparison below the threshold resolves it. Before any episode is due only the listings are needed. No extra episode details are fetched, windows extended or historical releases imported.

First failures retain evidence. Three failed runs on the same check escalate until that check recovers. A pending release or a deferred check does not count as a failure. Check credentials and quota on YouTube rejection, XML or parser layout on broken extraction, and publisher, number and original slot on a conflict. Use the smallest read-only source check and add a fixture before changing a parser. Never replace a missing source without approval.

A failed save cannot publish its own report. Consult the Actions summary and job results. The last published page calculates staleness at load time and checks public Actions status on GitHub Pages. An inaccessible API leaves remote status unknown. Subsequent runs compare the previous attempt with published history and record gaps. Review expired intervals separately. Local preview omits the remote status request.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Last check advanced, data unchanged | Read the update run summary. The next episode may be in the future or awaiting an official tracklist. |
| Last check did not advance | Check the episode updater and its Pages jobs. A successful check still needs a successful deployment. A deployment alone does not check sources. |
| Data reached `main` but Pages failed | If only the deploy job failed and the artifact is current and unexpired, use **Re-run failed jobs**. Otherwise run **Deploy Trance Broadcast Tracker** on `main` to publish the latest commit without fetching episodes again. Separate jobs reduce the risk of [GitHub listing a new artifact too late](https://github.com/actions/deploy-pages/issues/451). |
| A show stays pending | Compare the original slot, known identifiers and source positions with the official listing. Inspect ambiguous matches and expired windows. |
| A video has no track timestamps | Check the selected timing role and matching source positions. Gaps in a partial primary set stay blank. Only a verified YouTube replay gets timed links. |
| The page reports an update in progress | Reload after deployment. If it persists, verify all three data files came from the same snapshot using the check above. |
| The stable badge is missing or old | Verify the dated tag is pushed, its commit is reachable from `main` and a deployment completed after it was pushed. Local previews omit the badge. |

For a layer-by-layer diagnosis and the exact local rebuild command, see [the handoff](docs/HANDOFF.md#data-contracts-and-safe-corrections). For a data rollback, start from the latest `main` in a disposable branch. Inspect the original diff and restore only the affected records. Preserve later episodes, recordings and corrections, rebuild statistics and run both checks before publishing.

## Trance Around the World

The archive contains 452 broadcasts with 9,846 track entries. Episodes 001–450 run from January 13, 2004 to November 10, 2012. The two additional broadcasts are [169.5](https://cuenation.com/?page=cues&folder=tatw) on June 26, 2007 and 349.5 on December 10, 2010. They use a null `number` and a `specialNumber` for display. They contribute plays and leave numbered streaks intact.

- Compare the per-episode [Freezenet tables](https://www.freezenet.ca/wiki/index.php?title=Trance_Around_The_World), [MixesDB index](https://www.mixesdb.com/w/Category:Trance_Around_The_World) and [CueNation listings](https://cuenation.com/?page=cues&folder=tatw). Preserve guest set order, features and version names. Source times can refer to different recordings. Use broadcast dates for live recordings aired later, including 106, 169.5 and 248. Several early weeks had no episode. The regular show moved from Tuesday to Friday with 170.
- The structured tracklists supply the base credits, including [episode 75](https://www.freezenet.ca/wiki/index.php?title=Trance_Around_the_World_075). The other lists supply additional versions, exact label matches and identified plays. Cue timings and MixesDB include three short guest tracks in 322 that Freezenet lists separately. The archive excludes radio jingles and fan recreations. Unknown artists, tracks and mixes retain ID markers. Older archives can disagree about spelling, remixes and guest boundaries.
- [Episode 450](https://www.freezenet.ca/wiki/index.php?title=Trance_Around_the_World_450) includes the two warm-ups and four guest mixes. The closing Above & Beyond performance already appears as ABGT 001. Both belong to the same Saturday. Keep the separate dates for recording and broadcast in mind when comparing lists.
- The [Above & Beyond Mixcloud profile](https://www.mixcloud.com/aboveandbeyond/) has 54 verified full shows from 395 through 449, excluding 400. The `mixcloud` field uses `Full episode` for these and individual performer names for sets from 350 and 400. No fan uploads or unverified YouTube chapters are used. TATW corrections require manual review.

### Listening links

Keep live players on upcoming cards and episode recordings on episode rows. Archived cards show the show name and logos. Expand an episode row for its tracklist. Keep tracklist source credits separate from playback. The ranking view builds `rankingChapters` from the selected year and enabled shows. The newest valid chapter for each version wins. IDs match only their own episode position. A heading shared by several versions has no playback action. Compare the timestamp against **Plays** before publishing.

Existing Mixcloud links and archive matching helpers remain available. Scheduled collection uses only the providers listed in the specification. Historical procedures below apply only to separately authorized archive work.

The independent [TATW podcast feed](https://cdn.trancearoundtheworld.co.uk/podcasts/tatw/feed.xml) supplies 468 audio enclosures for 450 numbered shows. Match the number and part in each title to the enclosure filename and store the published URL in archiveAudio. Keep the guest sets already on Mixcloud. The archive host rate-limits batch requests. Check the feed instead of downloading the media. GDJB’s player is separate from its Podbean replay. Keep the source directory in `index.html` current when adding a provider, including historical tracklist and artwork credits.

### Adding a show

1. Register the show, date range, host column, weekday, marks and accent. Check that switching the show off grays out its logo and timeline without changing the year. Verify the footer, shared column behavior and show filters.
2. For a new active series, define the weekly clock or date-only podcast in `shows.js`, register approved roles in `scripts/config.mjs` and test the activation boundary, source identities and extraction before enabling it. Empty history is valid.
3. For another weekly date-based show set `dateBased: true` and `firstWeeklyDate` to its first archived broadcast date (YYYY-MM-DD). This anchors gap checks, streaks and comebacks. Define explicit rules for specials, missed weeks and same-day collisions. For an ended show, keep it out of the active schedule.
4. Add verified source links, service preferences and media patterns where appropriate. Check `upcomingLinks`, `replayLinks`, `renderTracklist` and the CSS visibility rules. Add regression tests for overlapping years, numbering, missing credits, replay URLs and annual totals. Follow [Adding an earlier year](#adding-an-earlier-year) for the archive import.

### Magic Island · Music for Balearic People

MI is closed. Keep it out of data/shows.json, the collector registry and all recurring requests. Use [CueNation](https://cuenation.com/?page=cues&folder=magicisland) for one recording per broadcast and [MixesDB](https://www.mixesdb.com/w/Category:Magic_Island) to check air dates and match labels by artist and title. Exclude hourly station intros. The Friday run skips September 25, 2009 and January 1, 2010. Episode 122 belongs to September 10, 2010. Episodes 555 and 556 belong to January 2019. The [first part of 200](https://www.mixesdb.com/w/2012-03-09_-_Roger_Shah_-_Music_For_Balearic_People_200_%28Special_Edition%2C_Pt.1%29) carries the number. The [second part](https://www.mixesdb.com/w/2012-03-16_-_Roger_Shah_-_Music_For_Balearic_People_200_%28Special_Edition%2C_Pt.2%29) has a null number and its own air date.

Replay links come from [Roger Shah](https://www.mixcloud.com/rogershah/) and the [Magic Island archive](https://www.mixcloud.com/rogershahpresentsmagicisland-m/). Check both show title and episode number because the latter account includes unrelated series. Verify both hours before adding split recordings. The palm and host lettering are tracker-specific SVGs.

### Future Sound of Egypt

The working FSOE clock is Wednesday 22:00 Europe/Amsterdam for two hours, pending confirmation. Match the numbered [Aly & Fila streams](https://www.youtube.com/@alyandfila/streams) by channel, number and date. The upload time can differ from the air date, as for episodes 944 and 947. Keep Wednesday as the regular anchor. A verified upcoming event overrides its slot. Replays have no inferred song offsets.

After airtime, the official article lookup reads the [official index](https://futuresoundofegypt.com/blogs/blog/tagged/fsoe) for custom slugs and tries the standard article URL when unlisted. Check the canonical number, remove station intros and outros and separate Wonder of the Week from labels. The [CueNation sheet](https://cuenation.com/?page=cues&folder=fsoe) is checked independently during the secondary window. Run `node --test scripts/fsoe.test.mjs scripts/main-update.test.mjs` when editing these parsers.

The 2006–2025 backfill uses one [CueNation](https://cuenation.com/?page=cues&folder=fsoe) edition per numbered broadcast, favoring the most identified credits. Episode [475](https://futuresoundofegypt.com/blogs/blog/fsoe475) uses the official countdown. The show initially aired monthly, moved to weekly in 2008, then switched to Wednesdays at 500. Sequence by number. Six separately dated anniversary events for 300, 350 and 400 have partial sets with null numbers. Never add a second copy of a set from a different recording.

Match labels by artist and title including remix against Freezenet, FSOE articles and the Aly & Fila SoundCloud feed. Only link SoundCloud episodes from the artist feed. Check candidate videos from TranceAttack and Freezenet with YouTube metadata for the correct number and official artist channel. Cue offsets are recording-specific and must not be copied to videos. Review the annual fixtures after correcting historical credits.

The 2026 import uses CueNation for 947, 968, 986 and 988. For 970 the sheet includes Jamie Hughes – Sunrise, missing from the official sequence. Keep both sources and the matching article labels. The rose pyramid is a tracker-specific mark. The [artist wordmark](https://alyandfila.com/wp-content/uploads/2025/03/logo-white.png) comes from Aly & Fila.

### Show identities and assets

Historical GDJB uses one entry per broadcast date with a null number. Prefer dated [official descriptions](https://gdjb.podbean.com/) over upload dates. For earlier years and missing lists compare [CueNation](https://cuenation.com/?page=cues&folder=gdjb) and [MixesDB](https://www.mixesdb.com/w/Category:Global_DJ_Broadcast). Choose a single edition or combine complementary parts in hour order. Keep source URLs. Exclude commercials, bonus compilations and duplicate sets. Conflicting listings were counted once on 2003-03-20, 2003-04-07, 2003-06-09 and 2004-12-20. Revisit these dates if stronger evidence appears.

The earliest dated credits use CueNation’s March 26, 2002 WMC listing. Before March 2005 treat lists as partial and Mondays as regular for streaks. Off-day specials count toward rankings only for their own plays and cannot extend a streak. From March 24, 2005 through 2024 Thursday coverage has gaps on 2005-10-27, 2008-12-25 and 2017-12-21. These are missing credits, not confirmed cancellations. Keep the legacy coverage check anchored at January 2, 2025. After verified historical corrections regenerate statistics and review the annual fixtures in scripts/archive.test.mjs.

Modern GDJB uses the Thursday broadcast date in America/New_York. The initial import covers 103 weeks starting January 2, 2025, with 1,659 plays in 2025 and 1,618 through December 17, 2026. Older descriptions came from the [podcast archive](https://gdjb.podbean.com/). Exclude the [Afterdark compilation](https://gdjb.podbean.com/e/afterdark2025/) because its two halves are already present. The [cover](https://pbcdn1.podbean.com/imglogo/image-logo/753195/GDJB-WEEKLY-COVER-ART_cmaqfm.jpg) and [artist mark](https://www.markusschulz.com/logo.png) are stored locally.

The updater checks the [official player](https://www.markusschulz.com/gdjb.html) and the [official feed](https://feed.podbean.com/gdjb/feed.xml). Wednesday through Saturday publications can match Thursday. Verify the post identity and guest boundaries. Recheck numbered segments and supplied offsets when changing `gdjbEpisode`. Preserve prior data on ambiguous posts or incomplete lists.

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

## 2024 archive

ASOT 1154–1205 aired on Thursdays. Group Therapy 560–609 includes [ABGT 600](https://www.youtube.com/watch?v=886D7uuD4sY), recorded on Saturday, October 19 in Mexico City. The video was posted eight days later. Keep the Friday [Journey to ABGT600, Part 2](https://www.youtube.com/watch?v=EyWp8crDWZo) and the Saturday concert in the same week. The other specials are [Part 1](https://www.youtube.com/watch?v=kriGrLbfo4s) on October 11 and [Best of 2024, Part 1](https://www.youtube.com/watch?v=SEiQg1mJvJM) on December 27.

- The import used ASOT’s episode pages and verified recording descriptions. [ASOT 1163](https://www.youtube.com/watch?v=1hsRmyOxtz0) uses the channel’s chapters. [ASOT 1195](https://www.astateoftrance.com/listen-now-asot-1195/) covers the radio tracklist within the ten-hour ADE stream. Its set times do not identify individual tracks.
- [ABGT 580](https://www.youtube.com/watch?v=zooKP2mzJcc) repeats the same chapter list twice. Count it once. ABGT 599 uses the [official DJ mix](https://music.apple.com/us/album/group-therapy-599-dj-mix/1772044223). No full YouTube recording was verified for that episode. ABGT 600 uses the [published set list](https://watchthedj.com/djvideos/above-beyond--live-at-group-therapy-600-x-hipdromo-de-las-amricas-mexico-city-abgt600-2024) for the main concert. Only chapters from verified official videos supply YouTube time links.
- Some ASOT articles append a named credit to an ID. The original credit and article link are stored in `resolution` when the replacement is clear. Leave ambiguous entries unresolved for manual review.

## 2025 archive

The saved snapshot includes ASOT 1206–1257 and ABGT 610–658. Group Therapy also aired [Best of 2024, Part 2](https://www.youtube.com/watch?v=G9LBMm3u344), [Anjuna25](https://www.youtube.com/watch?v=bqmcdmNU2wI) and [Best of 2025, Part 1](https://www.youtube.com/watch?v=KyygJwUyktc). Specials use their dates as identifiers. The timeline marks years with saved episodes.

The initial import matched each broadcast to the official recording. ASOT used the numbered articles, the official [Year Mix list](https://www.astateoftrance.com/a-state-of-trance-year-mix-2025-tracklist/) and video chapters, including [1239](https://www.youtube.com/watch?v=jTrDP9XX1pQ) and [1240](https://www.youtube.com/watch?v=kNOzAUDEDsE). The Top 50 countdown follows broadcast order. Group Therapy used the channel’s chapter lists. Three broadcasts needed additional sources.

| Episode | Tracklist coverage |
| --- | --- |
| ASOT 1248 | The [ADE recording](https://www.youtube.com/watch?v=K68WmN_vseQ) lists DJ sets. The October 23 radio portion uses the [DJ mix](https://music.apple.com/us/album/asot-1248-a-state-of-trance-episode-1248-dj-mix-ade-special/1848401946) and [radio log](https://cuenation.com/?filename=Armin+van+Buuren+-+A+State+of+Trance+1248.cue&folder=asot&page=tracklist). Festival sets outside the radio programme are excluded. |
| ABGT 622 | [DJ mix](https://music.apple.com/us/album/group-therapy-622-dj-mix/1806670221) and [MixesDB](https://www.mixesdb.com/w/2025-04-04_-_Above_%26_Beyond%2C_Signum_-_Group_Therapy_Radio_%28ABGT_622%29), including Signum’s guest set. |
| ABGT 656 | [DJ mix](https://music.apple.com/us/album/group-therapy-656-dj-mix/1858660537) and [MixesDB](https://www.mixesdb.com/w/2025-12-05_-_Above_%26_Beyond%2C_Kasablanca_-_Group_Therapy_Radio_%28ABGT_656%29), including Kasablanca’s guest set. |

These editions differ from the videos. Never transfer their elapsed times to YouTube. The archive tests check weekly coverage, specials, recording identities and chapter order. Run `npm test` and `node scripts/check-data.mjs` after corrections.

## Historical imports

- The January 2, 2026 special *Best of 2025 Part 2* counts toward 2026 and does not advance the numbered schedule.
- Spotify searches are generated in the browser by `TranceStats.spotifySearch`. Store artist and full version title only. The snapshot validator rejects stored Spotify URLs on tracks. Keep album evidence for ID resolution separate from listening links.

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
