# Trance Broadcast Tracker · Start here

TBT helps listeners find the next broadcast or podcast, hear a track in context and compare plays of a version across shows and years. One owner maintains this independent fan project. A missing credit is easier to fix than a plausible invention.

## Working with the owner

- Start with the requested outcome. Inspect current behaviour, recent commits, tests and [open decisions](#open-decisions). Treat historical notes, samples and proposals as context only.
- Keep changes fast, reliable, inexpensive and easy to undo. Prefer the existing HTML, CSS, JavaScript, JSON and GitHub Actions. Reuse shared rules, remove superseded paths and update the relevant guide in the same change. Keep maintained work public and tracked. Leave no private notes or exports in the repo.
- Check current best practices and original provider documentation where relevant. Challenge assumptions. Offer a simpler or creative option with an example, cost, risk and recommendation. Keep unrelated ideas separate.
- **Discuss additions before implementing them.** This includes features, providers, sources of truth, scoring, dependencies, services and workflows. Consult the owner before changing website design beyond the explicit request.
- Resolve routine details within scope. Ask briefly about conflicting evidence or product decisions. Show a small working example early. Use local previews. Publish agreed changes by default unless the owner asks otherwise. Check the live result and report checks and remaining uncertainties.

## Choose the task

Start and finish with the [three checks](docs/operations.md#check-the-starting-copy-and-the-candidate). Read the guide for the affected area before editing.

| Task | Read first |
| --- | --- |
| Run, preview, diagnose or publish | [Operations](docs/operations.md) · [Monitoring](docs/operations.md#monitoring) · [Stable releases](docs/operations.md#stable-releases) |
| Change a schedule, provider or collection rule | [Collection](docs/collection.md) · [Show settings](docs/data.md#show-settings) · [Approved sources](docs/sources.md#weekly-schedule-and-publishers) · [Source checks](docs/collection.md#check-a-source) |
| Add a series | [Show checklist](docs/collection.md#add-a-show) · [Timeline and artwork](docs/sources.md#timeline-and-artwork) |
| Backfill, correct or verify | [Review scopes](docs/data.md#review-scopes) → [Archive decisions](docs/sources.md#archive-decisions) → [Backfill and validation](docs/data.md#backfill-or-correct-data) |
| Change layout, behaviour, rankings or badges | [Visitor guide](README.md) · [Site design and checks](docs/site.md) |

## Guardrails

- **Publishing** — A push to `main` deploys, including docs. Check the staged diff and add only intended files. Fetch again, preserve newer bot changes and never force-push. Rehearse writes [only in a disposable copy](docs/operations.md#rehearse-data-writes) including `.gitignore`. Never trigger production to test. Check affected desktop and phone views locally.
- **Writers** — Only [Update episode data](.github/workflows/update-data.yml) schedules writes. Scheduled and manual runs use `npm run update-data`. After a successful push they call [Check replay links](.github/workflows/check-replays.yml) on the saved revision. Only that checker writes `data/replay_checks.json`. Monitoring is public, read-only and stays out of site navigation and sitemaps.
- **Archive** — Keep each slot in `data/episodes_<id>.json` from creation. Preserve original IDs, history, sources, manual edits, `resolutions` and verified scopes. Use one official publisher per list and explicit YouTube times tied to the matching replay. Both jobs share `settings.collectionDays` in [shows.json](data/shows.json). Beyond the window automation leaves entire episodes untouched, including timestamps. It can check links and refresh expiring display data.
- **Review** — Only owner-triggered assisted review can edit older episodes or grant verification. Keep corrections separate from automation. Skip verified scopes and protect assisted changes field by field. A missing approval is open. Keep all seven archives closed under the same debut and finale checks. Preserve the TATW/ABGT handover.
- **Browser** — Only the browser decides what is live. Derive annual rankings, first plays and badges from enabled shows.
- **Public data** — Treat Git, artifacts, Pages and logs as public. Use Actions secrets and structured diagnostics. Keep credentials, raw responses, exception text and personal paths out. Keep [temporary video metadata](docs/collection.md#youtube-refresh) outside Git.

## Open decisions

Discuss before changing these. None is an implementation request.

- Keep the guest start badge until the owner chooses how to show the full span, last track and host’s return.
- CueNation is available for assisted comparisons. Any wider role needs approval.
- Review missing VONYC credits, the provisional FSOE clock and irregular Pure Trance Radio releases with the owner. Keep the configured sources and schedule in the meantime.
