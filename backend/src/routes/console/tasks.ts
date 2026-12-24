import { Router } from "express";
import { z } from "zod";
import { all, get, run } from "../../db/connection.js";
import { requireRole, cityScope } from "../../middleware/roles.js";
import { validate } from "../../middleware/validate.js";
import { HttpError, wrap } from "../../middleware/errorHandler.js";
import { audit } from "../../services/audit.js";
import { completeTask, escalateOverdueTasks } from "../../services/workflow.js";

export const tasksRouter = Router();
const internal = requireRole("crm", "agent", "legal", "media", "admin", "management");

const SELECT = `
  SELECT t.id, t.step_key AS stepKey, t.title, t.status, t.deadline, t.escalated, t.findings, t.assignee_role AS assigneeRole,
         t.assignee_id AS assigneeId, u.name AS assigneeName, p.id AS propertyId, p.title AS propertyTitle, c.name AS city, l.name AS locality
    FROM tasks t JOIN properties p ON p.id = t.property_id JOIN cities c ON c.id = t.city_id
    LEFT JOIN localities l ON l.id = p.locality_id LEFT JOIN users u ON u.id = t.assignee_id`;

/** "My tasks": mobile-first list for agents, legal and media (WF-3). Management sees everything. */
tasksRouter.get("/", internal, async (req, res) => {
  await escalateOverdueTasks();
  const u = req.user!;
  const where: string[] = ["t.status IN ('in_progress','not_started')"];
  const params: unknown[] = [];
  if (req.query.all === "1" && ["admin", "management", "crm"].includes(u.role)) {
    const sc = cityScope(req, "t.city_id");
    where.push(sc.sql);
    params.push(...sc.params);
  } else if (["admin", "management"].includes(u.role)) {
    // management default: stuck / escalated tasks
    where.push("t.escalated = 1");
  } else {
    where.push("(t.assignee_id = ? OR (t.assignee_id IS NULL AND t.assignee_role = ?))");
    params.push(u.id, u.role);
  }
  if (typeof req.query.role === "string" && req.query.role) {
    where.push("t.assignee_role = ?");
    params.push(req.query.role);
  }
  res.json(await all(`${SELECT} WHERE ${where.join(" AND ")} ORDER BY t.escalated DESC, t.deadline ASC LIMIT 200`, ...params));
});

/** WF-4: agent records findings and marks the task done, which opens the next step. */
tasksRouter.post(
  "/:id/complete",
  internal,
  validate(z.object({ findings: z.string().trim().min(3).max(2000) })),
  wrap(async (req, res) => {
    const id = Number(req.params.id);
    const t = await get<any>("SELECT * FROM tasks WHERE id = ?", id);
    if (!t) throw new HttpError(404, "Task not found");
    const u = req.user!;
    const mine = t.assignee_id === u.id || t.assignee_role === u.role;
    if (!mine && !["admin", "management"].includes(u.role)) throw new HttpError(403, "This task is assigned to someone else");
    if (t.status === "done") throw new HttpError(409, "Task is already done");
    if (t.status === "not_started") throw new HttpError(409, "This step has not opened yet");
    if (t.step_key === "legal_check" && !await get("SELECT 1 FROM legal_opinions WHERE property_id = ?", t.property_id)) {
      throw new HttpError(409, "Write the legal opinion before completing the legal check");
    }
    if (t.step_key === "media_capture" && !await get("SELECT 1 FROM media WHERE property_id = ?", t.property_id)) {
      throw new HttpError(409, "Upload at least one photo before completing media capture");
    }
    if (t.step_key === "management_approval") throw new HttpError(409, "Use Approve on the property to complete this step");
    await completeTask(id, req.body.findings);
    await audit({ req, action: "task.complete", entity: "property", entityId: t.property_id, after: { task: t.step_key } });
    res.json({ ok: true });
  }),
);

/** MG-3: management or CRM reassigns a task. */
tasksRouter.post(
  "/:id/reassign",
  requireRole("admin", "management", "crm"),
  validate(z.object({ assigneeId: z.number().int(), deadline: z.string().optional() })),
  wrap(async (req, res) => {
    const id = Number(req.params.id);
    const assignee = await get<any>("SELECT id, role FROM users WHERE id = ? AND active = 1", req.body.assigneeId);
    if (!assignee) throw new HttpError(404, "Person not found");
    await run("UPDATE tasks SET assignee_id = ?, deadline = COALESCE(?, deadline), escalated = 0 WHERE id = ?", assignee.id, req.body.deadline ?? null, id);
    await audit({ req, action: "task.reassign", entity: "task", entityId: id, after: req.body });
    res.json({ ok: true });
  }),
);

/** Management can reopen or skip an optional step (WF-2, WF-7). */
tasksRouter.post(
  "/:id/skip",
  requireRole("admin", "management"),
  wrap(async (req, res) => {
    const id = Number(req.params.id);
    const t = await get<any>("SELECT optional FROM tasks WHERE id = ?", id);
    if (!t) throw new HttpError(404, "Task not found");
    if (!t.optional) throw new HttpError(409, "Only optional steps can be skipped");
    await run("UPDATE tasks SET status='skipped' WHERE id = ?", id);
    await audit({ req, action: "task.skip", entity: "task", entityId: id });
    res.json({ ok: true });
  }),
);
