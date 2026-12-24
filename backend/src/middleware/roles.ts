import type { NextFunction, Request, Response } from "express";
import { GLOBAL_ROLES, type Role } from "../config/constants.js";

/**
 * Middleware 4: role-based access (AC-3). Use after requireAuth:
 *   router.get("/x", requireAuth, requireRole("admin", "management"), handler)
 */
export function requireRole(...roles: Role[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: "Please sign in" });
      return;
    }
    if (!roles.includes(req.user.role)) {
      res.status(403).json({ error: "You do not have access to this" });
      return;
    }
    next();
  };
}

/**
 * Middleware 5 helper: city scoping. Staff with a city only see that city;
 * admin / management (or staff without a city) see all cities.
 * Returns an SQL fragment + params to append to a WHERE clause.
 */
export function cityScope(req: Request, column = "city_id"): { sql: string; params: unknown[] } {
  const u = req.user;
  if (!u || GLOBAL_ROLES.includes(u.role) || u.cityId == null) return { sql: "1=1", params: [] };
  return { sql: `${column} = ?`, params: [u.cityId] };
}
