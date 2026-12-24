import type { NextFunction, Request, RequestHandler, Response } from "express";
import { env } from "../config/env.js";

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Wraps an async handler so thrown errors reach the error middleware. */
export const wrap =
  (fn: (req: Request, res: Response, next: NextFunction) => unknown): RequestHandler =>
  (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };

export function notFound(_req: Request, res: Response): void {
  res.status(404).json({ error: "Not found" });
}

/** Last middleware: turns every error into a clean JSON response. */
export function errorHandler(err: any, req: Request, res: Response, _next: NextFunction): void {
  let status = err instanceof HttpError ? err.status : (err?.status as number) || 500;
  let message = err?.message || "Something went wrong";

  // PostgreSQL: 23505 unique, 23503 foreign key, 23514 check, 23502 not null, P0001 raised by our triggers
  if (err?.code === "23505") {
    status = 409;
    message = "This record already exists";
  } else if (err?.code === "23503" || err?.code === "23514" || err?.code === "23502" || err?.code === "P0001") {
    status = 409;
    message = "This change is not allowed";
  }
  if (err?.code === "LIMIT_FILE_SIZE") {
    status = 413;
    message = "File is too large (maximum 15 MB)";
  }
  if (status >= 500) {
    console.error(`[${req.requestId}]`, err);
    if (env.isProd) message = "Something went wrong. Please try again.";
  }
  res.status(status).json({ error: message, requestId: req.requestId });
}
