# Source checks

[Approved roles](../MAIN_UPDATE_WORKFLOW.md#sources-and-weekly-schedule) · [Detailed December 21 evidence](https://github.com/lgprgr/trance-broadcast-tracker/blob/c5bf3e3ad857e40cfd5f38ca06bc10f4d378d7cc/docs/MAIN_UPDATE_VERIFICATION.md) · [Actions history](https://github.com/lgprgr/trance-broadcast-tracker/actions)

## Recheck a source

Use [verify-sources.mjs](../scripts/verify-sources.mjs) for read-only samples. It makes real requests. Review sanitized counts, failure codes and identities alongside the episode. A successful sample establishes only what that response contained. Do not commit raw output or current video labels.

```sh
node scripts/verify-sources.mjs asot fsoe gdjb
node scripts/verify-sources.mjs resonation prismatic ptr perfecto sunsets
```

For an authorized environment with a restricted YouTube key already supplied, use `node scripts/verify-sources.mjs --youtube abgt`. Never paste the key into a command, commit, fixture or report. Test parser changes offline against a minimal valid response and a failure followed by recovery.

## What the December 2026 checks established

The [first simplified run](https://github.com/lgprgr/trance-broadcast-tracker/actions/runs/50927421539) checked all ten shows and reconfirmed seven existing lists. All six feed samples passed bounded audio checks across three items each. Feed access alone cannot confirm a matching video edition. For current warnings use the published report and Actions.

| Source | Example to keep in mind |
| --- | --- |
| ASOT and FSOE | Articles 1308 and 993 had 35 and 26 credits without times. Check the number, including custom slugs. A stream link cannot establish individual track times. |
| ABGT and PRISMATIC | Descriptions for 708 and 050 had 26 and 22 timed rows. Keep guest sections. PRISMATIC’s Acast feed supplied identity and audio only. |
| VONYC | The 1049 description lacked a usable list. A shortened podcast and a generic player could not establish the full credits. Leave the list pending. |
| GDJB | The weekly player lacked event-specific times. Check the Podbean post and guest boundaries separately. |
| Resonation | Feed 316 supplied 14 timed tracks. Check the paired replay including time zero. Never shift offsets by guesswork. |
| Pure Trance Radio | Release weeks can be skipped. Episode 495 lacked a confirming number in its notes. |
| Planet Perfecto | Episode 842’s notes identified 841. Preserve the matching audio and hold conflicting credits. |
| Sun:Sets | Separate dedications from credits and retain the publisher’s HTTPS enclosure. |

The [earlier alternative-source research](https://github.com/lgprgr/trance-broadcast-tracker/blob/c5bf3e3ad857e40cfd5f38ca06bc10f4d378d7cc/docs/MAIN_UPDATE_VERIFICATION.md#official-alternatives-checked-on-december-20) did not establish a general replacement. No alternate publisher is enabled. The [pre-merge archive](https://github.com/lgprgr/trance-broadcast-tracker/tree/5f3b9fef09ae359d1d73a2607385ca0ff8846217/data) is the reference for the 21 restored lists. Historic backfills and replay links were preserved.

## YouTube data and retention

Keep [video refresh and expiry](../MAINTENANCE.md#youtube-video-refresh) separate from review flags. A successful API check verifies a recording at that moment. It cannot verify the song credits.

Before changing collection, attribution or storage, review the [developer policies](https://developers.google.com/youtube/terms/developer-policies), [derived metrics guidance](https://developers.google.com/youtube/terms/derived-metrics-policy) and [branding requirements](https://developers.google.com/youtube/terms/branding-guidelines). Account for permanent Git history, public artifacts, archived evidence and the last static deployment during outages. Browser expiry alone cannot remove a published file. Do not assume automatic compliance.
