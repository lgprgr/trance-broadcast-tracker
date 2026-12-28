# TBT update workflow

[Field reference](docs/TBT_LOGIC_REVIEW.md) · [Maintenance](MAINTENANCE.md) · [Run and publish](docs/HANDOFF.md) · [Source evidence](docs/MAIN_UPDATE_VERIFICATION.md)

## How an episode reaches the site

1. [Update episode data](.github/workflows/update-data.yml) owns the only schedule, at 00:00 and 12:00 UTC. An ordinary manual dispatch follows the same path. It checks the current branch, restores temporary display data and saves the previous episode files for comparison.
2. [Prepare](scripts/occurrences.mjs) fills missing regular dates still in the rolling window and keeps `settings.upcoming` future regular slots for each active show. Use `originalDate ?? date` to identify an occupied slot and keep its ID after any shift. Closed shows receive no new dates.
3. Match official details by saved provider identity, episode number or a sufficiently clear date and edition. Reject competing candidates. Update announcements and streams before airtime. Only a publisher cancellation cancels a slot. An unsupported slot becomes unconfirmed after the expected end. A recorded release can still lack a list.
4. [Collect](scripts/main-update.mjs) on every due slot until `settings.collectionDays` have elapsed, including completed lists. [One clock](schedule.js) uses broadcast end or podcast release. [windows](scripts/config.mjs) defines the exact boundary. The latest valid official values can replace open fields. Preserve nonempty values, reviewed fields, assisted corrections, source history and recording IDs. Hold shorter lists, ambiguous realignments, duplicate identities and broken sections for review. An unavailable source cannot erase anything.
5. Validate and compare the candidate with the prior archive. Only eligible episodes can change. Save the run even if the archive is unchanged. A rejected snapshot stops both writers. The update commits only show settings, episode files and monitoring.
6. Call [Check replay links](.github/workflows/check-replays.yml) on the exact saved revision. Only this job can write `data/replay_checks.json`. Both commits use normal pushes, so an intervening edit blocks a stale write. [Pages](.github/workflows/pages.yml) publishes current main after both jobs, including when only the checker failed. Owner pushes publish directly. Never dispatch collection to test a deployment.

## Sources and weekly schedule

[shows.json](data/shows.json) owns the clocks, settings and endpoints. [config.mjs](scripts/config.mjs) attaches title patterns and refresh limits. The first six rows have category `broadcast`. The final four are `podcast`.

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

Use `debut` and `finale` as the historical limits. The timeline groups successors by `column`. Preserve the TATW/ABGT handover and the [documented transitions](docs/MAIN_UPDATE_VERIFICATION.md#timeline-and-artwork). An ended show can have an empty episode file. Its saved replay links still enter the checker.

## Replay checks

[Inventory](scripts/check-replays.mjs) takes the same cutoff as the saved update and skips cancelled episodes. One key per distinct `[provider, target]` keeps the first and second parts independent. The first attempt creates a result. Subsequent passes update it in place. Check only saved replay targets. Never search for substitutes, fetch recordings, follow tracklist citations or edit episode files in this job.

| `settings.replayBudgets` key | Starting targets per run | Evidence |
| --- | ---: | --- |
| `youtube` | 100 | Batched ID lookup, up to 50 at once. Refresh eligible metadata and check access. |
| `mixcloud` | 50 | Public item key and positive audio length. |
| `soundcloud` | 10 | Public oEmbed response with a track player. |
| `podcastPage` | 20 | Podbean episode canonical URL and player marker. |
| `archiveAudio` | 15 | HEAD response with audio content type. |
| `podcast` | 10 | HEAD on the publisher audio URL. |

Tune these values in [shows.json](data/shows.json). At launch, two daily runs without failures cover 1,632 historical YouTube targets in 17 runs, 2,555 Mixcloud links in 52, 212 SoundCloud links in 22, 617 episode pages in 31 and 468 archive audio files in 32. These are planning estimates. HTTP providers run one request at a time per service with pacing. Slow responses, access limits and retries reduce throughput.

Check oldest attempts first. Reserve about one fifth for retries when both queues have work and grow that share for large backlogs. Spare capacity returns to the other queue. YouTube grows above its starting budget as needed for the 21-day target. Temporary metadata expires after 28 days. In both jobs, released recordings with an approved episode or approved title and YouTube replay get availability checks only. A separately open YouTube tracklist can still need discovery. See [YouTube video refresh](MAINTENANCE.md#youtube-video-refresh).

A direct 404 or 410, a missing or private video or a demonstrated identity mismatch makes that link passive. A timeout, throttling, a blocked request or unreadable metadata retains the last state and queues a retry. Leave unknown targets usable. Pause a service on throttling, access blocks or repeated failures. A definite recovery clears the retry and restores playback. A successful availability check cannot certify credits, exact audio contents or global playback.

## Warnings and review

- Compare actual start and end against the original clock, using announced values when necessary. Allow up to 15 minutes per boundary. Compare podcasts by release day. Warn after three consecutive mismatches or five in the last ten completed regular slots. Count each episode once. Missing observations break the streak. Exclude specials, extras and cancellations. Never adjust a weekly rule automatically.
- [Recording and list ranges](scripts/ranges.mjs) apply across all shows. Resonation, PRISMATIC, Planet Perfecto and Sun:Sets expect 60 minutes (45–75) and 8–30 tracks. The others, including Pure Trance Radio, expect 120 minutes (105–135) and 15–60 tracks. Exclude ASOT station themes. For publisher-marked specials (including marathons and Top countdowns), extras and extended announced slots, waive both upper limits. Keep the lower warnings. An unusually long file alone cannot prove a special.
- Accept structurally sound official lists outside the range. Keep warnings separate from malformed, truncated, duplicated or conflicting evidence. Check each recording independently. A range warning alone never fails collection.
- Report a missing release after a one-day grace period. At expiry, distinguish missing evidence from a missing tracklist on an evidenced release. Keep the saved record. Escalate repeated source failures after `settings.failures` runs. A GDJB feed item can establish a broadcast without proving its clock.
- Monitoring is read-only. Use the issue key, episode, field, recording reference and track positions to start a [targeted assisted review](MAINTENANCE.md#backfill-or-correct-data). Verified deviations only cover a particular observation. Automation never grants verification.

## Decisions for later

Discuss these with the owner before changing behaviour.

- Show a guest set as a span, including its last track and the host’s return. Keep the existing start badge until the design is agreed.
- Decide whether to expand CueNation beyond [assisted comparisons](MAINTENANCE.md#compare-editions-and-credits).
- Review missing VONYC credits, the provisional FSOE clock and irregular Pure Trance Radio releases.
