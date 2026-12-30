import { HttpError } from "./errors";

const MAX_KEYS = 50_000;

/**
 * Allows `max` tries per key in each window. Kept in memory, which is enough for
 * one server; running several would need to share the counts.
 */
export function limiter(max: number, windowMs: number, now = Date.now) {
  const tries = new Map<string, { count: number; until: number }>();

  function makeRoom() {
    for (const [key, { until }] of tries) if (until <= now()) tries.delete(key);
    // Still full: forget the oldest, so a flood of keys can't use up memory
    for (const key of tries.keys()) {
      if (tries.size < MAX_KEYS) break;
      tries.delete(key);
    }
  }

  return {
    /** Count a try, or throw if there have been too many. */
    hit(key: string) {
      let entry = tries.get(key);
      if (!entry || entry.until <= now()) {
        if (tries.size >= MAX_KEYS) makeRoom();
        entry = { count: 0, until: now() + windowMs };
        tries.set(key, entry);
      }
      if (entry.count >= max) {
        const minutes = Math.ceil((entry.until - now()) / 60_000);
        throw new HttpError(
          429,
          `Too many tries. Wait ${minutes} minute${minutes === 1 ? "" : "s"} and try again`
        );
      }
      entry.count++;
    },
    reset(key: string) {
      tries.delete(key);
    },
  };
}

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
