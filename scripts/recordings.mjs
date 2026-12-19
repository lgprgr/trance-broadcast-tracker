// Use only the artists' public catalogs. Titles, not upload dates, identify
// backfilled shows (Armin's early archive was uploaded on one day).
const accounts = { asot: "ArminvanBuuren", abgt: "aboveandbeyond" };

export function matchMixcloud(episodes, show, uploads) {
  const account = accounts[show];
  if (!account) return 0;
  const rows = episodes.filter(e => e.show === show);
  const numbered = new Map(rows.filter(e => e.number).map(e => [e.number, e]));
  const specials = rows.filter(e => !e.number);
  const byTitle = new Map(specials.map(e => [e.title, e]));
  const groups = new Map();
  for (const { name, url, audio_length, created_time } of uploads) {
    if (typeof name !== "string" || typeof url !== "string" || !url.startsWith("https://www.mixcloud.com/" + account + "/") ||
        !/^https:\/\/www\.mixcloud\.com\/\w+\/(?:[\w-]|%[A-F0-9]{2})+\/$/.test(url) || !(audio_length >= 900)) continue;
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
      else if (/^Group Therapy (Best Of|Journey To|Reflections Special|Summer Special)/i.test(name)) {
        episode = specials.find(e => e.date === created_time?.slice(0, 10));
      }
    }
    if (!episode || episode.mixcloud) continue;
    if (!groups.has(episode)) groups.set(episode, new Map());
    groups.get(episode).set(url, part || 0);
  }
  let added = 0;
  for (const [episode, group] of groups) {
    const parts = [...group].sort((a, b) => a[1] - b[1]);
    if (parts.length === 1 && !parts[0][1]) episode.mixcloud = { "Full episode": parts[0][0] };
    else if (parts.length > 1 && parts.every(([, n], i) => n === i + 1)) {
      episode.mixcloud = Object.fromEntries(parts.map(([url, n]) => ["Part " + n, url]));
    } else continue; // Ambiguous, incomplete or conflicting uploads need review.
    added++;
  }
  return added;
}

export async function refreshRecordings(episodes, request, summary) {
  let count = 0;
  for (const [show, account] of Object.entries(accounts)) {
    if (!episodes.some(e => e.show === show && !e.mixcloud)) continue;
    try {
      const response = await request("https://api.mixcloud.com/" + account + "/cloudcasts/?limit=100");
      if (!response.ok) throw Error("HTTP " + response.status);
      const { data } = await response.json();
      if (!Array.isArray(data) || !data.length) throw Error("Empty catalog");
      const added = matchMixcloud(episodes, show, data);
      count += added;
      summary.push(show.toUpperCase() + " Mixcloud checked " + data.length + " uploads, linked " + added + ".");
    } catch (error) {
      summary.push(show.toUpperCase() + " Mixcloud catalog unavailable.");
      console.warn("::warning::Mixcloud " + show + " unavailable. " + error.message);
    }
  }
  return count > 0;
}
