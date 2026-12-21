# Trance Broadcast Tracker · Main update workflow

Version 2.0 · December 21, 2026 · [Original v1.0 specification](https://github.com/lgprgr/trance-broadcast-tracker/blob/f406170abb1d9ea0e045eca04275bfdcf2115c91/MAIN_UPDATE_WORKFLOW.md) · [Source checks](docs/MAIN_UPDATE_VERIFICATION.md) · [Maintenance](MAINTENANCE.md)

One unattended [GitHub Actions workflow](.github/workflows/update-data.yml) runs at **00:00 and 12:00 UTC** for all ten active shows. A manual run uses the same code. [Pages](.github/workflows/pages.yml) publishes the validated snapshot. The closed TATW and Magic Island archives remain available to the site.

## How an episode reaches the site

1. **Schedule.** Keep two upcoming regular slots per show. Use the show’s local clock, including daylight saving time. Podcasts have a date only. Identify each slot by its show and original date, even after a move. Skipped dates, cancellations, extras and specials must never renumber later weeks.
2. **Confirm.** Use the official event or feed below. Check the channel or publisher, date, identifiers, title and number when available. Keep uncertain matches pending. A generic weekly player can supply a link. Only an individual event can confirm its start and end. Podcast dates follow the publisher’s UTC release date, even if a video arrives later.
3. **Collect.** Check replays and one official tracklist for 15 elapsed days from the broadcast end or podcast release. Use the actual end, announced end or scheduled duration, in that order. For an unreleased podcast use midnight UTC after its expected day until publication supplies a time. The exact 15-day boundary is excluded. A missing list never blocks another episode.
4. **Save.** A valid list moves its slot from `data/shows.json` to `data/episodes.json` with its identity intact. Keep the source URL, repeated songs, unknown credits and only timestamps supplied in that list. Preserve zero seconds and gaps. Accept a complete replacement from the designated publisher or leave the old list intact. Hold shorter lists, lost timestamps and changes to protected content. Timed links require a corresponding YouTube replay. Podcast audio opens the full recording.
5. **Maintain video links.** Reuse current API reads and rotate through at least 50 more known IDs per run when available. Keep refreshed titles and durations in the temporary [display file](MAINTENANCE.md#youtube-video-refresh). This separate check continues after 15 days and cannot change a tracklist.
6. **Calculate.** Rebuild `data/stats.json` from saved, non-cancelled episodes when the snapshot changes. Preserve the existing rules for versions, repeats, unknown IDs, themes, year boundaries, rankings and badges. Browser filters and remix grouping stay independent of collection.
7. **Validate and publish.** Test before and after collection. Validate episode identities, source URLs, protected data, replay links, times and statistics. Publish a consistent commit and verify the live files. Ignore a bad source response for its episode while continuing other shows. A failed snapshot check blocks publication.
8. **Monitor.** Publish a read-only report with the last and next checks, video progress, show status, dated warnings and recent runs. Times follow the browser or UTC. Keep diagnostics public-safe. Corrections and historical backfills happen separately in the repository.

## Sources and weekly schedule

The fixed schedule lives in [shows.js](shows.js). [Configuration](scripts/config.mjs) holds approved channels, feeds, parsers and thresholds. The active schedule stores `category` as `broadcast` or `podcast`. Each row has **one** designated tracklist source. No secondary collection or automatic comparison runs.

| Show | Weekly slot | Details and live stream or release | Replays | Tracklist and timestamps |
| --- | --- | --- | --- | --- |
| A State of Trance | Thu 20:00–22:00 Amsterdam | Armin van Buuren YouTube | YouTube | [ASOT articles](https://www.astateoftrance.com/category/episodes/) |
| Group Therapy | Fri 19:00–21:00 London | Above & Beyond YouTube | YouTube | YouTube description |
| Future Sound of Egypt | Wed 22:00–00:00 Amsterdam, provisional | Aly & Fila YouTube | YouTube | [FSOE articles](https://futuresoundofegypt.com/blogs/blog/tagged/fsoe) |
| Global DJ Broadcast | Thu 12:00–14:00 New York | [GDJB player](https://www.markusschulz.com/gdjb.html) | Podbean | Podbean notes |
| VONYC Sessions | Sun 20:00–22:00 Berlin | Paul van Dyk YouTube | YouTube | YouTube description when supplied |
| Resonation Radio | Wed 20:00–21:00 Amsterdam | Ferry Corsten YouTube | YouTube and RadioPush | RadioPush notes |
| PRISMATIC | Fri | Acast feed | Acast and YouTube | Tiësto YouTube description |
| Pure Trance Radio | Thu, provisional | Podbean feed | Podbean and YouTube | Podbean notes |
| Planet Perfecto | Thu | Libsyn feed | Libsyn and YouTube | Libsyn notes |
| Sun:Sets | Fri | This Is Distorted feed | Publisher audio | Publisher notes |

## Warnings and review

- **Schedule changes.** Compare actual broadcast start and end against the original slot, using announced times where actual times are unavailable. Allow up to ten minutes on each boundary. Compare podcasts by release day. A regular episode counts once even if both ends differ or many runs see it. Warn after three consecutive mismatches or five in the latest ten completed regular slots. Missing observations break the consecutive count. Specials, extras and cancellations are excluded. Never adjust a weekly rule automatically.
- **Source problems.** Report failed reads, unsafe data and ambiguous matches. Escalate the same failed check after three runs. After a day without confirmation, flag the slot. After 15 days hide unsupported expectations, keep evidenced episodes visible and flag missing lists for backfill. A GDJB feed post can establish that a show exists without establishing its clock.
- **Review.** Track the episode, tracklist and timestamps separately using `new`, `review` or `verified`. No automatic process marks a record verified. Keep collecting within the same window and flag conflicting updates. A protected list or time set keeps the entire list intact so a timestamp cannot move to a different track. See [review instructions](MAINTENANCE.md#review-status).

## Decisions for later

- Decide whether to link CueNation per episode, collect a separate copy for human or AI comparison, or leave it entirely manual. It was the secondary source for all ten shows. Existing historical citations stay intact.
- Decide what to do when VONYC descriptions omit credits. Keep the current source pending that decision. Check the provisional FSOE clock and irregular Pure Trance Radio releases as evidence accumulates.
- Revisit the single 15-day window after observing late releases.
- Review statistics calculation separately from the public layout and episode presentation.
- Review dynamic rankings and badges, including the browser’s remix grouping.
- Decide how assisted backfills and corrections should be reviewed, and whether the monitor needs any editing controls.
