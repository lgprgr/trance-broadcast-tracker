import { detailLocked } from "./review.mjs";

// Offline backfill candidates only. Review the matching title and edition
// before saving. Upload dates alone cannot identify a special.
const accounts = { asot: "ArminvanBuuren", abgt: "aboveandbeyond" };

export function matchMixcloud(episodes, show, uploads) {
  const account = accounts[show];
  if (!account) return 0;
  const rows = episodes.filter(e => e.show === show);
  const numbered = new Map(rows.filter(e => e.number).map(e => [e.number, e]));
  const specials = rows.filter(e => !e.number);
  const byTitle = new Map(specials.map(e => [e.title?.split(" · ", 2).join(" · "), e]));
  const groups = new Map();
  for (const { name, url, audio_length } of uploads) {
    if (typeof name !== "string" || typeof url !== "string" || !url.startsWith("https://www.mixcloud.com/" + account + "/") ||
        !/^https:\/\/www\.mixcloud\.com\/\w+\/(?:[\w-]|%[A-F0-9]{2})+\/$/.test(url) || !Number.isSafeInteger(audio_length) || audio_length < 900) continue;
    let episode, part;
    if (show === "asot") {
      const match = name.match(/^(?:A State of Trance\s+)+(?:Episode )?(\d+)\b(?!\.\d)/i);
      if (!match) continue;
      const n = Number(match[1]);
      // The separately uploaded 2024 Year Mix reuses the next episode's number.
      if (n === 1206 && /Year Mix/i.test(name)) continue;
      if ((n === 14 && /Part/i.test(name)) || (n === 200 && !/Part/i.test(name))) continue;
      part = Number(name.match(/\bPart (\d+)\b/i)?.[1]);
      episode = numbered.get(n);
      if (part && byTitle.has("ASOT " + n + " · Part 2")) {
        if (part > 1) episode = byTitle.get("ASOT " + n + " · Part " + part);
        part = null;
      }
    } else {
      const match = name.match(/^(?:Group Therapy #?|Above & Beyond - #?ABGT #|#)(\d+)\b(?!\.\d)/i);
      if (match) episode = numbered.get(Number(match[1]));
    }
    if (!episode || episode.replays?.some(r => r.provider === "mixcloud") || detailLocked(episode, "mixcloud") || episode.status === "CANCELLED") continue;
    if (!groups.has(episode)) groups.set(episode, new Map());
    groups.get(episode).set(url, { n: part || 0, durationSeconds: audio_length });
  }
  let added = 0;
  for (const [episode, group] of groups) {
    const parts = [...group].sort((a, b) => a[1].n - b[1].n);
    if (parts.length === 1 ? parts[0][1].n : !parts.every(([, { n }], i) => n === i + 1)) continue; // Ambiguous, incomplete or conflicting uploads need review.
    (episode.replays ??= []).push(...parts.map(([url, { n, durationSeconds }]) =>
      ({ provider: "mixcloud", target: url, part: n ? "Part " + n : "Full episode", durationSeconds })));
    added++;
  }
  return added;
}
