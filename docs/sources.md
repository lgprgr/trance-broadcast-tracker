# Shows and sources

[Open TBT](https://lgprgr.github.io/trance-broadcast-tracker/) · [Visitor guide](../README.md) · [Archive decisions](#archive-decisions) · [Timeline and artwork](#timeline-and-artwork)

TBT is an independent fan project. The footer groups links for the shows you enable. Open a tracklist to see its list sources and the evidence for individual corrections. A recording can cover only part of an episode. A citation can support just one credit.

## Weekly schedule and publishers

The six broadcasts use local studio times. The four podcasts use UTC release days. [The show roster](../data/shows.json) holds the current schedule, channel IDs, feeds and publisher roles. Each show has **one official tracklist source** for [automatic updates](collection.md). Historical citations and other replay services are separate.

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

### When sources disagree

- Confirm the edition, date and number independently. ASOT and FSOE articles can use irregular slugs. A YouTube stream alone supplies no track times. Use only explicit chapters on the matching replay.
- ABGT and PRISMATIC rely on YouTube descriptions. Keep guest boundaries. Acast supplies PRISMATIC release details and audio. A VONYC description can lack credits. Leave the list pending if the only alternatives are a shorter podcast or a generic player.
- A weekly GDJB player link does not confirm a specific event time. Check the Podbean post and guest numbering. For Resonation, match the RadioPush list to the right video before using chapter times, including zero.
- Pure Trance Radio can skip release weeks. Check title and notes separately. For Planet Perfecto, hold conflicting notes even if the audio matches. For Sun:Sets, distinguish dedications from tracks and keep the publisher’s HTTPS enclosure.

## Archive decisions

The earliest saved play and any gaps affect counts and first appearances. The timeline can start before the first saved list. Use the [coverage tests](../scripts/archive.test.mjs), [recording tests](../scripts/recordings.test.mjs) and current show files for exact dates and counts. The notes below guide [owner-assisted backfills](data.md#backfill-or-correct-data).

| Series | Preserve |
| --- | --- |
| ASOT | Pilot on May 18, 2001. Episodes 1–16 aired Fridays, then Thursdays with breaks. Check the confirmed air date against [the early dates and article slugs](../scripts/credits.mjs). Posts can reuse slugs. Multiweek later parts are dated separately. Episode 400 is one continuous broadcast. Keep countdown air order and exclude unrelated festival sets. |
| TATW and ABGT | [TATW 1–450 plus 169.5 and 349.5](#tatw-through-the-finale). Preserve the [Bangalore handover](#timeline-and-artwork), Saturday concerts and same-week specials. Match [audio](https://cdn.trancearoundtheworld.co.uk/podcasts/tatw/feed.xml) by episode and part. |
| GDJB | Early coverage is partial. Historical weeks start Mondays before March 2005, then Thursdays. See the [GDJB review](#gdjb-through-november-26-2026) for gaps and repeats. Week numbering is anchored to 2025-01-02 and extends backwards. Check guest numbering and exclude duplicate compilations. |
| FSOE | Monthly, then weekly in 2008, Wednesdays from 500. Keep anniversary sets for 300, 350 and 400 separately dated. Check custom article slugs and guest tracks. Preserve earlier CueNation citations. |
| Magic Island | Keep the breaks on 2009-09-25 and 2010-01-01, both parts of 200 on separate dates and the second part unnumbered. Check both hours and show names for Roger Shah uploads. |
| Other closed shows | Corsten’s Countdown (`cc`), Club Life (`cl`), Solaris International (`si`), The Gareth Emery Podcast (`gep`) and Electric for Life (`efl`) have timeline entries and empty files pending separate imports. Electric for Life ends at 120. Exclude later festival uploads. |

All seven completed series stay closed. Each has an inclusive debut and finale. The five transitions use shared timeline positions and separate episode files.

### ASOT through 1308

The December 30, 2026 [repeat review](data.md#repeat-a-review) covered **1,324 released broadcasts** from the [pilot](https://www.mixesdb.com/w/2001-05-18_-_Armin_van_Buuren_-_A_State_Of_Trance_0000) through [1308](https://www.astateoftrance.com/listen-now-asot-1308/) on December 17. These include 15 separately dated continuations. The owner accepted the archive through 1305 on December 28. Resume at **1309** when requested. Preserve chapter times on their matching recordings. The owner accepted the saved part of Moogwai’s “The Labyrinth” at pilot position 12 and the versions at episode 1 positions 9 and 12.

Check the ASOT article and official recording first. For a specific authorized correction, compare the dated evidence including CueNation and MiroPPB. Preserve the radio running order.

- [550](https://www.astateoftrance.com/episode-550/) includes studio takeovers. The London event sets alone do not cover the saved radio sequence. The [secondary listing](https://miroppb.com/ASOT/550) remains in sources. The owner accepted the saved replay information.
- [1205](https://www.astateoftrance.com/listen-now-asot-1205/) is the 2024 Year Mix. The publisher labelled its [Mixcloud upload](https://www.mixcloud.com/ArminvanBuuren/a-state-of-trance-episode-1206-year-mix-2024-armin-van-buuren/) 1206. Keep the separate regular upload with 1206.
- [1240](https://www.astateoftrance.com/listen-now-a-state-of-joris-voorn/) continues into Joris Voorn’s set. For [1262](https://www.astateoftrance.com/listen-now-asot-1262/), CueNation and the [video chapters](https://www.youtube.com/watch?v=LrLdMMrDjQU) place “Needed U” before “Diskotek” and list “Plural” once. The published extra “5 Steve Allen” row is a duplicate.
- For an ID with a known title, check the release of that specific episode and the surrounding tracks. For example, [702](https://open.spotify.com/album/7qje1oCecBX6kBvlB9Eu6k) credits DIM3NSION for “Origami”. Digital editions can include extra voice segments and different numbering.
- [1139](https://www.astateoftrance.com/listen-now-asot1139/) keeps separate entries for both components of AVAO’s mashup. Preserve their existing replay positions. [1213](https://www.astateoftrance.com/listen-now-asot-1213/) has consecutive guest sets by Ben Hemsley, Rozie, AVIRA and Aly & Fila at positions 16–35. Armin resumes at 36.
- Keep the three unidentified DEVERAUX plays on 1308 at 24, 27 and 35 until stronger dated evidence appears. The owner reset 1309 to configured sources. Leave it open for the [official episode article](https://www.astateoftrance.com/category/episodes/).

### TATW through the finale

The December 30, 2026 review covered all **452 editions and 9,846 plays** from January 13, 2004 through November 10, 2012. The series is closed. For a [repeat review](data.md#repeat-a-review), resume at the open fields below only with new evidence. Count the two half-numbered editions separately. The December 10, 2010 rebroadcast of the 2004 Essential Mix and the Los Angeles concert are distinct.

- Match [archive feed](https://cdn.trancearoundtheworld.co.uk/podcasts/tatw/feed.xml) enclosures by number and part. All 468 match. Neither half-numbered edition has an enclosure. The repeated two-hour duration even on individual concert parts is a placeholder. Use [Above & Beyond’s Mixcloud](https://www.mixcloud.com/aboveandbeyond/) runtimes only for their own uploads. A match verifies the listing. It does not establish that the earliest recordings are original airchecks.
- Use the dated [Freezenet](https://www.freezenet.ca/wiki/index.php?title=Trance_Around_the_World_001) and MixesDB lists with the [broadcast cues](https://cuenation.com/?page=cues&folder=tatw). At [83](https://cuenation.com/?page=tracklist&folder=tatw&filename=Trance+Around+The+World+083+%28Goldenscan+Guestmix%29%2811-10-2005%29.cue) count “Tundra” before “Revolution”. At [108](https://cuenation.com/?page=tracklist&folder=tatw&filename=01_above_and_beyond_-_trance_around_the_world_108-11-04-2006-tt.cue) “Fine Day” runs straight into “Keep On” at 92:51. The proposed guest opener “Best Day” has no aired slot.
- Keep the [135 radio sequence](https://www.freezenet.ca/wiki/index.php?title=Trance_Around_the_World_135) beginning Mark Pledger’s set with “Z.I.T.A.”. The podcast opens it with “Louder”. At [409](https://www.mixcloud.com/aboveandbeyond/above-beyond-tatw-409/) the upload confirms “Seen It All” but the radio cues omit “Olympus” and a separate closing vocal. At [442](https://www.freezenet.ca/wiki/index.php?title=Trance_Around_the_World_442) keep the timed ending with “Never Ever” and the outro. Keep [450](#timeline-and-artwork) separate from ABGT 001.
- **Dates open** on 107, 184, 214, 230 and 265. The saved dates disagree with some combination of dated lists and cues. Seek a contemporary station log or dated publisher announcement. Archive upload dates alone cannot decide them.
- **Lists partly open** on 5, 44 and 47 for the host return, and on 32 and 37 for the assumed guest runs (positions 9–12 and 10–13). Seek timed radio lists. At [35](https://www.freezenet.ca/wiki/index.php?title=Trance_Around_the_World_035) position 17 has conflicting feature names. At 68 position 12 the Marco V promo and the saved radio list disagree. At 146 position 7 the sources name Damion Powell and Ambrosial for the Pulser remix. Leave that version unidentified until the broadcast distinguishes them.

### ABGT through 705

**Paused before publication on December 30, 2026.** The local candidate covers 738 broadcasts from November 10, 2012 through November 27, 2026 (705 numbered and 33 specials). Compare with `781d636`. Keep all six records from December 4 onwards unchanged for this run. Review 706 next only after its collection window closes and the owner requests it.

- **Resume at validation.** The archive tests, data validation, staging, repeat import, reversal of new corrections and annual statistics checks passed in a disposable copy. The candidate has 19,372 plays (+19), 274 ID-marked rows (−179, including literal “Caller ID” in the count), 12,311 unchanged chapter offsets and no new replay targets. Exact version matches against verified ASOT through 1308, GDJB and TATW lists rose from 5,928 to 6,037. Run the [three checks](operations.md#check-the-starting-copy-and-the-candidate), preview phone and desktop (169, 275, 599 and 700), check the diff from the starting commit, fetch and reconcile any bot changes before publishing. Check deployment and live files. Replace this pause note with the final result.
- **Episode approvals.** 735 whole episodes. Check only YouTube on 592, 615 and 702. YouTube rate-limited direct metadata reads. Indexed official listings and dated lists supported the later editions. The first two IDs appear on dated archive pages but need a fresh recording check. On [702](https://www.youtube.com/watch?v=px9p98bf3cA), the listed closer starts beyond the saved video length. Keep the [full broadcast](https://www.mixcloud.com/aboveandbeyond/group-therapy-702-with-above-beyond-and-squ4re/) and never invent a chapter.
- **List approvals.** 735 whole lists. Seek better evidence for 313 play 23 (Interstellar or The Noble Six), 341 play 21 (PROFF intro or dub) and 406 play 26 (the Trance Wax version of “Superstring”, credited to Rank 1 in the set lists and originally by Cygnus X). Other unknowns remain accepted as unknown. Keep the six earlier assisted plays on 663, 667 and 671.
- **Edition differences.** Prefer a dated full broadcast over an edited upload. On 317 the timed “Starlight” fills exactly the 4:42 missing from the short edition. Keep 150’s short Mixcloud guest recording separate from the main set. The [700 schedule](https://abgt700.live/schedule) dates the concert to September 12. September 23 was the [video premiere](https://www.youtube.com/watch?v=bF_lqJuFFzw). Preserve the original slot ID.

### GDJB through November 26, 2026

The review covered 1,306 broadcasts and 37,294 plays from March 26, 2002. Resume at **December 3, 2026**. Use the [repeat review](data.md#repeat-a-review) for later passes. An approved partial list covers the known running order, including accepted unknowns. Check individual field approvals on the three earlier exceptions below.

- Match the [official archive](https://www.markusschulz.com/gdjb.html) to [Podbean](https://gdjb.podbean.com/) by recording, edition and running order. The December 24, 2015 flashback uses the August edition. Keep the radio date. December 22, 2022 has no matched Podbean replay. Leave the provider unchanged.
- Compare [CueNation](https://cuenation.com/?page=cues&folder=gdjb) and [MixesDB](https://www.mixesdb.com/w/Category:Global_DJ_Broadcast) by dated set, neighbouring tracks and version. Count overlaps at recording splits once. Keep the distinct [DJ Icey hour](https://cuenation.com/?page=tracklist&folder=gdjb&filename=2003-03-17+-+DJ+Icey.cue) on March 17, 2003. Guest numbering can restart mid-show, as on March 14, 2024 when Stoneface & Terminal played tracks 17–22.
- March 20, 2003 has a dated Above & Beyond list and the [April 20 Tiësto cue](https://cuenation.com/?page=tracklist&folder=gdjb&filename=DJ+Tiesto+-+Global+DJ+Broadcast+%2820-04-2003%29.cue) identifies its original air date. Keep April 7 for the two dated first and second hours with Mauro Picotto. The [April 5 listing](https://www.mixesdb.com/w/2003-04-05_-_Markus_Schulz,_Mauro_Picotto_-_Global_DJ_Broadcast) overlaps the first hour. The [December 20, 2004 broadcast](https://www.mixesdb.com/w/2004-12-20_-_Markus_Schulz,_Chris_Liebing,_%C3%96zg%C3%BCr_Can,_Noel_Sanger_-_Global_DJ_Broadcast) was repeated on December 27 after technical difficulties.
- **Open episode details on June 9, 2003.** The [June 9](https://www.mixesdb.com/w/2003-06-09_-_Markus_Schulz,_D:Fuse,_Austin_Leeds_-_Global_DJ_Broadcast) and [June 22](https://www.mixesdb.com/w/2003-06-22_-_Markus_Schulz,_D:Fuse,_Austin_Leeds_-_Global_DJ_Broadcast) lists match. The guest names agree. Keep one entry and leave the date open until a station log or equivalent evidence distinguishes them.
- **Open tracklist on December 30, 2002.** The [radio catalogue](https://archive.org/details/Markus_Schulz_Global_DJ_Broadcast_2002) names Satoshi Tomiie and lists about 54 minutes of Cassius. The saved [full set](https://www.mixesdb.com/w/2002-12-30_-_Cassius_@_Global_DJ_Broadcast) runs nearly three hours. The Essentials and Satoshi Tomiie credits were reviewed separately. A timed radio list is needed to establish which Cassius plays aired. The current counts include the full set.
- **Both scopes remain open on March 24, 2003.** [MixesDB](https://www.mixesdb.com/w/2003-03-24_-_Markus_Schulz,_Marco_V,_D:Fuse_-_Global_DJ_Broadcast) repeats the same nine tracks under Markus Schulz and D:Fuse. Count them once under D:Fuse, consistent with the [May 25 set](https://www.mixesdb.com/w/2003-05-25_-_Markus_Schulz,_Steve_Lawler_%26_D-Fuse_-_Global_DJ_Broadcast). The [Dave Ralph cue](https://cuenation.com/?page=tracklist&folder=gdjb&filename=2003-03-24+-+Dave+Ralph.cue) has a conflicting fourth-hour label and the contributor questions the hour. Keep that hour open. The Essentials and Marco V credits have individual approvals where supported.
- **Accepted unknown on June 8, 2017.** Keep “Mota-Mota (ID Remix)” at position 30. [MixesDB](https://www.mixesdb.com/w/2017-06-08_-_Markus_Schulz_-_Global_DJ_Broadcast) names Talla 2XLC, but the [June 8 notes](https://gdjb.podbean.com/e/gdjb-jun082017/) leave it unnamed and [June 15](https://gdjb.podbean.com/e/gdjb-jun152017/) bills that remix as a world premiere. A later appearance cannot identify the earlier version.
- **Calendar gaps.** October 27, 2005 and December 21, 2017 lack a distinct confirmed edition. The [December 25, 2008 listing](https://www.mixesdb.com/w/2008-10-18_-_Markus_Schulz_@_White_Angel,_Budapest_(Best_Of_2008_World_Tour)_(Global_DJ_Broadcast,_2008-12-25)) points back to the Budapest set already listed on November 6.

### Recording lengths

A special edition and a complete recording are separate decisions. ASOT 1170 was already special. The owner accepted its long recording. The official [FSOE 706](https://soundcloud.com/alyandfila/future-sound-of-egypt-706-with-aly-fila-live-from-trancemission-summer-magic-moscow), [718](https://soundcloud.com/alyandfila/future-sound-of-egypt-718-with-aly-fila-flashback-to-transmission-prague-2017) and [721](https://soundcloud.com/alyandfila/future-sound-of-egypt-721-with-aly-fila-live-from-transmission-prague) sets match the short YouTube runtimes within ten seconds. The owner accepted these three short recordings. [FSOE 800](https://futuresoundofegypt.com/blogs/blog/future-sound-of-egypt-800-with-aly-fila-paul-denton-ciaran-mcauley-takeover) is a takeover by two DJs. Its [saved video](https://www.youtube.com/watch?v=PXSOM2wv5aU) covers Paul Denton only. Keep that short recording warning open.

## Timeline and artwork

These sources document premieres, handovers and artwork. Their dates determine the lines on the timeline. Only saved tracklists earn circles. Keep the historical evidence separate from scheduled collection.

The three standalone series below began before automated collection. Use the first numbered show as the timeline start.

- [Paul van Dyk](https://www.paulvandyk.com/vonyc-sessions-900-join-the-celebration/) dates VONYC Sessions to August 2006. [Episode 1](https://www.mixesdb.com/w/2006-08-31_-_Paul_van_Dyk_-_Vonyc_Sessions_1) aired on August 31.
- [Paul Oakenfold’s Planet Perfecto Radio 1](https://www.mixcloud.com/pauloakenfold/planet-perfecto-radio-1/) is [dated November 11, 2010](https://www.mixesdb.com/w/2010-11-11_-_Paul_Oakenfold_-_Planet_Perfecto_1). The preview is separate.
- Chicane’s [Sun:Sets Vol 1](https://podcasts.apple.com/ie/podcast/chicane-sunsets-vol-1/id745185047?i=1000341440803) was published on November 13, 2013.

| Host | Evidence for the transition |
| --- | --- |
| Above & Beyond | On November 10, 2012 in Bangalore, the warm-ups and guests belong to [TATW 450](https://www.freezenet.ca/wiki/index.php?title=Trance_Around_the_World_450) and the closing set to ABGT 001. Keep [both episodes and distinct plays](../scripts/archive.test.mjs) on that Saturday. |
| Ferry Corsten | [Corsten’s Countdown](https://www.mixesdb.com/w/Category%3ACorsten%27s_Countdown) began on July 4, 2007 and ended with [700 on November 25, 2020](https://www.youtube.com/watch?v=bgXtciSUQ48). [Resonation Radio 001](https://www.mixesdb.com/w/2020-12-02_-_Ferry_Corsten_-_Resonation_Radio_001) followed on December 2. |
| Tiësto | [Club Life](https://en.wikipedia.org/wiki/Ti%C3%ABsto%27s_Club_Life) began on April 6, 2007. Acast lists [978 on December 31, 2025](https://shows.acast.com/clublife-by-tiesto/episodes/episode-978) and [PRISMATIC 001 on January 9, 2026](https://shows.acast.com/clublife-by-tiesto/episodes/episode-001). Connect these lines at the year boundary. |
| Solarstone | Use [Solaris International 117 on July 17, 2008](https://www.mixesdb.com/w/2008-07-17_-_Solarstone%2C_Toltec_-_Solaris_International_117) as the earliest evidenced entry under that name. Earlier [Deepblue numbering](https://cuenation.com/?filename=Solarstone+-+Deepblue+Radio+Show+115+%282008-07-03%29+%28including+The+Thrillseekers+Guestmix%29+%28On+ETN.fm%29.cue&folder=solaris&page=tracklist) stays separate. The [publisher announced the transition](https://puretrance.com/news/farewell-solaris-international-welcome-pure-trance-radio/). Use podcast dates for [466 on August 28, 2015](https://www.listennotes.com/podcasts/solarstone-presents-solaris-international-m9dyiavRjTE/) and [Pure Trance Radio 001 on September 4](https://podcasts.apple.com/gb/podcast/pure-trance-radio-podcast-001/id270338166?i=1000369474867). |
| Gareth Emery | The Gareth Emery Podcast runs from [001 on March 16, 2006](https://www.mixesdb.com/w/2006-03-16_-_Gareth_Emery_-_The_Gareth_Emery_Podcast_001) to [310 on November 10, 2014](https://podcasts.apple.com/us/podcast/gareth-emery-podcast/id1458693386). Electric for Life [launched November 22, 2014](https://www.dancefoundation.com/portfolio/electric-for-life/) and ends at [120 on March 14, 2017](https://www.mixesdb.com/w/2017-03-14_-_Gareth_Emery_-_Electric_For_Life_%28EFL120%29). The [end announcement](https://www.dancemusicnw.com/gareth-emery-electric-for-life-podcast-abrupt-end/) and owner decision exclude later festival sets in the [podcast listing](https://podcasts.apple.com/us/podcast/gareth-emery-electric-for-life/id133975014). |

### Artwork credits

- ASOT supplies the [emblem](https://www.astateoftrance.com/wp-content/themes/asot/media/images/logo.png) and [Armin wordmark](https://www.astateoftrance.com/wp-content/uploads/2025/02/NEW-LOGO-AVB-OCT-2015-PNGwhite.png). The [Above & Beyond wordmark](https://www.biggerthanallofus.com/logo.svg) accompanies the [TATW](https://www.freezenet.ca/wiki/index.php?title=File:Trance_Around_The_World_show_logo.jpg) and [Group Therapy](https://www.freezenet.ca/wiki/index.php?title=File:Group_Therapy.jpg) covers from Freezenet.
- The [GDJB cover](https://pbcdn1.podbean.com/imglogo/image-logo/753195/GDJB-WEEKLY-COVER-ART_cmaqfm.jpg) and [Markus Schulz mark](https://www.markusschulz.com/logo.png) come from the publisher and host. [Aly & Fila](https://alyandfila.com/wp-content/uploads/2025/03/logo-white.png) supply the FSOE artist wordmark. The FSOE pyramid and both Magic Island marks were made for TBT.

Local covers for the closed series come from [Freezenet for Corsten’s Countdown](https://www.freezenet.ca/wiki/index.php?title=File%3ACorstens_Countdown.jpg), [Tiësto’s Club Life image on Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Club_life.jpg), [Solarstone’s episode 466 on Mixcloud](https://www.mixcloud.com/solarstone/solaris-international-episode-466/) and the two Gareth Emery podcast listings above.

Active show covers come from Apple Podcasts for [VONYC Sessions](https://podcasts.apple.com/us/podcast/paul-van-dyks-vonyc-sessions-podcast/id351975870), [Resonation Radio](https://podcasts.apple.com/us/podcast/resonation-radio-by-ferry-corsten/id361221823), [PRISMATIC](https://podcasts.apple.com/us/podcast/prismatic/id251507798), [Pure Trance Radio](https://podcasts.apple.com/gb/podcast/pure-trance-radio-podcast-with-solarstone/id270338166), [Planet Perfecto](https://podcasts.apple.com/us/podcast/perfecto-podcast-featuring-paul-oakenfold/id307580286) and [Sun:Sets](https://podcasts.apple.com/us/podcast/chicane-presents-sun-sets/id745185047).

Host marks come from [Ferry Corsten](https://www.ferrycorsten.com/), [Tiësto](https://www.tiesto.com/), [Solarstone](https://solarstone.co.uk/), [Gareth Emery](https://garethemery.com/), [Paul van Dyk](https://www.paulvandyk.com/), [Paul Oakenfold](https://pauloakenfold.com/) and [Chicane](https://chicanemusic.com/).
