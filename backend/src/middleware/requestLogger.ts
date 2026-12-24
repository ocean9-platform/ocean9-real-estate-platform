import crypto from "node:crypto";
import type { NextFunction, Request, Response } from "express";

/** Middleware 1: gives every request an id (returned as X-Request-Id) and logs it when finished. */
export function requestLogger(req: Request, res: Response, next: NextFunction): void {
  const requestId = (req.headers["x-request-id"] as string) || crypto.randomUUID();
  req.requestId = requestId;
  res.setHeader("X-Request-Id", requestId);
  const started = Date.now();
  res.on("finish", () => {
    if (req.path.startsWith("/api")) {
      const who = req.user ? `${req.user.role}#${req.user.id}` : "anon";
      console.log(`${requestId.slice(0, 8)} ${req.method} ${req.originalUrl} ${res.statusCode} ${Date.now() - started}ms ${who}`);
    }
  });
  next();
}
