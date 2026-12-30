import express, { Router } from "express";
import type { Db } from "./db";
import type { SendEmail } from "./email";
import { handler, HttpError } from "./errors";
import { HOUR, limiter, MINUTE } from "./limits";
import { checkPassword, hashPassword } from "./passwords";
import { hashToken, newToken, type Sessions, type User } from "./sessions";

const MIN_PASSWORD = 12;
const MAX_PASSWORD = 200;

export function accountRoutes(
  db: Db,
  sessions: Sessions,
  sendEmail: SendEmail | null,
  appUrl: string
): Router {
  const router = Router();
  router.use(express.json({ limit: "10kb" }));

  // Behind the current proxies every visitor has the same address, so limits by
  // address cover the whole site. They're loose; the ones by account are strict.
  const signups = limiter(60, HOUR);
  const logins = limiter(600, 15 * MINUTE);
  const guesses = limiter(10, 15 * MINUTE);
  const resetEmails = limiter(30, HOUR); // for the whole site
  const resetsPerAccount = limiter(3, HOUR);

  /**
   * Check a password, allowing few wrong guesses. Returns the user's id. `guesser` is
   * who the guesses count against: strangers share one count per account, separate
   * from its owner's, so they can't use it up to lock the owner out.
   */
  async function verify(
    guesser: string,
    email: string,
    password: string,
    wrong: HttpError
  ): Promise<string> {
    guesses.hit(guesser);
    const { rows } = await db.query(`SELECT id, password_hash FROM users WHERE email = $1`, [
      email,
    ]);
    if (!(await checkPassword(password, rows[0]?.password_hash))) throw wrong;
    guesses.reset(guesser);
    return rows[0].id;
  }

  const confirm = (user: User, password: unknown) =>
    verify(
      `user ${user.id}`,
      user.email,
      text(password),
      new HttpError(403, "That isn't your current password")
    );

  router.post(
    "/signup",
    handler(async (req, res) => {
      const email = parseEmail(req.body?.email);
      const displayName = parseName(req.body?.displayName);
      const password = parseNewPassword(req.body?.password, email);
      signups.hit(req.ip ?? "");
      const { rows } = await db.query(
        `INSERT INTO users (email, display_name, password_hash) VALUES ($1, $2, $3)
         ON CONFLICT (email) DO NOTHING RETURNING id`,
        [email, displayName, await hashPassword(password)]
      );
      if (!rows[0]) throw emailTaken();
      await sessions.start(req, res, rows[0].id);
      res.status(201).json({});
    })
  );

  router.post(
    "/login",
    handler(async (req, res) => {
      const wrong = new HttpError(401, "Wrong email or password");
      const email = text(req.body?.email).trim().toLowerCase().slice(0, 254);
      const device = await sessions.knownDevice(req, email);
      if (!device) logins.hit(req.ip ?? "");
      const guesser = device ? `device ${device}` : `email ${email}`;
      const id = await verify(guesser, email, text(req.body?.password), wrong);
      await sessions.start(req, res, id);
      res.json({});
    })
  );

  router.post(
    "/logout",
    handler(async (req, res) => {
      await sessions.end(req, res);
      res.json({});
    })
  );

  router.post(
    "/password-reset",
    handler(async (req, res) => {
      if (!sendEmail) throw new HttpError(503, "Password reset emails aren't set up yet");
      const email = parseEmail(req.body?.email);
      resetsPerAccount.hit(email);
      // Answer first: neither the reply nor its timing says whether the account exists
      res.json({});
      try {
        const { rows } = await db.query(`SELECT id FROM users WHERE email = $1`, [email]);
        if (!rows[0]) return;
        // Only emails really sent count, so made-up addresses can't use up the limit.
        // Going over is only logged: telling the visitor would show the account exists.
        resetEmails.hit("all");
        const token = newToken();
        await db.query(
          `INSERT INTO password_resets (token_hash, user_id, expires_at)
           VALUES ($1, $2, now() + interval '1 hour')`,
          [hashToken(token), rows[0].id]
        );
        // After "#", so the token stays out of server logs
        await sendEmail(
          email,
          "Reset your Terrafactorem password",
          `Choose a new password here within the next hour:\n\n${appUrl}/#reset=${token}\n\n` +
            `If you didn't ask for this, ignore this email. Your password hasn't changed.`
        );
      } catch (error) {
        console.error("Password reset email failed:", error);
      }
    })
  );

  router.post(
    "/password-reset/confirm",
    handler(async (req, res) => {
      const expired = new HttpError(400, "This reset link has expired. Ask for a new one");
      const hash = hashToken(text(req.body?.token));
      const find = `SELECT u.id, u.email FROM password_resets r JOIN users u ON u.id = r.user_id
                    WHERE r.token_hash = $1 AND r.expires_at > now()`;
      const user = (await db.query(find, [hash])).rows[0];
      if (!user) throw expired;
      const password = parseNewPassword(req.body?.password, user.email);
      // Links can't be guessed, so only the slow hashing needs a limit, for each link
      guesses.hit(`reset ${hash}`);
      const passwordHash = await hashPassword(password);
      await db.transaction(async (tx) => {
        const used = await tx.query(
          `DELETE FROM password_resets WHERE token_hash = $1 RETURNING user_id`,
          [hash]
        );
        if (!used.rows[0]) throw expired;
        await tx.query(`UPDATE users SET password_hash = $2 WHERE id = $1`, [
          user.id,
          passwordHash,
        ]);
        await tx.query(`DELETE FROM password_resets WHERE user_id = $1`, [user.id]);
        await tx.query(`DELETE FROM sessions WHERE user_id = $1`, [user.id]);
      });
      guesses.reset(`email ${user.email}`);
      await sessions.start(req, res, user.id);
      res.json({});
    })
  );

  router.patch(
    "/profile",
    sessions.required,
    handler(async (req, res) => {
      await db.query(`UPDATE users SET display_name = $2 WHERE id = $1`, [
        res.locals.user.id,
        parseName(req.body?.displayName),
      ]);
      res.json({});
    })
  );

  router.post(
    "/profile/email",
    sessions.required,
    handler(async (req, res) => {
      const user: User = res.locals.user;
      const email = parseEmail(req.body?.email);
      await confirm(user, req.body?.password);
      const { rows } = await db.query(
        `UPDATE users SET email = $2 WHERE id = $1
         AND NOT EXISTS (SELECT 1 FROM users WHERE email = $2 AND id <> $1) RETURNING id`,
        [user.id, email]
      );
      if (!rows[0]) throw emailTaken();
      // Links already sent to the old address must stop working
      await db.query(`DELETE FROM password_resets WHERE user_id = $1`, [user.id]);
      res.json({});
    })
  );

  router.post(
    "/profile/password",
    sessions.required,
    handler(async (req, res) => {
      const user: User = res.locals.user;
      const password = parseNewPassword(req.body?.newPassword, user.email);
      await confirm(user, req.body?.password);
      await db.query(`UPDATE users SET password_hash = $2 WHERE id = $1`, [
        user.id,
        await hashPassword(password),
      ]);
      await db.query(`DELETE FROM password_resets WHERE user_id = $1`, [user.id]);
      await sessions.endOthers(req, user.id);
      res.json({});
    })
  );

  router.post(
    "/logout-others",
    sessions.required,
    handler(async (req, res) => {
      await sessions.endOthers(req, res.locals.user.id);
      res.json({});
    })
  );

  router.post(
    "/profile/delete",
    sessions.required,
    handler(async (req, res) => {
      await confirm(res.locals.user, req.body?.password);
      await sessions.end(req, res);
      // Its sessions and worlds go with it
      await db.query(`DELETE FROM users WHERE id = $1`, [res.locals.user.id]);
      res.json({});
    })
  );

  return router;
}

function emailTaken() {
  return new HttpError(409, "An account already uses that email");
}

/** Any text, cut short enough that hashing it can't be used to slow the server. */
function text(value: unknown): string {
  return typeof value === "string" ? value.slice(0, 1000) : "";
}

function parseEmail(value: unknown): string {
  const email = text(value).trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@\p{Cc}]+@[^\s@\p{Cc}]+\.[^\s@\p{Cc}]+$/u.test(email)) {
    throw new HttpError(400, "Enter a full email address, like name@example.com");
  }
  return email;
}

function parseName(value: unknown): string {
  const name = text(value).replace(/\p{C}/gu, "").trim();
  if (!name || name.length > 60) {
    throw new HttpError(400, "Enter a name of 1 to 60 characters");
  }
  return name;
}

/** Length matters far more than symbols, so that's the main rule. */
function parseNewPassword(value: unknown, email: string): string {
  const password = text(value);
  if (password.length < MIN_PASSWORD || password.length > MAX_PASSWORD) {
    throw new HttpError(
      400,
      `Use a password of ${MIN_PASSWORD} to ${MAX_PASSWORD} characters. A few random words work well`
    );
  }
  if (password.toLowerCase() === email || new Set(password).size < 5) {
    throw new HttpError(400, "That password is too easy to guess");
  }
  return password;
}
