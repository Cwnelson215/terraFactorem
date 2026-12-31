import type { RequestHandler } from "express";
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

/**
 * Allows only so many requests at once, for one account and for the whole site, because
 * each holds a world in memory. One that takes too long is cut off, so a visitor who
 * stops sending or reading can't keep a place.
 */
export function transferLimit(perUser: number, total: number, maxMs: number): RequestHandler {
  const running = new Map<string, number>();
  let all = 0;

  return (req, res, next) => {
    // Dropped during the sign-in check: "close" has already fired, so a place taken now
    // would never be given back
    if (res.closed || req.socket.destroyed) return;

    const user: string = res.locals.user.id;
    const mine = running.get(user) ?? 0;
    if (mine >= perUser) {
      throw new HttpError(429, "Your last save or download is still running. Try again soon");
    }
    if (all >= total) throw new HttpError(503, "The server is busy. Try again in a minute");
    running.set(user, mine + 1);
    all++;

    const timer = setTimeout(() => req.socket.destroy(), maxMs);
    res.once("close", () => {
      clearTimeout(timer);
      all--;
      const left = running.get(user)! - 1;
      if (left > 0) running.set(user, left);
      else running.delete(user);
    });
    next();
  };
}

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
