import { Router } from "express";
import { all, get } from "../../db/connection.js";
import { requireRole, cityScope } from "../../middleware/roles.js";
import { escalateOverdueTasks } from "../../services/workflow.js";

export const dashboardRouter = Router();

/** MG-1, MG-6, MG-7, RP-1..RP-4: one call that feeds the management dashboard. */
dashboardRouter.get("/", requireRole("management", "admin", "crm"), async (req, res) => {
  await escalateOverdueTasks();
  const lead = cityScope(req, "city_id");
  const prop = cityScope(req, "p.city_id");
  const task = cityScope(req, "t.city_id");
  const deal = cityScope(req, "city_id");

  const leadPipeline = await all(`SELECT status, COUNT(*) AS n FROM leads WHERE ${lead.sql} GROUP BY status`, ...lead.params);
  const leadSources = await all(`SELECT source, COUNT(*) AS n, SUM(CASE WHEN status='converted' THEN 1 ELSE 0 END) AS converted FROM leads WHERE ${lead.sql} GROUP BY source ORDER BY n DESC`, ...lead.params);
  const listingPipeline = await all(`SELECT p.status, COUNT(*) AS n FROM properties p WHERE ${prop.sql} GROUP BY p.status`, ...prop.params);
  const dealStages = await all(`SELECT stage, COUNT(*) AS n FROM deals WHERE ${deal.sql} GROUP BY stage`, ...deal.params);

  const stuck = await all(
    `SELECT t.id, t.title, t.deadline, t.assignee_role AS assigneeRole, u.name AS assigneeName, p.id AS propertyId, p.title AS propertyTitle
       FROM tasks t JOIN properties p ON p.id = t.property_id LEFT JOIN users u ON u.id = t.assignee_id
      WHERE ${task.sql} AND t.escalated = 1 AND t.status = 'in_progress' ORDER BY t.deadline LIMIT 20`,
    ...task.params,
  );
  const approvalQueue = await all(
    `SELECT p.id, p.title, p.price, c.name AS city FROM properties p JOIN cities c ON c.id = p.city_id
      WHERE ${prop.sql} AND p.status IN ('submitted','being_verified') AND EXISTS (SELECT 1 FROM tasks t WHERE t.property_id = p.id AND t.step_key = 'management_approval' AND t.status = 'in_progress')
      ORDER BY p.id DESC LIMIT 20`,
    ...prop.params,
  );
  const team = await all(
    `SELECT u.id, u.name, u.role,
            SUM(CASE WHEN t.status IN ('not_started','in_progress') THEN 1 ELSE 0 END) AS open,
            SUM(CASE WHEN t.status = 'done' THEN 1 ELSE 0 END) AS done,
            ROUND(AVG(CASE WHEN t.status = 'done' THEN EXTRACT(EPOCH FROM (t.completed_at - t.created_at)) / 86400.0 END), 1) AS avgDays
       FROM users u LEFT JOIN tasks t ON t.assignee_id = u.id
      WHERE u.role IN ('crm','agent','legal','media') AND u.active = 1 GROUP BY u.id ORDER BY done DESC`,
  );
  const crmLoad = await all(
    `SELECT u.id, u.name, COUNT(l.id) AS openLeads FROM users u LEFT JOIN leads l ON l.assigned_to = u.id AND l.status IN ('new','contacted','qualified')
      WHERE u.role = 'crm' AND u.active = 1 GROUP BY u.id`,
  );
  const followUpsDue = (await get<{ n: number }>(
    `SELECT COUNT(*) AS n FROM leads WHERE ${lead.sql} AND status IN ('new','contacted','qualified') AND next_follow_up IS NOT NULL AND next_follow_up <= CURRENT_DATE`,
    ...lead.params,
  ))!.n;
  const totals = {
    liveListings: (await get<{ n: number }>(`SELECT COUNT(*) AS n FROM properties p WHERE ${prop.sql} AND p.status = 'live'`, ...prop.params))!.n,
    openLeads: (await get<{ n: number }>(`SELECT COUNT(*) AS n FROM leads WHERE ${lead.sql} AND status IN ('new','contacted','qualified')`, ...lead.params))!.n,
    activeDeals: (await get<{ n: number }>(`SELECT COUNT(*) AS n FROM deals WHERE ${deal.sql} AND stage NOT IN ('done','cancelled')`, ...deal.params))!.n,
    tokenHeld: (await get<{ n: number }>(`SELECT COALESCE(SUM(amount),0) AS n FROM token_payments WHERE status = 'received'`))!.n,
    followUpsDue,
  };
  const recentActivity = await all(
    `SELECT a.id, a.action, a.entity, a.entity_id AS entityId, a.created_at AS createdAt, u.name AS user, a.user_role AS role
       FROM audit_log a LEFT JOIN users u ON u.id = a.user_id ORDER BY a.id DESC LIMIT 12`,
  );
  res.json({ totals, leadPipeline, leadSources, listingPipeline, dealStages, stuck, approvalQueue, team, crmLoad, recentActivity });
});
