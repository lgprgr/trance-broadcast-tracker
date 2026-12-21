import { mediaAllowed } from "./config.mjs";

export class SourceError extends Error {
  constructor(code, status = 0, retries = 0) {
    super(code);
    this.code = code;
    this.status = status;
    this.retries = retries;
  }
}

// Cache the promise, including exhausted failures. No URL, response body or
// provider exception goes into the public diagnostic channel.
export function requests(fetchImpl = fetch, key = process.env.YOUTUBE_API_KEY, pause = ms =>
  new Promise(resolve => setTimeout(resolve, ms))) {
  const cache = new Map(), limited = new Set(), outages = new Map();
  const stats = { requests: 0, retries: 0 };
  async function read(url, media) {
    const host = new URL(url).hostname;
    const youtube = host === "youtube.googleapis.com";
    if (youtube && !key) throw new SourceError("api-key");
    if (limited.has(host) || outages.get(host) >= 2) throw new SourceError("deferred");
    if (host === "cuenation.com" && stats.requests) await pause(150);
    for (let attempt = 0; attempt < 2; attempt++) {
      stats.requests++;
      if (attempt) stats.retries++;
      let response;
      try {
        response = await fetchImpl(url, {
          signal: AbortSignal.timeout(12000), redirect: media ? "follow" : "error",
          headers: youtube ? { "X-Goog-Api-Key": key } : media ? { Range: "bytes=0-1023" } : {},
        });
        const { status } = response;
        if (!response.ok) {
          await response.body?.cancel();
          if (status === 429 || youtube && status === 403) limited.add(host);
          throw new SourceError(status === 429 ? "rate-limit" : "http", status, attempt);
        }
        const reader = response.body?.getReader();
        if (!reader) throw new SourceError("empty", status, attempt);
        const chunks = [];
        let length = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          length += value.length;
          chunks.push(value);
          if (media || length > 12000000) {
            await reader.cancel();
            if (!media) throw new SourceError("oversize", status, attempt);
            break;
          }
        }
        if (!length) throw new SourceError("empty", status, attempt);
        outages.delete(host);
        const bytes = Buffer.concat(chunks);
        if (media) {
          const type = response.headers.get("content-type") ?? "";
          const size = Number(response.headers.get("content-range")?.split("/")[1] ??
            response.headers.get("content-length"));
          const audio = /^audio\/|^application\/octet-stream/i.test(type) &&
            (bytes.toString("ascii", 0, 3) === "ID3" || bytes.toString("ascii", 4, 8) === "ftyp" ||
             bytes[0] === 255 && (bytes[1] & 224) === 224);
          if (!audio || size && size < 5000000) throw new SourceError("media", status, attempt);
          return { status, retries: attempt, size };
        }
        const text = bytes.toString();
        if (!text.trim()) throw new SourceError("empty", status, attempt);
        return { text, status, retries: attempt };
      } catch (error) {
        const failure = error instanceof SourceError ? error :
          new SourceError(error.name === "TimeoutError" ? "timeout" : "offline", 0, attempt);
        if (attempt && (!failure.status || failure.status >= 500)) outages.set(host, (outages.get(host) ?? 0) + 1);
        if (attempt || failure.status && failure.status < 500 || failure.code === "oversize") throw failure;
        await pause(400);
      }
    }
  }
  const get = (url, media = false) => {
    if (!cache.has(url)) cache.set(url, read(url, media));
    return cache.get(url);
  };
  return { get, stats, async audio(id, url) {
    if (!mediaAllowed(id, url)) throw new SourceError("media");
    return get(url, true);
  } };
}
