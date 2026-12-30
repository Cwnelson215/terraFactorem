import express, { Router } from "express";
import { parseWorld, WorldFormatError } from "../client/src/world/parseWorld";
import type { Db } from "./db";
import { handler, HttpError } from "./errors";
import { limiter, MINUTE } from "./limits";
import type { Sessions } from "./sessions";

const MAX_WORLDS = 100;
const MAX_ACCOUNT_BYTES = 50 * 1024 * 1024;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Every query here is limited to the signed-in user's own worlds. */
export function worldRoutes(db: Db, sessions: Sessions): Router {
  const router = Router();
  const saves = limiter(60, MINUTE);
  router.use(sessions.required);

  router.param("id", (_req, _res, next, id) =>
    next(UUID.test(id) ? undefined : new HttpError(404, "That world doesn't exist"))
  );

  router.get(
    "/",
    handler(async (_req, res) => {
      const { rows } = await db.query(
        `SELECT id, name, updated_at AS "updatedAt" FROM worlds WHERE user_id = $1`,
        [res.locals.user.id]
      );
      res.json(rows);
    })
  );

  router.get(
    "/:id",
    handler(async (req, res) => {
      const { rows } = await db.query(
        `SELECT data FROM worlds WHERE user_id = $1 AND id = $2`,
        [res.locals.user.id, req.params.id]
      );
      if (!rows[0]) throw new HttpError(404, "That world is no longer in your account");
      res.type("json").send(rows[0].data);
    })
  );

  // `replaces` lists the versions this save builds on, so a save from another
  // device is never silently overwritten. There can be several, because a browser
  // that never got an answer can't know whether its last save was stored.
  router.put(
    "/:id",
    (_req, res, next) => {
      saves.hit(res.locals.user.id); // before reading a large body
      next();
    },
    express.json({ limit: "5mb" }),
    handler(async (req, res) => {
      const userId = res.locals.user.id;
      const world = readWorld(req.body?.world);
      if (world.id.toLowerCase() !== req.params.id.toLowerCase()) {
        throw new HttpError(400, "That world doesn't match its address");
      }
      const data = JSON.stringify(world);
      const replaces: unknown[] = Array.isArray(req.body.replaces) ? req.body.replaces : [];
      const name = world.name.replace(/\p{C}/gu, "").slice(0, 200);

      await db.transaction(async (tx) => {
        // One save at a time per account, so the limits below can't be raced past
        await tx.query(`SELECT 1 FROM users WHERE id = $1 FOR UPDATE`, [userId]);
        const { rows } = await tx.query(
          `SELECT updated_at FROM worlds WHERE user_id = $1 AND id = $2`,
          [userId, world.id]
        );
        if (rows[0] && !replaces.some((version) => isoDate(version) === rows[0].updated_at)) {
          throw new HttpError(
            409,
            "This world was changed somewhere else since you opened it. Export your copy to keep it, then open the newer one"
          );
        }
        const others = await tx.query(
          `SELECT count(*)::int AS count, coalesce(sum(octet_length(data)), 0)::int AS bytes
           FROM worlds WHERE user_id = $1 AND id <> $2`,
          [userId, world.id]
        );
        const { count, bytes } = others.rows[0];
        if (count >= MAX_WORLDS || bytes + Buffer.byteLength(data) > MAX_ACCOUNT_BYTES) {
          throw new HttpError(413, "Your account is full. Delete a world to make room");
        }
        await tx.query(
          `INSERT INTO worlds (user_id, id, name, updated_at, data) VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (user_id, id) DO UPDATE
           SET name = excluded.name, updated_at = excluded.updated_at, data = excluded.data`,
          [userId, world.id, name, world.updatedAt, data]
        );
      });
      res.json({});
    })
  );

  router.delete(
    "/:id",
    handler(async (req, res) => {
      await db.query(`DELETE FROM worlds WHERE user_id = $1 AND id = $2`, [
        res.locals.user.id,
        req.params.id,
      ]);
      res.json({});
    })
  );

  return router;
}

/** One spelling per moment, so versions compare as text. */
function isoDate(value: unknown): string | null {
  const date = new Date(typeof value === "string" ? value : NaN);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** The same check the browser uses for imported files. */
function readWorld(data: unknown) {
  try {
    const world = parseWorld(data);
    return { ...world, updatedAt: isoDate(world.updatedAt)! };
  } catch (error) {
    if (error instanceof WorldFormatError) throw new HttpError(400, error.message);
    throw error;
  }
}
