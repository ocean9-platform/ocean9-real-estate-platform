import { Router } from "express";
import { z } from "zod";
import { insert, all, get, run, tx } from "../../db/connection.js";
import { requireRole, cityScope } from "../../middleware/roles.js";
import { validate } from "../../middleware/validate.js";
import { HttpError, wrap } from "../../middleware/errorHandler.js";
import { INTERACTION_CHANNELS, LEAD_SOURCES, LEAD_STATUSES } from "../../config/constants.js";
import { audit } from "../../services/audit.js";
import { env } from "../../config/env.js";

export const leadsRouter = Router();

const staff = requireRole("crm", "admin", "management");

leadsRouter.get("/", staff, async (req, res) => {
  const sc = cityScope(req, "l.city_id");
  const where = [sc.sql];
  const params: unknown[] = [...sc.params];
  for (const [k, col] of [["status", "l.status"], ["source", "l.source"], ["assignedTo", "l.assigned_to"], ["type", "l.lead_type"]] as const) {
    const v = req.query[k];
    if (typeof v === "string" && v) {
      where.push(`${col} = ?`);
      params.push(v);
    }
  }
  if (req.user!.role === "crm" && req.query.mine === "1") {
    where.push("l.assigned_to = ?");
    params.push(req.user!.id);
  }
  res.json(
    await all(
      `SELECT l.id, l.name, l.phone, l.email, l.lead_type AS type, l.source, l.budget, l.status, l.next_follow_up AS nextFollowUp,
              l.assigned_to AS assignedTo, u.name AS assignedName, c.name AS city, l.created_at AS createdAt
         FROM leads l LEFT JOIN users u ON u.id = l.assigned_to JOIN cities c ON c.id = l.city_id
        WHERE ${where.join(" AND ")} ORDER BY (l.status IN ('new')) DESC, l.next_follow_up ASC, l.id DESC LIMIT 300`,
      ...params,
    ),
  );
});

const leadSchema = z.object({
  name: z.string().trim().min(2).max(80),
  phone: z.string().regex(/^[6-9]\d{9}$/, "Enter a 10-digit mobile number").optional().or(z.literal("")),
  email: z.string().email().optional().or(z.literal("")),
  type: z.enum(["buyer", "seller"]),
  source: z.enum(LEAD_SOURCES).default("direct"),
  budget: z.number().int().nonnegative().optional(),
  location: z.string().trim().max(100).optional(),
  propertyType: z.string().optional(),
  urgency: z.string().max(40).optional(),
  notes: z.string().max(1000).optional(),
  assignedTo: z.number().int().optional(),
  nextFollowUp: z.string().optional(),
});

leadsRouter.post(
  "/",
  staff,
  validate(leadSchema),
  wrap(async (req, res) => {
    const b = req.body as z.infer<typeof leadSchema>;
    if (!b.phone && !b.email) throw new HttpError(400, "Add a phone number or email");
    // LD-2: block duplicate open leads
    const dup = await get<{ id: number; name: string }>(
      "SELECT id, name FROM leads WHERE status NOT IN ('converted','dropped') AND ((? <> '' AND phone = ?) OR (? <> '' AND email = ?))",
      b.phone ?? "", b.phone ?? "", b.email ?? "", b.email ?? "",
    );
    if (dup) throw new HttpError(409, `Duplicate: an open lead for ${dup.name} already exists (#${dup.id})`);
    const cityId = req.user!.cityId ?? (await get<{ id: number }>("SELECT id FROM cities WHERE name = ?", env.defaultCity))!.id;
    const id = Number(
      await insert(
        `INSERT INTO leads (city_id,name,phone,email,lead_type,source,budget,location,property_type,urgency,notes,assigned_to,next_follow_up)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        cityId, b.name, b.phone || null, b.email || null, b.type, b.source, b.budget ?? null, b.location ?? null, b.propertyType ?? null, b.urgency ?? null, b.notes ?? null,
        b.assignedTo ?? (req.user!.role === "crm" ? req.user!.id : null), b.nextFollowUp ?? null,
      ),
    );
    await audit({ req, action: "lead.create", entity: "lead", entityId: id });
    res.status(201).json({ id });
  }),
);

leadsRouter.get("/:id", staff, async (req, res) => {
  const id = Number(req.params.id);
  const lead = await get<any>(
    `SELECT l.*, u.name AS assigned_name, c.name AS city FROM leads l LEFT JOIN users u ON u.id = l.assigned_to JOIN cities c ON c.id = l.city_id WHERE l.id = ?`,
    id,
  );
  if (!lead) throw new HttpError(404, "Lead not found");
  const interactions = await all(
    `SELECT i.id, i.channel, i.notes, i.follow_up_date AS followUpDate, i.created_at AS createdAt, u.name AS by
       FROM interactions i LEFT JOIN users u ON u.id = i.created_by WHERE i.lead_id = ? ORDER BY i.id DESC`,
    id,
  );
  const requirements = await all(
    `SELECT id, property_type AS "propertyType", purpose, locality, budget_min AS "budgetMin", budget_max AS "budgetMax",
            area_min AS "areaMin", notes, created_at AS "createdAt"
       FROM requirements WHERE lead_id = ? ORDER BY id DESC`,
    id,
  );
  res.json({ lead, interactions, requirements });
});

leadsRouter.patch(
  "/:id",
  staff,
  validate(
    z.object({
      status: z.enum(LEAD_STATUSES).optional(),
      dropReason: z.string().max(200).optional(),
      assignedTo: z.number().int().nullable().optional(),
      nextFollowUp: z.string().nullable().optional(),
      notes: z.string().max(1000).optional(),
    }),
  ),
  wrap(async (req, res) => {
    const id = Number(req.params.id);
    const before = await get<any>("SELECT * FROM leads WHERE id = ?", id);
    if (!before) throw new HttpError(404, "Lead not found");
    const b = req.body;
    if (b.status === "dropped" && !b.dropReason && !before.drop_reason) throw new HttpError(400, "Give a reason when dropping a lead (LD-4)");
    await run(
      `UPDATE leads SET status = COALESCE(?, status), drop_reason = COALESCE(?, drop_reason),
         assigned_to = CASE WHEN ?::int = 1 THEN ?::int ELSE assigned_to END,
         next_follow_up = CASE WHEN ?::int = 1 THEN ?::date ELSE next_follow_up END,
         notes = COALESCE(?, notes), updated_at = now() WHERE id = ?`,
      b.status ?? null, b.dropReason ?? null,
      "assignedTo" in b ? 1 : 0, b.assignedTo ?? null,
      "nextFollowUp" in b ? 1 : 0, b.nextFollowUp ?? null,
      b.notes ?? null, id,
    );
    await audit({ req, action: "lead.update", entity: "lead", entityId: id, before: { status: before.status, assigned_to: before.assigned_to }, after: b });
    res.json({ ok: true });
  }),
);

/** LD-6: turn a qualified lead into a registered customer. */
leadsRouter.post(
  "/:id/convert",
  staff,
  wrap(async (req, res) => {
    const id = Number(req.params.id);
    const lead = await get<any>("SELECT * FROM leads WHERE id = ?", id);
    if (!lead) throw new HttpError(404, "Lead not found");
    const customerId = await tx(async () => {
      let c = lead.phone ? await get<{ id: number }>("SELECT id FROM customers WHERE phone = ?", lead.phone) : undefined;
      if (!c) {
        c = { id: Number(await insert("INSERT INTO customers (city_id, name, phone, email) VALUES (?,?,?,?)", lead.city_id, lead.name, lead.phone, lead.email)) };
      }
      await run("UPDATE leads SET status='converted', customer_id=?, updated_at=now() WHERE id=?", c.id, id);
      await run("UPDATE interactions SET customer_id = ? WHERE lead_id = ? AND customer_id IS NULL", c.id, id);
      return c.id;
    });
    await audit({ req, action: "lead.convert", entity: "lead", entityId: id, after: { customerId } });
    res.json({ customerId });
  }),
);

/** CM-1: manual interaction log and follow-up reminder. */
leadsRouter.post(
  "/:id/interactions",
  staff,
  validate(z.object({ channel: z.enum(INTERACTION_CHANNELS), notes: z.string().trim().min(1).max(1000), followUpDate: z.string().optional() })),
  wrap(async (req, res) => {
    const id = Number(req.params.id);
    const lead = await get<any>("SELECT city_id, customer_id, status FROM leads WHERE id = ?", id);
    if (!lead) throw new HttpError(404, "Lead not found");
    await run(
      "INSERT INTO interactions (city_id, customer_id, lead_id, channel, notes, follow_up_date, created_by) VALUES (?,?,?,?,?,?,?)",
      lead.city_id, lead.customer_id, id, req.body.channel, req.body.notes, req.body.followUpDate ?? null, req.user!.id,
    );
    await run(
      `UPDATE leads SET next_follow_up = COALESCE(?, next_follow_up), status = CASE WHEN status = 'new' THEN 'contacted' ELSE status END, updated_at = now() WHERE id = ?`,
      req.body.followUpDate ?? null, id,
    );
    res.status(201).json({ ok: true });
  }),
);

/** Staff list for assignment dropdowns. */
leadsRouter.get("/meta/assignees", staff, async (_req, res) => {
  res.json(await all("SELECT id, name, role FROM users WHERE role IN ('crm','agent','legal','media') AND active = 1 ORDER BY name"));
});
