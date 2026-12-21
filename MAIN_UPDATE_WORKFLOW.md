# Trance Broadcast Tracker — Main Update Workflow

Specification v1.0 · 20 December 2026 · For implementation and maintenance

## 1. Purpose and scope

One GitHub Actions workflow keeps the tracker's episode data current. After initial configuration, every normal run must finish without a human, an AI model, a developer machine, an interactive login or a manual approval. Use deterministic code for discovery, matching, parsing, validation, reconciliation and saving. The owner may use an AI coding agent for development and maintenance. No AI service belongs in the running workflow.

This document covers automated data collection, storage, statistics, validation, saving and operator monitoring. The public website consumes the saved data. Carousel order, card visibility, live badges, tooltips and other presentation behavior are outside this specification. The unlinked public monitoring page is an operational deliverable.

Sections 2–9 define the intended behavior. Keep the two provisional schedule settings configurable. Repository behavior and external integrations still require implementation testing.

## 2. Instructions for the implementing agent

Read the applicable repository instructions, existing workflows, code, schema, source configuration, tests and deployment documentation first. Trace one broadcast and one podcast through the existing system. Identify what already works, what differs and what is missing. Check actual behavior against documentation.

Preserve compatible behavior, identifiers, stored data, manual corrections and existing interfaces. Reuse working code. Keep the steps independently testable, with simple inputs and outputs. A logical step does not require a new job, service, file, table or abstraction. Avoid parallel implementations and unnecessary migrations.

Challenge this document if it conflicts with working behavior, causes avoidable complexity or leaves a consequential decision unresolved. Explain the concrete conflict, tradeoff and recommended resolution. Ask the owner before changing an agreed rule, introducing a new service or source, exposing data, or making a destructive change. Continue independent work. Routine implementation choices are yours. These questions belong to development time. A scheduled run never waits for an answer.

Keep the existing JSON files and storage technology. If a concrete limitation genuinely warrants a migration or incompatible schema change, explain the evidence, simpler JSON-compatible options, cost and rollback plan. Obtain explicit owner approval before changing storage technology or introducing a breaking migration. Reuse existing identifiers and add only the compatible fields needed. Favor straightforward deterministic rules and shared functions.

For an undecided rule, retain safe existing behavior, document it and flag the decision. If no safe behavior exists, skip only the affected operation and record the reason. Never invent a source, episode identity or missing data. Update tests and documentation with accepted changes.

## 3. Execution and configuration

Use one scheduled GitHub Actions workflow on the default branch, twice daily at UTC times 12 hours apart. Reuse existing times if suitable. A possible cron expression is `17 5,17 * * *` (05:17 and 17:17 UTC). The example is not a fixed requirement. Allow manual execution through GitHub Actions using `workflow_dispatch` and the same processing logic. No website trigger or extra polling near broadcasts.

Use the actual run time in UTC for eligibility. Prevent concurrent writes across scheduled and manual runs. Each run reconciles saved state with the current time, independently of whether the previous run succeeded. Never assume exactly 12 hours elapsed. Do not cancel a writer partway through saving.

Keep these settings centralized and easy to change. Monitoring windows are elapsed days from the reference instant in section 5. Apply the same twice-daily cadence throughout each window.

| Setting | Default |
|---|---|
| Upcoming records per active show | 2, including an airing broadcast or a podcast still due today |
| Replay monitoring | 15 days |
| Primary tracklist and timestamp monitoring | 15 days |
| Secondary tracklist and timestamp monitoring | 65 days |
| Scheduled executions | 2 per day, 12 hours apart |
| Hide unsupported regular occurrences | At PRI expiry (15 days by default) |
| Source failure escalation | 3 consecutive failed executions for the same check |
| Recurring schedule change warning | 3 consecutive qualifying episodes |
| Published monitoring history | 90 days, plus outstanding issue summaries until resolved |

Process every configured active show regardless of individual website users' visibility settings. The existing four shows are ASOT, ABGT, FSOE and GDJB. Preserve their records, stable IDs and working integrations.

**Implementation scope:** Add and enable VONYC Sessions, Resonation Radio, PRISMATIC, Pure Trance Radio, Planet Perfecto and Sun:Sets in this same updater. Reuse any partial registrations. Apply the same scheduling, source checks, validation, statistics, diagnostics and recovery as for the existing shows, according to show type. No episode history is required for activation.

For each newly enabled show, start at activation with the currently eligible and next upcoming occurrences under step 1. Persist that boundary or use equivalent existing state. Do not create old episodes from feed history or seed the preceding 15 or 65 days. Monitoring windows govern checks on eligible records, never the import of historical episodes. Preserve any existing data. Historical backfill is entirely separate and must not be triggered by this workflow, including manual runs. Empty history is valid and must not generate a maintenance alert.

## 4. Show configuration and approved sources

YT means the official artist YouTube channel. Store verified channel IDs, source URLs, feed addresses and matching rules in the existing configuration. These names designate sources, not permission to guess URLs. Use the YouTube Data API for YouTube discovery and metadata. Verify the actual endpoint and episode coverage before enabling a new source.

| Show and host | Type | Weekly local schedule | Native clock | DETAILS | STREAMING OPTIONS | REPLAY OPTIONS |
|---|---|---|---|---|---|---|
| ASOT — Armin van Buuren | BROADCAST | Thu 20:00–22:00 | CET/CEST · Europe/Amsterdam | Armin van Buuren YT | Armin van Buuren YT | Armin van Buuren YT |
| ABGT — Above & Beyond | BROADCAST | Fri 19:00–21:00 | GMT/BST · Europe/London | Above & Beyond YT | Above & Beyond YT | Above & Beyond YT |
| FSOE — Aly & Fila | BROADCAST | Wed 22:00–Thu 00:00 | CET/CEST provisional · Europe/Amsterdam as working zone | Aly & Fila YT | Aly & Fila YT | Aly & Fila YT |
| GDJB — Markus Schulz | BROADCAST | Thu 12:00–14:00 | EST/EDT · America/New_York | [Official GDJB](https://www.markusschulz.com/gdjb.html) | Official GDJB | Official Podbean RSS |
| VONYC Sessions — Paul van Dyk | BROADCAST | Sun 20:00–22:00 | CET/CEST · Europe/Berlin | Paul van Dyk YT | Paul van Dyk YT | Paul van Dyk YT |
| Resonation Radio — Ferry Corsten | BROADCAST | Wed 20:00–21:00 | CET/CEST · Europe/Amsterdam | Ferry Corsten YT | Ferry Corsten YT | Ferry Corsten YT + official podcast RSS |
| PRISMATIC — Tiësto | PODCAST | Fri | Date only | N/A | N/A | Tiësto YT + official podcast RSS |
| Pure Trance Radio — Solarstone | PODCAST | Thu, provisional | Date only | N/A | N/A | Solarstone & Pure Trance YT + official podcast RSS |
| Planet Perfecto — Paul Oakenfold | PODCAST | Thu | Date only | N/A | N/A | Paul Oakenfold YT + official podcast RSS |
| Sun:Sets — Chicane | PODCAST | Fri | Date only | N/A | N/A | Official publisher RSS listed by [Apple Podcasts](https://podcasts.apple.com/us/podcast/chicane-presents-sun-sets/id745185047) |

The FSOE zone is a working Central European rule, pending confirmation of the original clock. Pure Trance Radio's weekday does not guarantee a new episode every Thursday. Keep both settings provisional. For GDJB, the general weekly listing alone cannot confirm a specific episode. For Sun:Sets, resolve the publisher's feed once and store it. The Apple listing itself is not an RSS feed.

### Approved primary tracklist and timestamp sources

Each show has one designated PRI source. Extract the ordered tracklist and any explicit track start times together. The last column summarizes observed availability, not an extraction switch. Check all ten sources for timestamps whenever present. Never assume the absence of timestamps invalidates a tracklist.

| Show | TRACKLIST & TIMESTAMPS PRI | Observed timestamps and cautions |
|---|---|---|
| ASOT | [Official ASOT episode articles](https://www.astateoftrance.com/category/episodes/) | Untimed numbered list. Match the episode number rather than the article date. |
| ABGT | Above & Beyond YT episode description | Timestamped, including guest mixes. |
| FSOE | [Official FSOE episode articles](https://futuresoundofegypt.com/blogs/blog/future-sound-of-egypt-993-with-aly-fila-year-in-review-part-2) | Untimed. The link is an example. Discover each article on the label website. |
| GDJB | [Official Podbean](https://gdjb.podbean.com/) RSS episode notes | Untimed. Preserve segments and guest boundaries. |
| VONYC Sessions | Paul van Dyk YT episode description | Untimed and intermittently missing. Do not substitute the shortened podcast. |
| Resonation Radio | [Ferry Corsten podcast](https://podcasts.apple.com/us/podcast/id361221823) RSS episode notes | Use the podcast timestamps as supplied for YouTube links. |
| PRISMATIC | Tiësto YT episode description | Timestamped for YT. |
| Pure Trance Radio | [Solarstone podcast](https://podcasts.apple.com/us/podcast/id270338166) RSS episode notes | Untimed. Confirm the show number from the title and contents. |
| Planet Perfecto | [Perfecto Podcast](https://podcasts.apple.com/us/podcast/id307580286) RSS episode notes | Untimed. Check title versus playlist numbering before accepting. |
| Sun:Sets | Chicane official publisher RSS episode notes, same feed as replay | Untimed. |

RSS references identify publisher feeds through their listings. Verify raw feed and episode fields, including full notes and enclosures, before enabling each integration. Never assume the public directory page is the feed URL. Reuse the same verified feed for both roles when designated. A missing tracklist remains pending during the monitoring window. Do not substitute another PRI without approval.

### Required RSS verification and handoff

The implementing agent must test the raw official publisher feeds and report the result for each configured role. A directory page, a browser preview or a successful HTTP response alone does not establish that the updater can use the feed.

| Show | Replay enclosure | Tracklist in feed notes | Timing check |
|---|---|---|---|
| GDJB | Required | Required | Inspect for optional timings |
| Resonation Radio | Required | Required | Confirm timed entries and identify the recording they describe |
| PRISMATIC | Required | PRI stays on YouTube | N/A for RSS. Use YT for PRI. |
| Pure Trance Radio | Required | Required | Inspect for optional timings |
| Planet Perfecto | Required | Required | Inspect for optional timings |
| Sun:Sets | Required | Required | Inspect for optional timings |

During implementation and after relevant integration changes, fetch each configured feed using the updater's own request and parsing path. Verify the publisher, canonical feed address, unattended access, valid XML, stable item identity, episode matching and publication dates. Test several recent consecutive episodes where available and state the sample size. Confirm that media enclosures resolve to playable, free, full episodes. Use a bounded media request where practical. Podcast seeking is outside scope.

For each required PRI role, inspect the raw notes, including any full-content fields, for truncation, actual ordered tracks, parseable offsets when supplied and conflicting episode numbers. Compare the extracted results with the official episode listing. If a podcast directory shows tracks but the raw feed omits them, report that gap explicitly. A valid replay can still pass independently. Missing optional timestamps are normal.

Return a per-show results table to the owner at handoff. For each applicable role report PASS, PARTIAL, FAIL or UNVERIFIED, the sanitized feed address, episodes checked, parsed track and timing counts, playback results, limitations and specific follow-up needed. Use N/A for roles outside scope. Never report an untested feed or GitHub runner as working. State where tests ran and whether the normal GitHub Actions run confirmed access. Surface subsequent failures through the existing monitoring log. Reuse normal requests and do not add a separate verification workflow.

### Approved secondary source for all ten shows

[CueNation](https://cuenation.com/) is the sole SEC source for both tracklists and timestamps for every show in the table above. Use a single shared integration with show-specific identifiers. Verify each mapping during implementation. No additional archive or fallback is authorized. If CueNation lacks an episode, retain any existing valid information and retry on the normal schedule within the SEC window.

### Independent source roles

DETAILS has one authority. STREAMING OPTIONS and REPLAY OPTIONS each accept a list of approved official, reliable, free providers. Adding a playback option does not change the schedule, DETAILS or PRI authority. A PODCAST can have a YouTube replay without acquiring a live slot. For Resonation Radio, Ferry Corsten YT remains the sole DETAILS and live source. The official feed provides an additional replay and is the sole PRI source.

## 5. Shared data and timing rules

Use one durable episode identity from initial scheduling through historical processing. Reuse the existing key scheme where suitable. Preserve a link to the original schedule occurrence even if the date changes. Episode numbers, titles, dates and external video IDs can change or be absent. A reschedule must not create another record for the original slot.

Store the expected schedule separately from confirmed overrides or preserve equivalent information. Keep the effective start and end, confirmation state, available episode metadata, verified external identifiers, stream and replay destinations, and track and timing provenance. Do not require a schema rewrite if this information can already be represented. Keep sanitized monitoring records separate from episode data.

For broadcasts, compute each occurrence from the local weekday, local start, duration and IANA zone. Use date-aware time-zone conversion, including DST and midnight crossings. Store unambiguous instants for comparisons. Use the latest confirmed schedule for the individual occurrence, otherwise the recurring rule. Determine the effective end in this order: verified actual end from the configured official broadcast source if already available, confirmed scheduled end, confirmed scheduled start plus normal duration, then the recurring end. This end anchors monitoring. Do not wait for an end confirmation or poll separately. A later verified correction updates the same record and its monitoring reference without changing the recurring rule.

For podcasts, use the actual verified release instant if available. Otherwise the fallback boundary is 00:00 UTC on the day after the expected release date. For example, a Friday release without a known time becomes eligible at Saturday 00:00 UTC. Keep the expected date as a calendar date. The fallback is a processing boundary, never evidence of publication. Browser and runner time zones must not change it.

A completed schedule slot makes an episode eligible for follow-up. It does not prove a broadcast occurred, a podcast was released or a track was played. An expected podcast can be discovered early in step 4. Associate it with the existing record and use the actual release reference. Do not assign another episode solely because a release is missing.

For each follow-up window, use one UTC evaluation instant per execution. A source is eligible from the reference instant up to, but excluding, that source’s cutoff. At exactly 15 elapsed days, replay and PRI checks stop. At exactly 65 elapsed days, SEC checks stop. Use the configured durations. No final extra request, grace period or catch-up extension. Apply the same rules to manual runs. Deadline actions occur on the first run at or after the cutoff, even when no request is due.

### Historical visibility and late evidence

Keep episode existence, public visibility and eligibility for retrieval separate. An expected occurrence is initially eligible for public history after its effective end. Only hide a non-cancelled occurrence at PRI expiry if its sole basis is the recurring schedule. Never delete it. Preserve its identity and original monitoring reference.

Count a matched official episode announcement, episode-specific stream or replay, or a confidently matched PRI or CueNation tracklist as evidence. A generic player, recurring slot, guessed number, unrelated result or ambiguous match is insufficient. A missing PRI tracklist alone does not justify hiding an episode. Preserve previously verified evidence through provider failures.

| Age from effective end or podcast reference | Workflow behavior |
|---|---|
| Before day 15 | Keep the historical record visible. Check replay, PRI and SEC. |
| Day 15 until just before day 65 | Hide schedule-only placeholders. Keep checking CueNation twice daily for hidden and visible episodes. Reassess visibility after merging results. |
| At or beyond day 65 | End routine retrieval. Keep placeholders without evidence hidden and flagged. Preserve evidenced episodes and all source data. |

On a reliable late match, update the existing record and restore it to public history in the same saved update. Resolve the missing-evidence finding. A missing-PRI warning may still apply. A later update failing to find the record must not hide it again. Restoring visibility does not restart any monitoring window. Only CueNation is actively checked between the two default cutoffs. A later manual correction may supply evidence. Explicit cancellations remain excluded.

Use existing JSON state or a minimal visibility field so hidden records remain available to the updater. Do not use the public list as the source of recovery or deduplication. Vacancy in the public list is never a reason to recreate an occurrence.

## 6. Run sequence

| Order | Step | Input and result |
|---|---|---|
| 1 | SCHEDULE | Stored rules and records → two upcoming occurrences per active show |
| 2 | DETAILS | Both broadcast occurrences → verified episode metadata and schedule overrides |
| 3 | STREAMING OPTIONS | Both broadcast occurrences → confirmed live destinations |
| 4 | REPLAY OPTIONS | Due podcasts and completed occurrences → release details and full replay |
| 5 | TRACKLIST & TIMESTAMPS PRI | Eligible episodes → validated official information |
| 6 | TRACKLIST & TIMESTAMPS SEC | Eligible episodes and saved PRI information → attributed supplements |
| 7 | STATISTICS | Reconciled data → existing statistics process with unchanged rules |
| Final | VALIDATION & SAVE CHANGES | Validated changes → durable data and any required generated outputs |

Monitoring spans the entire run, including startup, no-change runs and failures. There is no episode transition job. The stored times, release evidence and two prepared records are sufficient for the website to handle transitions independently.

### 1. SCHEDULE

For each active show maintain the next two regular occurrences, including an airing broadcast or a podcast still due. Create only missing records as EXPECTED. Do not infer numbers, guests or titles. Preserve verified extras beyond these two slots. Recheck before saving if a later step changes eligibility. Reuse the scheduling function within this run.

| Situation | Action |
|---|---|
| Official reschedule | Update the same record, retain its original slot identity and apply the revised time to every consumer. Do not create a duplicate at the old time. |
| Explicit official cancellation | Retain the record as CANCELLED and keep the original slot occupied for deduplication. Exclude it from upcoming eligibility, normal monitoring, tracklists and statistics. Replenish the queue. |
| No announcement or unexplained skipped week | Keep EXPECTED. At the effective end retain the occurrence as an unverified historical record. Continue ordinary checks. Never infer a cancellation, play or release. |
| Scheduled special replaces a regular episode | Enrich the existing slot, including any confirmed duration change. |
| Additional distinct special | Keep every verified extra alongside the two regular slots, with no fixed cap. Never change recurrence or displace a regular slot. |

**Recovery after interruptions.** Use the last successfully saved scheduling checkpoint per show or equivalent durable state. On the first managed run establish the baseline from existing state or activation. Never infer that an empty history indicates an outage. For a subsequent gap, reconstruct all missing scheduled occurrences since the checkpoint, including those older than 65 days. Restrict this to managed active periods and known rules. Respect existing records, cancellations and moved slots. Flag uncertain periods rather than inventing historical schedules.

Apply ordinary monitoring limits from each occurrence's own reference time. For example, a 30-day-old recovered slot qualifies for SEC only. For an occurrence past every window, keep any existing data, create only the missing expected record and flag missing information for separate manual review. Do not reset windows or trigger historical imports. Advance the checkpoint only with a successful save. A retry must never duplicate a recovered slot.

Log the gap interval, affected shows, restored dates and counts, windows still eligible, expired checks, unresolved records and any manual follow-up. Report a missed run even if the two prepared records covered the entire gap.

### 2. DETAILS

Check the single designated DETAILS source for both upcoming broadcast records and any known upcoming broadcast specials. Retrieve available number, title, guest, edition, scheduled times, rescheduling information, direct URL and source ID. Retain actual times if supplied. No real-time polling. Set CONFIRMED only for an identified episode with an official scheduled start. A general listing, missing entry or failed request cannot confirm or cancel an episode. Skip DETAILS for podcasts.

**Special discovery across all ten shows.** Reuse entries returned by the configured official listings, feed and channel requests in DETAILS and REPLAY OPTIONS. Inspect newly listed items beyond the two expected matches even when existing video IDs are known. For podcasts, discovery occurs in REPLAY OPTIONS. Use one shared deterministic matcher with show aliases and existing provider IDs. No extra workflow, AI classification, third-party discovery source or archive scan.

Accept clearly show-branded anniversary, milestone, year mix, countdown, festival, extended, XXL, guest-hosted, unnumbered and off-schedule editions. A series-specific feed or playlist and its metadata can establish membership even if the title is abbreviated. Neither a regular time slot nor an episode number is mandatory. Artist name alone is insufficient. Ignore unrelated performances, teasers and clips. Reuse existing identities across providers. Distinguish replacements and genuine extras as defined above. Keep a discovered special even without a known time, but do not invent a time or new schedule.

Expose eligible upcoming specials and regular occurrences in the same chronological data set. Use the effective start or podcast release date so the earliest eligible occurrence can be selected. Reuse an existing record if another provider lists the same special. Keep undated candidates out of chronological selection until dated. Never invent an end time or monitoring reference for an undated candidate.

When a candidate plausibly belongs to the show but identity, membership or replacement versus extra is unclear, flag it for review with the title, safe source reference, candidate matches and reason. Reconsider it when more evidence arrives. Do not silently discard it, create duplicate plays or block other updates. During implementation check listing coverage for each show and report sources that expose only individual lookups, lack reliable listings or cannot cover an outage. Discovery cannot guarantee detection of episodes absent from all configured listings.

**Recurring schedule warning.** Compare official scheduled starts from DETAILS with each regular broadcast's original expected weekday and local time using the show's native zone. Use one observation per distinct occurrence, never one per workflow run. After three consecutive regular occurrences with the same nonzero local schedule shift, raise one maintenance flag with expected and observed values. Exclude special editions and actual late starts. Unconfirmed occurrences do not establish a shift. A matching regular start or different shift breaks the sequence. Do not change the stored rule automatically. No separate schedule checks.

### 3. STREAMING OPTIONS

Check both regular broadcast records and any known upcoming broadcast specials against their configured free streaming options. Initially use one source per show. Allow more to be added by configuration. Reuse step 2 results. Additional streaming providers must not override DETAILS or become schedule sources.

Store a verified direct episode link or an explicitly configured permanent official player reliably carrying the show. Do not guess a URL, use a generic channel or automatic /live redirect, substitute a delayed replay or add a paid destination. Missing links remain unset. A link is not evidence that an episode is live. Skip podcasts.

### 4. REPLAY OPTIONS

Check every approved replay provider in the table independently, even after the first succeeds. Reuse a feed retrieved for PRI or a YouTube response retrieved for DETAILS. Allow future additions by configuration. For broadcasts, begin after the effective end. Apply the shared special discovery rules to listing results. For podcasts, inspect the configured channel or feed for actual releases matching the two prepared occurrences, as well as recent unresolved or released records. An expected date alone must not block detection of a release.

Prefer a previously matched broadcast video ID. Confirm that playback is available as a replay before treating a stream link as a replay. Otherwise check the designated channel for the corresponding recording. For RSS, use the episode's media enclosure and stable feed identifier where available. Match by show, identifiers, date, title and episode number as appropriate.

Accept only official, free, full-length versions. Reject previews, unrelated uploads, shortened podcast editions and subscription-only destinations. Preserve valid links on temporary errors. A verified replacement must still match the episode. Retain its recording identity and duration when available. Use the current verified YouTube video ID when generating timestamp links.

Keep one episode record with separate destinations and availability per provider. Supply the episode tracklist view with one identifiable replay option per distinct provider, so both YouTube and podcast icons can be shown together. Enable each independently only when its matching full episode is available. Do not add a duplicate option for a directory that points to the same audio. Do not represent a publisher feed as an Apple playback URL. A missing second version must not delay the first or create a second episode, restart monitoring or duplicate statistics.

Use verified podcast release metadata to complete the episode record and fill missing fields. A replay provider cannot silently override confirmed broadcast scheduling. Replay availability is not a prerequisite for collecting track identities.

### 5. TRACKLIST & TIMESTAMPS PRI

For 15 days by default, retrieve the single configured official resource per eligible episode. Extract ordered tracks and timestamps from the same response when available. Treat track data and timing as independently validatable. An untimed official list is useful. Do not use YouTube comments.

Recheck even after successful acquisition. Apply valid official corrections, giving specific official identifications priority over conflicting secondary information. Preserve valid secondary additions when the official list lacks the corresponding information. An empty parse, unexpected layout or unexplained major loss of data must not erase the last good result.

### 6. TRACKLIST & TIMESTAMPS SEC

For 65 days by default, check CueNation for each eligible episode, including those with PRI tracks or timestamps. Retrieve the matching episode once per run. Use CueNation to prefill an absent official tracklist, supply missing tracks and identify unknown tracks. Import CueNation timestamps only when the episode has no PRI timestamps. Tracklist reconciliation and timestamp selection are independent.

Keep the provenance of each track identification independent of its timestamp provenance. A PRI identification may have SEC timing. Retain enough source evidence to reconcile later corrections and distinguish a secondary identification of an official ID from an original official identification. A generic ID is not a competing specific identification.

When PRI arrives later, reconcile matched entries in place. Manual corrections always take precedence. For conflicting identifications, including different remixes, retain the specific PRI version. Use SEC to identify a clearly matched PRI ID and add clearly missing plays. Keep genuinely repeated plays separate. For an ambiguous match retain PRI and log the discrepancy without forcing an insertion. Reuse existing normalization and matching rules. Never let track merging mix timestamp sources.

### Timestamp selection for YouTube replays

Choose one timestamp source for the whole episode. A tracklist may combine PRI and SEC information, but timestamps must never be mixed. Determine availability from saved data and successful updates. A failed fetch or an expired PRI monitoring window does not make saved PRI timestamps disappear.

| Episode timing data | Action |
|---|---|
| Any PRI timestamps, even a partial set | Use PRI exclusively. Leave untimed tracks without links, including tracks added from CueNation. |
| No PRI timestamps and CueNation provides timestamps | Take the entire CueNation timestamp set as supplied. Leave any missing times unset. |
| Neither source has timestamps | Keep the tracklist and ordinary replay options without timed links. |
| PRI first supplies timestamps after SEC was used | Replace the entire active SEC set with PRI in one update, even if PRI covers fewer tracks. Remove all residual SEC links. Preserve valid SEC track additions. |

Record the chosen timing source per episode, independently of track identification provenance. Retain the association between supplied timestamps and their source entries through existing tracklist reconciliation. Do not move a timestamp to a different track simply because a row was inserted. A supplied zero-second start is a timestamp.

For an episode with a verified YouTube replay, use the selected times directly, including those from a podcast PRI or CueNation. Only convert the supplied time format to elapsed seconds. Generate links on demand using the video ID and elapsed seconds, for example https://www.youtube.com/watch?v=VIDEO_ID&t=754s for 12:34. Keep the normal replay link available.

Do not compare timestamp sets, check recording alignment, calculate offsets, compensate for edits, interpolate missing times or correct CueNation values. This deliberately accepts possible differences between recordings. No audio analysis, extra requests or additional workflow steps are needed.

Without a YouTube replay, do not generate timestamp links. Keep existing times available if a YouTube replay is added later. Podcast and other non-YouTube replay options remain ordinary full-episode links.

### 7. STATISTICS

Preserve the existing statistics generation, calculation and ranking logic, including all existing business rules, filtering, aggregation and track identification behavior.

Integrate the existing statistics generation process into the Main Update Workflow after tracklist and timestamp processing.

Ensure that newly added shows, episodes, tracks and subsequent corrections are processed consistently with the existing implementation.

Make only the minimum compatibility changes necessary to support the updated workflow and database structure.

Do not introduce new statistical calculations, change existing business rules or perform unrelated refactoring.

If existing limitations or potential defects are identified, document them for a separate statistics review. Do not attempt to resolve them unless they prevent the Main Update Workflow from functioning correctly.

The detailed review and improvement of statistics generation will be performed as a separate task.

## 7. Validation, saving and recovery

Validate external responses before merging. Distinguish an ordinary pending release from an unavailable source, an unexpected response and a parser that can no longer find the expected structure. Use bounded request timeouts and retries appropriate to the existing integrations. Respect provider limits. Cache repeated resource reads within the run. Batch known YouTube IDs and reuse listing results across episodes. Reserve search calls for discovery. Verify the expected request budget with all ten shows enabled. Do not download the same page separately for scheduling, replay, tracks and timestamps.

Keep failures local where safe. An unavailable PRI source does not block SEC processing using previously validated data. A missing replay does not block a tracklist. A failed request never clears previously verified information. Keep unresolved records available for the next eligible check.

Count retrieval and parser failures across distinct workflow executions, once per affected source and check per run after bounded retries. Group related failures under the shared provider when appropriate. A successful unrelated check must not clear an affected one. An ordinary absent listing, missing optional data or unattempted check is not a failed retrieval. A successful check resets its own streak. Persist the state with existing monitoring data so it survives runner replacement.

Before saving, check stable IDs, unexpected duplicates, required relationships, schedule consistency, provenance, replay references and generated outputs. Reject an invalid change without discarding unrelated valid updates where possible. If shared integrity cannot be established, leave the last consistent dataset in place and mark the run failed.

Save validated data and necessary generated outputs together using the existing repository mechanism. Avoid empty commits and public data churn caused solely by check timestamps. Do not overwrite concurrent user changes. Verify how the existing site obtains the changed files. Record whether changes were saved and whether any required build or deployment succeeded, failed or could not be verified. Verify the published artifact rather than assuming a successful push refreshed the site. A push using the default GITHUB_TOKEN does not itself trigger a Pages build. If needed, use a deployment job in the same workflow, preserving the working hosting setup. Verify the live data and monitoring report after deployment when accessible. Report any unverified result. See [GitHub token behavior](https://docs.github.com/en/actions/concepts/security/github_token) and [Pages deployment](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).

Reconcile on the next run after interruptions. Recover still-eligible records and report uncovered intervals or exhausted monitoring windows. Do not silently launch a full archive import. Rerunning with identical input must keep the same IDs, records, track order and statistics.

## 8. Owner monitoring page and diagnostic log

Publish a standalone static `monitoring.html` with compact sanitized JSON alongside the tracker using the same workflow and hosting. No additional service or database is needed. Leave it out of the main website, navigation and sitemap. Use a noindex directive to discourage indexing. No login is required. Treat the page, backing data, exports and repository history as public and discoverable. An unlinked URL provides no confidentiality.

Publish only allowlisted, sanitized diagnostic fields. Use structured issue codes, safe summaries, public episode identifiers, counts and sanitized public references. Exclude tokens, cookies, authorization headers, private identifiers, environment dumps, raw exceptions, raw responses, unfiltered stack traces, sensitive paths, signed URLs and query strings containing credentials. Render external text as escaped text. Apply these rules before writing files or logs. Never send secrets to the browser or embed an Actions token.

Use a rolling 90-day window for published run details and history, configurable independently of monitoring windows. Prune on successful report generation. Keep current unresolved issues summarized until resolved. This limits the current report, not Git history or third-party caches. Never publish information that would require guaranteed deletion. Reuse the existing deployment process and keep routine monitoring writes separate from changes to episode data. A run without episode changes still receives a report. A monitoring-only update is valid. Keep episode JSON untouched when its content is unchanged. Do not trigger another update by writing the report.

### Quick overview

Put the latest outcome, last attempted run, last successful save or healthy no-change run, next expected run, elapsed time, duration and number of unresolved issues at the top. Show time zones explicitly. Distinguish a recent failed attempt from the last successful update.

Show a compact history with one row per run, scheduled or manual trigger, status, duration, shows checked, episodes created or updated, new replays, track and timestamp changes, warnings, errors and save result. Let the owner open a run, show or affected episode to inspect details.

Highlight unresolved items requiring attention before routine activity. State what failed, its impact, when it started, how many times it recurred, whether existing data was preserved, and the next recommended maintenance action. Group repeated occurrences and indicate recovery. A healthy run with no changes is a success. Normally pending content is informational.

Calculate stale or missing-run status when the page opens using the expected schedule, current time and actual run history. A workflow that never started cannot write a failure record. Detect failed startup, cancellation and missing final summaries from GitHub run status where possible. Distinguish an unreachable monitoring backend from a healthy system. Report gaps on the next successful run as well. No additional scheduled checker or proactive notification is assumed.

### Alert rules

| Trigger | Expected reporting |
|---|---|
| First run at or after day 15 without a PRI tracklist | Warn even if SEC supplied a list. State whether the primary check failed, the list is pending or only SEC is available. |
| First run at or after day 65 with no tracklist from either source | Warn and preserve the record. |
| Day 65 with no evidence that an episode exists beyond its schedule | Escalate to maintenance required. Include the missing-list finding in the same issue. Do not delete the occurrence. |
| Ambiguous special, recurring schedule shift or recovery gap | Show the evidence, automated action and any remaining decision. |
| First failed retrieval or parser failure | Record the issue and preserve the last good result. Continue normal attempts within the existing window. |
| Third consecutive failed execution for the same check | Escalate one grouped issue to maintenance required. Keep retrying on the normal cadence while eligible. Automatically resolve on recovery. Never introduce another source. |
| Failed save or unsafe data change | Flag immediately. Show affected scope and last good state. Do not wait for repeated failures. |

Use the configured durations and counts for these rules. A second attempt within one execution never counts as another run. Evaluate thresholds after processing eligible data, even when the exact cutoff fell between executions or during an outage. Use saved state for expired windows. Do not extend polling. Exclude cancelled episodes. Group issues by show, occurrence and reason, update existing issues and mark recoveries instead of repeatedly creating identical alerts.

### Detailed diagnostics

Capture structured, sanitized run details alongside the summary. Include workflow run ID, attempt, trigger, UTC start and finish, code revision, relevant configuration version, overall result, per-step status and duration, and a link to the corresponding run.

For each relevant show, episode and source, record the operation, non-secret source identifier, request outcome, retries, counts examined, accepted, changed, skipped or rejected, and reason. Record match decisions, changed fields, PRI/SEC provenance, validation results and persistence outcome. Distinguish proposed changes from changes actually saved.

For an error, include a stable issue category, affected step and records, expected versus observed behavior, safe error category and public component name, bounded sanitized evidence, data retained, suggested investigation and whether the next scheduled run can recover automatically. Capture normal skips compactly and expand anomalies.

Provide a copy or download action for a sanitized diagnostic report for a selected run or issue, readable by the owner or an AI maintenance agent without repository secrets. Do not include credentials, authorization headers, private tokens, signed URL parameters or entire external responses. Treat external text as untrusted when displaying or exporting it.

Write diagnostics even on no-change runs and attempt final reporting after failures. If reporting fails, surface that failure in GitHub Actions. Do not claim a successful save when it failed. If deployment fails, the previous page may remain visible. Show its generation time and flag overdue data when opened. Only claim a specific failure when run evidence is available.

### GitHub operating limits

The owner accepts GitHub scheduling limitations for this version. Retain GitHub Actions without an external scheduler or hosting migration. GitHub can delay or drop scheduled jobs. In public repositories it can disable schedules after 60 days without repository activity. Keep recovery and stale-run detection independent of exact start times. Do not generate artificial activity solely to keep the schedule alive. Maintenance can be required when provider access, source formats, quotas, credentials or GitHub policies change.

[GitHub scheduled events](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule) · [Workflow run visibility](https://docs.github.com/en/actions/how-tos/monitor-workflows/view-workflow-run-history) · [GitHub Pages public visibility](https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site)

## 9. Acceptance checks for implementation

Before enabling scheduled writes, run an isolated test using fixtures or a disposable copy of existing JSON, with production writes and deployment disabled. Use existing tests where possible. Record which checks passed and identify anything that needs live verification.

| Scenario | Expected result |
|---|---|
| Four existing and six newly enabled shows | Ten configured shows, existing IDs preserved, no historical import or empty-history error |
| RSS verification | Agent returns six per-show results with separate evidence for each applicable role, including any unverified checks |
| Existing statistics on unchanged inputs | Compare before and after integration using the same saved inputs. Explain any unexpected differences before accepting the change. |
| Two providers arrive on different runs | Both replay options on one episode, one tracklist, one contribution to statistics |
| Resonation Radio has podcast PRI timestamps and a YouTube replay | Use unadjusted PRI times for YouTube only. Keep ordinary podcast playback. |
| PRI has no timestamps, CueNation has times | Use the entire CueNation set unchanged, including 00:00. Generate YouTube links only when the video is available. |
| Partial PRI timing appears after SEC | Remove all SEC timing, leave gaps, retain supplemental track identities |
| PRI request fails after PRI timing was saved | Keep the saved PRI timing without switching to SEC |
| New show, repeated run, completed episode | Create two records, then zero duplicates, then one replacement |
| Local midnight, DST changes, rescheduled episode | Correct instants, no duplicate occurrence, recurring schedule unchanged |
| One official channel carries several unrelated shows | Match only the correct episode and reuse the lookup |
| Early podcast, late podcast, missing release | Associate one existing record, replenish the next two, preserve unresolved records |
| No stream link or unavailable replay | No guessed URL, no loss of existing data, track processing continues |
| SEC arrives first, PRI arrives later | One reconciled list, official priority, secondary supplements and attribution preserved |
| YouTube replay ID changes for the same episode | Use the new verified ID with the same times. Do not adjust offsets. |
| Just before, at and after each configured cutoff | Only eligible sources checked, SEC can continue after PRI expires |
| Timeout, blank response or changed source layout | Healthy shows continue, good data retained, actionable diagnostic recorded |
| Identical rerun or overlapping manual run | No duplicate writes or empty data commits |
| Failed save, cancelled run or missed schedule | Owner can distinguish last success, latest attempt and stale state |
| Public report and export | Unlinked page opens without login. No secrets in HTML, backing files, export or logs. Expired details roll off after 90 days. |
| Special discovery | Test a regular replacement, unnumbered extra, unrelated performance, duplicate provider and ambiguous candidate for applicable source types. Report coverage for all ten shows. |
| Repeated schedule observations | Three polls of one occurrence never trigger a shift. Three consecutive matching deviations trigger one alert. |
| Cancellation and unknown end | Cancellation is excluded without recreation. An unconfirmed end uses the schedule and later evidence updates the same record. |
| Recovery beyond 65 days | Rebuild managed slots only, respect expired windows, flag gaps and verify repeat-run stability. |
| Missing PRI, missing all sources and missing episode evidence | Verify separate day 15 and day 65 outcomes, including when a run skips the exact threshold. |
| Schedule-only record at day 15, CueNation match at day 30 | Hide, continue SEC and restore the same record on the first matching run. No renewed PRI or replay requests. |
| Confirmed episode without tracklist | Remain visible through both cutoffs. Log the missing list. |
| No evidence after day 65 | Hidden record remains available for maintenance. No automatic requests or duplicate slot. |
| Multiple specials between regular broadcasts | Preserve all distinct extras, chronological selection and two regular slots. |
| Provider fails twice, then succeeds | Log failures, no escalation, reset the streak. Three failed runs in succession escalate once. |
| No episode changes | Only monitoring state changes. No self-triggering update. |
| Podcast midnight | Friday rolls over Saturday 00:00 UTC regardless of runner location. |

## 10. Final review and handoff

The workflow rules are agreed for implementation review. Keep the FSOE clock and Pure Trance Radio cadence provisional. Verify them against available official evidence without blocking unrelated work. Keep the full statistics review and historical backfill separate.

Compare these requirements with the repository. Resolve material conflicts with the owner. Verify GitHub deployment behavior, monitoring visibility, exact sources and existing identifiers. At handoff include acceptance results, the six-feed RSS report, special discovery coverage for all ten shows, monitoring URL and outstanding limitations. Clearly distinguish tests actually run from assumptions.
