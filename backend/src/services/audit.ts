import type { Request } from "express";
import { run } from "../db/connection.js";

interface AuditInput {
  req?: Request;
  userId?: number | null;
  role?: string | null;
  action: string;
  entity?: string;
  entityId?: number | null;
  before?: unknown;
  after?: unknown;
}

/** Appends one row to the append-only audit_log table (WF-8, MG-9). */
export async function audit(a: AuditInput): Promise<void> {
  const user = a.req?.user;
  await run(
    `INSERT INTO audit_log (user_id, user_role, action, entity, entity_id, before_json, after_json, ip)
     VALUES (?,?,?,?,?,?,?,?)`,
    a.userId ?? user?.id ?? null,
    a.role ?? user?.role ?? null,
    a.action,
    a.entity ?? null,
    a.entityId ?? null,
    a.before === undefined ? null : JSON.stringify(a.before),
    a.after === undefined ? null : JSON.stringify(a.after),
    a.req?.ip ?? null,
  );
}
