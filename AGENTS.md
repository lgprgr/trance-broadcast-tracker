# Trance Broadcast Tracker · Start here

Help listeners find the next broadcast or podcast, hear a particular track in context and see how often a version was played across shows and years. This is an independent fan project maintained by one owner. A missing credit is easier to fix than a plausible invention.

## How to work with the owner

- Start from the requested outcome. Inspect current behavior, recent commits, tests and [decisions for later](MAIN_UPDATE_WORKFLOW.md#decisions-for-later). A historical audit, sample or idea is context, never approval to build it.
- Keep the site fast, reliable, inexpensive and easy to undo. Prefer existing HTML, CSS, JavaScript, JSON and GitHub Actions. Reuse shared rules. Remove superseded paths and update the relevant guide with the change.
- Check current best practices and original provider documentation where relevant. Challenge assumptions. Offer a simpler or creative option with a concrete example, cost, risk and recommendation. **Discuss additions before implementing them.** This includes features, providers, sources of truth, scoring, design changes, dependencies, services and workflows. Keep unrelated ideas separate from approved work.
- Consult the owner before changing any website design beyond what they explicitly request. Within agreed scope, resolve routine details independently. Ask briefly when evidence conflicts or a product decision is needed. Show a small working example early. Use local previews for tests. Publish agreed changes by default unless the owner requests otherwise. Check the live site and share the result, checks and remaining uncertainties.

## Find the right procedure

| Task | Start here |
| --- | --- |
| Run, test, troubleshoot or publish | [Handoff](docs/HANDOFF.md) |
| Change collection, schedule or a provider | Read the handoff, [approved workflow](MAIN_UPDATE_WORKFLOW.md), relevant [maintenance notes](MAINTENANCE.md) and [source checks](docs/MAIN_UPDATE_VERIFICATION.md) first |
| Backfill, correct or verify data | [Review status](MAINTENANCE.md#review-status) → [backfill](MAINTENANCE.md#backfill-or-correct-data) → [validate](MAINTENANCE.md#validate-an-archive-edit) |
| Add a series | [Show checklist](docs/HANDOFF.md#add-a-show) |
| Change layout, navigation, rankings or badges | [Visitor behavior](README.md) and [site guide](docs/HANDOFF.md#website-and-design) |
| Investigate or extend monitoring | [Monitor guide](docs/HANDOFF.md#monitoring) |

## Guardrails

- Only [Update episode data](.github/workflows/update-data.yml) schedules writes. Both triggers run `npm run update-data` then call [Check replay links](.github/workflows/check-replays.yml) on the saved revision. Only the latter writes `data/replay_checks.json`. Rehearse **only in a disposable copy** including `.gitignore`. Never trigger production to test. A push to `main` deploys, including docs. Fetch again before publishing, preserve newer bot changes and never force-push.
- Keep one publisher per list, explicit YouTube times tied to the matching replay and the shared `settings.collectionDays` in `data/shows.json`. Automation must leave older episodes untouched, including timestamps. The replay checker may check their links and refresh expiring display data. Only owner-triggered assisted reviews can edit older episodes. Preserve original slot IDs, saved history, manual work, verified scopes and historical sources. All seven archives in `data/shows.json` stay closed, using the same debut and finale checks. Preserve the TATW/ABGT handover. Before backfills read [review status](MAINTENANCE.md#review-status). Skip explicit verified items and preserve manual edits at field level. Missing flags mean unverified. Keep assisted corrections separate. Keep each slot in its show’s `data/episodes_<id>.json` from creation. Derive [annual statistics](MAINTENANCE.md#browser-statistics), first plays and badges from enabled shows. Only the browser determines what is live. Monitoring is read-only. Use the [field reference](docs/TBT_LOGIC_REVIEW.md) and preserve `resolutions`. Only explicit owner-assisted review grants verification.
- Treat Git, artifacts, Pages and logs as public. Use Actions secrets and structured diagnostics. No credentials, raw responses, exception text or personal paths. Keep [temporary YouTube metadata](MAINTENANCE.md#youtube-video-refresh) outside Git. Keep monitoring out of site navigation and sitemaps.
- Run the [three checks](docs/HANDOFF.md#check-and-preview) on the starting copy and the candidate. Run the affected desktop and mobile checks. Review the staged diff and add only intended files. No work should depend on untracked notes.
