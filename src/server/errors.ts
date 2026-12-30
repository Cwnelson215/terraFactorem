import type { NextFunction, Request, RequestHandler, Response } from "express";

/** A failure whose message is fit to show the user. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message);
  }
}

/** Express 4 doesn't catch errors from async handlers by itself. */
export function handler(
  action: (req: Request, res: Response) => Promise<unknown>
): RequestHandler {
  return (req, res, next) => {
    action(req, res).catch(next);
  };
}

export function sendError(error: any, _req: Request, res: Response, next: NextFunction) {
  if (res.headersSent) return next(error);
  if (error instanceof HttpError) {
    res.status(error.status).json({ error: error.message });
  } else if (error?.type === "entity.too.large") {
    res.status(413).json({ error: "That's too large to save" });
  } else if (error?.status >= 400 && error?.status < 500) {
    res.status(error.status).json({ error: "The server couldn't read that request" });
  } else {
    // Never send details: they can reveal how the server works
    console.error(error);
    res.status(500).json({ error: "Something went wrong on the server. Try again soon" });
  }
}
