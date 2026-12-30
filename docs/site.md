# Site design and browser checks

[Task guide](../AGENTS.md) · [Visitor guide](../README.md) · [Local preview](operations.md#preview-the-site)

Confirm any design change beyond the request with the owner. Keep the existing [HTML](../index.html), [CSS](../styles.css) and [controls](../app.js) consistent across the tracker.

## Layout and navigation

- Keep the dark palette, compact controls, red live state and amber features. Use each show’s `color` from [shows.json](../data/shows.json) across marks, rails, cards, counts and sources. Related shows have similar shades. Use round show icons at every size and keep artist logos proportional. Keep **Shows** and **Links** subtle and aligned with their switches.
- [The timeline](../timeline.js) groups the **whole roster** by `column` before filtering. Sort groups by earliest debut, oldest first. Each successor sits immediately below its predecessor. Connect [same-year and year-boundary handovers](sources.md#timeline-and-artwork). Lines span documented runs, even before backfill. Only years with a saved list earn a circle. Disabled shows keep both in grey.
- All shows start on. Keep at least one enabled. A year is selectable when an enabled show ran that year. The calendar opens in the local current year if possible, otherwise the latest enabled finale year. Keep manual year choices across refreshes and follow local New Year when selectable. Arrow keys, Home and End move focus. Enter chooses the year. Phones can scroll horizontally.
- [windowFor](../shows.js) keeps at most two cards and matching tracklist columns visible. In the current year, sort upcoming cards by displayed date, then broadcast time, then date-only podcasts. Put shows without upcoming events first in timeline order. Open at the first upcoming card where possible. In other years use the timeline order and show only logos and names.
- One show fills the width. Two retain the side spacing. Hide both arrows when all shows fit. Otherwise disable the arrow at each limit. Each turn moves by one show and leaves rankings and switches intact. The shared card travels between its actual positions, including stacked layouts. Keep perspective and rotation on the same preview element. Only fresh mouse entry straightens a preview after a turn. Respect reduced motion.

## Calendar and episode rows

[The shared clock](../schedule.js) uses [the saved timing rules](collection.md#one-schedule-and-two-writers). Only the browser computes live state. It checks event transitions every second while visible. Preserve focus, open episodes and media links through clock ticks.

| State | Presentation |
| --- | --- |
| Upcoming broadcast | Grey **Upcoming** with an open circle for the weekly time and a filled one for a confirmed announcement. Show the date and time in the visitor’s zone. Keep cards aligned with and without a timer. Limit announcements to two lines with a focusable full-title hint. |
| Last 24 hours | Show **Starts in HH:MM**, rounded up to a minute. Use the show colour until the final hour, then steady red. |
| On air | Replace the timer with red **LIVE** and the local end time. Pulse only when motion is allowed. Move the episode to the list at the end boundary. |
| Podcast | Highlight **Podcast** on its UTC day. Keep the date independent of the visitor’s zone. No live state, timer or live link. |
| Episode | Align by Monday-based weeks, newest first. Show **Tracklist pending**, **Unconfirmed** or **Cancelled** as appropriate. Only listed rows expand. Keep separately dated parts distinct. |

Use actual start **and** end for the approximate length below the track count. Show it only when the difference from normal airtime exceeds the 15-minute tolerance. Round to five minutes below 45 minutes and a quarter hour otherwise. A partial replay cannot establish airtime. Long titles wrap clear of counts, lengths and controls. At 800 px and below, opening a tracklist closes the other one in the same row.

## Listening and sources

- Use the same 300 ms hint for mouse hover and keyboard focus. Format show hints as **show · host** and listening hints as **service · action · show or track · details**. Omit empty fields. Keep wording consistent across episodes, rankings and histories.
- Calendar links use `streams`. Episode links use `replays`. Offer a compact part menu for multiple recordings. Keep unavailable services grey, visible and able to recover the saved choice. A [passive target](collection.md#replay-checks) loses only its link and associated timestamp actions.
- Show YouTube times only in expanded episodes and play histories. Check the matching video, citations, saved and temporary length limits and zero seconds. Provide Spotify App/Web search for each identified version. Use the full credit. Track information includes first plays, annual counts and Discogs search.
- `footerSources` builds **Broadcast / Podcast**, **Replays** and **Tracklists** from enabled shows, configured publishers and saved material. Colour show rows by series. Keep shared archives, search and credits neutral. Tag show-specific static links with `data-show`. Episode sources combine distinct HTTPS list and resolution URLs. Escape external text and restrict target URLs. Keep monitoring out of navigation.

## Rankings and badges

[stats.js](../stats.js) computes annual rankings in the browser. [track-info.js](../track-info.js) builds the activity and badge information. Correct the [source episode](data.md#backfill-or-correct-data) to change a play.

1. Count listed plays by stored year across enabled shows. Include repeats, named Year Mix pieces and each ID at its own episode and one-based position. Exclude cancellations, unconfirmed and empty lists, and standard ASOT intro/outro themes. Retain those theme positions for chapter links. FSOE intros and outros are removed during parsing.
2. Match the artist and full title exactly after [normalization](../stats.js). The key lowercases text, applies Unicode NFKD, removes common combining accents, converts runs of punctuation and spaces to a single space and trims the result. Symbol-only titles keep their trimmed text. “Café” and “Cafe” match, while “feat.” and “featuring” differ. **Merge remixes** also strips recognized trailing version groups in parentheses or square brackets, such as `(Club Mix)` and `[Radio Edit]`. The artist key still has to match. A standalone `ID` anywhere in the credit keeps that play separate in both modes. Show the original title for a lone version and compact version frames for several. Use two columns for merged show counts.
3. Rank descending by plays with shared places and skipped ranks after ties. Show and remix choices affect standings. Search and minimum plays preserve the original places. The initial minimum is five, limited by the highest count. Keep the saved preference when visiting a smaller year. Stop the menu at 10+. Search the complete filtered year including variants and render rows in batches of 200.
4. Use the full enabled history for [first plays and badges](../README.md#what-the-badges-mean), including closed shows. A correction can change later debuts. Prefer the guest start over a feature label. Flashback, ASOT Radio Classic and Old Skool Classic suppress the New badge. Store the inclusive section end without adding a second badge.
5. Each version advances a streak at most once per regular episode or scheduled GDJB week. Gaps in the recorded sequence break streak and comeback continuity. A later January play can complete a December streak for episode badges. Keep the earlier year’s standings frozen. Episodes prioritize a flame, then a trophy from either standing, then Classic. Tables use the displayed standings for trophies and show at most three highlights. Other facts belong to exact versions.

## Loading and preferences

[shows.js](../shows.js) loads enabled episode files against the [staged manifest](data.md#who-writes-what). Reuse unchanged digests, even after toggling back on. Commit a selection only when every requested file passes ownership and digest checks. Keep the previous complete view on failure. A raw checkout reads every file to derive the year index and uses `updatedAt` for versioning.

Visible tabs check the manifest every minute and on return. [Video display data](collection.md#youtube-refresh) and unavailable links can change independently. A roster change can require a reload. Store shows and ranking filters in `tbt.preferences`, listening choices in `streamOptions` and Spotify destination in `spotifyMode`. Keep search and browsed year temporary. Tolerate missing, malformed and blocked storage.

## Desktop and phone checks

Run the affected checks on both sizes. Include keyboard, touch, focus, contrast, motion preferences and long credits.

- **Navigation** — Try 2001, all five handovers including 2025–26, an empty year before backfill, disabled years, arrow limits and local New Year. TATW alone reopens on 2012, TATW with Magic Island on 2020 and Electric for Life alone on 2017.
- **WebKit** — Inspect the actual sloping edges of both previews after a turn, including with the pointer stationary over the button. A computed rotation can miss a flat preview. Test rapid turns, pointer exit, keyboard focus and touch.
- **Clocks and listening** — Try weekly and confirmed times, final hour, live end, UTC podcasts, long and short episodes in both slot lengths, two providers, multipart audio, a missing or zero timestamp, passive links and recovery. Check menu and Spotify choices, expired video labels, footer colours and destinations after changing shows.
- **Refresh** — Reload with ASOT alone. Only its episode file should load with all recorded years still visible. Check bad storage, failed selection, re-enabling a service, changed files only and an open episode during refresh.
- **Counts** — Try the [2012 example](../README.md#find-a-track), both remix modes, ties and badges. Reconcile total and per-show counts, positions and timestamps. Set the minimum to 1, scroll beyond 200 rows and search for a later track. Check the same recording and time from both history buttons.

Relevant tests cover [coverage](../scripts/archive.test.mjs), [loading](../scripts/episode-files.test.mjs), [scheduling](../scripts/schedule.test.mjs), [rankings](../scripts/stats.test.mjs) and [track details](../scripts/track-info.test.mjs).
