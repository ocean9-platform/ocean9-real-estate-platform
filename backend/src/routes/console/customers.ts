import { Router } from "express";
import { z } from "zod";
import { all, get, run } from "../../db/connection.js";
import { requireRole, cityScope } from "../../middleware/roles.js";
import { validate } from "../../middleware/validate.js";
import { HttpError, wrap } from "../../middleware/errorHandler.js";
import { audit } from "../../services/audit.js";

export const customersRouter = Router();
const staff = requireRole("crm", "admin", "management");

customersRouter.get("/", staff, async (req, res) => {
  const sc = cityScope(req, "c.city_id");
  const q = typeof req.query.q === "string" ? `%${req.query.q}%` : "%";
  res.json(
    await all(
      `SELECT c.id, c.name, c.phone, c.email, ci.name AS city,
              (SELECT COUNT(*) FROM ownership_records o WHERE o.customer_id = c.id) AS properties,
              (SELECT COUNT(*) FROM deals d WHERE d.buyer_customer_id = c.id OR d.seller_customer_id = c.id) AS deals,
              c.vetting_identity + c.vetting_seriousness + c.vetting_financial AS vettingScore
         FROM customers c JOIN cities ci ON ci.id = c.city_id
        WHERE ${sc.sql} AND (c.name ILIKE ? OR c.phone ILIKE ?) ORDER BY c.id DESC LIMIT 300`,
      ...sc.params, q, q,
    ),
  );
});

/** CU-3: full timeline of a customer. */
customersRouter.get("/:id", staff, async (req, res) => {
  const id = Number(req.params.id);
  const customer = await get<any>(
    `SELECT c.*, ci.name AS city FROM customers c JOIN cities ci ON ci.id = c.city_id WHERE c.id = ?`, id,
  );
  if (!customer) throw new HttpError(404, "Customer not found");
  const relationships = await all(
    `SELECT o.id, o.relationship, o.from_date AS fromDate, o.to_date AS toDate, p.id AS propertyId, p.title, p.status
       FROM ownership_records o JOIN properties p ON p.id = o.property_id WHERE o.customer_id = ? ORDER BY o.id DESC`, id,
  );
  const leads = await all("SELECT id, lead_type AS type, source, status, created_at AS createdAt FROM leads WHERE customer_id = ? OR phone = ? ORDER BY id DESC", id, customer.phone);
  const interactions = await all(
    `SELECT i.id, i.channel, i.notes, i.created_at AS createdAt, u.name AS by, p.title AS property
       FROM interactions i LEFT JOIN users u ON u.id = i.created_by LEFT JOIN properties p ON p.id = i.property_id
      WHERE i.customer_id = ? ORDER BY i.id DESC`, id,
  );
  const deals = await all(
    `SELECT d.id, d.stage, d.documents_unlocked AS documentsUnlocked, p.title, p.id AS propertyId
       FROM deals d JOIN properties p ON p.id = d.property_id WHERE d.buyer_customer_id = ? OR d.seller_customer_id = ? ORDER BY d.id DESC`, id, id,
  );
  res.json({ customer, relationships, leads, interactions, deals });
});

/** AC-5: buyer vetting checklist. */
customersRouter.patch(
  "/:id/vetting",
  staff,
  validate(z.object({ identity: z.boolean(), seriousness: z.boolean(), financial: z.boolean(), notes: z.string().max(500).optional() })),
  wrap(async (req, res) => {
    const id = Number(req.params.id);
    const b = req.body;
    await run(
      "UPDATE customers SET vetting_identity=?, vetting_seriousness=?, vetting_financial=?, vetting_notes=COALESCE(?, vetting_notes) WHERE id=?",
      Number(b.identity), Number(b.seriousness), Number(b.financial), b.notes ?? null, id,
    );
    await audit({ req, action: "customer.vetting", entity: "customer", entityId: id, after: b });
    res.json({ ok: true });
  }),
);

customersRouter.post(
  "/:id/interactions",
  staff,
  validate(z.object({ channel: z.string(), notes: z.string().trim().min(1).max(1000), propertyId: z.number().int().optional(), followUpDate: z.string().optional() })),
  wrap(async (req, res) => {
    const id = Number(req.params.id);
    const c = await get<any>("SELECT city_id FROM customers WHERE id = ?", id);
    if (!c) throw new HttpError(404, "Customer not found");
    await run(
      "INSERT INTO interactions (city_id, customer_id, property_id, channel, notes, follow_up_date, created_by) VALUES (?,?,?,?,?,?,?)",
      c.city_id, id, req.body.propertyId ?? null, req.body.channel, req.body.notes, req.body.followUpDate ?? null, req.user!.id,
    );
    res.status(201).json({ ok: true });
  }),
);
