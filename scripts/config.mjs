import { roster } from "../shows.js";
import "../schedule.js";

export const day = 86400000;
export const settings = {
  ...roster.settings, version: 9, refreshBatch: 50, refreshDays: 21, refreshExpiryDays: 28,
  utcHours: [0, 12], minute: 0,
};
// Match the publisher's title syntax. The roster owns every endpoint and role.
const aliases = {
  asot: /\b(?:a state of trance|asot)(?=\b|\d)/i,
  abgt: /\b(?:group therapy(?: radio)?|abgt)(?=\b|\d)/i,
  fsoe: /\b(?:future sound of egypt|fsoe)(?=\b|\d)/i,
  gdjb: /\b(?:global dj broadcast|gdjb)\b/i,
  vonyc: /\bvon[y]+c sessions?\b/i,
  resonation: /\bresonation(?: radio)?\b/i,
  prismatic: /\bprismatic(?: by ti[eë]sto)?\b/i,
  ptr: /\b(?:pure trance radio|ptr)\b/i,
  perfecto: /\bplanet perfecto(?: radio)?\b/i,
  sunsets: /\bsun[: -]?sets\b/i,
};
export const sources = Object.fromEntries(roster.shows.filter(s => s.category !== "archive")
  .map(({ id, sources }) => [id, { ...sources, alias: aliases[id] }]));
export const gdjbPlayer = sources.gdjb?.player;
export const iso = ms => new Date(ms).toISOString();
export const dateOf = ms => iso(ms).slice(0, 10);
export const addDays = (date, n) => dateOf(Date.parse(date) + n * day);

export function mediaAllowed(id, url) {
  return typeof url === "string" && /^https:\/\/[a-z0-9.-]+\/[\w./%+=-]+\.(mp3|m4a)(?:\?dest-id=13439)?$/i.test(url) &&
    new URL(url).hostname === sources[id]?.media;
}
export function windows(entry, now, config = settings) {
  if (!sources[entry.show] || entry.status === "CANCELLED") return { due: false, open: false, active: false };
  const end = TranceSchedule.reference(entry);
  const age = (+now - (Number.isFinite(end) ? end : Date.parse(entry.date) + day)) / day;
  const due = age >= 0, active = age < config.collectionDays;
  return { age, due, active, open: due && active };
}
