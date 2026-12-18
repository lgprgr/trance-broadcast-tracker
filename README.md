# <img src="logo.svg" alt="TBT" width="40" align="center"> Trance Broadcast Tracker (TBT)

[Open the tracker](https://lgprgr.github.io/trance-broadcast-tracker/) · [Developer handoff](docs/HANDOFF.md) · [Release history](CHANGELOG.md) · [Maintenance guide](MAINTENANCE.md)

An independent fan project for **A State of Trance (ASOT)** with Armin van Buuren and Above & Beyond’s **Trance Around the World (TATW)** and **Group Therapy (ABGT)**, plus Markus Schulz’s **Global DJ Broadcast (GDJB)**. Browse broadcasts, jump to tracks on YouTube and see how often each recording appears across the archive. The archive begins with the ASOT pilot on May 18, 2001. [Episode 001](https://www.astateoftrance.com/episode-001/) followed on June 1. TATW starts on January 13, 2004 and hands over to Group Therapy on November 10, 2012.

## Browse the tracker

The timeline opens on the current year in your browser’s time zone. Blue highlights your selection and a gold dot marks the current year. Select a year anywhere along its column, then open an episode under **Episode tracklists**. Select a show logo to visit its first archived year.

On smaller screens, swipe or scroll horizontally while the logos stay in place. With a year focused, use Left and Right to move, Home and End to reach the edges, and Enter to select.

A background refresh keeps your selection. At local New Year, an open tab switches to the new year, even before its first tracklist arrives. Counts, search results and expanded play histories follow the selected year. First appearances and consecutive runs can reach back into earlier years.

| Completed year | ASOT | TATW | ABGT | GDJB |
| --- | ---: | ---: | ---: | ---: |
| 2025 | 52 | — | 52 | 52 |
| 2024 | 52 | — | 53 | — |
| 2023 | 52 | — | 52 | — |
| 2022 | 52 | — | 52 | — |
| 2021 | 52 | — | 54 | — |
| 2020 | 53 | — | 52 | — |
| 2019 | 52 | — | 52 | — |
| 2018 | 52 | — | 52 | — |
| 2017 | 52 | — | 53 | — |
| 2016 | 52 | — | 53 | — |
| 2015 | 53 | — | 53 | — |
| 2014 | 52 | — | 52 | — |
| 2013 | 52 | — | 52 | — |
| 2012 | 52 | 45 | 8 | — |
| 2011 | 52 | 52 | — | — |
| 2010 | 52 | 54 | — | — |
| 2009 | 53 | 52 | — | — |
| 2008 | 52 | 52 | — | — |
| 2007 | 52 | 53 | — | — |
| 2006 | 52 | 51 | — | — |
| 2005 | 48 | 51 | — | — |
| 2004 | 52 | 42 | — | — |
| 2003 | 51 | — | — | — |
| 2002 | 50 | — | — | — |
| 2001 | 29 | — | — | — |

The calendar shows ASOT alone in 2001–2003. A shared column follows Above & Beyond from TATW to Group Therapy. In 2012, scroll back past ABGT 001 to find TATW 450 from the same [Bangalore event](https://www.youtube.com/watch?v=i3qOUycE9QE). The warm-ups and guest sets belong to TATW and the closing Above & Beyond set belongs to ABGT. Each play counts once.

All shows start enabled. The show logos above the timeline control the visible show lines, broadcast calendar, tracklists and annual track rankings. Cyan identifies ASOT, mint TATW, violet ABGT and amber GDJB. At least one show stays enabled. The current year opens with the two nearest live or upcoming broadcasts. Shows without an upcoming broadcast come first in order of last saved air date, followed by scheduled shows in order of start time. Select a side preview to move one column. At either end, the disabled arrow keeps both columns centered. Annual statistics include all enabled shows even when their columns are off screen.

**GDJB** includes every weekly broadcast from January 2, 2025 through [December 17, 2026](https://gdjb.podbean.com/e/yearinreview2026part2/), with new tracklists checked daily. The timeline shows the full broadcast period and dots mark loaded years. The logo jumps to 2025. The calendar follows the [Thursday noon Eastern schedule](https://www.markusschulz.com/gdjb.html). Each episode links to the official podcast.

Specials follow their air dates. The [Anjuna25 special](https://www.youtube.com/watch?v=bqmcdmNU2wI) and [Best of 2025, Part 1](https://www.youtube.com/watch?v=KyygJwUyktc) appear in 2025. [Part 2](https://www.youtube.com/watch?v=tnHqqsZ_OqI) aired in January 2026.

| Show | Regular broadcast | Official tracklist source |
| --- | --- | --- |
| ASOT | Thursday, 20:00 Amsterdam time | [A State of Trance episode pages](https://www.astateoftrance.com/home/) |
| ABGT | Friday, 19:00 London time | [Above & Beyond’s YouTube descriptions](https://www.youtube.com/channel/UCVE-ybBDg3UHSUylEVdPAsw/streams) |

Some broadcasts have only partial credits, especially for guest sets. The tracklists link to supplementary sources for [TATW](MAINTENANCE.md#trance-around-the-world), [2001–2009](MAINTENANCE.md#20012009-archives), [2010–2015](MAINTENANCE.md#20102015-archives), [2016–2019](MAINTENANCE.md#20162019-archives), [selected broadcasts from 2020–2022](MAINTENANCE.md#earlier-archives), [ABGT 599 and 600](MAINTENANCE.md#2024-archive) and [ASOT 1248 and ABGT 622 and 656](MAINTENANCE.md#2025-archive). Standard ASOT intros and outros keep their track numbers and any available timestamps. They are excluded from statistics.

**Broadcast calendar** shows the last saved episode for each past year. Select an archive card to open that tracklist. In 2025, with all shows enabled, the first two cards are ASOT and GDJB. Select the ABGT preview to move to GDJB and ABGT.

The current year follows your browser’s time zone. **Today** marks the local broadcast date. Starting 24 hours before airtime the card has a steady highlight in the show’s color and shows whole hours remaining. In the final hour the same highlight pulses and **Countdown** shows hours and minutes, from **01:00** to **00:01**. [Compare the upcoming episode cards](docs/upcoming-episodes.png) using sample broadcasts.

- The calendar saves verified announcements up to 35 days ahead and shows one upcoming broadcast per show. The next saved broadcast takes over automatically when the current one ends.
- **Not yet announced** uses the normal weekly slot. **Announced** means the calendar verified a scheduled broadcast on an official YouTube channel. Its time takes priority.
- **LIVE** follows the schedule. At the saved start time the border pulses red and the badge shows the expected local end time, for example **LIVE until 4 PM**. Reduced motion keeps both highlights steady.
- An end time or duration published in advance takes priority. Otherwise the calendar assumes two hours. At the scheduled end, the next episode takes over. Unexpected delays, cancellations and overruns can differ from this estimate.

**Episode tracklists** pairs the shows by Monday–Sunday week. Unusual broadcast days include the weekday. Use the icons beside the episode for replays. Expand it for track order, artists, badges and individual song links. Select **ⓘ** for the record label, including on unidentified tracks where the show supplied one. A numbered episode or a Group Therapy special can appear as **Tracklist pending** when the broadcast ends even if the video is already available. It enters the statistics when its tracklist is saved.

### What the badges mean

“New” means first seen in the saved archive across all years. It does not establish a release date or a worldwide premiere.

| Badge | Meaning |
| --- | --- |
| New track | First appearance of this artist and base title on any show. |
| New remix | First appearance of this identified mix of a previously heard track. |
| New version | First appearance of the unsuffixed title after another version was played. |
| New to ASOT / TATW / ABGT | This version previously appeared on another show. |

Unidentified tracks, standard ASOT intros and outros, verified Classics and ABGT Flashbacks skip the “New” badges. Different artist credits or inconsistent remix names can affect matches.

Outlined amber labels come from the show’s published tracklist and apply only to that play.

- **ASOT** marks Tune of the Week, Progressive Pick, Future Favorite, Trending Track, Service for Dreamers and, when specified, Exclusive Premiere or Tune of the Year.
- **TATW** includes Record of the Week, Web Vote Winner, Stuck in the Box, guest mixes and other documented features. [The archive](MAINTENANCE.md#trance-around-the-world) includes the 169.5 and 349.5 specials.
- **ABGT** marks Record of the Week, Push the Button, Flashback, Moment of Reflection and First Play. The guest’s name appears once at the start of a labeled Guest Mix. An ordinary ID does not imply First Play. A Flashback can appear without a verified release date.

### Track information

The **Annual stats** line lists the selected year and enabled shows used for rankings. Open **Plays** to see which shows actually played the track.

Select **ⓘ** after an identified title to see its label, a linked release date when verified, and highlights from the archive. The button stays visible when Spotify links are off and stays highlighted while its popover is open. Close the popover with Escape, the close button or a tap outside. On small screens it opens at the bottom.

The updater revisits recent plays and older recordings separately. The date refers to the linked label release or matching Apple Music single. A missing date means the tracker has no verified match. Unidentified tracks and groups containing several versions never borrow another recording’s date.

Episode tracklists show one icon under the track number. A flame takes priority over a gold trophy, followed by a purple vinyl record. Trophies reflect the latest standings for the episode’s year across the enabled shows. They update even in open episodes when the calendar receives new data. The statistics filters affect only the table.

Annual statistics show up to three icons under the rank, in priority order. A flame marks an active streak, a gold trophy marks a top-three rank with at least three plays, a clock or vinyl record marks an early play or a Classic, and a green arrow marks a comeback. A Classic takes priority over a historical early play. If all four apply, the comeback stays available under **ⓘ**. Hover for a short explanation or open **ⓘ** for details. A merged row with multiple versions keeps version-specific details in the individual information buttons.

- **Release timing** compares the earliest saved air date for the exact version with the date of the linked release. A positive gap shows how early the show played it. The label may have issued the recording elsewhere previously. A Classic is at least five years old on the episode date, or at its latest selected play that year in statistics.
- **Annual rankings** show top-three positions with at least three plays. “This version” counts the exact title and artist. “Remixes combined” uses the same grouping as **Merge remixes**. Episode trophies accept either position. Ranking rows use only the displayed mode. Ties qualify in both places. Both positions can appear together. Select a particular remix for its own date and highlights.
- **On fire** means at least three consecutive episodes of one show (consecutive broadcast Thursdays for GDJB) through the episode you are viewing. Statistics show the flame only for an active run through the latest regular episode of a selected show. Past streaks include the episode range. A comeback follows at least 12 consecutive archived episodes without that version. Specials and repeat plays within an episode do not extend a streak.
- **Across shows** compares the first appearances in the selected year. The popover normally shows up to two highlights and includes a third when all three statistics icons apply.

### Live radio and recordings

Select a logo in **Shows** or **Streams** to turn it on or off. A colored icon with an underline means on. A gray icon means off. Hover or use keyboard focus to see the full name. The browser remembers your choices when local storage is available.

The calendar offers live players only. Archived cards jump to the last saved tracklist. Episode rows offer available replays, including separate sets when the show has several parts. Missing links stay hidden.

- **DI.FM schedules** in the footer list airtimes for [ASOT](https://www.di.fm/shows/a-state-of-trance), [ABGT](https://www.di.fm/shows/group-therapy) or [GDJB](https://www.di.fm/shows/global-dj-broadcast). Check the station’s local airtime. The calendar does not link to paid on-demand replays.
- **Radio waves** open [Markus Schulz’s GDJB player](https://www.markusschulz.com/gdjb.html). Amber headphones open the published episode on [Podbean](https://gdjb.podbean.com/).
- **Cloud** opens a recording from [Armin van Buuren](https://www.mixcloud.com/ArminvanBuuren/) or [Above & Beyond](https://www.mixcloud.com/aboveandbeyond/). Free listening can have replay or regional limits. When an episode has multiple recordings, choose a part from the menu.

- **Red YouTube icon** opens the official broadcast. Hover over a recording link for its runtime. Videos lasting at least 2 hours 15 minutes also display the rounded duration below the icon.
- **YouTube icon with a time** jumps to that track in the recording. Rankings use a compact YouTube icon for the latest timed play of that version in the selected year and enabled shows. Open **Plays** for individual timestamps. Only confirmed matches get links. Some descriptions cover just part of a broadcast.
- **Mint headphones** open audio from the independent [TATW podcast archive](https://podcasts.apple.com/us/podcast/above-beyond-trance-around-the-world/id1860845254). Its feed covers 001–450, with separate parts for 026, 301, 350, 400 and 450. Browser settings may cause an MP3 to download. The two extra specials have no matching feed entries.
- **Green Spotify icon** always searches for the artist and full track title, including the remix or edit. Unidentified tracks and standard ASOT intros and outros have no Spotify action. In merged rankings, choose the version you want to search for.
- The **Spotify** logo starts enabled and applies to tracklists, rankings and play histories. Click the three dots beside Spotify to choose **App** or **Web**. App uses `spotify:search:` and depends on browser and device support. If the app does not open, choose Web. The browser remembers the destination when local storage is available.

Icon hints appear after 300 ms on hover or keyboard focus. Press Escape to dismiss them. Dimmed service and show switches can be turned back on. Unavailable replays and disabled calendar arrows stay quiet. Informational badges explain their meaning without a hand cursor.

## Explore annual track rankings

To find where a song was played, select **2026**, search for **Fiji** and select the total in **Plays**. Select an individual show count to see just that show. Each entry gives the episode, date, track number, exact title and any matching YouTube timestamp. Select the same count again to close the list.

Each song counts once per appearance, including repeats in an episode. Only the standard **A State of Trance (Intro)** and **A State of Trance (Outro)** are excluded. Named Year Mix pieces still count. The archive uses the saved broadcast year. All available shows, **Hide IDs** and **Merge remixes** start enabled. Equal play counts share a rank. For example, after two tracks tied for second, the next track ranks fourth. Search preserves those ranks.

1. **Shows** limits the plays to the selected shows. With multiple shows enabled, **Plays** lists each show’s count on a separate line. Select the total for all plays or an individual count for that show’s history. Rotating the carousel keeps the statistics selection unchanged.
2. **Hide IDs** excludes a standalone `ID` in the artist or title.
3. **Merge remixes** groups matching artists and base titles. When only one version was played on the selected shows, its full credit appears beside the title. When several versions were played, each has its own label and count below the artist. Turn merging off to rank individual versions.
4. **Minimum plays** starts at **5+** or the highest available count if lower. When the highest count is one, **All** is the only option. The range follows the year, enabled shows and remix grouping. A manual choice stays in effect while browsing, temporarily dropping to the highest available count when necessary.
5. **Search** matches artists, titles and merged version names. A match on a remix keeps the whole group visible.

### Unidentified tracks

To see unresolved plays, turn off **Hide IDs** and set **Minimum plays** to **All**, then search for `ID`. Each unknown or partially credited play shows its episode and track number. Even with **Merge remixes** on, two placeholders count separately until the credits are verified.

The daily update also checks for newly published credits. Numbered ASOT and ABGT episodes with IDs are eligible for review daily for the first 28 days and weekly after that. GDJB checks matching lists in the rolling podcast feed. TATW and unnumbered ASOT and ABGT specials need manual review. The updater compares official broadcast tracklists and official album editions against the surrounding songs. Ambiguous matches stay unidentified. Confirmed credits automatically enter the normal rankings and play histories.

## When the data changes

GitHub checks official sources **daily at 6 PM Detroit time**, including daylight saving time. The site works without a browser open. The header displays times in the visitor’s time zone.

| Header | What it tells you |
| --- | --- |
| Last full check | Start of the most recently published full check, even when nothing changed or a source was unavailable. |
| Archive updated | Last change to the episode and statistics snapshot. A manual correction or backfill can be newer than the last full check. |

**Reloading the browser** reads the published files. A visible tab also checks for new data every minute and when you return to it.

Maintainers can run [Update episode data](https://github.com/lgprgr/trance-broadcast-tracker/actions/workflows/update-data.yml). With repository write access, choose **Run workflow** on `main` and confirm. After it succeeds, [Deploy Trance Broadcast Tracker](https://github.com/lgprgr/trance-broadcast-tracker/actions/workflows/pages.yml) publishes the result. A pending episode is retried on later checks. Group Therapy specials use their broadcast dates and leave regular episode numbering intact. A missing special tracklist does not block later broadcasts.

The **Stable** badge in the footer links to the latest dated release included in the deployment. It tracks software releases separately from daily data checks.

## Run locally

From the repository root, serve the checked-in site and data with Python 3.

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Open [the local tracker](http://127.0.0.1:8000/) and stop the server with Ctrl+C. The footer badge is inserted only during deployment.

Use `npm test` to run the tests. No package installation or build step is required. Start with the [developer handoff](docs/HANDOFF.md) for architecture, safe changes and diagnostics. The [maintenance guide](MAINTENANCE.md) covers collection, historical sources, troubleshooting and releases.
