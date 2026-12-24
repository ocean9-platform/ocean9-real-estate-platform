import jwt from "jsonwebtoken";
import type { NextFunction, Request, Response } from "express";
import type { Role } from "../config/constants.js";
import { env } from "../config/env.js";
import { get } from "../db/connection.js";

export interface TokenPayload {
  sub: number;
  role: Role;
}

export function signToken(userId: number, role: Role): string {
  return jwt.sign({ sub: userId, role } satisfies TokenPayload, env.jwtSecret, {
    expiresIn: env.jwtExpiresIn as jwt.SignOptions["expiresIn"],
  });
}

function readToken(req: Request): string | null {
  const h = req.headers.authorization;
  // Header only. Tokens in URLs end up in server logs and browser history.
  if (h?.startsWith("Bearer ")) return h.slice(7);
  return null;
}

async function load(req: Request): Promise<boolean> {
  const token = readToken(req);
  if (!token) return false;
  try {
    const p = jwt.verify(token, env.jwtSecret) as unknown as TokenPayload;
    // Always re-read the user: role changes and deactivation apply immediately
    const u = await get<any>("SELECT id, name, role, city_id, tier, active FROM users WHERE id = ?", p.sub);
    if (!u || !u.active) return false;
    req.user = { id: u.id, role: u.role, name: u.name, cityId: u.city_id, tier: u.tier };
    return true;
  } catch {
    return false;
  }
}

/** Middleware 3a: optional login. Sets req.user when a valid token is present. */
export async function optionalAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  await load(req);
  next();
}

/** Middleware 3b: login required. */
export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  if (!(await load(req))) {
    res.status(401).json({ error: "Please sign in" });
    return;
  }
  next();
}
