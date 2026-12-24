import { all, get, run, tx } from "../db/connection.js";

/**
 * Workflow / task engine (WF-1 .. WF-7).
 *
 * Steps come from the `workflow_steps` table (seeded, fixed in Phase 1).
 * Steps that share the same `position` run in parallel; the next position
 * opens only when every non-optional task at the current position is done.
 */

interface TaskRow {
  id: number;
  property_id: number;
  city_id: number;
  step_key: string;
  position: number;
  assignee_role: string;
  assignee_id: number | null;
  deadline_days?: number;
  status: string;
  optional: number;
}

async function pickAssignee(role: string, cityId: number): Promise<number | null> {
  // Least-loaded active user of the role in the city (or a global user)
  const row = await get<{ id: number }>(
    `SELECT u.id FROM users u
      WHERE u.role = ? AND u.active = 1 AND (u.city_id = ? OR u.city_id IS NULL)
      ORDER BY (SELECT COUNT(*) FROM tasks t WHERE t.assignee_id = u.id AND t.status IN ('not_started','in_progress')) ASC, u.id ASC
      LIMIT 1`,
    role,
    cityId,
  );
  return row?.id ?? null;
}

function addDays(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

async function startTask(taskId: number, deadlineDays: number): Promise<void> {
  const t = (await get<TaskRow>("SELECT * FROM tasks WHERE id = ?", taskId))!;
  const assignee = t.assignee_id ?? await pickAssignee(t.assignee_role, t.city_id);
  await run(
    "UPDATE tasks SET status = 'in_progress', assignee_id = ?, deadline = ? WHERE id = ? AND status = 'not_started'",
    assignee,
    addDays(deadlineDays),
    taskId,
  );
}

/** Creates the fixed task list for a new property and starts the first real step. */
export async function createWorkflowForProperty(propertyId: number): Promise<void> {
  await tx(async () => {
    const p = (await get<{ id: number; city_id: number; property_type: string }>(
      "SELECT id, city_id, property_type FROM properties WHERE id = ?",
      propertyId,
    ))!;
    const steps = await all<any>("SELECT * FROM workflow_steps WHERE property_type = ? ORDER BY position, id", p.property_type);
    for (const s of steps) {
      await run(
        `INSERT INTO tasks (property_id, city_id, step_key, title, position, parallel_group, assignee_role, optional)
         VALUES (?,?,?,?,?,?,?,?)`,
        p.id,
        p.city_id,
        s.step_key,
        s.title,
        s.position,
        s.parallel_group,
        s.assignee_role,
        s.optional,
      );
    }
    // Position 1 = "submission": already done by the person who submitted it
    await run("UPDATE tasks SET status = 'done', completed_at = now() WHERE property_id = ? AND position = 1", p.id);
    await openNextPosition(p.id);
  });
}

/** Opens the next position when everything before it is finished. */
export async function openNextPosition(propertyId: number): Promise<void> {
  const tasks = await all<TaskRow & { deadline_days: number }>(
    `SELECT t.*, COALESCE(ws.deadline_days, 3) AS deadline_days
       FROM tasks t
       JOIN properties p ON p.id = t.property_id
       LEFT JOIN workflow_steps ws ON ws.property_type = p.property_type AND ws.step_key = t.step_key
      WHERE t.property_id = ? ORDER BY t.position, t.id`,
    propertyId,
  );
  const positions = [...new Set(tasks.map((t) => t.position))];
  for (const pos of positions) {
    const group = tasks.filter((t) => t.position === pos);
    // optional steps never block the next position
    const finished = group.every((t) => t.optional === 1 || t.status === "done" || t.status === "skipped");
    if (finished) continue;
    // first unfinished position: make sure its tasks are running
    for (const t of group) {
      if (t.status === "not_started") await startTask(t.id, t.deadline_days);
    }
    await syncPropertyStatus(propertyId, pos, tasks);
    return;
  }
}

/** Property is "submitted" until front-office details are done, then "being_verified". */
async function syncPropertyStatus(propertyId: number, currentPosition: number, tasks: TaskRow[]): Promise<void> {
  const p = (await get<{ status: string }>("SELECT status FROM properties WHERE id = ?", propertyId))!;
  if (p.status !== "submitted" && p.status !== "being_verified") return;
  const frontOfficePos = tasks.find((t) => t.step_key === "front_office")?.position ?? 2;
  const next = currentPosition > frontOfficePos ? "being_verified" : "submitted";
  if (next !== p.status) {
    await run("UPDATE properties SET status = ?, updated_at = now() WHERE id = ?", next, propertyId);
  }
}

/** Marks a task done (WF-4/WF-5) and opens the following step when ready. */
export async function completeTask(taskId: number, findings?: string | null): Promise<void> {
  await tx(async () => {
    const t = (await get<TaskRow>("SELECT * FROM tasks WHERE id = ?", taskId))!;
    await run(
      `UPDATE tasks SET status = 'done', findings = COALESCE(?, findings), escalated = 0, completed_at = now() WHERE id = ?`,
      findings ?? null,
      taskId,
    );
    await openNextPosition(t.property_id);
  });
}

/** True when every verification task before management approval is finished. */
export async function readyForApproval(propertyId: number): Promise<boolean> {
  const open = (await get<{ n: number }>(
    `SELECT COUNT(*) AS n FROM tasks
      WHERE property_id = ? AND step_key <> 'management_approval' AND optional = 0 AND status NOT IN ('done','skipped')`,
    propertyId,
  ))!;
  return open.n === 0;
}

/** WF-6: flags overdue tasks as escalated. Returns the number newly flagged. */
export async function escalateOverdueTasks(): Promise<number> {
  const r = await run(
    `UPDATE tasks SET escalated = 1
      WHERE status = 'in_progress' AND escalated = 0 AND deadline IS NOT NULL AND deadline < CURRENT_DATE`,
  );
  return r.changes;
}
