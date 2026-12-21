# Trance Broadcast Tracker

Read [the handoff](docs/HANDOFF.md), [the workflow specification](MAIN_UPDATE_WORKFLOW.md) and the applicable sections of [maintenance](MAINTENANCE.md) before changing data collection. The original specification is versioned. Document proposed rule changes separately until agreed. The December 19 technical audit describes an earlier commit and has outstanding items. Check current behavior before applying any recommendation.

- The only scheduled writer is `.github/workflows/update-data.yml`. Its normal and manual paths run `npm run update-data`. This command writes files. Use a disposable copy for integration work. Never test by triggering a live deployment.
- Edit source configuration in `scripts/config.mjs`, weekly rules in `shows.js`, and parser fixtures next to the implementation. Preserve the approved provider roles, original slot IDs, curated history, manual flags, TATW/ABGT handover and closed MI/TATW archives. Keep historical imports separate.
- Do not edit derived rankings by hand. Use the handoff rebuild procedure for authorized corrections. Preserve newer bot changes before publishing. A main push deploys.
- Run `npm test`, `node scripts/check-data.mjs` and `bash scripts/stage-data.sh "$(mktemp -d)"`. Check the candidate as well as the starting copy. Test the timeline, date-only podcasts, both replay links, time zero, historical navigation and monitoring exports locally when affected.
- Keep refreshed YouTube titles and durations outside Git. Preserve the [rolling verification and temporary display](MAINTENANCE.md#youtube-video-refresh) path, use a disposable copy for checks, and test the site with fresh, missing and expired display data. Include `.gitignore` in rehearsal copies.
- All staged files, Git history and logs are public. Keep credentials in Actions secrets. Use the structured diagnostic fields only. Never include raw responses or exception text. The operational page must stay out of public navigation and sitemaps.
