# Run, check and publish TBT

[Task guide](../AGENTS.md) · [Local preview](#preview-the-site) · [Monitoring](#monitoring) · [Troubleshooting](#troubleshooting) · [Publishing](#publish-and-recover)

Use Git, Node.js 24 as in CI, npm and Python 3. The integration rehearsal and Actions restore steps use `jq`. There is no package install, bundler or separate database. Start at the repository root.

## Check the starting copy and the candidate

Inspect local edits and compare with current `main`. Record the starting commit, affected show and date where relevant, reproduction and expected outcome. Reconcile upstream changes without overwriting local work.

```sh
git status -sb
git fetch origin main --tags
git log -5 --oneline
git log --oneline --left-right HEAD...origin/main
```

Run these three checks **before editing and on the final candidate**. Use a fresh staging directory each time.

```sh
npm test
node scripts/check-data.mjs
bash scripts/stage-data.sh "$(mktemp -d)"
```

The tests cover historical coverage, clocks, parsers, failed writes, replay recovery, reporting and [browser statistics](site.md#rankings-and-badges). [check-data](../scripts/check-data.mjs) checks the complete roster, episode files, replay report and published digests when present. [Staging](../scripts/stage-data.sh) compacts the show files, builds the [public manifest](data.md#who-writes-what) and monitor, then validates the result. Run affected [desktop and phone checks](site.md#desktop-and-phone-checks) too.

## Preview the site

Build a local copy with the [Pages asset list](../.github/workflows/pages.yml). Run from the repo or a disposable project root. No API key is needed. Stop with Ctrl+C.

```sh
site=$(mktemp -d)
bash scripts/stage-data.sh "$site/data" &&
cp -R marks monitoring.html monitoring.js monitor-model.js index.html app.js timeline.js shows.js styles.css schedule.js stats.js track-info.js logo.svg preview.png favicon.png apple-touch-icon.png "$site/" &&
python3 -m http.server 8000 --bind 127.0.0.1 --directory "$site"
```

Check [the tracker](http://127.0.0.1:8000/) and [monitor](http://127.0.0.1:8000/monitoring.html). A raw checkout lacks staged monitoring fields, recorded years and digests. A local build normally lacks the expiring Actions display files. Only Pages inserts the stable link.

## Rehearse data writes

**Never dispatch a production workflow as a test.** Use fixtures first. For an approved rehearsal or assisted edit, review and export the Git index including `.gitignore` and `.github`. This excludes unstaged changes, untracked files and Git history.

```sh
work=$(mktemp -d)
git checkout-index --all --prefix="$work/" &&
mkdir "$work/previous" &&
cp "$work"/data/episodes_*.json "$work/previous/"
```

For **assisted archive changes**, work inside the copy and follow [backfill and validation](data.md#backfill-or-correct-data). Keep temporary research outside the repo. Transfer only reviewed changes.

For **collection changes**, start with [read-only source checks](collection.md#check-a-source). The following optional integration rehearsal contacts providers and writes data in the copy. YouTube checks fail without a restricted key. Run the replay checker only after a new save. A degraded local collection can save valid data and still exit nonzero.

```sh
(
  cd "${work:?create the disposable copy first}" || exit 1
  before=$(jq -r .lastSave data/monitoring.json) || exit 1
  result=0
  npm run update-data || result=$?
  after=$(jq -r .lastSave data/monitoring.json) || exit 1
  [ "$before" != "$after" ] || exit 1
  npm test && node scripts/check-data.mjs &&
    bash scripts/stage-data.sh "$(mktemp -d)" previous || exit 1
  node scripts/check-replays.mjs &&
    bash scripts/stage-data.sh "$(mktemp -d)" previous || exit 1
  exit "$result"
)
```

Inspect errors, affected IDs, provider identities and the diff. Repeat with the same inputs to check for duplicates. The `previous` argument enforces unattended protections. Keep it off intentional assisted edits. Never publish rehearsal output. Remove disposable copies when finished.

## Monitoring

[The operator view](https://lgprgr.github.io/trance-broadcast-tracker/monitoring.html) is public, read-only, unlinked from the tracker and excluded from indexing. Keep it out of sitemaps. It displays the last saved state. Use [Actions](https://github.com/lgprgr/trance-broadcast-tracker/actions) for failures that prevented a save or deployment.

- [monitor.mjs](../scripts/monitor.mjs) records steps, checks, changes, recoveries and 90 days of runs. Findings use stable keys, first and last times, a count incremented at most once per run and explicit resolution. Preserve older reports. Use allowed fields and reason codes. Test `validateReport` with historical and invalid inputs.
- [stage-report.mjs](../scripts/stage-report.mjs) strips individual video checkpoints, preserves the writer’s run and attempt and derives coverage for all shows. Publisher links and upcoming counts apply to active series. A later writer can confirm an earlier deployment. The archive report’s `cutoff` should match `lastSave`. A missing match can indicate a failed checker.
- [The dashboard](../monitoring.js) shows local check times, the last 14 updates, per-show coverage and replay progress. Bars count distinct targets with a definite result. A retry can coexist with an earlier result. Compare last-run attempts, passive links, retries and overdue videos per service. An empty bar can mean no results yet.
- Filter by issue type and search by episode ID, provider, field or reason. Use [assisted review](data.md#review-scopes) to make decisions. The dashboard never submits edits. Test desktop and phone filtering, no results, failed parts, recovery and stale or missing reports.

## Troubleshooting

| Symptom | First action |
| --- | --- |
| Stale check or warning | Compare the latest [Actions run](https://github.com/lgprgr/trance-broadcast-tracker/actions), attempt, commit, published report and Pages verification. A report can lag a failed writer. A collection health failure can coexist with a valid deployment. |
| Check changed, archive did not | Normal for an unchanged run. Compare the stored slot, source, release boundary, [collection window](../scripts/config.mjs) and item flags. Use a sanitized fixture for changed markup. Preserve the last good data. |
| Repeated YouTube failures | Group by recording and [reason](collection.md#diagnose-video-failures). Compare the first report with the archive change. A refresh checkpoint and a permanent review flag answer different questions. |
| Archive review backlog | [Count open fields](data.md#count-open-fields), list missing material separately and inspect [edition and credit differences](data.md#backfill-or-correct-data). |
| Schedule warning | Compare actual and expected times in the show’s zone. Inspect `schedule` and occupied original dates. Confirm a recurring change with the owner before updating the schedule. |
| Missing link or incorrect count | Check enabled services, recording identity, time bounds and host allowlists. Check the original positions in the matching show file and the selected year and shows. |
| Blank or mixed site | Check the project-relative path, console, HTTP status, cache, staged asset list, per-show digests and manifest version. Retry in a clean tab against the deployed commit. |
| Interrupted local write | Exclude another writer. Preserve `data/.update-data`. Validate the current set and any complete `before` backup with `node scripts/check-data.mjs DIRECTORY`. Recover core files and matching report together before moving the lock aside. |

## Publish and recover

1. Review `git status -sb`, stage only intended files and inspect `git diff --cached --check`, `git diff --cached --stat` and `git diff --cached`. Review binary removals separately. Run `git fetch origin main --tags` again. Preserve newer bot data, reapply the scoped edits and revalidate after reconciliation.
2. Publish agreed changes to `main` by default unless the owner requests otherwise. Never force-push. On rejection fetch again and reconcile. Every ordinary push to `main` deploys, including docs. The [data writer](../.github/workflows/update-data.yml) explicitly calls [Pages](../.github/workflows/pages.yml) after its [two jobs](collection.md#one-schedule-and-two-writers).
3. Pages checks out current `main`, tests it, restores display artifacts and stages public assets. Build and deploy run in separate jobs with the GitHub Actions Pages source and `github-pages` environment. Keep the public file list and checksums current. Only the collector and called replay checker receive the restricted `YOUTUBE_API_KEY` secret. Pages needs no provider key.
4. Confirm **Verify published files** succeeded, then check the changed paths on the [live site](https://lgprgr.github.io/trance-broadcast-tracker/) and any changed GitHub links. For a deployment-only failure, retry the current artifact or deploy the latest validated commit through Pages. A deployment alone collects no episodes. Avoid retrying a stale writer or checker.
5. For a regression, revert the specific code change on current `main`. Restore only affected records, preserve later imports and [validate the data](data.md#validate-an-archive-edit). For artifact errors, compare the producing revision, run, attempt and digest with the [current](../.github/actions/restore-video-display/action.yml) and [archive](../.github/actions/restore-archive-display/action.yml) restore steps.

## Stable releases

The footer links the latest reachable dated tag, currently [20261226](https://github.com/lgprgr/trance-broadcast-tracker/tree/20261226). [Changes since that release](https://github.com/lgprgr/trance-broadcast-tracker/compare/20261226...main) include unified records, dated review scopes, the separate replay checker, protection for reviewed YouTube data, and calendar and source refinements. Earlier milestones remain in [Git tags](https://github.com/lgprgr/trance-broadcast-tracker/tags).

Only tag an agreed release. Update this summary and comparison link, check the candidate and commit on current `main` before pushing. Choose an unused `YYYYMMDD`, then `.2`, `.3` and so on for the same day. Keep tags immutable.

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
