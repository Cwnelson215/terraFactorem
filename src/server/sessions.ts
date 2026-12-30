import { createHash, randomBytes } from "crypto";
import type { Request, RequestHandler, Response } from "express";
import type { Db } from "./db";
import { HttpError } from "./errors";

export interface User {
  id: string;
  email: string;
  displayName: string;
  createdAt: string;
}

const DAY = 24 * 60 * 60 * 1000;
const LIFETIME = 30 * DAY;

export function newToken(): string {
  return randomBytes(32).toString("base64url");
}

/** Tokens are random, so a fast hash is enough to make a stolen database useless. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function sessions(db: Db, secure: boolean) {
  // "__Host-" stops other cwnel.com sites from setting this cookie
  const cookie = secure ? "__Host-session" : "session";
  const options = { httpOnly: true, secure, sameSite: "lax", path: "/" } as const;

  function tokenHash(req: Request): string | null {
    for (const part of (req.headers.cookie ?? "").split(";")) {
      const [name, value] = part.trim().split("=");
      if (name === cookie && value) return hashToken(value);
    }
    return null;
  }

  async function find(req: Request, res: Response): Promise<User | null> {
    const hash = tokenHash(req);
    if (!hash) return null;
    const { rows } = await db.query(
      `SELECT u.id, u.email, u.display_name, u.created_at, s.expires_at
       FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = $1 AND s.expires_at > now()`,
      [hash]
    );
    if (!rows[0]) {
      res.clearCookie(cookie, options);
      return null;
    }
    return {
      id: rows[0].id,
      email: rows[0].email,
      displayName: rows[0].display_name,
      createdAt: rows[0].created_at.toISOString(),
    };
  }

  return {
    find,

    /** Always makes a new token, so one planted before signing in is worthless. */
    async start(req: Request, res: Response, userId: string) {
      const token = newToken();
      await db.query(`DELETE FROM sessions WHERE token_hash = $1 OR expires_at <= now()`, [
        tokenHash(req),
      ]);
      await db.query(
        `INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)`,
        [hashToken(token), userId, new Date(Date.now() + LIFETIME)]
      );
      res.cookie(cookie, token, { ...options, maxAge: LIFETIME });
    },

    async end(req: Request, res: Response) {
      await db.query(`DELETE FROM sessions WHERE token_hash = $1`, [tokenHash(req)]);
      res.clearCookie(cookie, options);
    },

    /** Sign out everywhere except here. */
    async endOthers(req: Request, userId: string) {
      await db.query(`DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $2`, [
        userId,
        tokenHash(req),
      ]);
    },

    /** Lets only signed-in users through, and gives the handlers their account. */
    required: guard(async (req, res) => {
      const user = await find(req, res);
      if (!user) throw new HttpError(401, "You're signed out. Sign in and try again");
      res.locals.user = user;
    }),
  };
}

function guard(check: (req: Request, res: Response) => Promise<void>): RequestHandler {
  return (req, res, next) => {
    check(req, res).then(() => next(), next);
  };
}

export type Sessions = ReturnType<typeof sessions>;
