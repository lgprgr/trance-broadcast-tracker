# Trance Broadcast Tracker · Main update workflow

Version 2.8 · December 27, 2026 · [Previous v2.7](https://github.com/lgprgr/trance-broadcast-tracker/blob/1d0da2c/MAIN_UPDATE_WORKFLOW.md) · [Original v1.0](https://github.com/lgprgr/trance-broadcast-tracker/blob/f406170abb1d9ea0e045eca04275bfdcf2115c91/MAIN_UPDATE_WORKFLOW.md) · [Source checks](docs/MAIN_UPDATE_VERIFICATION.md) · [Operations](docs/HANDOFF.md)

[Update episode data](.github/workflows/update-data.yml) runs at **00:00 and 12:00 UTC** for all ten active shows. Manual dispatch may first apply a confirmed [monitoring batch](MAINTENANCE.md#verify-or-undo-a-warning), then runs the same writer. [Pages](.github/workflows/pages.yml) publishes the validated snapshot. The other seven series have category `archive`. They have no scheduled requests or future slots.

## How an episode reaches the site

1. Keep two upcoming regular slots per active show in its own file, for example `data/episodes_asot.json`. Give every closed series its own historical file. Store the full roster, colours, debut and finale dates and active schedule rules in `data/shows.json`. The browser uses its own clock to move a card from upcoming to live to pending, even between updates. Use local broadcast clocks with daylight saving or a date-only podcast release. Use the [shared episode format](MAINTENANCE.md#shared-episode-format) for all series. Preserve each original slot ID even after a move. Never infer numbers by counting weeks.
2. Confirm the publisher, date, episode identity, title and number when available. A successful GDJB player check supplies links to upcoming episodes for that run. Keep existing links if a later check fails. An individual event can confirm its clock. For podcasts use the feed’s UTC release day. Prefer the official page or feed title, then the official replay title, then the generated fallback. Keep guest and edition in that title. Set the special flag from explicit publisher wording. Hold uncertain matches.
3. Each run checks every uncancelled episode of an active show within **30 elapsed days** of its broadcast end or release, including earlier imports. Reconstruct missing regular slots only inside that window and no earlier than the debut. Count moved slots by original day. Change `collectionDays` once in [schedule.js](schedule.js) to tune the window. Use actual end, announced end or scheduled duration in that order. Until podcast publication, use midnight UTC following the expected day.
4. Add a valid official list to that same episode. Show tracklists for listed, uncancelled episodes. Preserve order, repeats, IDs, and source URL. Hold shorter replacements and uncertain matches. Protect reviewed fields while updating the rest. A missing list never blocks later episodes.
5. Take explicit chapter times only from the matching YouTube recording, including zero. Refresh them automatically with the recording. Exclude chapter offsets from assisted reviews. Podcast audio opens the full recording. Apply the same window to [video maintenance](MAINTENANCE.md#youtube-video-refresh). Keep refreshed titles and durations outside Git. Older episodes require a separate owner-triggered assisted review. A passing recheck updates the recording checkpoint. Only a separate [archive review](MAINTENANCE.md#review-status) can accept a stored field.
6. Save changed show files and update the schedule version. Compare the entire archive against the approved pre-collection files. Test before and after collection and validate the staged episode files before committing. Collection covers all active shows. The browser calculates [annual rankings](MAINTENANCE.md#browser-statistics) for the visitor’s enabled shows. A failed source can leave one episode pending. A failed snapshot check blocks publication.
7. At staging, derive each show’s recorded years from its uncancelled tracklists and the last check time from monitoring. Verify each published file including the local artwork and expose dated issues, recent runs and video progress through the [monitor](docs/HANDOFF.md#monitoring). Use the separate [review process](MAINTENANCE.md#review-status) for assisted corrections.

## Sources and weekly schedule

[shows.js](shows.js) defines the clocks. [config.mjs](scripts/config.mjs) defines channels, feeds, roles and thresholds. The first six rows have category `broadcast`. The final four are `podcast`.

| Show | Weekly slot | Details and live stream or release | Replays | Official tracklist |
| --- | --- | --- | --- | --- |
| A State of Trance (`asot`) | Thu 20:00–22:00 Amsterdam | Armin van Buuren YouTube | YouTube | [ASOT articles](https://www.astateoftrance.com/category/episodes/) |
| Group Therapy (`abgt`) | Fri 19:00–21:00 London | Above & Beyond YouTube | YouTube | YouTube description |
| Future Sound of Egypt (`fsoe`) | Wed 22:00–00:00 Amsterdam, provisional | Aly & Fila YouTube | YouTube | [FSOE articles](https://futuresoundofegypt.com/blogs/blog/tagged/fsoe) |
| Global DJ Broadcast (`gdjb`) | Thu 12:00–14:00 New York | [GDJB player](https://www.markusschulz.com/gdjb.html) | Podbean | Podbean notes |
| VONYC Sessions (`vonyc`) | Sun 20:00–22:00 Berlin | Paul van Dyk YouTube | YouTube | YouTube description when supplied |
| Resonation Radio (`resonation`) | Wed 20:00–21:00 Amsterdam | Ferry Corsten YouTube | YouTube and RadioPush | RadioPush notes |
| PRISMATIC (`prismatic`) | Fri | Acast feed | Acast and YouTube | Tiësto YouTube description |
| Pure Trance Radio (`ptr`) | Thu, provisional | Podbean feed | Podbean and YouTube | Podbean notes |
| Planet Perfecto (`perfecto`) | Thu | Libsyn feed | Libsyn and YouTube | Libsyn notes |
| Sun:Sets (`sunsets`) | Fri | This Is Distorted feed | Publisher audio | Publisher notes |

## Closed series

Trance Around the World leads into Group Therapy, Corsten’s Countdown into Resonation Radio, Club Life into PRISMATIC and Solaris International into Pure Trance Radio. The Gareth Emery Podcast leads into Electric for Life, which ends at episode 120. Magic Island has its own line. See the [timeline evidence](docs/MAIN_UPDATE_VERIFICATION.md#timeline-and-artwork). Registering an archive does not import any episodes. Backfills require a [separate review](MAINTENANCE.md#backfill-or-correct-data).

## Warnings and review

- Compare actual start and end against the original clock, using announced values when necessary. Allow up to 15 minutes per boundary. Compare podcasts by release day. Warn after three consecutive mismatches or five in the last ten completed regular slots. Count each episode once. Missing observations break the streak. Exclude specials, extras and cancellations. Never adjust a weekly rule automatically.
- [Recording and list ranges](scripts/ranges.mjs) apply across all shows. Resonation, PRISMATIC, Planet Perfecto and Sun:Sets expect 60 minutes (45–75) and 8–30 tracks. The others, including Pure Trance Radio, expect 120 minutes (105–135) and 15–60 tracks. Exclude ASOT station themes. For publisher-marked specials (including marathons and Top countdowns), extras and extended announced slots, waive both upper limits. Keep the lower warnings. An unusually long file alone cannot prove a special.
- Accept structurally sound official lists outside the range. Keep warnings separate from malformed, truncated, duplicated or conflicting evidence. Check each recording independently. A range warning alone never fails collection. Verified deviations remain visible separately and continue to be checked.
- Flag failed checks, unsafe responses and ambiguous identities. Repeated source failures escalate after three attempts across runs. Flag an unconfirmed regular slot after one day. At expiry the calendar hides unsupported slots without rewriting them. Keep evidenced episodes visible and flag missing lists for assisted backfill. A GDJB feed item can establish a broadcast without proving its clock.
- Check protected records within the same window. Log expected assisted differences separately. Warn on uncertain order, truncated lists and conflicts with verified values. Only an authorized reviewer can mark an item verified. Missing flags mean unverified. A manual edit protects that field independently.

## Decisions already made

The earlier workflow compared and merged two lists, followed up for 65 days and supported editing from monitoring. It made credits and warnings difficult to review. The owner chose one official list, explicit timestamps, a rolling collection window and separate assisted corrections. The [21 affected lists were restored](docs/MAIN_UPDATE_VERIFICATION.md). Keep historical citations. Do not restore secondary collection, inferred timing, source-gap warnings or direct public writes. Monitoring prepares batches to accept a specific deviation, check a finding, verify individual saved values or undo decisions. Only authenticated repository writers can submit them through Actions. Never delete saved data on a source failure. For unavailable YouTube videos the same batch may fill a missing full title from independent evidence. Other corrections stay with the owner and AI.

## Decisions for later

This is the project backlog. Keep proposals here, separate from approved rules. Discuss them with the owner before implementation.

- Show a guest set as a span across the tracklist. Include its end and the host’s return, including mid-show ABGT guest mixes. Keep the existing start badge until the design is agreed.
- Review manual corrections and verification together. Decide how to track reviewed fields including confirmed absences by episode and report coverage per show. New feature names should only require checks on episodes outside that coverage. Preserve previous ID resolutions.
- Whether to link CueNation or expand its role beyond explicitly authorized [assisted comparisons](MAINTENANCE.md#compare-editions-and-credits).
- Missing VONYC credits, the provisional FSOE clock and irregular Pure Trance Radio releases.
- Discuss any further changes to the review batch before extending it.
