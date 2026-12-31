import express, { type RequestHandler } from "express";
import helmet from "helmet";
import path from "path";
import { accountRoutes } from "./accounts";
import type { Db } from "./db";
import type { SendEmail } from "./email";
import { handler, HttpError, sendError } from "./errors";
import { sessions } from "./sessions";
import { worldRoutes } from "./worlds";

export interface AppOptions {
  /** Null turns accounts off; everything else still works. */
  db: Db | null;
  sendEmail: SendEmail | null;
  /** Where the site is, for links in emails. Never taken from a request, which can lie. */
  appUrl: string;
  /** Whether the site is served over HTTPS. */
  secure: boolean;
  clientDist: string;
  /** Room for everyone's saved worlds together. */
  maxSiteBytes?: number;
}

export function createApp(options: AppOptions) {
  const { db, sendEmail, appUrl, secure, clientDist, maxSiteBytes } = options;
  const app = express();
  // Traefik is the one proxy whose X-Forwarded-For we can believe
  app.set("trust proxy", 1);
  // Nothing here reads the query string, so skip the library that parses it
  app.set("query parser", false);

  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: ["'none'"],
          scriptSrc: ["'self'"],
          workerSrc: ["'self'"],
          connectSrc: ["'self'"],
          imgSrc: ["'self'", "data:", "blob:"],
          styleSrc: ["'self'", "https://fonts.googleapis.com"],
          fontSrc: ["https://fonts.gstatic.com"],
          baseUri: ["'none'"],
          formAction: ["'self'"],
          frameAncestors: ["'none'"],
        },
      },
      // Only for this site: the other cwnel.com apps decide for themselves
      strictTransportSecurity: secure && { maxAge: 31_536_000, includeSubDomains: false },
      xFrameOptions: { action: "deny" },
    })
  );
  app.use((_req, res, next) => {
    res.set("Permissions-Policy", "camera=(), geolocation=(), microphone=(), payment=()");
    next();
  });

  app.get("/health", (_req, res) => {
    res.status(200).send("ok");
  });

  const api = express.Router();
  api.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  api.use(sameOriginOnly);
  if (db) {
    const active = sessions(db, secure);
    api.get(
      "/session",
      handler(async (req, res) => {
        const user = await active.find(req, res);
        res.json({ accounts: true, passwordReset: sendEmail !== null, user });
      })
    );
    api.use("/worlds", worldRoutes(db, active, maxSiteBytes));
    api.use(accountRoutes(db, active, sendEmail, appUrl));
  } else {
    api.get("/session", (_req, res) => {
      res.json({ accounts: false, passwordReset: false, user: null });
    });
  }
  api.use(() => {
    throw new HttpError(404, "Not found");
  });
  app.use("/api", api);

  app.use(express.static(clientDist));

  // SPA fallback — serve index.html for all non-API routes
  app.get("*", (_req, res) => {
    res.sendFile(path.join(clientDist, "index.html"));
  });

  app.use(sendError);
  return app;
}

/**
 * Refuses changes sent by other sites. The session cookie's SameSite setting isn't
 * enough: every other cwnel.com app counts as the same site.
 */
const sameOriginOnly: RequestHandler = (req, _res, next) => {
  if (req.method === "GET" || req.method === "HEAD") return next();
  const site = req.get("Sec-Fetch-Site");
  const ok = site ? site === "same-origin" : originHost(req.get("Origin")) === req.get("Host");
  next(ok ? undefined : new HttpError(403, "That request came from another site"));
};

function originHost(origin: string | undefined): string | null {
  try {
    return new URL(origin ?? "").host;
  } catch {
    return null;
  }
}
