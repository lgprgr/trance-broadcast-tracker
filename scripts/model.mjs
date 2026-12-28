// The same factories create upcoming slots, imports, replacement lists and extras.
export function episode(show, id, date) {
  return {
    show, id, date, originalDate: null, number: null, title: null, special: null, extra: false,
    status: "EXPECTED", expectedStart: null, announcedStart: null, announcedEnd: null,
    actualStart: null, actualEnd: null, releasedAt: null, guid: null,
    streams: [], replays: [], tracklistSource: [], tracklist: [], verified: {}, resolutions: [],
  };
}

export function credit(row) {
  return { artist: row.artist, title: row.title, feature: null, sectionStart: null, sectionEnd: false,
    ytStartSeconds: null, verified: {}, resolutions: [], ...row };
}

export function recording(provider, target, part = null, durationSeconds = null) {
  return { provider, target, part, durationSeconds };
}

export function setStream(entry, provider, target) {
  const streams = entry.streams ??= [];
  const item = streams.find(s => s.provider === provider);
  if (item) item.target = target;
  else streams.push({ provider, target });
}

export function setReplay(entry, provider, target, durationSeconds) {
  const items = entry.replays ??= [];
  const index = items.findIndex(item => item.provider === provider);
  const item = recording(provider, target, null, durationSeconds);
  if (index < 0) items.push(item);
  else items[index] = item;
}
